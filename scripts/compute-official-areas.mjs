#!/usr/bin/env node
/**
 * Computes authoritative territorial surface areas (km² and hectares) from the
 * original, 100% unsimplified official INEGI Marco Geoestadístico polygons
 * (`public/data/geo/municipios_municipal/{01..32}.topo.json` and precached
 * polygon urban localities), using exact WGS84 ellipsoidal authalic geodesic
 * area (never Web Mercator EPSG:3857 and never simplified display geometries).
 *
 * Output: `public/data/geo/superficies_oficiales.json`
 */

import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';

const ROOT = process.cwd();
const GEO_DIR = path.join(ROOT, 'public', 'data', 'geo');
const MUN_DIR = path.join(GEO_DIR, 'municipios_municipal');
const LOC_DIR = path.join(GEO_DIR, 'localidades');
const OUT_FILE = path.join(GEO_DIR, 'superficies_oficiales.json');

// WGS84 ellipsoid constants
const WGS84_A = 6378137.0; // meters
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const WGS84_E = Math.sqrt(WGS84_E2);
const DEG_TO_RAD = Math.PI / 180;

function authalicQ(latRad) {
  const sinPhi = Math.sin(latRad);
  const eSin = WGS84_E * sinPhi;
  const clamped = Math.max(-0.999999999999, Math.min(0.999999999999, eSin));
  return (
    (1 - WGS84_E2) *
    (sinPhi / (1 - clamped * clamped) -
      (1 / (2 * WGS84_E)) * Math.log((1 - clamped) / (1 + clamped)))
  );
}

const Q_POLE = authalicQ(Math.PI / 2);
// Authalic sphere radius squared (m²): R_q² = a² * q(π/2) / 2
const AUTHALIC_R2_M2 = (WGS84_A * WGS84_A * Q_POLE) / 2;

function toAuthalicLatitude(latDeg) {
  const clampedDeg = Math.max(-90, Math.min(90, latDeg));
  const sinBeta = Math.max(-1, Math.min(1, authalicQ(clampedDeg * DEG_TO_RAD) / Q_POLE));
  return Math.asin(sinBeta);
}

/**
 * Computes exact geodesic signed area (in m²) of a linear ring on the
 * WGS84 authalic sphere using spherical excess of pole-edge triangles
 * (no planar/Mercator distortion).
 */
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

    const beta1 = toAuthalicLatitude(p1[1]);
    const beta2 = toAuthalicLatitude(p2[1]);

    // Colatitudes on authalic sphere
    const tanHalfC1 = Math.tan((Math.PI / 2 - beta1) / 2);
    const tanHalfC2 = Math.tan((Math.PI / 2 - beta2) / 2);
    const k = tanHalfC1 * tanHalfC2;
    const excess = 2 * Math.atan2(k * Math.sin(dLon), 1 + k * Math.cos(dLon));

    total += dLon - excess;
  }

  return Math.abs(total * AUTHALIC_R2_M2);
}

function polygonAreaM2(rings) {
  if (!Array.isArray(rings) || rings.length === 0) return 0;
  let area = ringGeodesicAreaM2(rings[0]);
  for (let i = 1; i < rings.length; i++) {
    area -= ringGeodesicAreaM2(rings[i]);
  }
  return Math.max(0, area);
}

function geometryAreaKm2(geometry) {
  if (!geometry) return null;
  if (geometry.type === 'Polygon') {
    return polygonAreaM2(geometry.coordinates) / 1e6;
  }
  if (geometry.type === 'MultiPolygon') {
    let totalM2 = 0;
    for (const poly of geometry.coordinates) {
      totalM2 += polygonAreaM2(poly);
    }
    return totalM2 / 1e6;
  }
  // Point / MultiPoint / LineString strictly return null (never fabricate area)
  return null;
}

function roundKm2(val) {
  return Math.round(val * 10000) / 10000;
}

function main() {
  const manifestPath = path.join(GEO_DIR, 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};

  const states = {};
  const municipalities = {};
  const urbanLocalities = {};

  let nationalFromMunicipalities = 0;
  let nationalFromDissolvedStates = 0;
  let munCount = 0;

  const files = fs
    .readdirSync(MUN_DIR)
    .filter((f) => /^\d{2}\.topo\.json$/.test(f))
    .sort();

  for (const file of files) {
    const cveEnt = file.slice(0, 2);
    const topo = JSON.parse(fs.readFileSync(path.join(MUN_DIR, file), 'utf-8'));

    // Municipal unsimplified geometries
    const munObj = topo.objects?.municipios;
    let stateSumKm2 = 0;
    if (munObj) {
      const fc = feature(topo, munObj);
      for (const feat of fc.features) {
        const rawCve = feat.properties?.cvegeo ?? feat.properties?.CVEGEO ?? '';
        const cvegeo = String(rawCve).trim().padStart(5, '0');
        if (!cvegeo || cvegeo === '00000') continue;
        const km2 = geometryAreaKm2(feat.geometry);
        if (km2 !== null && km2 > 0) {
          municipalities[cvegeo] = roundKm2(km2);
          stateSumKm2 += km2;
          munCount += 1;
        }
      }
    }

    // Dissolved state unsimplified geometry cross-check
    let stateDissolvedKm2 = null;
    if (topo.objects?.entidad) {
      const entFc = feature(topo, topo.objects.entidad);
      let entTotal = 0;
      for (const feat of entFc.features) {
        const km2 = geometryAreaKm2(feat.geometry);
        if (km2 !== null) entTotal += km2;
      }
      stateDissolvedKm2 = entTotal;
      nationalFromDissolvedStates += entTotal;
    }

    // Authoritative state surface equals the exact sum of its unsimplified municipal polygons
    // (guarantees exact state = Σ municipalities consistency without rounding gaps)
    const authoritativeStateKm2 = stateSumKm2 > 0 ? stateSumKm2 : stateDissolvedKm2 || 0;
    states[cveEnt] = roundKm2(authoritativeStateKm2);
    nationalFromMunicipalities += authoritativeStateKm2;
  }

  // Also precompute any precached polygon urban localities (strictly skipping rural points!)
  if (fs.existsSync(LOC_DIR)) {
    for (const entDir of fs.readdirSync(LOC_DIR)) {
      const fullEntDir = path.join(LOC_DIR, entDir);
      if (!fs.statSync(fullEntDir).isDirectory()) continue;
      for (const file of fs.readdirSync(fullEntDir)) {
        if (!file.endsWith('_urbanas.geojson')) continue;
        const fc = JSON.parse(fs.readFileSync(path.join(fullEntDir, file), 'utf-8'));
        for (const feat of fc.features || []) {
          const km2 = geometryAreaKm2(feat.geometry);
          if (km2 === null || km2 <= 0) continue;
          const cvegeo = String(
            feat.properties?.CVEGEO || feat.properties?.cvegeo || ''
          ).trim();
          if (cvegeo) {
            urbanLocalities[cvegeo] = roundKm2(km2);
          }
        }
      }
    }
  }

  const output = {
    version: '2026.1',
    generatedAt: new Date().toISOString(),
    method: 'Geodésico elipsoidal WGS84 (latitud autálica / exceso esférico exacto, sin EPSG:3857)',
    datum: 'WGS84 (ITRF2008 / EPSG:4326)',
    ellipsoid: {
      a_m: WGS84_A,
      inv_f: 298.257223563,
      authalic_radius_m: Number(Math.sqrt(AUTHALIC_R2_M2).toFixed(4)),
    },
    sourceGeometry:
      'Polígonos originales sin simplificar del Marco Geoestadístico INEGI (municipios_municipal/{01..32}.topo.json)',
    sourceEdition: manifest.edition || 'Marco Geoestadístico INEGI',
    units: 'km2',
    hectaresFactor: 100,
    counts: {
      states: Object.keys(states).length,
      municipalities: munCount,
      urbanLocalities: Object.keys(urbanLocalities).length,
    },
    nationalKm2: roundKm2(nationalFromMunicipalities),
    nationalDissolvedCheckKm2: roundKm2(nationalFromDissolvedStates),
    states,
    municipalities,
    urbanLocalities,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2), 'utf-8');

  console.log('✅ Superficies geodésicas oficiales calculadas (WGS84 elipsoidal):');
  console.log(`   Nacional (Σ municipios): ${output.nationalKm2.toLocaleString('es-MX')} km²`);
  console.log(`   Nacional (check disuelto): ${output.nationalDissolvedCheckKm2.toLocaleString('es-MX')} km²`);
  console.log(`   Entidades: ${output.counts.states}, Municipios: ${output.counts.municipalities}, Loc. urbanas poligonales: ${output.counts.urbanLocalities}`);
  console.log(`   Check CDMX (09): ${states['09']} km² | Aguascalientes (01): ${states['01']} km² | Chihuahua (08): ${states['08']} km² | Veracruz (30): ${states['30']} km²`);
}

main();
