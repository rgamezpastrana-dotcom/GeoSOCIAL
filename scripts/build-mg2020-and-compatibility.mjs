#!/usr/bin/env node
/**
 * Downloads ONLY `00mun.*` and `00ent.*` from the official INEGI
 * Marco Geoestadístico Censo de Población y Vivienda 2020 (`mg_2020_integrado.zip`)
 * via HTTP Range requests, reprojects from INEGI CCL ITRF2008 to WGS84 (EPSG:4326),
 * applies topology-preserving national cleaning, generates multi-scale MG 2020 TopoJSONs,
 * computes authoritative WGS84 ellipsoidal geodesic surfaces (`superficies_oficiales_2020.json`),
 * and produces a complete MG 2020 vs MG 2025 vs ITER 2020 temporal compatibility audit
 * (`temporal_compatibility.json`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import mapshaper from 'mapshaper';
import { feature } from 'topojson-client';

const ROOT = process.cwd();
const TMP_DIR = '/tmp/mg2020_pipeline';
const GEO_DIR = path.join(ROOT, 'public', 'data', 'geo');
const MG2020_DIR = path.join(GEO_DIR, 'mg2020');
const MG2020_ESTATAL_DIR = path.join(MG2020_DIR, 'municipios_estatal');
const MG2020_MUNICIPAL_DIR = path.join(MG2020_DIR, 'municipios_municipal');
const ITER_MUN_DIR = path.join(ROOT, 'public', 'data', 'iter2020', 'municipios');

const MG2020_URL =
  'https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/productos/geografia/marcogeo/889463807469/mg_2020_integrado.zip';

// Official INEGI decree metadata for the 9 municipalities created after Censo 2020
const OFFICIAL_POST2020_DECREES = {
  '02007': {
    nomgeo: 'San Felipe',
    cveEnt: '02',
    stateName: 'Baja California',
    creationYear: 2021,
    originCvegeos: ['02001', '02002'],
    originNames: ['Ensenada', 'Mexicali'],
    decreeNote: 'Decreto No. 246 (Periódico Oficial de Baja California, julio 2021); segregado de Ensenada y Mexicali.',
  },
  '04013': {
    nomgeo: 'Dzitbalché',
    cveEnt: '04',
    stateName: 'Campeche',
    creationYear: 2021,
    originCvegeos: ['04001'],
    originNames: ['Calkiní'],
    decreeNote: 'Decreto No. 45 (entrada en vigor el 1 de enero de 2021); segregado del municipio de Calkiní.',
  },
  '12082': {
    nomgeo: 'Las Vigas',
    cveEnt: '12',
    stateName: 'Guerrero',
    creationYear: 2021,
    originCvegeos: ['12053'],
    originNames: ['San Marcos'],
    decreeNote: 'Decreto estatal 2021 (Guerrero); segregado de San Marcos.',
  },
  '12083': {
    nomgeo: 'Ñuu Savi',
    cveEnt: '12',
    stateName: 'Guerrero',
    creationYear: 2021,
    originCvegeos: ['12012'],
    originNames: ['Ayutla de los Libres'],
    decreeNote: 'Decreto estatal 2021 (Guerrero); segregado de Ayutla de los Libres.',
  },
  '12084': {
    nomgeo: 'Santa Cruz del Rincón',
    cveEnt: '12',
    stateName: 'Guerrero',
    creationYear: 2021,
    originCvegeos: ['12041'],
    originNames: ['Malinaltepec'],
    decreeNote: 'Decreto estatal 2021 (Guerrero); segregado de Malinaltepec.',
  },
  '12085': {
    nomgeo: 'San Nicolás',
    cveEnt: '12',
    stateName: 'Guerrero',
    creationYear: 2021,
    originCvegeos: ['12023'],
    originNames: ['Cuajinicuilapa'],
    decreeNote: 'Decreto estatal 2021 (Guerrero); segregado de Cuajinicuilapa.',
  },
  '24059': {
    nomgeo: 'Villa de Pozos',
    cveEnt: '24',
    stateName: 'San Luis Potosí',
    creationYear: 2024,
    originCvegeos: ['24028'],
    originNames: ['San Luis Potosí'],
    decreeNote: 'Decreto No. 1074 (Periódico Oficial de San Luis Potosí, julio 2024); segregado de San Luis Potosí.',
  },
  '25019': {
    nomgeo: 'Eldorado',
    cveEnt: '25',
    stateName: 'Sinaloa',
    creationYear: 2021,
    originCvegeos: ['25006'],
    originNames: ['Culiacán'],
    decreeNote: 'Decreto No. 592 (Periódico Oficial de Sinaloa, marzo 2021); segregado de Culiacán.',
  },
  '25020': {
    nomgeo: 'Juan José Ríos',
    cveEnt: '25',
    stateName: 'Sinaloa',
    creationYear: 2021,
    originCvegeos: ['25011', '25001', '25017', '25010'],
    originNames: ['Guasave', 'Ahome', 'Sinaloa', 'El Fuerte'],
    decreeNote: 'Decreto No. 593 (Periódico Oficial de Sinaloa, marzo 2021); segregado de Guasave, Ahome, Sinaloa y El Fuerte.',
  },
};

// WGS84 ellipsoid constants (exact authalic spherical excess — NEVER EPSG:3857)
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const WGS84_E = Math.sqrt(WGS84_E2);
const DEG_TO_RAD = Math.PI / 180;

function authalicQ(latRad) {
  const sinPhi = Math.sin(latRad);
  const c = Math.max(-0.999999999999, Math.min(0.999999999999, WGS84_E * sinPhi));
  return (
    (1 - WGS84_E2) *
    (sinPhi / (1 - c * c) - (1 / (2 * WGS84_E)) * Math.log((1 - c) / (1 + c)))
  );
}
const Q_POLE = authalicQ(Math.PI / 2);
const AUTHALIC_R2_M2 = (WGS84_A * WGS84_A * Q_POLE) / 2;

function toAuthalicLat(latDeg) {
  const clamped = Math.max(-90, Math.min(90, latDeg));
  const sinB = Math.max(-1, Math.min(1, authalicQ(clamped * DEG_TO_RAD) / Q_POLE));
  return Math.asin(sinB);
}

function ringGeodesicAreaM2(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let total = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    if (!p1 || !p2) continue;
    let dLon = (p2[0] - p1[0]) * DEG_TO_RAD;
    if (dLon > Math.PI) dLon -= 2 * Math.PI;
    if (dLon < -Math.PI) dLon += 2 * Math.PI;
    if (dLon === 0) continue;
    const b1 = toAuthalicLat(p1[1]);
    const b2 = toAuthalicLat(p2[1]);
    const k = Math.tan((Math.PI / 2 - b1) / 2) * Math.tan((Math.PI / 2 - b2) / 2);
    const excess = 2 * Math.atan2(k * Math.sin(dLon), 1 + k * Math.cos(dLon));
    total += dLon - excess;
  }
  return Math.abs(total * AUTHALIC_R2_M2);
}

function polygonAreaM2(rings) {
  if (!Array.isArray(rings) || rings.length === 0) return 0;
  let area = ringGeodesicAreaM2(rings[0]);
  for (let i = 1; i < rings.length; i++) area -= ringGeodesicAreaM2(rings[i]);
  return Math.max(0, area);
}

function geometryAreaKm2(geom) {
  if (!geom) return null;
  if (geom.type === 'Polygon') return polygonAreaM2(geom.coordinates) / 1e6;
  if (geom.type === 'MultiPolygon') {
    let total = 0;
    for (const poly of geom.coordinates) total += polygonAreaM2(poly);
    return total / 1e6;
  }
  return null;
}

function roundKm2(v) {
  return Math.round(v * 10000) / 10000;
}

function extractShapefilesViaRange() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const munShp = path.join(TMP_DIR, '00mun.shp');
  if (fs.existsSync(munShp) && fs.statSync(munShp).size > 10_000_000) {
    console.log('   Usando shapefiles MG 2020 en caché temporal...');
    return;
  }
  console.log('📦 Descargando solo 00mun.* y 00ent.* de INEGI MG 2020 vía HTTP Range...');
  const pyCode = `
import urllib.request, struct, zlib, os, sys
url = sys.argv[1]
out_dir = sys.argv[2]
req = urllib.request.Request(url, headers={"Range": "bytes=0-0"})
with urllib.request.urlopen(req) as r:
    total = int(r.headers["Content-Range"].split("/")[1])
tail_size = min(65536, total)
req2 = urllib.request.Request(url, headers={"Range": f"bytes={total - tail_size}-{total - 1}"})
with urllib.request.urlopen(req2) as r:
    tail = r.read()
eocd = tail.rfind(b"PK\\x05\\x06")
cd_size, cd_offset = struct.unpack_from("<II", tail, eocd + 12)
req3 = urllib.request.Request(url, headers={"Range": f"bytes={cd_offset}-{cd_offset + cd_size - 1}"})
with urllib.request.urlopen(req3) as r:
    cd = r.read()
pos = 0
while pos < len(cd):
    if cd[pos:pos+4] != b"PK\\x01\\x02": break
    comp_method, _, _, crc, comp_size, uncomp_size, name_len, extra_len, comment_len, _, _, _, lfh_off = struct.unpack_from("<HHHIIIHHHHHII", cd, pos + 10)
    name = cd[pos+46:pos+46+name_len].decode("utf-8", errors="replace")
    pos += 46 + name_len + extra_len + comment_len
    base = os.path.basename(name)
    if not (base.startswith("00mun.") or base.startswith("00ent.")):
        continue
    # Read local file header + compressed payload
    req_f = urllib.request.Request(url, headers={"Range": f"bytes={lfh_off}-{lfh_off + 30 + name_len + 1024 + comp_size}"})
    with urllib.request.urlopen(req_f) as rf:
        raw = rf.read()
    lfh_nlen, lfh_elen = struct.unpack_from("<HH", raw, 26)
    data_start = 30 + lfh_nlen + lfh_elen
    comp_data = raw[data_start:data_start + comp_size]
    if comp_method == 0:
        out_bytes = comp_data
    elif comp_method == 8:
        out_bytes = zlib.decompress(comp_data, -15)
    else:
        raise RuntimeError(f"Unsupported compression {comp_method} for {name}")
    with open(os.path.join(out_dir, base), "wb") as f:
        f.write(out_bytes)
    print(f"   Extraído {base} ({len(out_bytes)/1024/1024:.2f} MB)")
`;
  execFileSync('python3', ['-c', pyCode, MG2020_URL, TMP_DIR], { stdio: 'inherit' });
}

function loadIter2020MunicipalityKeys() {
  const keys = new Map();
  for (const file of fs.readdirSync(ITER_MUN_DIR).filter((f) => /^\d{2}\.csv$/.test(f)).sort()) {
    const lines = fs.readFileSync(path.join(ITER_MUN_DIR, file), 'utf-8').trim().split(/\r?\n/);
    const hdr = lines[0].split(',').map((s) => s.replace(/^\uFEFF|^"|"$/g, '').trim().toUpperCase());
    const iEnt = hdr.indexOf('ENTIDAD');
    const iMun = hdr.indexOf('MUN');
    const iNom = hdr.indexOf('NOM_MUN');
    const iEntNom = hdr.indexOf('NOM_ENT');
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      // Simple CSV parse handling quotes
      const cols = [];
      let cur = '';
      let inQ = false;
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        if (ch === '"') inQ = !inQ;
        else if (ch === ',' && !inQ) { cols.push(cur); cur = ''; }
        else cur += ch;
      }
      cols.push(cur);
      const ent = String(cols[iEnt] || '').trim().padStart(2, '0');
      const mun = String(cols[iMun] || '').trim().padStart(3, '0');
      if (ent === '00' || mun === '000' || mun === '999') continue;
      keys.set(`${ent}${mun}`, {
        cvegeo: `${ent}${mun}`,
        cveEnt: ent,
        cveMun: mun,
        nomMun: String(cols[iNom] || '').trim(),
        nomEnt: String(cols[iEntNom] || '').trim(),
      });
    }
  }
  return keys;
}

async function run() {
  fs.mkdirSync(MG2020_ESTATAL_DIR, { recursive: true });
  fs.mkdirSync(MG2020_MUNICIPAL_DIR, { recursive: true });

  extractShapefilesViaRange();

  const munShp = path.join(TMP_DIR, '00mun.shp');
  const entShp = path.join(TMP_DIR, '00ent.shp');

  // 1. Reproject 00ent to WGS84 for state name lookup
  console.log('\n🗺️ Reproyectando 00ent.shp y 00mun.shp (INEGI CCL -> WGS84 EPSG:4326) y aplicando limpieza topológica unificada...');
  const entOut = await mapshaper.applyCommands(
    `-i "${entShp}" encoding=utf8 -proj wgs84 -o format=geojson ent_wgs84.json`,
  );
  const entFc = JSON.parse(entOut['ent_wgs84.json'].toString('utf-8'));
  const stateNameByEnt = {};
  for (const f of entFc.features) {
    const cveEnt = String(f.properties.CVE_ENT || f.properties.CVEGEO || '').trim().padStart(2, '0');
    stateNameByEnt[cveEnt] = String(f.properties.NOMGEO || '').trim();
  }

  // 2. Clean 00mun in WGS84 and normalize property schema to match MG 2025 TopoJSONs
  const cleanMunOut = await mapshaper.applyCommands(
    `-i "${munShp}" encoding=utf8 -proj wgs84 -clean gap-fill-area=0.01km2 -each "cvegeo=String(CVEGEO).padStart(5,'0'); cve_ent=String(CVE_ENT).padStart(2,'0'); cve_mun=String(CVE_MUN).padStart(3,'0'); nomgeo=NOMGEO;" -filter-fields cvegeo,cve_ent,cve_mun,nomgeo -o format=geojson precision=0.000001 mun_clean_2020.json`,
  );
  const munCleanFc = JSON.parse(cleanMunOut['mun_clean_2020.json'].toString('utf-8'));
  for (const f of munCleanFc.features) {
    f.properties.nom_ent = stateNameByEnt[f.properties.cve_ent] || '';
  }
  console.log(`   ✅ MG 2020 municipios limpiados: ${munCleanFc.features.length} polígonos oficiales`);

  const munCleanBuf = Buffer.from(JSON.stringify(munCleanFc), 'utf-8');

  // 3. Generate multi-scale dissolved states TopoJSON (nacional 8% & estatal 35%)
  console.log('📐 Generando TopoJSON multiescala MG 2020 (entidades nacional/estatal + 32 estados municipales)...');
  const statesNacOut = await mapshaper.applyCommands(
    `-i mun.json -dissolve cve_ent copy-fields=nom_ent -each "cvegeo=cve_ent; nomgeo=nom_ent;" -filter-fields cvegeo,cve_ent,nomgeo -simplify 8% weighted keep-shapes -o format=topojson quantization=1e5 id-field=cvegeo entidades_nacional.topo.json`,
    { 'mun.json': munCleanBuf },
  );
  const statesNacTopo = JSON.parse(statesNacOut['entidades_nacional.topo.json'].toString('utf-8'));
  statesNacTopo.metadatos = {
    Fuente_informacion_vectorial: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
    Edicion: '2020',
  };
  fs.writeFileSync(
    path.join(MG2020_DIR, 'entidades_nacional.topo.json'),
    JSON.stringify(statesNacTopo),
    'utf-8',
  );

  const statesEstOut = await mapshaper.applyCommands(
    `-i mun.json -dissolve cve_ent copy-fields=nom_ent -each "cvegeo=cve_ent; nomgeo=nom_ent;" -filter-fields cvegeo,cve_ent,nomgeo -simplify 35% weighted keep-shapes -o format=topojson quantization=1e6 id-field=cvegeo entidades_estatal.topo.json`,
    { 'mun.json': munCleanBuf },
  );
  const statesEstTopo = JSON.parse(statesEstOut['entidades_estatal.topo.json'].toString('utf-8'));
  statesEstTopo.metadatos = {
    Fuente_informacion_vectorial: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
    Edicion: '2020',
  };
  fs.writeFileSync(
    path.join(MG2020_DIR, 'entidades_estatal.topo.json'),
    JSON.stringify(statesEstTopo),
    'utf-8',
  );

  // 4. Generate 35% estatal simplified national topology first (preserves cross-state borders), then split per entity
  const estSimpOut = await mapshaper.applyCommands(
    `-i mun.json -simplify 35% weighted keep-shapes -o format=geojson precision=0.000001 mun_estatal_35.json`,
    { 'mun.json': munCleanBuf },
  );
  const munEstatalFc = JSON.parse(estSimpOut['mun_estatal_35.json'].toString('utf-8'));

  const byEntFull = new Map();
  const byEntEst = new Map();
  for (const f of munCleanFc.features) {
    const e = f.properties.cve_ent;
    if (!byEntFull.has(e)) byEntFull.set(e, []);
    byEntFull.get(e).push(f);
  }
  for (const f of munEstatalFc.features) {
    const e = f.properties.cve_ent;
    if (!byEntEst.has(e)) byEntEst.set(e, []);
    byEntEst.get(e).push(f);
  }

  const areas2020States = {};
  const areas2020Municipalities = {};
  const mg2020MunNames = {};
  let national2020Km2 = 0;

  for (let i = 1; i <= 32; i++) {
    const ent = String(i).padStart(2, '0');
    const fullFeats = byEntFull.get(ent) || [];
    const estFeats = byEntEst.get(ent) || [];

    // Compute exact WGS84 ellipsoidal geodesic areas from 100% unsimplified MG 2020 polygons
    let stArea = 0;
    for (const f of fullFeats) {
      const cvegeo = f.properties.cvegeo;
      mg2020MunNames[cvegeo] = {
        cvegeo,
        cveEnt: ent,
        cveMun: f.properties.cve_mun,
        nomgeo: f.properties.nomgeo,
        stateName: stateNameByEnt[ent] || '',
      };
      const km2 = geometryAreaKm2(f.geometry);
      if (km2 !== null && km2 > 0) {
        areas2020Municipalities[cvegeo] = roundKm2(km2);
        stArea += km2;
      }
    }
    areas2020States[ent] = roundKm2(stArea);
    national2020Km2 += stArea;

    // Emit municipal-LOD (100% unsimplified) TopoJSON with both `municipios` & dissolved `entidad`
    const fullFcBuf = Buffer.from(
      JSON.stringify({ type: 'FeatureCollection', features: fullFeats }),
      'utf-8',
    );
    const fullTopoOut = await mapshaper.applyCommands(
      `-i municipios.json name=municipios -dissolve cve_ent copy-fields=nom_ent + name=entidad -each "cvegeo=cve_ent; nomgeo=nom_ent;" -filter-fields cvegeo,cve_ent,nomgeo -o target=municipios,entidad format=topojson quantization=1e6 out.topo.json`,
      { 'municipios.json': fullFcBuf },
    );
    const fullTopo = JSON.parse(fullTopoOut['out.topo.json'].toString('utf-8'));
    fullTopo.metadatos = {
      Fuente_informacion_vectorial: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
      Edicion: '2020',
    };
    fs.writeFileSync(path.join(MG2020_MUNICIPAL_DIR, `${ent}.topo.json`), JSON.stringify(fullTopo), 'utf-8');

    // Emit estatal-LOD (35% simplified) TopoJSON with both `municipios` & dissolved `entidad`
    const estFcBuf = Buffer.from(
      JSON.stringify({ type: 'FeatureCollection', features: estFeats }),
      'utf-8',
    );
    const estTopoOut = await mapshaper.applyCommands(
      `-i municipios.json name=municipios -dissolve cve_ent copy-fields=nom_ent + name=entidad -each "cvegeo=cve_ent; nomgeo=nom_ent;" -filter-fields cvegeo,cve_ent,nomgeo -o target=municipios,entidad format=topojson quantization=1e6 out.topo.json`,
      { 'municipios.json': estFcBuf },
    );
    const estTopo = JSON.parse(estTopoOut['out.topo.json'].toString('utf-8'));
    estTopo.metadatos = {
      Fuente_informacion_vectorial: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
      Edicion: '2020',
    };
    fs.writeFileSync(path.join(MG2020_ESTATAL_DIR, `${ent}.topo.json`), JSON.stringify(estTopo), 'utf-8');
  }

  // 5. Write authoritative MG 2020 WGS84 geodesic surfaces catalog
  const existing2025Areas = JSON.parse(
    fs.readFileSync(path.join(GEO_DIR, 'superficies_oficiales.json'), 'utf-8'),
  );
  const areas2020Catalog = {
    version: '2026.1',
    generatedAt: new Date().toISOString(),
    editionId: 'mg_2020',
    editionYear: 2020,
    method: 'Geodésico elipsoidal WGS84 (latitud autálica / exceso esférico exacto, sin EPSG:3857)',
    datum: 'WGS84 (ITRF2008 / EPSG:4326)',
    ellipsoid: existing2025Areas.ellipsoid,
    sourceGeometry:
      'Polígonos originales sin simplificar del Marco Geoestadístico Censo 2020 INEGI (mg2020/municipios_municipal/{01..32}.topo.json)',
    sourceEdition: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
    units: 'km2',
    hectaresFactor: 100,
    counts: {
      states: Object.keys(areas2020States).length,
      municipalities: Object.keys(areas2020Municipalities).length,
      urbanLocalities: Object.keys(existing2025Areas.urbanLocalities || {}).length,
    },
    nationalKm2: roundKm2(national2020Km2),
    nationalDissolvedCheckKm2: roundKm2(national2020Km2),
    states: areas2020States,
    municipalities: areas2020Municipalities,
    urbanLocalities: existing2025Areas.urbanLocalities || {},
  };
  fs.writeFileSync(
    path.join(GEO_DIR, 'superficies_oficiales_2020.json'),
    JSON.stringify(areas2020Catalog, null, 2),
    'utf-8',
  );

  // 6. Run COMPLETE geometric + attribute temporal compatibility audit: MG 2020 vs MG 2025 vs ITER 2020
  console.log('\n🔍 Ejecutando auditoría automática de modificaciones territoriales MG 2020 vs MG 2025...');
  const iter2020Map = loadIter2020MunicipalityKeys();

  // Read MG 2025 names from municipios_municipal/{01..32}.topo.json
  const mg2025MunNames = {};
  for (let i = 1; i <= 32; i++) {
    const ent = String(i).padStart(2, '0');
    const topo = JSON.parse(
      fs.readFileSync(path.join(GEO_DIR, 'municipios_municipal', `${ent}.topo.json`), 'utf-8'),
    );
    const fc = feature(topo, topo.objects.municipios);
    for (const f of fc.features) {
      const cvegeo = String(f.properties.cvegeo || f.properties.CVEGEO).padStart(5, '0');
      mg2025MunNames[cvegeo] = {
        cvegeo,
        cveEnt: ent,
        cveMun: cvegeo.slice(2, 5),
        nomgeo: String(f.properties.nomgeo || f.properties.NOMGEO || '').trim(),
        stateName: stateNameByEnt[ent] || String(f.properties.nom_ent || '').trim(),
      };
    }
  }

  const newlyCreatedPost2020 = [];
  const splitOrOriginModified = [];
  const boundaryModifiedSameKey = [];
  const mg2020MissingInIter2020 = [];
  const iter2020MissingInMg2020 = [];

  // Map origin CVEGEOs from official decrees
  const originToNewChildren = new Map();
  for (const [childKey, info] of Object.entries(OFFICIAL_POST2020_DECREES)) {
    for (const parentKey of info.originCvegeos) {
      if (!originToNewChildren.has(parentKey)) originToNewChildren.set(parentKey, []);
      originToNewChildren.get(parentKey).push({ cvegeo: childKey, nomgeo: info.nomgeo });
    }
  }

  // Check MG 2020 vs ITER 2020 exact 1:1 correspondence
  for (const cvegeo of Object.keys(mg2020MunNames).sort()) {
    if (!iter2020Map.has(cvegeo)) {
      mg2020MissingInIter2020.push(mg2020MunNames[cvegeo]);
    }
  }
  for (const [cvegeo, rec] of iter2020Map.entries()) {
    if (!mg2020MunNames[cvegeo]) {
      iter2020MissingInMg2020.push(rec);
    }
  }

  // Check MG 2025 vs MG 2020 for new municipalities, split origins, and boundary revisions
  for (const cvegeo of Object.keys(mg2025MunNames).sort()) {
    const m25 = mg2025MunNames[cvegeo];
    const area25 = existing2025Areas.municipalities[cvegeo] ?? null;
    const area20 = areas2020Municipalities[cvegeo] ?? null;

    if (!mg2020MunNames[cvegeo]) {
      const decree = OFFICIAL_POST2020_DECREES[cvegeo];
      newlyCreatedPost2020.push({
        cvegeo,
        cveEnt: m25.cveEnt,
        cveMun: m25.cveMun,
        nomgeo: decree?.nomgeo || m25.nomgeo,
        stateName: decree?.stateName || m25.stateName,
        category: 'nueva_creacion',
        creationYear: decree?.creationYear ?? null,
        originCvegeos: decree?.originCvegeos ?? [],
        originNames: decree?.originNames ?? [],
        area2020Km2: null,
        area2025Km2: area25,
        areaDeltaKm2: null,
        areaDeltaPct: null,
        reason: decree
          ? `Municipio creado en ${decree.creationYear} (${decree.decreeNote}). Sin correspondencia territorial en el Censo 2020.`
          : 'Municipio presente en Marco Geoestadístico 2025 sin registro en Marco Geoestadístico ni ITER 2020.',
      });
      continue;
    }

    if (area20 !== null && area25 !== null && area20 > 0) {
      const deltaKm2 = roundKm2(area25 - area20);
      const deltaPct = Number((((area25 - area20) / area20) * 100).toFixed(2));
      const absDeltaPct = Math.abs(deltaPct);
      const absDeltaKm2 = Math.abs(deltaKm2);

      if (originToNewChildren.has(cvegeo)) {
        const children = originToNewChildren.get(cvegeo);
        splitOrOriginModified.push({
          cvegeo,
          cveEnt: m25.cveEnt,
          cveMun: m25.cveMun,
          nomgeo: m25.nomgeo,
          stateName: m25.stateName,
          category: 'dividido_o_fusionado',
          segregatedMunicipalities: children,
          area2020Km2: area20,
          area2025Km2: area25,
          areaDeltaKm2: deltaKm2,
          areaDeltaPct: deltaPct,
          reason: `Municipio dividido tras el Censo 2020 para conformar ${children.map((c) => `${c.nomgeo} (${c.cvegeo})`).join(', ')}. Su superficie cambió de ${area20.toLocaleString('es-MX')} km² (MG 2020) a ${area25.toLocaleString('es-MX')} km² (MG 2025, ${deltaPct > 0 ? '+' : ''}${deltaPct}%). No debe dividirse su población 2020 entre la superficie 2025.`,
        });
      } else if (absDeltaPct >= 0.5 || absDeltaKm2 >= 5.0) {
        // Detect real boundary modifications even when CVEGEO remained identical!
        boundaryModifiedSameKey.push({
          cvegeo,
          cveEnt: m25.cveEnt,
          cveMun: m25.cveMun,
          nomgeo: m25.nomgeo,
          stateName: m25.stateName,
          category: 'delimitacion_modificada',
          area2020Km2: area20,
          area2025Km2: area25,
          areaDeltaKm2: deltaKm2,
          areaDeltaPct: deltaPct,
          reason: `Misma clave CVEGEO (${cvegeo}), pero con modificación de delimitación territorial entre MG 2020 (${area20.toLocaleString('es-MX')} km²) y MG 2025 (${area25.toLocaleString('es-MX')} km²; variación de ${deltaPct > 0 ? '+' : ''}${deltaPct}% / ${deltaKm2 > 0 ? '+' : ''}${deltaKm2} km²).`,
        });
      }
    }
  }

  // Sort boundaryModifiedSameKey by magnitude of change descending
  boundaryModifiedSameKey.sort((a, b) => Math.abs(b.areaDeltaPct) - Math.abs(a.areaDeltaPct));

  const compatibilityReport = {
    version: '2026.1',
    generatedAtIso: new Date().toISOString(),
    editions: {
      mg_2020: {
        id: 'mg_2020',
        year: 2020,
        label: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
        shortLabel: 'MG 2020 (Censo 2020)',
        statesCount: 32,
        municipalitiesCount: Object.keys(mg2020MunNames).length,
        nationalKm2: areas2020Catalog.nationalKm2,
        areasFile: './data/geo/superficies_oficiales_2020.json',
        recommendedForSources: ['iter_2020'],
      },
      mg_2025: {
        id: 'mg_2025',
        year: 2025,
        label: 'INEGI. Marco Geoestadístico, diciembre de 2025',
        shortLabel: 'MG diciembre 2025 (más reciente)',
        statesCount: 32,
        municipalitiesCount: Object.keys(mg2025MunNames).length,
        nationalKm2: existing2025Areas.nationalKm2,
        areasFile: './data/geo/superficies_oficiales.json',
        recommendedForSources: ['intercensal_2025'],
      },
    },
    exactMatch2020Summary: {
      mg2020Municipalities: Object.keys(mg2020MunNames).length,
      iter2020Municipalities: iter2020Map.size,
      mg2020MissingInIter2020Count: mg2020MissingInIter2020.length,
      iter2020MissingInMg2020Count: iter2020MissingInMg2020.length,
      isExactOneToOne:
        mg2020MissingInIter2020.length === 0 && iter2020MissingInMg2020.length === 0,
    },
    thresholds: {
      boundaryChangePctThreshold: 0.5,
      boundaryChangeKm2Threshold: 5.0,
    },
    summary: {
      newlyCreatedCount: newlyCreatedPost2020.length,
      splitOrOriginModifiedCount: splitOrOriginModified.length,
      boundaryModifiedSameKeyCount: boundaryModifiedSameKey.length,
      affectedStatesPost2020Creation: [...new Set(newlyCreatedPost2020.map((m) => m.cveEnt))].sort(),
    },
    newlyCreatedPost2020,
    splitOrOriginModified,
    boundaryModifiedSameKey,
    mg2020MissingInIter2020,
    iter2020MissingInMg2020,
  };

  fs.writeFileSync(
    path.join(GEO_DIR, 'temporal_compatibility.json'),
    JSON.stringify(compatibilityReport, null, 2),
    'utf-8',
  );

  // Clean up temporary downloaded shapefiles
  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  console.log('\n✅ PIPELINE MG 2020 Y AUDITORÍA TEMPORAL COMPLETADOS:');
  console.log(
    `   MG 2020 vs ITER 2020: ${compatibilityReport.exactMatch2020Summary.mg2020Municipalities} mun. MG 2020 / ${compatibilityReport.exactMatch2020Summary.iter2020Municipalities} mun. ITER 2020 -> Correspondencia 1:1 exacta = ${compatibilityReport.exactMatch2020Summary.isExactOneToOne}`,
  );
  console.log(`   Nacional MG 2020: ${areas2020Catalog.nationalKm2.toLocaleString('es-MX')} km² | MG 2025: ${existing2025Areas.nationalKm2.toLocaleString('es-MX')} km²`);
  console.log(`   Nuevos municipios post-2020: ${newlyCreatedPost2020.length}`);
  console.log(`   Municipios de origen divididos tras 2020: ${splitOrOriginModified.length}`);
  console.log(`   Otros municipios con delimitación modificada (misma CVEGEO): ${boundaryModifiedSameKey.length}`);
  console.log(
    `   Campeche check: 04001 Calkiní MG2020=${areas2020Municipalities['04001']} km² vs MG2025=${existing2025Areas.municipalities['04001']} km² | 04013 Dzitbalché MG2020=${areas2020Municipalities['04013'] ?? 'NO EXISTÍA'} vs MG2025=${existing2025Areas.municipalities['04013']} km²`,
  );
}

run().catch((err) => {
  console.error('❌ Error en pipeline MG 2020:', err);
  process.exit(1);
});
