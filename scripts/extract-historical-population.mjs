#!/usr/bin/env node
/**
 * Extracts verified official INEGI historical population series (2000, 2005, 2010, 2020)
 * from official INEGI open-data ITER archives for comparable national, state, and
 * municipal population density time-series and intercensal change indicators.
 *
 * Strict data-integrity rules:
 * - Zero fabricated, interpolated, or estimated population figures.
 * - Matches strictly on official INEGI claves geoestadísticas (2-digit ENTIDAD, 5-digit CVEGEO).
 * - Municipalities created after a historical census year remain `null` (N/D) for prior years.
 *
 * Outputs:
 * - `public/data/series/poblacion_historica.json` (national + 32 states)
 * - `public/data/series/municipios/{01..32}.json` (per-state municipal series)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const TMP_DIR = '/tmp/inegi_hist_series';
const ITER_2020_DIR = path.join(ROOT, 'public', 'data', 'iter2020');
const OUT_DIR = path.join(ROOT, 'public', 'data', 'series');
const OUT_MUN_DIR = path.join(OUT_DIR, 'municipios');

const OFFICIAL_SOURCES = [
  {
    year: 2000,
    label: 'Censo General de Población y Vivienda 2000',
    shortLabel: 'CPV 2000',
    url: 'https://www.inegi.org.mx/contenidos/programas/ccpv/2000/datosabiertos/cgpv2000_iter_00_csv.zip',
    zipName: 'iter_2000.zip',
  },
  {
    year: 2005,
    label: 'II Conteo de Población y Vivienda 2005',
    shortLabel: 'Conteo 2005',
    url: 'https://www.inegi.org.mx/contenidos/programas/ccpv/2005/datosabiertos/cpv2005_iter_00_csv.zip',
    zipName: 'iter_2005.zip',
  },
  {
    year: 2010,
    label: 'Censo de Población y Vivienda 2010',
    shortLabel: 'CPV 2010',
    url: 'https://www.inegi.org.mx/contenidos/programas/ccpv/2010/datosabiertos/iter_nal_2010_csv.zip',
    zipName: 'iter_2010.zip',
  },
];

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function parseNumeric(raw) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).trim().replace(/^"|"$/g, '').replace(/,/g, '');
  if (!cleaned || cleaned === '*' || cleaned === 'N/D' || cleaned === 'N/A') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 100000) {
    console.log(`   Usando caché temporal: ${path.basename(destPath)}`);
    return;
  }
  console.log(`   Descargando ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al descargar ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4 || buf.slice(0, 4).toString('hex') !== '504b0304') {
    throw new Error(`Respuesta no es un archivo ZIP válido para ${url}`);
  }
  fs.writeFileSync(destPath, buf);
  console.log(`   Descargado ${(buf.length / 1024 / 1024).toFixed(1)} MB -> ${path.basename(destPath)}`);
}

function findLargestCsv(dir) {
  const candidates = [];
  function walk(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.toLowerCase().endsWith('.csv') || entry.name.toLowerCase().endsWith('.txt')) {
        const size = fs.statSync(full).size;
        candidates.push({ full, size });
      }
    }
  }
  walk(dir);
  candidates.sort((a, b) => b.size - a.size);
  return candidates[0]?.full || null;
}

function extractHistoricalTotalsFromCsv(csvPath, year) {
  const content = fs.readFileSync(csvPath, 'utf-8');
  const lines = content.split(/\r?\n/);
  if (lines.length < 2) {
    throw new Error(`CSV vacío para ${year}: ${csvPath}`);
  }

  const header = parseCsvLine(lines[0]).map((h) =>
    h.replace(/^\uFEFF/, '').trim().replace(/^"|"$/g, '').toUpperCase()
  );

  const idxEnt = header.findIndex((h) => h === 'ENTIDAD' || h === 'CVE_ENT');
  const idxMun = header.findIndex((h) => h === 'MUN' || h === 'CVE_MUN');
  const idxLoc = header.findIndex((h) => h === 'LOC' || h === 'CVE_LOC');
  const idxPob = header.findIndex((h) => h === 'POBTOT' || h === 'P_TOTAL' || h === 'POB_TOT');

  if (idxEnt === -1 || idxMun === -1 || idxLoc === -1 || idxPob === -1) {
    throw new Error(
      `Columnas faltantes en ${year} (${csvPath}): ${header.slice(0, 15).join(', ')}`
    );
  }

  let national = null;
  const states = {};
  const municipalities = {};

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    const cols = parseCsvLine(line);
    const entRaw = (cols[idxEnt] || '').trim().replace(/^"|"$/g, '');
    const munRaw = (cols[idxMun] || '').trim().replace(/^"|"$/g, '');
    const locRaw = (cols[idxLoc] || '').trim().replace(/^"|"$/g, '');

    if (!/^\d+$/.test(entRaw) || !/^\d+$/.test(munRaw) || !/^\d+$/.test(locRaw)) continue;

    const ent = entRaw.padStart(2, '0');
    const mun = munRaw.padStart(3, '0');
    const loc = locRaw.padStart(4, '0');

    // Only keep aggregate rows (LOC === '0000')
    if (loc !== '0000') continue;

    const pob = parseNumeric(cols[idxPob]);
    if (pob === null) continue;

    if (ent === '00' && mun === '000') {
      national = Math.round(pob);
    } else if (ent !== '00' && mun === '000') {
      states[ent] = Math.round(pob);
    } else if (ent !== '00' && mun !== '000' && mun !== '999') {
      municipalities[`${ent}${mun}`] = Math.round(pob);
    }
  }

  if (national === null) {
    national = Object.values(states).reduce((acc, v) => acc + v, 0);
  }

  return { national, states, municipalities };
}

function loadLocal2020() {
  const natCsv = path.join(ITER_2020_DIR, 'nacional_entidades.csv');
  const natData = extractHistoricalTotalsFromCsv(natCsv, 2020);
  const municipalities = {};
  const munDir = path.join(ITER_2020_DIR, 'municipios');
  for (const file of fs.readdirSync(munDir).filter((f) => /^\d{2}\.csv$/.test(f)).sort()) {
    const parsed = extractHistoricalTotalsFromCsv(path.join(munDir, file), 2020);
    Object.assign(municipalities, parsed.municipalities);
  }
  return {
    national: natData.national,
    states: natData.states,
    municipalities,
  };
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(OUT_MUN_DIR, { recursive: true });

  const byYear = {};

  for (const src of OFFICIAL_SOURCES) {
    console.log(`\n📦 Procesando ${src.label} (${src.year})...`);
    const zipPath = path.join(TMP_DIR, src.zipName);
    await downloadFile(src.url, zipPath);
    const extractDir = path.join(TMP_DIR, `extract_${src.year}`);
    fs.rmSync(extractDir, { recursive: true, force: true });
    fs.mkdirSync(extractDir, { recursive: true });
    execFileSync('unzip', ['-qo', zipPath, '-d', extractDir]);
    const csvPath = findLargestCsv(extractDir);
    if (!csvPath) {
      throw new Error(`No se encontró archivo CSV dentro de ${zipPath}`);
    }
    const totals = extractHistoricalTotalsFromCsv(csvPath, src.year);
    byYear[src.year] = totals;
    console.log(
      `   ✅ ${src.year}: Nacional=${totals.national.toLocaleString('es-MX')} | Entidades=${Object.keys(totals.states).length} | Municipios=${Object.keys(totals.municipalities).length}`
    );
  }

  console.log('\n📦 Procesando Censo de Población y Vivienda 2020 (local ITER 2020)...');
  const data2020 = loadLocal2020();
  byYear[2020] = data2020;
  console.log(
    `   ✅ 2020: Nacional=${data2020.national.toLocaleString('es-MX')} | Entidades=${Object.keys(data2020.states).length} | Municipios=${Object.keys(data2020.municipalities).length}`
  );

  const years = [2000, 2005, 2010, 2020];

  // National + 32 states summary
  const nationalSeries = {};
  for (const y of years) {
    nationalSeries[String(y)] = byYear[y].national ?? null;
  }

  const stateSeries = {};
  for (let i = 1; i <= 32; i++) {
    const ent = String(i).padStart(2, '0');
    stateSeries[ent] = {};
    for (const y of years) {
      stateSeries[ent][String(y)] = byYear[y].states[ent] ?? null;
    }
  }

  // Per-state municipal series aligned strictly to 2020 CVEGEO keys
  let comparable2010To2020 = 0;
  let comparable2000To2020 = 0;
  let nonComparablePre2010 = 0;

  for (let i = 1; i <= 32; i++) {
    const ent = String(i).padStart(2, '0');
    const entMunicipalities = {};
    const cvegeos = Object.keys(data2020.municipalities)
      .filter((k) => k.startsWith(ent))
      .sort();

    for (const cvegeo of cvegeos) {
      const series = {};
      for (const y of years) {
        series[String(y)] = byYear[y].municipalities[cvegeo] ?? null;
      }
      entMunicipalities[cvegeo] = series;

      if (series['2010'] !== null && series['2020'] !== null) comparable2010To2020 += 1;
      else nonComparablePre2010 += 1;
      if (series['2000'] !== null && series['2020'] !== null) comparable2000To2020 += 1;
    }

    fs.writeFileSync(
      path.join(OUT_MUN_DIR, `${ent}.json`),
      JSON.stringify({ cveEnt: ent, years, municipalities: entMunicipalities }),
      'utf-8'
    );
  }

  const summary = {
    version: '2026.1',
    generatedAt: new Date().toISOString(),
    years,
    defaultFromYear: 2010,
    defaultToYear: 2020,
    sources: [
      ...OFFICIAL_SOURCES.map((s) => ({
        year: s.year,
        label: s.label,
        shortLabel: s.shortLabel,
        url: s.url,
      })),
      {
        year: 2020,
        label: 'Censo de Población y Vivienda 2020 (ITER oficial INEGI)',
        shortLabel: 'CPV 2020',
        url: 'https://www.inegi.org.mx/programas/ccpv/2020/',
      },
    ],
    methodologyNote:
      'Serie histórica oficial INEGI vinculada exclusivamente mediante claves geoestadísticas CVEGEO (ENTIDAD + MUN). Los municipios creados después de un evento censal conservan valor nulo (N/D) en años anteriores para evitar estimaciones artificiales.',
    comparabilityStats: {
      totalMunicipalities2020: Object.keys(data2020.municipalities).length,
      comparable2010To2020,
      comparable2000To2020,
      without2010Record: nonComparablePre2010,
    },
    national: nationalSeries,
    states: stateSeries,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'poblacion_historica.json'),
    JSON.stringify(summary, null, 2),
    'utf-8'
  );

  // Clean up large temp downloads
  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  console.log('\n✅ Serie histórica oficial generada en public/data/series/:');
  console.log(`   Nacional: ${JSON.stringify(nationalSeries)}`);
  console.log(
    `   Comparables 2010→2020: ${comparable2010To2020} | 2000→2020: ${comparable2000To2020} | Sin dato 2010 (creación posterior): ${nonComparablePre2010}`
  );
}

main().catch((err) => {
  console.error('❌ Error extrayendo serie histórica:', err);
  process.exit(1);
});
