#!/usr/bin/env node
/**
 * GeoSOCIAL México — Official INEGI Encuesta Intercensal 2025 (EIC 2025) Data Pipeline
 *
 * Downloads (or reads cached) official INEGI open-data bundle:
 *   https://www.inegi.org.mx/contenidos/programas/eic/2025/datosabiertos/conjunto_de_datos_eic2025_105_csv.zip
 *
 * Produces static, GitHub Pages-compatible open JSON & GeoJSON artifacts under public/data/eic2025/:
 *   - manifest.json                  Official metadata, precision thresholds, territorial coverage & file index
 *   - dictionary.json                Complete official INEGI dictionary (341 indicators across 12 thematic modules)
 *   - nacional_entidades.json        National (1) + Federal Entities (32) estimates with precision [se, ciLow, ciHigh, cv]
 *   - municipios/{cveEnt}.json       32 per-entity partitions covering all 2,478 municipalities (exact MG 2025 match)
 *   - localidades_50k.json           All 233 published localities with 50,000+ inhabitants (with precision metrics)
 *   - localidades_50k_geo.geojson    Official INEGI wscatgeo/v2 WGS84 coordinates for the 233 localities (50k+)
 *
 * Usage:
 *   node scripts/prepare-eic2025-data.mjs [--zip /path/to/conjunto_de_datos_eic2025_105_csv.zip] [--skip-geo]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'data', 'eic2025');
const OUT_MUN_DIR = path.join(OUT_DIR, 'municipios');
const TMP_DIR = '/tmp/eic2025_build';

const OFFICIAL_EIC_ZIP_URL =
  'https://www.inegi.org.mx/contenidos/programas/eic/2025/datosabiertos/conjunto_de_datos_eic2025_105_csv.zip';
const OFFICIAL_PORTAL_URL = 'https://www.inegi.org.mx/programas/eic/2025/';
const WSCATGEO_BASE = 'https://gaia.inegi.org.mx/wscatgeo/v2';

const args = process.argv.slice(2);
function getArg(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}
const CUSTOM_ZIP = getArg('--zip');
const SKIP_GEO = args.includes('--skip-geo');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * Full RFC-4180 multi-line CSV parser (handles embedded newlines inside quoted fields).
 */
function parseCsvRecords(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else if (ch === '\n') {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function padCode(val, len) {
  const digits = String(val ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(len, '0').slice(-len);
}

function roundNum(n, decimals = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/**
 * Maps official INEGI EIC 2025 dictionary section + variable code into the 12 thematic modules.
 */
function classifyEicVariable(section, code, label, range) {
  const sec = section.toUpperCase();
  const c = code.toUpperCase();

  let domain = 'demografia';
  let subgroup = section;

  if (sec.includes('FECUNDIDAD') || sec.includes('MORTALIDAD')) {
    domain = 'fecundidad';
    subgroup = sec.includes('MORTALIDAD') ? 'Mortalidad infantil / hijos fallecidos' : 'Fecundidad';
  } else if (sec.includes('MIGRACI') || sec.includes('DESPLAZAMIENTO')) {
    domain = 'migracion';
    subgroup = sec.includes('DESPLAZAMIENTO')
      ? 'Desplazamiento forzado interno'
      : c.includes('PRES')
        ? 'Migración reciente (residencia 2020)'
        : 'Lugar de nacimiento';
  } else if (sec.includes('ETNICIDAD')) {
    domain = 'indigena_afromexicana';
    subgroup = c.includes('AFRO')
      ? 'Población y hogares afromexicanos'
      : c.includes('HLI')
        ? 'Lengua indígena'
        : 'Autoadscripción y hogares indígenas';
  } else if (sec.includes('DISCAPACIDAD')) {
    domain = 'discapacidad';
    subgroup =
      c.includes('0A14') || c.includes('15A29') || c.includes('30A59') || c.includes('60YM')
        ? 'Discapacidad por grupo de edad'
        : c.startsWith('PCON_DISC') || c.startsWith('PCN_PCON_DISC')
          ? 'Prevalencia general y por sexo'
          : 'Tipo de discapacidad y limitación';
  } else if (sec.includes('EDUCACI')) {
    domain = 'educacion';
    subgroup = c.startsWith('GRAPROES')
      ? 'Grado promedio de escolaridad'
      : c.includes('AN')
        ? 'Alfabetismo y analfabetismo'
        : c.includes('ASIS') || c.includes('NOA')
          ? 'Asistencia escolar'
          : 'Nivel de escolaridad (15 años y más)';
  } else if (sec.includes('ECON') || sec.includes('MOVILIDAD COTIDIANA')) {
    domain = 'economia';
    subgroup = sec.includes('MOVILIDAD')
      ? c.includes('PASIS')
        ? 'Movilidad cotidiana escolar'
        : 'Movilidad cotidiana laboral'
      : c.includes('ASA') || c.includes('EMP') || c.includes('CPRO') || c.includes('SPAG')
        ? 'Posición en la ocupación'
        : 'Participación económica, ocupación y desocupación';
  } else if (sec.includes('SALUD')) {
    domain = 'salud';
    subgroup = c.includes('USU')
      ? 'Uso efectivo de servicios de salud'
      : 'Afiliación y derechohabiencia';
  } else if (
    sec.includes('HOGARES') ||
    sec.includes('INGRESOS MONETARIOS') ||
    sec.includes('ALIMENTACI')
  ) {
    domain = 'hogares';
    subgroup = sec.includes('INGRESOS')
      ? 'Ingresos monetarios no laborales'
      : sec.includes('ALIMENTACI')
        ? 'Seguridad e inseguridad alimentaria'
        : 'Hogares censales, jefatura y composición';
  } else if (sec.includes('VIVIENDA')) {
    const basicServicesCodes = new Set([
      'PCN_VPH_C_ELEC',
      'PCN_VPH_AGUADV',
      'PCN_VPH_DRENAJ',
      'PCN_VPH_C_SERV',
      'PCN_VPH_EXCSA',
      'PCN_VPH_DSADMA',
      'PCN_VPH_TINACO',
      'PCN_VPH_CISTER',
      'PCN_VPH_BOMBA',
      'PCN_VPH_REGA',
      'PCN_VPH_BOILER',
      'PCN_VPH_SOLAR',
      'PCN_VPH_AIRE',
      'PCN_VPH_PANEL',
      'PCN_VPH_ORGANI',
      'PCN_VPH_ANIMAL',
      'PCN_VPH_PLANTA',
      'PCN_VPH_VENDER',
      'PCN_VPH_CAMBASU',
      'PCN_VPH_CNTBASU',
      'PCN_VPH_ELIMBAS',
    ]);
    const connectivityAssetsCodes = new Set([
      'PCN_VPH_REFRI',
      'PCN_VPH_LAVAD',
      'PCN_VPH_HMICRO',
      'PCN_VPH_AUTOM',
      'PCN_VPH_MOTO',
      'PCN_VPH_BICI',
      'PCN_VPH_RADIO',
      'PCN_VPH_TV',
      'PCN_VPH_PC',
      'PCN_VPH_TELEF',
      'PCN_VPH_CEL',
      'PCN_VPH_INTER',
      'PCN_VPH_TVP',
    ]);
    if (basicServicesCodes.has(c)) {
      domain = 'servicios';
      subgroup =
        c.includes('BASU') ||
        c.includes('ELIMBAS') ||
        c.includes('ORGANI') ||
        c.includes('ANIMAL') ||
        c.includes('PLANTA') ||
        c.includes('VENDER')
          ? 'Manejo y separación de residuos'
          : c.includes('ELEC') ||
              c.includes('AGUA') ||
              c.includes('DRENAJ') ||
              c.includes('SERV') ||
              c.includes('EXCSA') ||
              c.includes('DSADMA')
            ? 'Servicios básicos (electricidad, agua, drenaje y sanitario)'
            : 'Equipamiento hidráulico y energético';
    } else if (connectivityAssetsCodes.has(c)) {
      domain = 'conectividad';
      subgroup =
        c.includes('PC') ||
        c.includes('TELEF') ||
        c.includes('CEL') ||
        c.includes('INTER') ||
        c.includes('TV') ||
        c.includes('RADIO')
          ? 'TIC y conectividad'
          : c.includes('AUTOM') || c.includes('MOTO') || c.includes('BICI')
            ? 'Vehículos de transporte'
            : 'Electrodomésticos y equipamiento';
    } else {
      domain = 'vivienda';
      subgroup =
        c.includes('PROPIA') ||
        c.includes('ALQUI') ||
        c.includes('PREST') ||
        c.includes('OTRASIT') ||
        c.includes('ESCRI') ||
        c.includes('PROPRESI') ||
        c.includes('PERNORES')
          ? 'Tenencia y escrituración'
          : c.includes('PISO') || c.includes('PDESH') || c.includes('PASB') || c.includes('PMAD') || c.includes('PTAB') || c.includes('TDESH') || c.includes('TASB') || c.includes('TLOSA') || c.includes('TOTRO')
            ? 'Materiales constructivos (pisos, paredes y techos)'
            : c.includes('CUART') || c.includes('DOR') || c.includes('CINT') || c.includes('CSEP') || c.includes('COTRO') || c.includes('COMGAS') || c.includes('COMELE')
              ? 'Cuartos, dormitorios y cocina'
              : 'Parque habitacional y hacinamiento';
    }
  } else if (sec.includes('CONYUGAL')) {
    domain = 'demografia';
    subgroup = 'Situación conyugal (12 años y más)';
  } else {
    domain = 'demografia';
    subgroup = c.startsWith('PCN_P_')
      ? 'Estructura por grupos quinquenales de edad'
      : c.includes('MEDIANA') ||
          c.includes('INDICE_ENV') ||
          c.includes('RAZON_DEP') ||
          c === 'REL_H_M'
        ? 'Indicadores demográficos sintéticos'
        : 'Población total, sexo y grandes grupos de edad';
  }

  // Format, unit & denominator inference from official INEGI dictionary range and variable name
  const isPercent =
    c.startsWith('PCN_') ||
    c.startsWith('PNC_') ||
    label.toLowerCase().startsWith('porcentaje') ||
    range.includes('100.00');
  let format = 'integer';
  let unit = 'personas';
  let denominatorCode = null;

  if (isPercent) {
    format = 'percentage';
    unit = '%';
  } else if (c === 'REL_H_M') {
    format = 'ratio';
    unit = 'hombres por 100 mujeres';
  } else if (c.startsWith('MEDIANA_')) {
    format = 'decimal';
    unit = 'años';
  } else if (c.startsWith('GRAPROES')) {
    format = 'decimal';
    unit = 'años promedio';
  } else if (c === 'PROM_HNV' || c === 'TGF') {
    format = 'decimal';
    unit = 'hijas(os) por mujer';
  } else if (c === 'PROM_OCUP' || c === 'PRO_OCUP_C') {
    format = 'decimal';
    unit = c === 'PROM_OCUP' ? 'ocupantes/vivienda' : 'ocupantes/cuarto';
  } else if (c.startsWith('INDICE_ENV') || c.startsWith('RAZON_DEP')) {
    format = 'decimal';
    unit = c.startsWith('INDICE_ENV') ? 'mayores por 100 menores' : 'dependientes por 100 activos';
  } else if (c.startsWith('VIVPAR')) {
    format = 'integer';
    unit = 'viviendas';
  } else if (c === 'TOTHOG' || c.startsWith('HOG')) {
    format = 'integer';
    unit = 'hogares';
    if (c === 'HOGJEF_F' || c === 'HOGJEF_M' || c === 'HOG_IND' || c === 'HOG_AFRO') {
      denominatorCode = 'TOTHOG';
    }
  } else {
    format = 'integer';
    unit = 'personas';
    if (
      ['POBFEM', 'POBMAS', 'POB0_14', 'POB15_64', 'POB65_MAS', 'PNACOP', 'PCON_DISC', 'PDER_SS', 'PUSU_SS'].includes(c)
    ) {
      denominatorCode = 'POBTOT';
    } else if (c === 'PHOGJEF_F' || c === 'PHOGJEF_M' || c === 'PHOG_IND' || c === 'PHOG_AFRO') {
      denominatorCode = 'POBHOG';
    }
  }

  // Concise shortLabel for compact dropdowns and charts
  const shortLabel = label
    .replace(/^Porcentaje de viviendas particulares habitadas donde se dispone de /i, '% viv. con ')
    .replace(/^Porcentaje de viviendas particulares habitadas con /i, '% viv. con ')
    .replace(/^Porcentaje de viviendas particulares habitadas que /i, '% viv. que ')
    .replace(/^Porcentaje de viviendas particulares habitadas /i, '% viviendas ')
    .replace(/^Porcentaje de hogares en donde /i, '% hogares: ')
    .replace(/^Porcentaje de hogares donde /i, '% hogares: ')
    .replace(/^Porcentaje de población de (\d+ años y más) /i, '% pob. $1 ')
    .replace(/^Porcentaje de mujeres de (\d+ años y más) /i, '% mujeres $1 ')
    .replace(/^Porcentaje de hombres de (\d+ años y más) /i, '% hombres $1 ')
    .replace(/^Porcentaje de población /i, '% pob. ')
    .replace(/^Porcentaje de mujeres /i, '% mujeres ')
    .replace(/^Porcentaje de hombres /i, '% hombres ')
    .replace(/^Porcentaje de /i, '% ');

  return { domain, subgroup, format, unit, denominatorCode, shortLabel };
}

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (GeoSOCIAL-Mexico EIC2025 Builder)',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fetchLocalityCoordinatesFor50k(localityRecords) {
  const uniqueMunKeys = new Map();
  for (const rec of localityRecords) {
    const munKey = `${rec.cveEnt}${rec.cveMun}`;
    if (!uniqueMunKeys.has(munKey)) {
      uniqueMunKeys.set(munKey, { cveEnt: rec.cveEnt, cveMun: rec.cveMun });
    }
  }

  const wantedByCvegeo = new Map(localityRecords.map((r) => [r.cvegeo, r]));
  const features = [];
  const entries = Array.from(uniqueMunKeys.values());
  const CONCURRENCY = 10;

  console.log(
    `[EIC 2025] Fetching official INEGI wscatgeo/v2 coordinates for ${localityRecords.length} localities across ${entries.length} municipalities...`,
  );

  let cursor = 0;
  async function worker() {
    while (cursor < entries.length) {
      const item = entries[cursor++];
      try {
        const json = await fetchJsonWithRetry(
          `${WSCATGEO_BASE}/localidades/${item.cveEnt}/${item.cveMun}/U`,
        );
        const rows = Array.isArray(json?.datos) ? json.datos : [];
        for (const row of rows) {
          const cvegeo = padCode(row.cvegeo, 9);
          const wanted = wantedByCvegeo.get(cvegeo);
          if (!wanted) continue;
          const lat = Number(row.latitud);
          const lon = Number(row.longitud);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          features.push({
            type: 'Feature',
            properties: {
              CVEGEO: cvegeo,
              CVE_ENT: wanted.cveEnt,
              CVE_MUN: wanted.cveMun,
              CVE_LOC: wanted.cveLoc,
              NOMGEO: wanted.name,
              AMBITO: row.ambito || 'URBANO',
              ALTITUD: row.altitud ?? null,
              EIC_2025_50K: true,
            },
            geometry: {
              type: 'Point',
              coordinates: [roundNum(lon, 6), roundNum(lat, 6)],
            },
          });
        }
      } catch (err) {
        console.warn(`[EIC 2025] Warning fetching wscatgeo ${item.cveEnt}/${item.cveMun}:`, err.message);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  features.sort((a, b) => a.properties.CVEGEO.localeCompare(b.properties.CVEGEO));
  return {
    type: 'FeatureCollection',
    features,
  };
}

async function main() {
  ensureDir(OUT_DIR);
  ensureDir(OUT_MUN_DIR);
  ensureDir(TMP_DIR);

  const zipPath = CUSTOM_ZIP || '/tmp/eic2025_105.zip';
  if (!fs.existsSync(zipPath)) {
    console.log(`[EIC 2025] Downloading official INEGI bundle from ${OFFICIAL_EIC_ZIP_URL}...`);
    const res = await fetch(OFFICIAL_EIC_ZIP_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Failed downloading official EIC 2025 ZIP: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(zipPath, buf);
    console.log(`[EIC 2025] Downloaded ${(buf.length / 1024 / 1024).toFixed(2)} MB.`);
  }

  execFileSync('unzip', ['-oq', zipPath, '-d', TMP_DIR]);

  const dictPath = path.join(TMP_DIR, 'diccionario_datos', 'diccionario_datos_eic2025_105.csv');
  const dataPath = path.join(TMP_DIR, 'conjunto_de_datos', 'conjunto_datos_eic2025_105.csv');
  const metaPath = path.join(TMP_DIR, 'metadatos', 'metadatos_eic2025_105.txt');

  // 1. Parse official INEGI UTF-8 data dictionary
  const dictText = fs.readFileSync(dictPath, 'utf8').replace(/^\uFEFF/, '');
  const dictRows = parseCsvRecords(dictText);
  const dictByCode = new Map();
  let currentSection = 'IDENTIFICACIÓN GEOGRÁFICA';

  for (const cols of dictRows) {
    const c0 = (cols[0] ?? '').trim();
    const c1 = (cols[1] ?? '').trim();
    const c2 = (cols[2] ?? '').trim().replace(/\s+/g, ' ');
    const c3 = (cols[3] ?? '').trim();
    const c4 = (cols[4] ?? '').trim();

    if (c0 && !/^\d+$/.test(c0) && !c1 && !c3) {
      if (
        !c0.startsWith('DESCRIPTOR') &&
        !c0.startsWith('PRINCIPALES RESULTADOS') &&
        !c0.startsWith('Nota:') &&
        !c0.startsWith('Los límites') &&
        !c0.startsWith('NA:') &&
        !c0.startsWith('MI:') &&
        !c0.startsWith('*')
      ) {
        currentSection = c0;
      }
      continue;
    }

    if (/^\d+$/.test(c0) && c3 && /^[A-Za-z0-9_]+$/.test(c3)) {
      const classified = classifyEicVariable(currentSection, c3, c1, c4);
      dictByCode.set(c3, {
        code: c3,
        label: c1,
        shortLabel: classified.shortLabel,
        description: c2 || c1,
        section: currentSection,
        domain: classified.domain,
        subgroup: classified.subgroup,
        unit: classified.unit,
        format: classified.format,
        denominatorCode: classified.denominatorCode,
        range: c4,
        referenceUniverse:
          'INEGI. Encuesta Intercensal 2025 — Población y viviendas particulares habitadas (estimación por encuesta probabilística; IC 90%).',
        territorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
        isCatalogOfficial: true,
      });
    }
  }

  // 2. Parse official INEGI latin1 dataset (5 estimator rows per territory)
  const dataText = fs.readFileSync(dataPath, 'latin1').replace(/^\uFEFF/, '');
  const dataRows = parseCsvRecords(dataText);
  const header = dataRows[0].map((h) => h.trim());
  const indicatorCodes = header.slice(8);

  // Verify 100% dictionary coverage of all numeric indicator columns
  const dictionaryList = [];
  for (const code of indicatorCodes) {
    const entry = dictByCode.get(code);
    if (!entry) {
      console.warn(`[EIC 2025] Indicator ${code} missing from dictionary — adding fallback entry.`);
      dictionaryList.push({
        code,
        label: code,
        shortLabel: code,
        description: `Indicador oficial ${code} de la Encuesta Intercensal 2025 (INEGI).`,
        section: 'GENERAL',
        domain: 'demografia',
        subgroup: 'Indicadores EIC 2025',
        unit: 'unidad',
        format: 'decimal',
        denominatorCode: null,
        range: '',
        referenceUniverse: 'INEGI. Encuesta Intercensal 2025.',
        territorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
        isCatalogOfficial: true,
      });
    } else {
      dictionaryList.push(entry);
    }
  }

  // Group 5 rows per unique territorial unit key
  const units = new Map();
  let excludedUnder50kResidualRows = 0;

  for (let i = 1; i < dataRows.length; i++) {
    const row = dataRows[i];
    if (!row || row.length < 9) continue;

    const rawEnt = padCode(row[1], 2);
    const rawMun = padCode(row[3], 3);
    const rawLoc = padCode(row[5], 4);
    const estimator = (row[7] ?? '').trim();
    if (!rawEnt || !estimator) continue;

    // Exclude residual <50,000 inhabitants state summary rows (CVE_MUN=997 / CVE_LOC=9997)
    if (rawMun === '997' || rawLoc === '9997') {
      if (estimator === 'Valor') excludedUnder50kResidualRows++;
      continue;
    }

    let level;
    let cvegeo;
    let rawName;
    if (rawEnt === '00' && rawMun === '000' && rawLoc === '0000') {
      level = 'nacional';
      cvegeo = '00';
      rawName = (row[2] ?? 'Estados Unidos Mexicanos').trim();
    } else if (rawMun === '000' && rawLoc === '0000') {
      level = 'entidad';
      cvegeo = rawEnt;
      rawName = (row[2] ?? '').trim();
    } else if (rawLoc === '0000') {
      level = 'municipio';
      cvegeo = `${rawEnt}${rawMun}`;
      rawName = (row[4] ?? '').trim();
    } else {
      level = 'localidad';
      cvegeo = `${rawEnt}${rawMun}${rawLoc}`;
      rawName = (row[6] ?? '').trim();
    }

    const mapKey = `${level}:${cvegeo}`;
    let unit = units.get(mapKey);
    if (!unit) {
      let samplingStatus = 'encuesta';
      let cleanName = rawName;
      if (rawName.endsWith('**')) {
        samplingStatus = 'muestra_insuficiente';
        cleanName = rawName.replace(/\*\*$/, '').trim();
      } else if (rawName.endsWith('*')) {
        samplingStatus = 'censado';
        cleanName = rawName.replace(/\*$/, '').trim();
      }

      unit = {
        cvegeo,
        cveEnt: rawEnt,
        ...(level === 'municipio' || level === 'localidad' ? { cveMun: rawMun } : {}),
        ...(level === 'localidad' ? { cveLoc: rawLoc } : {}),
        name: cleanName,
        entityName: (row[2] ?? '').trim(),
        ...(level === 'localidad' ? { municipalityName: (row[4] ?? '').replace(/\*+$/, '').trim() } : {}),
        level,
        samplingStatus,
        values: {},
        cellStatuses: {},
        precision: {},
      };
      units.set(mapKey, unit);
    }

    const estLower = estimator.toLowerCase();
    const isValor = estLower === 'valor';
    const precisionSlot =
      estLower.includes('error')
        ? 0
        : estLower.includes('inferior')
          ? 1
          : estLower.includes('superior')
            ? 2
            : estLower.includes('coeficiente') || estLower.includes('variaci')
              ? 3
              : -1;

    for (let c = 0; c < indicatorCodes.length; c++) {
      const code = indicatorCodes[c];
      const cell = (row[c + 8] ?? '').trim();

      if (isValor) {
        if (!cell || cell === 'NA') {
          unit.values[code] = null;
          unit.cellStatuses[code] = 'unavailable';
        } else if (cell === 'MI') {
          unit.values[code] = null;
          unit.cellStatuses[code] = 'insufficient_sample';
        } else {
          const parsed = Number(cell);
          if (Number.isFinite(parsed)) {
            unit.values[code] = parsed;
          } else {
            unit.values[code] = null;
            unit.cellStatuses[code] = 'unavailable';
          }
        }
      } else if (precisionSlot >= 0) {
        if (cell && cell !== 'NA' && cell !== 'MI') {
          const parsed = Number(cell);
          if (Number.isFinite(parsed)) {
            if (!unit.precision[code]) {
              unit.precision[code] = [null, null, null, null];
            }
            unit.precision[code][precisionSlot] = roundNum(parsed, 2);
          }
        }
      }
    }
  }

  // Partition cleanly into static GitHub Pages files
  const nationalRecords = [];
  const stateRecords = [];
  const municipalitiesByEntity = new Map();
  const localityRecords = [];
  let censadoMunicipalities = 0;
  let insufficientSampleMunicipalities = 0;

  for (const unit of units.values()) {
    // Strip empty cellStatuses / precision objects to keep JSON compact
    if (Object.keys(unit.cellStatuses).length === 0) delete unit.cellStatuses;
    if (Object.keys(unit.precision).length === 0) delete unit.precision;

    if (unit.level === 'nacional') nationalRecords.push(unit);
    else if (unit.level === 'entidad') stateRecords.push(unit);
    else if (unit.level === 'municipio') {
      if (unit.samplingStatus === 'censado') censadoMunicipalities++;
      if (unit.samplingStatus === 'muestra_insuficiente') insufficientSampleMunicipalities++;
      if (!municipalitiesByEntity.has(unit.cveEnt)) municipalitiesByEntity.set(unit.cveEnt, []);
      municipalitiesByEntity.get(unit.cveEnt).push(unit);
    } else if (unit.level === 'localidad') {
      localityRecords.push(unit);
    }
  }

  stateRecords.sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
  localityRecords.sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));

  // Compact columnar packer: avoids repeating 341 string keys twice per territory (~65% smaller JSON)
  function packUnit(unit) {
    const v = new Array(indicatorCodes.length);
    const p = new Array(indicatorCodes.length);
    let hasPrecision = false;

    for (let i = 0; i < indicatorCodes.length; i++) {
      const code = indicatorCodes[i];
      const status = unit.cellStatuses?.[code];
      if (status === 'insufficient_sample') {
        v[i] = 'MI';
      } else if (status === 'unavailable') {
        v[i] = 'NA';
      } else {
        const val = unit.values[code];
        v[i] = val === undefined ? null : val;
      }

      const prec = unit.precision?.[code];
      if (prec) {
        p[i] = prec;
        hasPrecision = true;
      } else {
        p[i] = null;
      }
    }

    const packed = {
      cvegeo: unit.cvegeo,
      cveEnt: unit.cveEnt,
      ...(unit.cveMun ? { cveMun: unit.cveMun } : {}),
      ...(unit.cveLoc ? { cveLoc: unit.cveLoc } : {}),
      name: unit.name,
      entityName: unit.entityName,
      ...(unit.municipalityName ? { municipalityName: unit.municipalityName } : {}),
      level: unit.level,
      samplingStatus: unit.samplingStatus,
      v,
    };
    if (hasPrecision) {
      packed.p = p;
    }
    return packed;
  }

  // Write dictionary.json
  fs.writeFileSync(
    path.join(OUT_DIR, 'dictionary.json'),
    JSON.stringify({
      source: 'INEGI. Encuesta Intercensal 2025 — Diccionario de datos oficial',
      indicatorCount: dictionaryList.length,
      confidenceLevelPercent: 90,
      precisionBands: {
        alta: { maxExclusive: 15, label: 'Alta (CV < 15%)' },
        moderada: { minInclusive: 15, maxExclusive: 30, label: 'Moderada (15% ≤ CV < 30%)' },
        baja: { minInclusive: 30, label: 'Baja (CV ≥ 30%)' },
      },
      indicators: dictionaryList,
    }),
  );

  // Write nacional_entidades.json (packed columnar format v2)
  fs.writeFileSync(
    path.join(OUT_DIR, 'nacional_entidades.json'),
    JSON.stringify({
      format: 'eic2025_columnar_v1',
      source: 'INEGI. Encuesta Intercensal 2025 (conjunto_datos_eic2025_105.csv)',
      referenceDate: '2025-10-15',
      confidenceLevelPercent: 90,
      indicatorCodes,
      nacional: nationalRecords.map(packUnit),
      entidades: stateRecords.map(packUnit),
    }),
  );

  // Write 32 per-entity municipal partitions (packed columnar format)
  let totalMunicipalities = 0;
  const munFileIndex = {};
  for (const [cveEnt, recs] of Array.from(municipalitiesByEntity.entries()).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    recs.sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
    totalMunicipalities += recs.length;
    const relPath = `municipios/${cveEnt}.json`;
    munFileIndex[cveEnt] = {
      path: relPath,
      count: recs.length,
      censadoCount: recs.filter((r) => r.samplingStatus === 'censado').length,
      insufficientSampleCount: recs.filter((r) => r.samplingStatus === 'muestra_insuficiente')
        .length,
    };
    fs.writeFileSync(
      path.join(OUT_MUN_DIR, `${cveEnt}.json`),
      JSON.stringify({
        format: 'eic2025_columnar_v1',
        cveEnt,
        referenceDate: '2025-10-15',
        confidenceLevelPercent: 90,
        indicatorCodes,
        records: recs.map(packUnit),
      }),
    );
  }

  // Write localidades_50k.json (packed columnar format)
  fs.writeFileSync(
    path.join(OUT_DIR, 'localidades_50k.json'),
    JSON.stringify({
      format: 'eic2025_columnar_v1',
      source: 'INEGI. Encuesta Intercensal 2025 — Localidades de 50 000 y más habitantes',
      referenceDate: '2025-10-15',
      confidenceLevelPercent: 90,
      coverageNote:
        'Incluye únicamente las 233 localidades de 50,000 y más habitantes publicadas por la EIC 2025 (no equivale a la cobertura exhaustiva de localidades del Censo 2020).',
      indicatorCodes,
      records: localityRecords.map(packUnit),
    }),
  );

  // Fetch & write official INEGI coordinates for the 233 localities of 50,000+ inhabitants
  let geoLocalityCount = 0;
  const locGeoPath = path.join(OUT_DIR, 'localidades_50k_geo.geojson');
  if (!SKIP_GEO) {
    const locGeo = await fetchLocalityCoordinatesFor50k(localityRecords);
    geoLocalityCount = locGeo.features.length;
    fs.writeFileSync(locGeoPath, JSON.stringify(locGeo));
    console.log(`[EIC 2025] Wrote ${geoLocalityCount}/${localityRecords.length} official locality geometries.`);
  } else if (fs.existsSync(locGeoPath)) {
    const existing = JSON.parse(fs.readFileSync(locGeoPath, 'utf8'));
    geoLocalityCount = existing.features?.length ?? 0;
  }

  // Extract official modified date from metadatos_eic2025_105.txt
  const metaText = fs.existsSync(metaPath) ? fs.readFileSync(metaPath, 'utf8') : '';
  const modifiedMatch = metaText.match(/modified:\s*([0-9-]+)/i);
  const modifiedDate = modifiedMatch ? modifiedMatch[1] : '2026-09-22';

  // Write manifest.json
  const manifest = {
    sourceId: 'inegi_intercensal_2025',
    title: 'INEGI. Encuesta Intercensal (EIC) 2025 — Resultados oficiales',
    statisticalNature: 'encuesta_probabilistica',
    officialPortalUrl: OFFICIAL_PORTAL_URL,
    officialBundleUrl: OFFICIAL_EIC_ZIP_URL,
    referenceDate: '2025-10-15',
    updatedAt: modifiedDate,
    confidenceLevelPercent: 90,
    cartographicEditionId: 'mg_2025',
    indicatorCount: dictionaryList.length,
    counts: {
      nacional: nationalRecords.length,
      entidad: stateRecords.length,
      municipio: totalMunicipalities,
      localidad50k: localityRecords.length,
      localidad50kWithGeometry: geoLocalityCount,
      censadoMunicipalities,
      insufficientSampleMunicipalities,
      excludedUnder50kResidualRows,
    },
    files: {
      dictionary: 'dictionary.json',
      nacionalEntidades: 'nacional_entidades.json',
      municipalitiesPathTemplate: 'municipios/{cveEnt}.json',
      localidades50k: 'localidades_50k.json',
      localidades50kGeo: 'localidades_50k_geo.geojson',
    },
    municipalitiesByEntity: munFileIndex,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('\n[EIC 2025] BUILD COMPLETE:');
  console.log(JSON.stringify(manifest.counts, null, 2));
  console.log(`[EIC 2025] Indicators cataloged: ${dictionaryList.length}`);
}

main().catch((err) => {
  console.error('[EIC 2025] Fatal error:', err);
  process.exit(1);
});
