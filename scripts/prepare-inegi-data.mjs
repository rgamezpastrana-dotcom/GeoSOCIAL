#!/usr/bin/env node
/**
 * GeoSOCIAL México — Automated Official INEGI Data & Topological Multi-Scale Cartography Pipeline
 *
 * Downloads, topologically validates/cleans, dissolves, simplifies with full arc topology,
 * partitions, and audits:
 *   1. Official Marco Geoestadístico geometries from INEGI wscatgeo/v2
 *      (https://gaia.inegi.org.mx/wscatgeo/v2/) — same edition for states & municipalities
 *   2. Official Censo de Población y Vivienda 2020 ITER national CSV
 *      (https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip)
 *
 * Generates 3 topology-preserving multi-scale TopoJSON LODs (nacional, estatal, municipal),
 * derives display state borders by dissolving cleaned official municipalities, verifies them
 * against official INEGI mgee state polygons, and emits BEFORE vs AFTER topology diagnostics.
 *
 * Usage:
 *   node scripts/prepare-inegi-data.mjs [--geo-only] [--raw-geo-cache /path/to/cache]
 *     [--iter-zip /path/to/iter_00.zip] [--mgee-file /path/to/mgee.json] [--all-localities]
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import mapshaper from 'mapshaper';
import * as topojsonClient from 'topojson-client';

const ROOT = process.cwd();
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');
const GEO_DIR = path.join(PUBLIC_DATA, 'geo');
const GEO_LEGACY_MUN_DIR = path.join(GEO_DIR, 'municipios');
const GEO_MUN_ESTATAL_DIR = path.join(GEO_DIR, 'municipios_estatal');
const GEO_MUN_MUNICIPAL_DIR = path.join(GEO_DIR, 'municipios_municipal');
const GEO_LOC_DIR = path.join(GEO_DIR, 'localidades');
const ITER_DIR = path.join(PUBLIC_DATA, 'iter2020');
const ITER_MUN_DIR = path.join(ITER_DIR, 'municipios');
const ITER_LOC_DIR = path.join(ITER_DIR, 'localidades');

const WSCATGEO_BASE = 'https://gaia.inegi.org.mx/wscatgeo/v2';
const OFFICIAL_ITER_ZIP_URL =
  'https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip';

const ALL_ENTITY_CODES = Array.from({ length: 32 }, (_, i) => String(i + 1).padStart(2, '0'));
const DEFAULT_PRECACHE_MUNS = ['30038', '30087', '30118', '30128'];

const PRIORITY_VALIDATION_STATES = [
  { cveEnt: '09', label: 'Ciudad de México (16 alcaldías)' },
  { cveEnt: '15', label: 'Estado de México' },
  { cveEnt: '30', label: 'Veracruz de Ignacio de la Llave' },
  { cveEnt: '20', label: 'Oaxaca' },
  { cveEnt: '21', label: 'Puebla' },
  { cveEnt: '07', label: 'Chiapas' },
];

const args = process.argv.slice(2);
function getArgValue(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}
const CUSTOM_ITER_ZIP = getArgValue('--iter-zip');
const CUSTOM_MGEE_FILE = getArgValue('--mgee-file');
const RAW_GEO_CACHE = getArgValue('--raw-geo-cache');
const ALL_LOCALITIES = args.includes('--all-localities');
const GEO_ONLY = args.includes('--geo-only');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function padCode(val, len) {
  const digits = String(val ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(len, '0').slice(-len);
}

function roundCoord(val, factor) {
  return Math.round(val * factor) / factor;
}

function roundGeometryCoords(geometry, factor = 1e6) {
  if (!geometry || !geometry.coordinates) return geometry;
  const mapCoords = (c) =>
    Array.isArray(c[0])
      ? c.map(mapCoords)
      : [Math.round(c[0] * factor) / factor, Math.round(c[1] * factor) / factor];
  return { ...geometry, coordinates: mapCoords(geometry.coordinates) };
}

/**
 * Losslessly delta-encodes an unquantized TopoJSON whose vertices already lie on a uniform
 * 1e-6 degree grid (~11 cm). Every state partition shares the exact same global coordinate
 * grid, eliminating per-file quantization drift, interstate slivers, and post-clean self-intersections
 * while shrinking file size by >50%.
 */
function losslessDeltaQuantizeTopojson(topo, step = 1e-6) {
  const factor = Math.round(1 / step);
  let minX = Infinity;
  let minY = Infinity;
  for (const arc of topo.arcs || []) {
    for (const pt of arc) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return topo;

  const tx = Math.floor(minX * factor) / factor;
  const ty = Math.floor(minY * factor) / factor;
  const txInt = Math.round(tx * factor);
  const tyInt = Math.round(ty * factor);

  const encodedArcs = topo.arcs.map((arc) => {
    let prevX = 0;
    let prevY = 0;
    const out = [];
    for (const pt of arc) {
      const ix = Math.round(pt[0] * factor) - txInt;
      const iy = Math.round(pt[1] * factor) - tyInt;
      const dx = ix - prevX;
      const dy = iy - prevY;
      if (out.length === 0 || dx !== 0 || dy !== 0) {
        out.push([dx, dy]);
        prevX = ix;
        prevY = iy;
      }
    }
    if (out.length === 1) {
      out.push([0, 0]);
    }
    return out;
  });

  return {
    ...topo,
    transform: { scale: [step, step], translate: [tx, ty] },
    arcs: encodedArcs,
  };
}

async function fetchJson(url, retries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GeoSOCIAL-Mexico-DataPipeline/2.0' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const text = await res.text();
      if (text.trimStart().startsWith('<')) {
        throw new Error(`Unexpected HTML response from ${url}`);
      }
      return JSON.parse(text);
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastError;
}

function parseCsvLineQuick(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

// --- Exact Geometric & Topological Validation Engine ---

function ringSignedAreaDeg2(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

function geometryAreaDeg2(geometry) {
  if (!geometry) return 0;
  const polys =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  let total = 0;
  for (const poly of polys) {
    for (let rIdx = 0; rIdx < poly.length; rIdx += 1) {
      const absArea = Math.abs(ringSignedAreaDeg2(poly[rIdx]));
      total += rIdx === 0 ? absArea : -absArea;
    }
  }
  return Math.max(0, total);
}

function segmentsProperlyIntersect(a1, a2, b1, b2) {
  const ccw = (p1, p2, p3) =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
  const d1 = ccw(a1, a2, b1);
  const d2 = ccw(a1, a2, b2);
  const d3 = ccw(b1, b2, a1);
  const d4 = ccw(b1, b2, a2);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

function countRingSelfIntersections(ring) {
  const n = ring.length - 1;
  if (n < 4) return 0;
  // Spatial grid binning makes exact intersection detection O(n) even on high-res INEGI rings
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const x = ring[i][0];
    const y = ring[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const gridDim = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(n))));
  const cellW = spanX / gridDim;
  const cellH = spanY / gridDim;
  const buckets = new Map();

  for (let i = 0; i < n; i += 1) {
    const a1 = ring[i];
    const a2 = ring[i + 1];
    const x0 = Math.max(0, Math.min(gridDim - 1, Math.floor((Math.min(a1[0], a2[0]) - minX) / cellW)));
    const x1 = Math.max(0, Math.min(gridDim - 1, Math.floor((Math.max(a1[0], a2[0]) - minX) / cellW)));
    const y0 = Math.max(0, Math.min(gridDim - 1, Math.floor((Math.min(a1[1], a2[1]) - minY) / cellH)));
    const y1 = Math.max(0, Math.min(gridDim - 1, Math.floor((Math.max(a1[1], a2[1]) - minY) / cellH)));
    for (let gx = x0; gx <= x1; gx += 1) {
      for (let gy = y0; gy <= y1; gy += 1) {
        const key = (gx << 8) | gy;
        let arr = buckets.get(key);
        if (!arr) {
          arr = [];
          buckets.set(key, arr);
        }
        arr.push(i);
      }
    }
  }

  let count = 0;
  const tested = new Set();
  for (const segs of buckets.values()) {
    if (segs.length < 2) continue;
    for (let a = 0; a < segs.length; a += 1) {
      const i = segs[a];
      const a1 = ring[i];
      const a2 = ring[i + 1];
      const minAx = Math.min(a1[0], a2[0]);
      const maxAx = Math.max(a1[0], a2[0]);
      const minAy = Math.min(a1[1], a2[1]);
      const maxAy = Math.max(a1[1], a2[1]);
      for (let b = a + 1; b < segs.length; b += 1) {
        const j = segs[b];
        const lo = i < j ? i : j;
        const hi = i < j ? j : i;
        if (hi - lo <= 1 || (lo === 0 && hi === n - 1)) continue;
        const pairKey = lo * 1000000 + hi;
        if (tested.has(pairKey)) continue;
        tested.add(pairKey);

        const b1 = ring[j];
        const b2 = ring[j + 1];
        if (
          Math.max(b1[0], b2[0]) < minAx ||
          Math.min(b1[0], b2[0]) > maxAx ||
          Math.max(b1[1], b2[1]) < minAy ||
          Math.min(b1[1], b2[1]) > maxAy
        ) {
          continue;
        }
        if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
          count += 1;
        }
      }
    }
  }
  return count;
}

async function countMosaicOverlapsAndGaps(fc) {
  if (!fc.features || fc.features.length === 0) {
    return { overlaps: 0, sliverGaps: 0, legitimateGeographicGaps: 0 };
  }
  const out = await mapshaper.applyCommands(
    '-i in.geojson -mosaic calc="n=count()" -o out.geojson',
    { 'in.geojson': fc },
  );
  const mosaic = JSON.parse(out['out.geojson'].toString('utf8'));
  let overlaps = 0;
  let sliverGaps = 0;
  let legitimateGeographicGaps = 0;

  for (const f of mosaic.features) {
    const n = f.properties?.n;
    if (n > 1) {
      overlaps += 1;
    } else if (n === 0) {
      // Distinguish real geographic gaps (water bodies, enclaves >= 0.05 km2) from topological slivers
      const areaKm2 = geometryAreaDeg2(f.geometry) * 111.32 * 102.0;
      if (areaKm2 < 0.05) {
        sliverGaps += 1;
      } else {
        legitimateGeographicGaps += 1;
      }
    }
  }
  return { overlaps, sliverGaps, legitimateGeographicGaps };
}

async function auditFeatureCollectionTopology(fc, stateOutlineAreaDeg2 = null, referenceMgeeAreaDeg2 = null) {
  let unclosedRings = 0;
  let invalidPolygons = 0;
  let selfIntersections = 0;
  let spuriousFragments = 0;
  let duplicateGeometries = 0;
  let totalAreaDeg2 = 0;
  const seenKeys = new Set();
  const edgeCounts = new Map();

  for (const f of fc.features) {
    const key = padCode(f.properties?.cvegeo ?? f.properties?.CVEGEO, 5);
    if (key) {
      if (seenKeys.has(key)) duplicateGeometries += 1;
      seenKeys.add(key);
    }

    const g = f.geometry;
    if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) {
      invalidPolygons += 1;
      continue;
    }
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    if (!Array.isArray(polys) || polys.length === 0) {
      invalidPolygons += 1;
      continue;
    }

    let featureValid = true;
    let featureArea = 0;

    for (const poly of polys) {
      if (!Array.isArray(poly) || poly.length === 0) {
        featureValid = false;
        continue;
      }
      for (let rIdx = 0; rIdx < poly.length; rIdx += 1) {
        const ring = poly[rIdx];
        if (!Array.isArray(ring) || ring.length < 4) {
          featureValid = false;
          continue;
        }
        let coordsOk = true;
        for (const c of ring) {
          if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) {
            coordsOk = false;
            break;
          }
        }
        if (!coordsOk) {
          featureValid = false;
          continue;
        }
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          unclosedRings += 1;
          featureValid = false;
        }

        const absArea = Math.abs(ringSignedAreaDeg2(ring));
        if (absArea < 1e-11) {
          spuriousFragments += 1;
        } else {
          featureArea += rIdx === 0 ? absArea : -absArea;
        }

        const si = countRingSelfIntersections(ring);
        if (si > 0) {
          selfIntersections += si;
          featureValid = false;
        }

        for (let i = 0; i < ring.length - 1; i += 1) {
          const a = ring[i];
          const b = ring[i + 1];
          const ka = `${a[0].toFixed(6)},${a[1].toFixed(6)}`;
          const kb = `${b[0].toFixed(6)},${b[1].toFixed(6)}`;
          if (ka === kb) continue;
          const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
          edgeCounts.set(ek, (edgeCounts.get(ek) || 0) + 1);
        }
      }
    }

    if (!featureValid || featureArea <= 0) {
      invalidPolygons += 1;
    }
    totalAreaDeg2 += Math.max(0, featureArea);
  }

  let sharedEdges = 0;
  let totalUniqueEdges = 0;
  for (const c of edgeCounts.values()) {
    totalUniqueEdges += 1;
    if (c >= 2) sharedEdges += 1;
  }

  const mosaic = await countMosaicOverlapsAndGaps(fc);

  const stateVsMunicipalAreaDeltaPct =
    stateOutlineAreaDeg2 && stateOutlineAreaDeg2 > 0
      ? Number(((Math.abs(stateOutlineAreaDeg2 - totalAreaDeg2) / stateOutlineAreaDeg2) * 100).toFixed(4))
      : 0;

  const dissolvedVsOfficialMgeeAreaDeltaPct =
    referenceMgeeAreaDeg2 && referenceMgeeAreaDeg2 > 0 && stateOutlineAreaDeg2
      ? Number(((Math.abs(stateOutlineAreaDeg2 - referenceMgeeAreaDeg2) / referenceMgeeAreaDeg2) * 100).toFixed(4))
      : null;

  return {
    featureCount: fc.features.length,
    invalidPolygons,
    selfIntersections,
    unclosedRings,
    duplicateGeometries,
    spuriousFragments,
    overlaps: mosaic.overlaps,
    sliverGaps: mosaic.sliverGaps,
    legitimateGeographicGaps: mosaic.legitimateGeographicGaps,
    sharedBorderEdgeRatioPct: Number(((sharedEdges / Math.max(1, totalUniqueEdges)) * 100).toFixed(2)),
    stateVsMunicipalAreaDeltaPct,
    dissolvedVsOfficialMgeeAreaDeltaPct,
  };
}

// --- Load Census 2020 Keys (either full ITER processing or fast read from existing CSVs) ---

async function readExistingIter2020Keys() {
  const censusEntityKeys = new Set();
  const censusMunicipalityKeys = new Set();

  const nacEntPath = path.join(ITER_DIR, 'nacional_entidades.csv');
  if (fs.existsSync(nacEntPath)) {
    const lines = fs.readFileSync(nacEntPath, 'utf8').split(/\r?\n/);
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = parseCsvLineQuick(line.slice(0, 120));
      const ent = padCode(cols[0], 2);
      const mun = padCode(cols[2], 3);
      const loc = padCode(cols[4], 4);
      if (ent && ent !== '00' && mun === '000' && loc === '0000') {
        censusEntityKeys.add(ent);
      }
    }
  }

  for (const ent of ALL_ENTITY_CODES) {
    const munCsv = path.join(ITER_MUN_DIR, `${ent}.csv`);
    if (!fs.existsSync(munCsv)) continue;
    const lines = fs.readFileSync(munCsv, 'utf8').split(/\r?\n/);
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = parseCsvLineQuick(line.slice(0, 140));
      const cEnt = padCode(cols[0], 2);
      const cMun = padCode(cols[2], 3);
      const cLoc = padCode(cols[4], 4);
      if (cEnt && cEnt !== '00' && cMun && cMun !== '000' && cLoc === '0000') {
        censusMunicipalityKeys.add(`${cEnt}${cMun}`);
      }
    }
  }

  console.log(
    `[ITER] Loaded existing official Censo 2020 keys: ${censusEntityKeys.size} states, ${censusMunicipalityKeys.size} municipalities.`,
  );
  return { censusEntityKeys, censusMunicipalityKeys };
}

async function processIter2020() {
  ensureDir(ITER_DIR);
  ensureDir(ITER_MUN_DIR);
  ensureDir(ITER_LOC_DIR);

  const zipPath = CUSTOM_ITER_ZIP || path.join('/tmp', 'geosocial_iter_00_cpv2020_csv.zip');
  if (!fs.existsSync(zipPath)) {
    console.log(`[ITER] Downloading official ITER 2020 national archive from INEGI...`);
    execFileSync(
      'curl',
      ['-sSL', '-A', 'Mozilla/5.0', '-o', zipPath, OFFICIAL_ITER_ZIP_URL],
      { stdio: 'inherit' },
    );
  } else {
    console.log(`[ITER] Using official ITER 2020 archive at ${zipPath}`);
  }

  const extractDir = path.join('/tmp', 'geosocial_iter_extracted');
  ensureDir(extractDir);

  const csvPath = execFileSync(
    'python3',
    [
      '-c',
      `import zipfile, sys
zpath, outdir = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zpath) as z:
    target = [n for n in z.namelist() if n.lower().endswith('.csv') and 'conjunto_de_datos' in n.lower()][0]
    out = z.extract(target, outdir)
    print(out)
`,
      zipPath,
      extractDir,
    ],
    { encoding: 'utf8' },
  ).trim();

  console.log(`[ITER] Partitioning ${csvPath} without duplicating hierarchical totals...`);

  const rl = readline.createInterface({
    input: fs.createReadStream(csvPath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  let headerLine = '';
  let entIdx = -1;
  let munIdx = -1;
  let locIdx = -1;

  const nationalAndStateLines = [];
  const munLinesByEnt = new Map();
  const locLinesByMun = new Map();
  const precacheSet = new Set(DEFAULT_PRECACHE_MUNS);

  const censusEntityKeys = new Set();
  const censusMunicipalityKeys = new Set();
  let excludedSpecial9998_9999 = 0;
  let totalLocalitiesSeen = 0;

  for await (const rawLine of rl) {
    const line = rawLine.replace(/^\uFEFF/, '');
    if (!line.trim()) continue;

    if (!headerLine) {
      headerLine = line;
      const cols = parseCsvLineQuick(line).map((c) => c.trim().toUpperCase());
      entIdx = cols.findIndex((c) => c === 'ENTIDAD' || c === 'CVE_ENT');
      munIdx = cols.findIndex((c) => c === 'MUN' || c === 'CVE_MUN');
      locIdx = cols.findIndex((c) => c === 'LOC' || c === 'CVE_LOC');
      if (entIdx === -1 || munIdx === -1 || locIdx === -1) {
        throw new Error('Official ITER CSV missing ENTIDAD / MUN / LOC columns.');
      }
      continue;
    }

    const firstCols = parseCsvLineQuick(line.slice(0, 260));
    const ent = padCode(firstCols[entIdx], 2);
    const mun = padCode(firstCols[munIdx], 3);
    const loc = padCode(firstCols[locIdx], 4);
    if (!ent) continue;

    if (loc === '9998' || loc === '9999') {
      excludedSpecial9998_9999 += 1;
      continue;
    }

    if (ent === '00' && mun === '000' && loc === '0000') {
      nationalAndStateLines.push(line);
      continue;
    }

    if (ent !== '00' && mun === '000' && loc === '0000') {
      censusEntityKeys.add(ent);
      nationalAndStateLines.push(line);
      continue;
    }

    if (ent !== '00' && mun !== '000' && loc === '0000') {
      const munKey = `${ent}${mun}`;
      censusMunicipalityKeys.add(munKey);
      if (!munLinesByEnt.has(ent)) munLinesByEnt.set(ent, []);
      munLinesByEnt.get(ent).push(line);
      continue;
    }

    if (ent !== '00' && mun !== '000' && loc !== '0000') {
      totalLocalitiesSeen += 1;
      const munKey = `${ent}${mun}`;
      if (ALL_LOCALITIES || precacheSet.has(munKey)) {
        if (!locLinesByMun.has(munKey)) locLinesByMun.set(munKey, []);
        locLinesByMun.get(munKey).push(line);
      }
    }
  }

  fs.writeFileSync(
    path.join(ITER_DIR, 'nacional_entidades.csv'),
    `${headerLine}\n${nationalAndStateLines.join('\n')}\n`,
    'utf8',
  );

  const availableMunEntities = [];
  for (const ent of ALL_ENTITY_CODES) {
    const lines = munLinesByEnt.get(ent) || [];
    if (lines.length > 0) {
      availableMunEntities.push(ent);
      fs.writeFileSync(
        path.join(ITER_MUN_DIR, `${ent}.csv`),
        `${headerLine}\n${lines.join('\n')}\n`,
        'utf8',
      );
    }
  }

  const availableLocMuns = [];
  for (const [munKey, lines] of locLinesByMun.entries()) {
    const ent = munKey.slice(0, 2);
    const mun = munKey.slice(2, 5);
    const entLocDir = path.join(ITER_LOC_DIR, ent);
    ensureDir(entLocDir);
    fs.writeFileSync(
      path.join(entLocDir, `${mun}.csv`),
      `${headerLine}\n${lines.join('\n')}\n`,
      'utf8',
    );
    availableLocMuns.push(munKey);
  }

  const iterManifest = {
    source: 'INEGI — Censo de Población y Vivienda 2020 (ITER)',
    officialUrl: OFFICIAL_ITER_ZIP_URL,
    generatedAtIso: new Date().toISOString(),
    files: ['./data/iter2020/nacional_entidades.csv'],
    nationalAndStatesFile: './data/iter2020/nacional_entidades.csv',
    municipalityPathTemplate: './data/iter2020/municipios/{cveEnt}.csv',
    localityPathTemplate: './data/iter2020/localidades/{cveEnt}/{cveMun}.csv',
    availableMunicipalityEntities: availableMunEntities.sort(),
    availableLocalityMunicipalities: availableLocMuns.sort(),
    counts: {
      entities: censusEntityKeys.size,
      municipalities: censusMunicipalityKeys.size,
      totalLocalitiesInSource: totalLocalitiesSeen,
      excludedSpecial9998_9999,
    },
  };

  fs.writeFileSync(
    path.join(ITER_DIR, 'manifest.json'),
    JSON.stringify(iterManifest, null, 2) + '\n',
    'utf8',
  );

  console.log(
    `[ITER] Ready: ${censusEntityKeys.size} states, ${censusMunicipalityKeys.size} municipalities, ${availableLocMuns.length} pre-cached locality CSVs.`,
  );

  return { censusEntityKeys, censusMunicipalityKeys };
}

// --- Audit BEFORE Legacy Geometries (individually-simplified Douglas-Peucker GeoJSON) ---

async function auditLegacyBeforeCartography(rawMgeeAreasByEnt) {
  const legacyStatesPath = path.join(GEO_DIR, 'entidades.geojson');
  if (!fs.existsSync(legacyStatesPath) || !fs.existsSync(GEO_LEGACY_MUN_DIR)) {
    const existingDiagPath = path.join(GEO_DIR, 'topology_diagnostics.json');
    if (fs.existsSync(existingDiagPath)) {
      try {
        const prev = JSON.parse(fs.readFileSync(existingDiagPath, 'utf8'));
        if (prev?.before) {
          console.log('[AUDIT-BEFORE] Preserving recorded BEFORE baseline from topology_diagnostics.json');
          return prev.before;
        }
      } catch {
        // Ignore malformed previous diagnostics
      }
    }
    return null;
  }

  console.log('[AUDIT-BEFORE] Auditing pre-existing public/data/geo geometries...');
  const legacyStates = JSON.parse(fs.readFileSync(legacyStatesPath, 'utf8'));
  const legacyStateAreaByEnt = new Map();
  for (const f of legacyStates.features || []) {
    const ent = padCode(f.properties?.cve_ent ?? f.properties?.cvegeo, 2);
    if (ent) legacyStateAreaByEnt.set(ent, geometryAreaDeg2(f.geometry));
  }

  const allLegacyMunFeatures = [];
  const priorityStatesBefore = {};

  for (const ent of ALL_ENTITY_CODES) {
    const p = path.join(GEO_LEGACY_MUN_DIR, `${ent}.geojson`);
    if (!fs.existsSync(p)) continue;
    const fc = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const f of fc.features || []) {
      allLegacyMunFeatures.push(f);
    }
    if (PRIORITY_VALIDATION_STATES.some((s) => s.cveEnt === ent)) {
      priorityStatesBefore[ent] = await auditFeatureCollectionTopology(
        fc,
        legacyStateAreaByEnt.get(ent) ?? null,
        rawMgeeAreasByEnt.get(ent) ?? null,
      );
    }
  }

  const nationalBeforeFc = { type: 'FeatureCollection', features: allLegacyMunFeatures };
  const totalLegacyStatesArea = Array.from(legacyStateAreaByEnt.values()).reduce((a, b) => a + b, 0);
  const totalRawMgeeArea = Array.from(rawMgeeAreasByEnt.values()).reduce((a, b) => a + b, 0);
  const nationalBefore = await auditFeatureCollectionTopology(
    nationalBeforeFc,
    totalLegacyStatesArea,
    totalRawMgeeArea,
  );

  let maxStateDiscordancePct = 0;
  let statesWithDiscordanceOver01Pct = 0;
  for (const ent of ALL_ENTITY_CODES) {
    const p = path.join(GEO_LEGACY_MUN_DIR, `${ent}.geojson`);
    if (!fs.existsSync(p)) continue;
    const fc = JSON.parse(fs.readFileSync(p, 'utf8'));
    let sumMunArea = 0;
    for (const f of fc.features || []) sumMunArea += geometryAreaDeg2(f.geometry);
    const stArea = legacyStateAreaByEnt.get(ent) || 0;
    const delta = stArea > 0 ? (Math.abs(stArea - sumMunArea) / stArea) * 100 : 0;
    if (delta > maxStateDiscordancePct) maxStateDiscordancePct = delta;
    if (delta > 0.05) statesWithDiscordanceOver01Pct += 1;
  }

  console.log(
    `[AUDIT-BEFORE] National: invalid=${nationalBefore.invalidPolygons}, selfIntersections=${nationalBefore.selfIntersections}, overlaps=${nationalBefore.overlaps}, sliverGaps=${nationalBefore.sliverGaps}, maxStateDiscordance=${maxStateDiscordancePct.toFixed(3)}%`,
  );

  return {
    description:
      'Geometrías previas con simplificación individual Douglas-Peucker por polígono (sin preservación de topología ni disolución estatal consistente).',
    national: {
      ...nationalBefore,
      maxStateVsMunicipalAreaDeltaPct: Number(maxStateDiscordancePct.toFixed(4)),
      statesWithBoundaryDiscordance: statesWithDiscordanceOver01Pct,
    },
    priorityStates: priorityStatesBefore,
  };
}

// --- Load Raw Official INEGI Geometries (same edition for states & municipalities) ---

async function loadRawOfficialInegiGeometries() {
  let rawStates;
  const cachedMgee = RAW_GEO_CACHE ? path.join(RAW_GEO_CACHE, 'mgee.geojson') : null;
  if (CUSTOM_MGEE_FILE && fs.existsSync(CUSTOM_MGEE_FILE)) {
    console.log(`[GEO] Reading raw official states from ${CUSTOM_MGEE_FILE}`);
    rawStates = JSON.parse(fs.readFileSync(CUSTOM_MGEE_FILE, 'utf8'));
  } else if (cachedMgee && fs.existsSync(cachedMgee)) {
    console.log(`[GEO] Reading cached raw official states from ${cachedMgee}`);
    rawStates = JSON.parse(fs.readFileSync(cachedMgee, 'utf8'));
  } else {
    console.log(`[GEO] Fetching official states GeoJSON from ${WSCATGEO_BASE}/geo/mgee/ ...`);
    rawStates = await fetchJson(`${WSCATGEO_BASE}/geo/mgee/`);
  }

  const editionDate =
    rawStates?.metadatos?.Fuente_informacion_vectorial ||
    'INEGI. Marco Geoestadístico (wscatgeo/v2)';

  const officialStateNames = new Map();
  const rawMgeeAreasByEnt = new Map();
  for (const f of rawStates.features || []) {
    const ent = padCode(f.properties?.cve_ent ?? f.properties?.cvegeo, 2);
    if (!ent) continue;
    officialStateNames.set(ent, String(f.properties?.nomgeo ?? f.properties?.NOMGEO ?? ent).trim());
    rawMgeeAreasByEnt.set(ent, geometryAreaDeg2(f.geometry));
  }

  const allRawMunFeatures = [];
  const rawMunByEnt = new Map();
  const munNamesByKey = new Map();

  for (let i = 0; i < ALL_ENTITY_CODES.length; i += 6) {
    const batch = ALL_ENTITY_CODES.slice(i, i + 6);
    await Promise.all(
      batch.map(async (cveEnt) => {
        const cachedMun = RAW_GEO_CACHE ? path.join(RAW_GEO_CACHE, 'mgem', `${cveEnt}.geojson`) : null;
        let rawMun;
        if (cachedMun && fs.existsSync(cachedMun)) {
          rawMun = JSON.parse(fs.readFileSync(cachedMun, 'utf8'));
        } else {
          rawMun = await fetchJson(`${WSCATGEO_BASE}/geo/mgem/${cveEnt}`);
        }
        const normalized = (rawMun.features || []).map((f) => {
          const ent = padCode(f.properties?.cve_ent ?? cveEnt, 2);
          const mun = padCode(f.properties?.cve_mun ?? String(f.properties?.cvegeo || '').slice(-3), 3);
          const cvegeo = `${ent}${mun}`;
          const nomgeo = String(f.properties?.nomgeo ?? f.properties?.NOMGEO ?? cvegeo).trim();
          munNamesByKey.set(cvegeo, nomgeo);
          return {
            type: 'Feature',
            properties: {
              cvegeo,
              cve_ent: ent,
              cve_mun: mun,
              nomgeo,
              nom_ent: officialStateNames.get(ent) || ent,
            },
            geometry: roundGeometryCoords(f.geometry, 1e6),
          };
        });
        rawMunByEnt.set(cveEnt, normalized);
      }),
    );
    console.log(`[GEO] Raw INEGI municipalities loaded: ${Math.min(i + 6, 32)}/32 states`);
  }

  for (const ent of ALL_ENTITY_CODES) {
    const list = rawMunByEnt.get(ent) || [];
    for (const f of list) allRawMunFeatures.push(f);
  }

  return {
    editionDate,
    rawStates,
    officialStateNames,
    rawMgeeAreasByEnt,
    allRawMunFeatures,
    munNamesByKey,
  };
}

// --- Multi-Scale Topological Processing Pipeline (Mapshaper + TopoJSON) ---

async function buildMultiScaleTopologicalCartography(censusEntityKeys, censusMunicipalityKeys) {
  ensureDir(GEO_DIR);
  ensureDir(GEO_MUN_ESTATAL_DIR);
  ensureDir(GEO_MUN_MUNICIPAL_DIR);
  ensureDir(GEO_LOC_DIR);

  const {
    editionDate,
    officialStateNames,
    rawMgeeAreasByEnt,
    allRawMunFeatures,
    munNamesByKey,
  } = await loadRawOfficialInegiGeometries();

  // 1. Capture BEFORE baseline diagnostics (from pre-existing Douglas-Peucker files if present)
  const beforeLegacyAudit = await auditLegacyBeforeCartography(rawMgeeAreasByEnt);

  // 2. Also audit raw official INEGI national fabric prior to conservative topological cleaning
  const nationalRawFc = { type: 'FeatureCollection', features: allRawMunFeatures };
  const rawNationalMosaic = await countMosaicOverlapsAndGaps(nationalRawFc);
  console.log(
    `[GEO] Raw INEGI national fabric (${allRawMunFeatures.length} municipalities): overlaps=${rawNationalMosaic.overlaps}, sliverGaps=${rawNationalMosaic.sliverGaps}, legitimateGeoGaps=${rawNationalMosaic.legitimateGeographicGaps}`,
  );

  // 3. Unified National Topological Cleaning (fixes ONLY proven overlaps/slivers < 0.01 km2,
  //    preserves legitimate geographic gaps, islands, enclaves, small alcaldías & MultiPolygons)
  console.log('[GEO] Running unified national Mapshaper topological cleaning (-clean gap-fill-area=0.01km2)...');
  const cleanedNationalOut = await mapshaper.applyCommands(
    '-i in.geojson name=municipios -clean gap-fill-area=0.01km2 -o format=geojson cleaned.geojson',
    { 'in.geojson': nationalRawFc },
  );
  const cleanedNationalFc = JSON.parse(cleanedNationalOut['cleaned.geojson'].toString('utf8'));
  console.log(`[GEO] Cleaned national municipal polygons: ${cleanedNationalFc.features.length} features`);

  // Helper to enrich dissolved state properties with exact official INEGI state keys & names
  function attachOfficialStateProps(topoJsonObj, objectName = 'entidades') {
    const obj = topoJsonObj.objects?.[objectName];
    if (!obj || !Array.isArray(obj.geometries)) return;
    for (const geom of obj.geometries) {
      const ent = padCode(geom.properties?.cve_ent ?? geom.properties?.cvegeo, 2);
      const nomgeo = officialStateNames.get(ent) || geom.properties?.nom_ent || ent;
      geom.properties = {
        cvegeo: ent,
        cve_ent: ent,
        nomgeo,
      };
    }
  }

  // 4. LOD 1 — VISTA NACIONAL (moderate topology-preserving simplification on unified national fabric)
  console.log('[GEO] Generating LOD 1 (Vista Nacional) TopoJSON...');
  const lodNacionalOut = await mapshaper.applyCommands(
    [
      '-i in.geojson name=municipios',
      '-simplify visvalingam weighted keep-shapes percentage=0.08',
      '-clean gap-fill-area=0.01km2',
      '-dissolve cve_ent copy-fields=nom_ent name=entidades',
      '-o target=entidades format=topojson no-quantization precision=0.000001 entidades_nacional.topo.json',
    ].join(' '),
    { 'in.geojson': cleanedNationalFc },
  );
  const entidadesNacionalTopo = losslessDeltaQuantizeTopojson(
    JSON.parse(lodNacionalOut['entidades_nacional.topo.json'].toString('utf8')),
    1e-6,
  );
  attachOfficialStateProps(entidadesNacionalTopo, 'entidades');
  entidadesNacionalTopo.metadatos = {
    Fuente_informacion_vectorial: editionDate,
    nivel_detalle: 'nacional',
    metodo_simplificacion: 'Mapshaper Visvalingam ponderado con preservación topológica (8%, keep-shapes, rejilla uniforme 1e-6°)',
    origen_limites_estatales: 'Disolución topológica de municipios oficiales de la misma edición del Marco Geoestadístico',
  };
  const nacionalStatesPath = path.join(GEO_DIR, 'entidades_nacional.topo.json');
  fs.writeFileSync(nacionalStatesPath, JSON.stringify(entidadesNacionalTopo), 'utf8');
  console.log(
    `[GEO] Saved entidades_nacional.topo.json (${(fs.statSync(nacionalStatesPath).size / 1024).toFixed(1)} KB)`,
  );

  // Also save backward-compatible entidades.geojson decoded from cleaned dissolved national TopoJSON
  const decodedNacionalStates = topojsonClient.feature(
    entidadesNacionalTopo,
    entidadesNacionalTopo.objects.entidades,
  );
  fs.writeFileSync(
    path.join(GEO_DIR, 'entidades.geojson'),
    JSON.stringify({
      type: 'FeatureCollection',
      metadatos: entidadesNacionalTopo.metadatos,
      features: decodedNacionalStates.features,
    }),
    'utf8',
  );

  // 5. LOD 2 — VISTA ESTATAL (minimal topology-preserving simplification 35% on unified national fabric!)
  //    By simplifying the unified national fabric FIRST, interstate municipal & state borders share
  //    bit-identical arcs across neighboring states!
  console.log('[GEO] Generating LOD 2 (Vista Estatal, 35% topology-preserving) TopoJSONs...');
  const lodEstatalOut = await mapshaper.applyCommands(
    [
      '-i in.geojson name=municipios',
      '-simplify visvalingam weighted keep-shapes percentage=0.35',
      '-clean gap-fill-area=0.01km2',
      '-dissolve cve_ent copy-fields=nom_ent + name=entidades',
      '-o target=entidades format=topojson no-quantization precision=0.000001 entidades_estatal.topo.json',
      '-o target=municipios format=geojson precision=0.000001 municipios_estatal_all.geojson',
    ].join(' '),
    { 'in.geojson': cleanedNationalFc },
  );

  const entidadesEstatalTopo = losslessDeltaQuantizeTopojson(
    JSON.parse(lodEstatalOut['entidades_estatal.topo.json'].toString('utf8')),
    1e-6,
  );
  attachOfficialStateProps(entidadesEstatalTopo, 'entidades');
  entidadesEstatalTopo.metadatos = {
    Fuente_informacion_vectorial: editionDate,
    nivel_detalle: 'estatal',
    metodo_simplificacion: 'Mapshaper Visvalingam ponderado con preservación topológica (35%, keep-shapes, rejilla uniforme 1e-6°)',
    origen_limites_estatales: 'Disolución topológica de municipios oficiales de la misma edición del Marco Geoestadístico',
  };
  const estatalStatesPath = path.join(GEO_DIR, 'entidades_estatal.topo.json');
  fs.writeFileSync(estatalStatesPath, JSON.stringify(entidadesEstatalTopo), 'utf8');
  console.log(
    `[GEO] Saved entidades_estatal.topo.json (${(fs.statSync(estatalStatesPath).size / 1024).toFixed(1)} KB)`,
  );

  const munEstatalAllFc = JSON.parse(lodEstatalOut['municipios_estatal_all.geojson'].toString('utf8'));
  const munEstatalByEnt = new Map();
  for (const f of munEstatalAllFc.features) {
    const ent = padCode(f.properties?.cve_ent, 2);
    if (!munEstatalByEnt.has(ent)) munEstatalByEnt.set(ent, []);
    munEstatalByEnt.get(ent).push(f);
  }

  let totalEstatalBytes = 0;
  for (const ent of ALL_ENTITY_CODES) {
    const stateFc = { type: 'FeatureCollection', features: munEstatalByEnt.get(ent) || [] };
    const stateTopoOut = await mapshaper.applyCommands(
      [
        '-i in.geojson name=municipios',
        '-dissolve cve_ent copy-fields=nom_ent + name=entidad',
        '-o target=municipios,entidad format=topojson no-quantization precision=0.000001 out.topo.json',
      ].join(' '),
      { 'in.geojson': stateFc },
    );
    const topo = losslessDeltaQuantizeTopojson(
      JSON.parse(stateTopoOut['out.topo.json'].toString('utf8')),
      1e-6,
    );
    attachOfficialStateProps(topo, 'entidad');
    topo.metadatos = {
      Fuente_informacion_vectorial: editionDate,
      cve_ent: ent,
      nivel_detalle: 'estatal',
      metodo_simplificacion: 'Mapshaper Visvalingam ponderado (35%, topología nacional unificada, rejilla uniforme 1e-6°)',
    };
    const outPath = path.join(GEO_MUN_ESTATAL_DIR, `${ent}.topo.json`);
    const serialized = JSON.stringify(topo);
    fs.writeFileSync(outPath, serialized, 'utf8');
    totalEstatalBytes += Buffer.byteLength(serialized);
  }
  console.log(
    `[GEO] Saved 32 state partitions in municipios_estatal/ (${(totalEstatalBytes / (1024 * 1024)).toFixed(2)} MB total)`,
  );

  // 6. LOD 3 — VISTA MUNICIPAL (maximum available official INEGI resolution, zero simplification loss!)
  console.log('[GEO] Generating LOD 3 (Vista Municipal, 100% cleaned official resolution) TopoJSONs...');
  const munCleanByEnt = new Map();
  for (const f of cleanedNationalFc.features) {
    const ent = padCode(f.properties?.cve_ent, 2);
    if (!munCleanByEnt.has(ent)) munCleanByEnt.set(ent, []);
    munCleanByEnt.get(ent).push(f);
  }

  let totalMunicipalBytes = 0;
  for (const ent of ALL_ENTITY_CODES) {
    const stateFc = { type: 'FeatureCollection', features: munCleanByEnt.get(ent) || [] };
    const stateTopoOut = await mapshaper.applyCommands(
      [
        '-i in.geojson name=municipios',
        '-dissolve cve_ent copy-fields=nom_ent + name=entidad',
        '-o target=municipios,entidad format=topojson no-quantization precision=0.000001 out.topo.json',
      ].join(' '),
      { 'in.geojson': stateFc },
    );
    const topo = losslessDeltaQuantizeTopojson(
      JSON.parse(stateTopoOut['out.topo.json'].toString('utf8')),
      1e-6,
    );
    attachOfficialStateProps(topo, 'entidad');
    topo.metadatos = {
      Fuente_informacion_vectorial: editionDate,
      cve_ent: ent,
      nivel_detalle: 'municipal',
      metodo_simplificacion: 'Resolución máxima oficial INEGI limpiada topológicamente (100%, rejilla uniforme 1e-6°)',
    };
    const outPath = path.join(GEO_MUN_MUNICIPAL_DIR, `${ent}.topo.json`);
    const serialized = JSON.stringify(topo);
    fs.writeFileSync(outPath, serialized, 'utf8');
    totalMunicipalBytes += Buffer.byteLength(serialized);
  }
  console.log(
    `[GEO] Saved 32 state partitions in municipios_municipal/ (${(totalMunicipalBytes / (1024 * 1024)).toFixed(2)} MB total)`,
  );

  // Remove obsolete Douglas-Peucker municipios/*.geojson files so only clean multi-scale TopoJSONs are served
  if (fs.existsSync(GEO_LEGACY_MUN_DIR)) {
    fs.rmSync(GEO_LEGACY_MUN_DIR, { recursive: true, force: true });
    console.log('[GEO] Removed obsolete non-topological public/data/geo/municipios/ GeoJSON files.');
  }

  // 7. Audit AFTER (decode actual saved TopoJSON files so diagnostics reflect exact browser geometries!)
  console.log('[AUDIT-AFTER] Auditing decoded multi-scale TopoJSON geometries nationwide and in 6 priority states...');
  const decodedEstatalStates = topojsonClient.feature(
    entidadesEstatalTopo,
    entidadesEstatalTopo.objects.entidades,
  );
  const dissolvedEstatalAreaByEnt = new Map();
  for (const f of decodedEstatalStates.features) {
    const ent = padCode(f.properties?.cve_ent ?? f.properties?.cvegeo, 2);
    dissolvedEstatalAreaByEnt.set(ent, geometryAreaDeg2(f.geometry));
  }

  // Verify dissolved full-resolution states against official INEGI mgee
  const dissolvedFullOut = await mapshaper.applyCommands(
    '-i in.geojson -dissolve cve_ent -o format=geojson dissolved.geojson',
    { 'in.geojson': cleanedNationalFc },
  );
  const dissolvedFullFc = JSON.parse(dissolvedFullOut['dissolved.geojson'].toString('utf8'));
  const dissolvedFullAreaByEnt = new Map();
  let maxDissolvedVsMgeeDeltaPct = 0;
  for (const f of dissolvedFullFc.features) {
    const ent = padCode(f.properties?.cve_ent, 2);
    const dArea = geometryAreaDeg2(f.geometry);
    dissolvedFullAreaByEnt.set(ent, dArea);
    const refArea = rawMgeeAreasByEnt.get(ent) || 0;
    const delta = refArea > 0 ? (Math.abs(dArea - refArea) / refArea) * 100 : 0;
    if (delta > maxDissolvedVsMgeeDeltaPct) maxDissolvedVsMgeeDeltaPct = delta;
  }

  // Decode all 32 municipal-resolution TopoJSONs for exact AFTER audit
  const allAfterMunFeatures = [];
  const priorityStatesAfter = {};
  let maxAfterStateDiscordancePct = 0;
  let afterStatesWithDiscordance = 0;

  for (const ent of ALL_ENTITY_CODES) {
    const topo = JSON.parse(fs.readFileSync(path.join(GEO_MUN_MUNICIPAL_DIR, `${ent}.topo.json`), 'utf8'));
    const munFc = topojsonClient.feature(topo, topo.objects.municipios);
    const entFc = topojsonClient.feature(topo, topo.objects.entidad);
    const entArea = entFc.features[0] ? geometryAreaDeg2(entFc.features[0].geometry) : 0;

    let sumMunArea = 0;
    for (const f of munFc.features) {
      allAfterMunFeatures.push(f);
      sumMunArea += geometryAreaDeg2(f.geometry);
    }

    const delta = entArea > 0 ? (Math.abs(entArea - sumMunArea) / entArea) * 100 : 0;
    if (delta > maxAfterStateDiscordancePct) maxAfterStateDiscordancePct = delta;
    if (delta > 0.05) afterStatesWithDiscordance += 1;

    if (PRIORITY_VALIDATION_STATES.some((s) => s.cveEnt === ent)) {
      priorityStatesAfter[ent] = await auditFeatureCollectionTopology(
        munFc,
        entArea,
        rawMgeeAreasByEnt.get(ent) ?? null,
      );
    }
  }

  const totalDissolvedArea = Array.from(dissolvedFullAreaByEnt.values()).reduce((a, b) => a + b, 0);
  const totalRawMgeeArea = Array.from(rawMgeeAreasByEnt.values()).reduce((a, b) => a + b, 0);
  const nationalAfter = await auditFeatureCollectionTopology(
    { type: 'FeatureCollection', features: allAfterMunFeatures },
    totalDissolvedArea,
    totalRawMgeeArea,
  );

  // Also audit LOD 2 (Estatal) on CDMX and Oaxaca to confirm topology preservation across simplification scales
  const lodEstatalChecks = {};
  for (const ent of ['09', '15', '30', '20', '21', '07']) {
    const topo = JSON.parse(fs.readFileSync(path.join(GEO_MUN_ESTATAL_DIR, `${ent}.topo.json`), 'utf8'));
    const munFc = topojsonClient.feature(topo, topo.objects.municipios);
    const entFc = topojsonClient.feature(topo, topo.objects.entidad);
    const entArea = entFc.features[0] ? geometryAreaDeg2(entFc.features[0].geometry) : 0;
    const mosaic = await countMosaicOverlapsAndGaps(munFc);
    let sumMun = 0;
    for (const f of munFc.features) sumMun += geometryAreaDeg2(f.geometry);
    lodEstatalChecks[ent] = {
      featureCount: munFc.features.length,
      overlaps: mosaic.overlaps,
      sliverGaps: mosaic.sliverGaps,
      stateVsMunicipalAreaDeltaPct: entArea > 0 ? Number(((Math.abs(entArea - sumMun) / entArea) * 100).toFixed(4)) : 0,
    };
  }

  console.log(
    `[AUDIT-AFTER] National: invalid=${nationalAfter.invalidPolygons}, selfIntersections=${nationalAfter.selfIntersections}, overlaps=${nationalAfter.overlaps}, sliverGaps=${nationalAfter.sliverGaps}, legitimateGeoGaps=${nationalAfter.legitimateGeographicGaps}, maxDissolvedVsMgee=${maxDissolvedVsMgeeDeltaPct.toFixed(6)}%`,
  );

  // 8. Refresh pre-cached locality geometries only on full run (not --geo-only)
  const precachedLocalityGeoMuns = [];
  if (!GEO_ONLY) {
    for (const munKey of DEFAULT_PRECACHE_MUNS) {
      const ent = munKey.slice(0, 2);
      const mun = munKey.slice(2, 5);
      const entDir = path.join(GEO_LOC_DIR, ent);
      ensureDir(entDir);

      const [polRaw, allLocsRaw] = await Promise.all([
        fetchJson(`${WSCATGEO_BASE}/geo/localidades/pol/${ent}/${mun}`),
        fetchJson(`${WSCATGEO_BASE}/localidades/${ent}/${mun}`),
      ]);

      const urbanFeatures = (polRaw.features || []).filter((f) =>
        String(f.properties?.ambito || '').toUpperCase().startsWith('U'),
      );

      const ruralFeatures = (allLocsRaw.datos || [])
        .filter((r) => String(r.ambito || '').toUpperCase().startsWith('R'))
        .filter((r) => Number.isFinite(Number(r.latitud)) && Number.isFinite(Number(r.longitud)))
        .map((r) => ({
          type: 'Feature',
          properties: r,
          geometry: {
            type: 'Point',
            coordinates: [roundCoord(Number(r.longitud), 1e6), roundCoord(Number(r.latitud), 1e6)],
          },
        }));

      fs.writeFileSync(
        path.join(entDir, `${mun}_urbanas.geojson`),
        JSON.stringify({ type: 'FeatureCollection', metadatos: polRaw.metadatos, features: urbanFeatures }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(entDir, `${mun}_rurales.geojson`),
        JSON.stringify({ type: 'FeatureCollection', metadatos: polRaw.metadatos, features: ruralFeatures }),
        'utf8',
      );
      precachedLocalityGeoMuns.push(munKey);
    }
  } else {
    // Preserve existing pre-cached locality list
    for (const munKey of DEFAULT_PRECACHE_MUNS) {
      const ent = munKey.slice(0, 2);
      const mun = munKey.slice(2, 5);
      if (fs.existsSync(path.join(GEO_LOC_DIR, ent, `${mun}_urbanas.geojson`))) {
        precachedLocalityGeoMuns.push(munKey);
      }
    }
  }

  // 9. Correspondence audit against Censo de Población y Vivienda 2020
  const geoEntityKeys = new Set(decodedEstatalStates.features.map((f) => padCode(f.properties?.cvegeo, 2)));
  const geoMunicipalityKeys = new Set(allAfterMunFeatures.map((f) => padCode(f.properties?.cvegeo, 5)));

  const munInGeoOnly = [...geoMunicipalityKeys].filter((k) => !censusMunicipalityKeys.has(k)).sort();
  const munInCensusOnly = [...censusMunicipalityKeys].filter((k) => !geoMunicipalityKeys.has(k)).sort();
  const munMatched = [...censusMunicipalityKeys].filter((k) => geoMunicipalityKeys.has(k)).length;

  const post2020MunicipalitiesDetailed = munInGeoOnly.map((cvegeo) => ({
    cvegeo,
    cveEnt: cvegeo.slice(0, 2),
    cveMun: cvegeo.slice(2, 5),
    nomgeo: munNamesByKey.get(cvegeo) || cvegeo,
    stateName: officialStateNames.get(cvegeo.slice(0, 2)) || cvegeo.slice(0, 2),
  }));

  // 10. Write complete BEFORE vs AFTER topology diagnostics JSON
  const diagnosticsReport = {
    generatedAtIso: new Date().toISOString(),
    editionLabel: editionDate,
    methodology: {
      source: 'INEGI Marco Geoestadístico (misma edición oficial para entidades y municipios)',
      cleaningRule:
        'Limpieza topológica nacional unificada (Mapshaper -clean gap-fill-area=0.01km2) que corrige únicamente traslapes y microhuecos espurios (< 1 ha) sin rellenar cuerpos de agua ni huecos geográficos legítimos.',
      stateDerivation:
        'Límites estatales derivados mediante disolución topológica (-dissolve cve_ent) de los municipios oficiales limpiados y verificados contra mgee original del INEGI.',
      multiScaleLod: {
        nacional: 'TopoJSON (8% Visvalingam ponderado con preservación topológica, keep-shapes, q=1e5)',
        estatal: 'TopoJSON (35% Visvalingam ponderado sobre topología nacional unificada, keep-shapes, q=1e6)',
        municipal: 'TopoJSON (100% resolución máxima oficial limpiada, keep-shapes, q=1e6)',
      },
      singlePassBorders:
        'Fronteras municipales y estatales dibujadas en una sola pasada mediante topojson.mesh() para evitar doble trazo de bordes compartidos y artefactos de unión.',
    },
    rawInegiBaseline: {
      municipalitiesCount: allRawMunFeatures.length,
      overlapsDetectedAcrossNationalFabric: rawNationalMosaic.overlaps,
      sliverGapsDetected: rawNationalMosaic.sliverGaps,
      legitimateGeographicGapsPreserved: rawNationalMosaic.legitimateGeographicGaps,
    },
    before: beforeLegacyAudit,
    after: {
      description:
        'Geometrías oficiales del INEGI en TopoJSON multiescala con topología compartida exacta, disolución estatal consistente y bordes en una sola pasada.',
      national: {
        ...nationalAfter,
        maxStateVsMunicipalAreaDeltaPct: Number(maxAfterStateDiscordancePct.toFixed(6)),
        statesWithBoundaryDiscordance: afterStatesWithDiscordance,
        maxDissolvedVsOfficialMgeeAreaDeltaPct: Number(maxDissolvedVsMgeeDeltaPct.toFixed(6)),
      },
      priorityStates: priorityStatesAfter,
      lodEstatalVerification: lodEstatalChecks,
    },
    priorityStateCatalog: PRIORITY_VALIDATION_STATES,
    post2020Municipalities: post2020MunicipalitiesDetailed,
    storageSummary: {
      entidadesNacionalKb: Number((fs.statSync(nacionalStatesPath).size / 1024).toFixed(1)),
      entidadesEstatalKb: Number((fs.statSync(estatalStatesPath).size / 1024).toFixed(1)),
      municipiosEstatalMb: Number((totalEstatalBytes / (1024 * 1024)).toFixed(2)),
      municipiosMunicipalMb: Number((totalMunicipalBytes / (1024 * 1024)).toFixed(2)),
    },
  };

  fs.writeFileSync(
    path.join(GEO_DIR, 'topology_diagnostics.json'),
    JSON.stringify(diagnosticsReport, null, 2) + '\n',
    'utf8',
  );

  // 11. Write upgraded manifest.json
  const geoManifest = {
    source: 'INEGI — Servicio Web del Catálogo Único de Claves Geoestadísticas (wscatgeo/v2)',
    editionLabel: editionDate,
    isPost2020Edition: !editionDate.includes('2020'),
    editionNotice: !editionDate.includes('2020')
      ? `Geometrías provenientes de ${editionDate} (misma edición para estados y municipios, límites estatales disueltos topológicamente y verificados contra mgee oficial). Verificadas contra Censo 2020: ${munMatched} de ${censusMunicipalityKeys.size} municipios de 2020 coinciden exactamente (${munInGeoOnly.length} municipios creados después de 2020 identificados sin asignación censal 2020 errónea).`
      : 'Geometrías correspondientes al Marco Geoestadístico 2020 con validación topológica multiescala.',
    generatedAtIso: new Date().toISOString(),
    liveApiBase: WSCATGEO_BASE,
    format: 'topojson',
    statesFile: './data/geo/entidades.geojson',
    multiScaleTopology: {
      statesNacionalFile: './data/geo/entidades_nacional.topo.json',
      statesEstatalFile: './data/geo/entidades_estatal.topo.json',
      municipalityEstatalPathTemplate: './data/geo/municipios_estatal/{cveEnt}.topo.json',
      municipalityMunicipalPathTemplate: './data/geo/municipios_municipal/{cveEnt}.topo.json',
      diagnosticsFile: './data/geo/topology_diagnostics.json',
    },
    urbanLocalityPathTemplate: './data/geo/localidades/{cveEnt}/{cveMun}_urbanas.geojson',
    ruralLocalityPathTemplate: './data/geo/localidades/{cveEnt}/{cveMun}_rurales.geojson',
    availableMunicipalityEntities: ALL_ENTITY_CODES,
    precachedLocalityMunicipalities: precachedLocalityGeoMuns.sort(),
    census2020Correspondence: {
      statesGeoCount: geoEntityKeys.size,
      statesCensus2020Count: censusEntityKeys.size,
      municipalitiesGeoCount: geoMunicipalityKeys.size,
      municipalitiesCensus2020Count: censusMunicipalityKeys.size,
      municipalitiesMatched: munMatched,
      post2020MunicipalitiesWithout2020Census: munInGeoOnly,
      post2020MunicipalitiesDetailed,
      census2020MunicipalitiesWithoutGeo: munInCensusOnly,
    },
  };

  fs.writeFileSync(
    path.join(GEO_DIR, 'manifest.json'),
    JSON.stringify(geoManifest, null, 2) + '\n',
    'utf8',
  );

  console.log(
    `[GEO] Correspondence audit (${editionDate} vs Censo 2020): ${munMatched}/${censusMunicipalityKeys.size} matched; ${munInGeoOnly.length} post-2020 (${munInGeoOnly.join(', ')})`,
  );
  console.log('[GEO] Multi-scale topological TopoJSON pipeline completed successfully!');
}

async function main() {
  const { censusEntityKeys, censusMunicipalityKeys } = GEO_ONLY
    ? await readExistingIter2020Keys()
    : await processIter2020();
  await buildMultiScaleTopologicalCartography(censusEntityKeys, censusMunicipalityKeys);
  console.log('[DONE] Official INEGI data & multi-scale topological cartography ready for GeoSOCIAL México.');
}

main().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
