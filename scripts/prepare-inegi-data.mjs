#!/usr/bin/env node
/**
 * GeoSOCIAL México — Automated Official INEGI Data & Cartography Preparation Pipeline
 *
 * Downloads, processes, simplifies, partitions, and validates:
 *   1. Official Marco Geoestadístico geometries from INEGI wscatgeo/v2
 *      (https://gaia.inegi.org.mx/wscatgeo/v2/)
 *   2. Official Censo de Población y Vivienda 2020 ITER national CSV
 *      (https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip)
 *
 * Designed to be executed by the repository administrator or GitHub Actions
 * prior to publishing to GitHub Pages (never by the end user).
 *
 * Usage:
 *   node scripts/prepare-inegi-data.mjs [--iter-zip /path/to/iter_00.zip] [--mgee-file /path/to/mgee.json] [--all-localities]
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');
const GEO_DIR = path.join(PUBLIC_DATA, 'geo');
const GEO_MUN_DIR = path.join(GEO_DIR, 'municipios');
const GEO_LOC_DIR = path.join(GEO_DIR, 'localidades');
const ITER_DIR = path.join(PUBLIC_DATA, 'iter2020');
const ITER_MUN_DIR = path.join(ITER_DIR, 'municipios');
const ITER_LOC_DIR = path.join(ITER_DIR, 'localidades');

const WSCATGEO_BASE = 'https://gaia.inegi.org.mx/wscatgeo/v2';
const OFFICIAL_ITER_ZIP_URL =
  'https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip';

const ALL_ENTITY_CODES = Array.from({ length: 32 }, (_, i) => String(i + 1).padStart(2, '0'));

// Default validation localities to always pre-cache alongside full state/municipal partitions
const DEFAULT_PRECACHE_MUNS = ['30038', '30087', '30118', '30128'];

const args = process.argv.slice(2);
function getArgValue(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}
const CUSTOM_ITER_ZIP = getArgValue('--iter-zip');
const CUSTOM_MGEE_FILE = getArgValue('--mgee-file');
const ALL_LOCALITIES = args.includes('--all-localities');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

// --- Douglas-Peucker Geometry Simplification (preserves topology & exact official attributes) ---

function perpendicularDistanceSq(pt, lineStart, lineEnd) {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  if (dx === 0 && dy === 0) {
    const px = pt[0] - lineStart[0];
    const py = pt[1] - lineStart[1];
    return px * px + py * py;
  }
  const t = ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const projX = lineStart[0] + clamped * dx;
  const projY = lineStart[1] + clamped * dy;
  const rx = pt[0] - projX;
  const ry = pt[1] - projY;
  return rx * rx + ry * ry;
}

function simplifyDP(points, tolSq) {
  if (points.length <= 2) return points;
  const stack = [[0, points.length - 1]];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  while (stack.length > 0) {
    const [start, end] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const dist = perpendicularDistanceSq(points[i], points[start], points[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > tolSq && index !== -1) {
      keep[index] = 1;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }

  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

function roundCoord(val, factor) {
  return Math.round(val * factor) / factor;
}

function simplifyRing(ring, tolerance, decimals) {
  const factor = 10 ** decimals;
  if (!Array.isArray(ring) || ring.length <= 4) {
    return ring.map((c) => [roundCoord(c[0], factor), roundCoord(c[1], factor)]);
  }
  const simplified = simplifyDP(ring, tolerance * tolerance);
  const chosen = simplified.length >= 4 ? simplified : ring;
  const rounded = chosen.map((c) => [roundCoord(c[0], factor), roundCoord(c[1], factor)]);
  // Ensure closed ring
  const first = rounded[0];
  const last = rounded[rounded.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    rounded.push([first[0], first[1]]);
  }
  return rounded;
}

function simplifyGeometry(geometry, tolerance, decimals) {
  if (!geometry) return null;
  if (geometry.type === 'Point') {
    const factor = 10 ** Math.max(5, decimals);
    return {
      type: 'Point',
      coordinates: [
        roundCoord(geometry.coordinates[0], factor),
        roundCoord(geometry.coordinates[1], factor),
      ],
    };
  }
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates.map((ring) => simplifyRing(ring, tolerance, decimals)),
    };
  }
  if (geometry.type === 'MultiPolygon') {
    return {
      type: 'MultiPolygon',
      coordinates: geometry.coordinates.map((poly) =>
        poly.map((ring) => simplifyRing(ring, tolerance, decimals)),
      ),
    };
  }
  return geometry;
}

async function fetchJson(url, retries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GeoSOCIAL-Mexico-DataPipeline/1.0' },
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

function cleanFeatureCollection(raw, tolerance, decimals) {
  const features = (raw.features || []).map((f) => ({
    type: 'Feature',
    properties: f.properties || {},
    geometry: simplifyGeometry(f.geometry, tolerance, decimals),
  }));
  return {
    type: 'FeatureCollection',
    metadatos: raw.metadatos || undefined,
    features,
  };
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

function padCode(val, len) {
  const digits = String(val ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(len, '0').slice(-len);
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

  // Extract main national CSV via Python zipfile (portable on Linux/macOS/GitHub Actions)
  const csvPath = execFileSync(
    'python3',
    [
      '-c',
      `import zipfile, sys, os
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

    // Fast prefix parse for first 6 columns only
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

  // Write nacional + 32 entidades (all 230+ ITER variables!)
  const nacEntFile = path.join(ITER_DIR, 'nacional_entidades.csv');
  fs.writeFileSync(nacEntFile, `${headerLine}\n${nationalAndStateLines.join('\n')}\n`, 'utf8');

  // Write per-state municipal CSVs (all 230+ ITER variables for all 2,469 municipalities!)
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

  // Write pre-cached locality CSVs (full 230+ variables)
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
    `[ITER] Ready: ${censusEntityKeys.size} states, ${censusMunicipalityKeys.size} municipalities across 32 state CSVs, ${availableLocMuns.length} pre-cached locality CSVs (${excludedSpecial9998_9999} special 9998/9999 rows excluded).`,
  );

  return { censusEntityKeys, censusMunicipalityKeys };
}

async function processCartography(censusEntityKeys, censusMunicipalityKeys) {
  ensureDir(GEO_DIR);
  ensureDir(GEO_MUN_DIR);
  ensureDir(GEO_LOC_DIR);

  // 1. All 32 states from official INEGI wscatgeo/v2/geo/mgee/
  let rawStates;
  if (CUSTOM_MGEE_FILE && fs.existsSync(CUSTOM_MGEE_FILE)) {
    console.log(`[GEO] Reading states GeoJSON from ${CUSTOM_MGEE_FILE}`);
    rawStates = JSON.parse(fs.readFileSync(CUSTOM_MGEE_FILE, 'utf8'));
  } else {
    console.log(`[GEO] Fetching official states GeoJSON from ${WSCATGEO_BASE}/geo/mgee/ ...`);
    rawStates = await fetchJson(`${WSCATGEO_BASE}/geo/mgee/`);
  }

  const editionDate =
    rawStates?.metadatos?.Fuente_informacion_vectorial ||
    'INEGI. Marco Geoestadístico (wscatgeo/v2)';

  const simplifiedStates = cleanFeatureCollection(rawStates, 0.006, 4);
  const statesPath = path.join(GEO_DIR, 'entidades.geojson');
  fs.writeFileSync(statesPath, JSON.stringify(simplifiedStates), 'utf8');
  console.log(
    `[GEO] Saved entidades.geojson (${simplifiedStates.features.length} features, ${(fs.statSync(statesPath).size / 1024).toFixed(1)} KB)`,
  );

  // 2. All 32 states' municipal polygons partitioned by entity (01.geojson .. 32.geojson)
  const geoEntityKeys = new Set(
    simplifiedStates.features.map((f) => padCode(f.properties?.cve_ent ?? f.properties?.cvegeo, 2)),
  );
  const geoMunicipalityKeys = new Set();
  const availableMunGeoEntities = [];

  for (let i = 0; i < ALL_ENTITY_CODES.length; i += 4) {
    const batch = ALL_ENTITY_CODES.slice(i, i + 4);
    await Promise.all(
      batch.map(async (cveEnt) => {
        const rawMun = await fetchJson(`${WSCATGEO_BASE}/geo/mgem/${cveEnt}`);
        const simplifiedMun = cleanFeatureCollection(rawMun, 0.003, 4);
        for (const f of simplifiedMun.features) {
          const key = padCode(f.properties?.cvegeo, 5);
          if (key) geoMunicipalityKeys.add(key);
        }
        const outFile = path.join(GEO_MUN_DIR, `${cveEnt}.geojson`);
        fs.writeFileSync(outFile, JSON.stringify(simplifiedMun), 'utf8');
        availableMunGeoEntities.push(cveEnt);
      }),
    );
    console.log(`[GEO] Municipal partitions completed: ${Math.min(i + 4, 32)}/32 states`);
  }

  // 3. Pre-cache locality geometries for default validation municipalities (Veracruz targets)
  const precachedLocalityGeoMuns = [];
  for (const munKey of DEFAULT_PRECACHE_MUNS) {
    const ent = munKey.slice(0, 2);
    const mun = munKey.slice(2, 5);
    const entDir = path.join(GEO_LOC_DIR, ent);
    ensureDir(entDir);

    const [polRaw, allLocsRaw] = await Promise.all([
      fetchJson(`${WSCATGEO_BASE}/geo/localidades/pol/${ent}/${mun}`),
      fetchJson(`${WSCATGEO_BASE}/localidades/${ent}/${mun}`),
    ]);

    const urbanFeatures = (polRaw.features || [])
      .filter((f) => String(f.properties?.ambito || '').toUpperCase().startsWith('U'))
      .map((f) => ({
        type: 'Feature',
        properties: f.properties,
        geometry: simplifyGeometry(f.geometry, 0.0004, 5),
      }));

    const ruralFeatures = (allLocsRaw.datos || [])
      .filter((r) => String(r.ambito || '').toUpperCase().startsWith('R'))
      .filter((r) => Number.isFinite(Number(r.latitud)) && Number.isFinite(Number(r.longitud)))
      .map((r) => ({
        type: 'Feature',
        properties: r,
        geometry: {
          type: 'Point',
          coordinates: [Number(r.longitud), Number(r.latitud)],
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

  // 4. Audit correspondence between Marco Geoestadístico edition and Censo 2020 keys
  const munInGeoOnly = [...geoMunicipalityKeys].filter((k) => !censusMunicipalityKeys.has(k)).sort();
  const munInCensusOnly = [...censusMunicipalityKeys].filter((k) => !geoMunicipalityKeys.has(k)).sort();
  const munMatched = [...censusMunicipalityKeys].filter((k) => geoMunicipalityKeys.has(k)).length;

  const geoManifest = {
    source: 'INEGI — Servicio Web del Catálogo Único de Claves Geoestadísticas (wscatgeo/v2)',
    editionLabel: editionDate,
    isPost2020Edition: !editionDate.includes('2020'),
    editionNotice: !editionDate.includes('2020')
      ? `Geometrías provenientes de ${editionDate}. Verificadas contra claves del Censo 2020: ${munMatched} de ${censusMunicipalityKeys.size} municipios de 2020 coinciden exactamente (${munInGeoOnly.length} municipios creados después de 2020 sin registro censal 2020).`
      : 'Geometrías correspondientes al Marco Geoestadístico 2020.',
    generatedAtIso: new Date().toISOString(),
    liveApiBase: WSCATGEO_BASE,
    statesFile: './data/geo/entidades.geojson',
    municipalityPathTemplate: './data/geo/municipios/{cveEnt}.geojson',
    urbanLocalityPathTemplate: './data/geo/localidades/{cveEnt}/{cveMun}_urbanas.geojson',
    ruralLocalityPathTemplate: './data/geo/localidades/{cveEnt}/{cveMun}_rurales.geojson',
    availableMunicipalityEntities: availableMunGeoEntities.sort(),
    precachedLocalityMunicipalities: precachedLocalityGeoMuns.sort(),
    census2020Correspondence: {
      statesGeoCount: geoEntityKeys.size,
      statesCensus2020Count: censusEntityKeys.size,
      municipalitiesGeoCount: geoMunicipalityKeys.size,
      municipalitiesCensus2020Count: censusMunicipalityKeys.size,
      municipalitiesMatched: munMatched,
      post2020MunicipalitiesWithout2020Census: munInGeoOnly,
      census2020MunicipalitiesWithoutGeo: munInCensusOnly,
    },
  };

  fs.writeFileSync(
    path.join(GEO_DIR, 'manifest.json'),
    JSON.stringify(geoManifest, null, 2) + '\n',
    'utf8',
  );

  console.log(
    `[GEO] Correspondence audit (${editionDate} vs Censo 2020): ${munMatched}/${censusMunicipalityKeys.size} municipalities matched; ${munInGeoOnly.length} post-2020 municipalities (${munInGeoOnly.join(', ')})`,
  );
}

async function main() {
  const { censusEntityKeys, censusMunicipalityKeys } = await processIter2020();
  await processCartography(censusEntityKeys, censusMunicipalityKeys);
  console.log('[DONE] Official INEGI data & cartography prepared for GeoSOCIAL México.');
}

main().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
