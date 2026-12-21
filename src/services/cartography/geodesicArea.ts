import type {
  CartographicEditionId,
  GeometricLayerId,
  LoadedCartographicAsset,
  TerritorialGeoFeature,
} from '../../types';

// WGS84 ellipsoid constants (never EPSG:3857 / Web Mercator)
const WGS84_A = 6378137.0; // semi-major axis in meters
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const WGS84_E = Math.sqrt(WGS84_E2);
const DEG_TO_RAD = Math.PI / 180;

export const HECTARES_PER_KM2 = 100;

function authalicQ(latRad: number): number {
  const sinPhi = Math.sin(latRad);
  const clamped = Math.max(-0.999999999999, Math.min(0.999999999999, WGS84_E * sinPhi));
  return (
    (1 - WGS84_E2) *
    (sinPhi / (1 - clamped * clamped) -
      (1 / (2 * WGS84_E)) * Math.log((1 - clamped) / (1 + clamped)))
  );
}

const Q_POLE = authalicQ(Math.PI / 2);
// Authalic sphere radius squared (m²): R_q² = a² · q(π/2) / 2
const AUTHALIC_R2_M2 = (WGS84_A * WGS84_A * Q_POLE) / 2;

function toAuthalicLatitude(latDeg: number): number {
  const clampedDeg = Math.max(-90, Math.min(90, latDeg));
  const sinBeta = Math.max(-1, Math.min(1, authalicQ(clampedDeg * DEG_TO_RAD) / Q_POLE));
  return Math.asin(sinBeta);
}

/**
 * Exact geodesic signed area (m²) of a linear ring on the WGS84 authalic sphere
 * using spherical excess of pole-edge geodesic triangles.
 */
function ringGeodesicAreaM2(ring: unknown): number {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let total = 0;
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const p1 = ring[i] as number[];
    const p2 = ring[(i + 1) % n] as number[];
    if (!Array.isArray(p1) || !Array.isArray(p2) || p1.length < 2 || p2.length < 2) {
      continue;
    }

    let dLon = (p2[0] - p1[0]) * DEG_TO_RAD;
    if (dLon > Math.PI) dLon -= 2 * Math.PI;
    if (dLon < -Math.PI) dLon += 2 * Math.PI;
    if (dLon === 0) continue;

    const beta1 = toAuthalicLatitude(p1[1]);
    const beta2 = toAuthalicLatitude(p2[1]);

    const tanHalfC1 = Math.tan((Math.PI / 2 - beta1) / 2);
    const tanHalfC2 = Math.tan((Math.PI / 2 - beta2) / 2);
    const k = tanHalfC1 * tanHalfC2;
    const excess = 2 * Math.atan2(k * Math.sin(dLon), 1 + k * Math.cos(dLon));

    total += dLon - excess;
  }

  return Math.abs(total * AUTHALIC_R2_M2);
}

function polygonAreaM2(rings: unknown): number {
  if (!Array.isArray(rings) || rings.length === 0) return 0;
  let area = ringGeodesicAreaM2(rings[0]);
  for (let i = 1; i < rings.length; i += 1) {
    area -= ringGeodesicAreaM2(rings[i]);
  }
  return Math.max(0, area);
}

/**
 * Authoritative precomputed geodesic surface catalog generated directly from
 * 100% unsimplified official INEGI Marco Geoestadístico geometries.
 */
export interface OfficialAreasCatalog {
  version: string;
  generatedAt: string;
  method: string;
  datum: string;
  ellipsoid: {
    a_m: number;
    inv_f: number;
    authalic_radius_m: number;
  };
  sourceGeometry: string;
  sourceEdition: string;
  editionId?: CartographicEditionId;
  referenceYear?: number;
  units: 'km2';
  hectaresFactor: number;
  counts: {
    states: number;
    municipalities: number;
    urbanLocalities: number;
  };
  nationalKm2: number;
  nationalDissolvedCheckKm2: number;
  states: Record<string, number>;
  municipalities: Record<string, number>;
  urbanLocalities: Record<string, number>;
}

const cachedCatalogPromises = new Map<CartographicEditionId, Promise<OfficialAreasCatalog | null>>();

/**
 * Loads the authoritative official geodesic surface catalog matching the active
 * Marco Geoestadístico edition:
 *  - 'mg_2020' -> ./data/geo/superficies_oficiales_2020.json (exact 2020 census delimitations)
 *  - 'mg_2025' -> ./data/geo/superficies_oficiales.json (December 2025 delimitations)
 */
export function loadOfficialAreasCatalog(
  editionId: CartographicEditionId = 'mg_2020',
): Promise<OfficialAreasCatalog | null> {
  const existing = cachedCatalogPromises.get(editionId);
  if (existing) return existing;

  const url =
    editionId === 'mg_2020'
      ? './data/geo/superficies_oficiales_2020.json'
      : './data/geo/superficies_oficiales.json';

  const promise = fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<OfficialAreasCatalog>) : null))
    .catch(() => null);

  cachedCatalogPromises.set(editionId, promise);
  return promise;
}

/**
 * Computes exact WGS84 ellipsoidal authalic geodesic surface area in km² for valid
 * Polygon / MultiPolygon geometries (never EPSG:3857).
 * Strictly returns `null` for Point / MultiPoint / LineString geometries so rural
 * point localities NEVER receive an artificial surface or population density.
 */
export function computeGeoFeatureAreaKm2(feature: TerritorialGeoFeature): number | null {
  const geom = feature.geometry;
  if (!geom) return null;

  if (geom.type === 'Polygon') {
    const areaKm2 = polygonAreaM2(geom.coordinates) / 1e6;
    return areaKm2 > 0 && Number.isFinite(areaKm2) ? areaKm2 : null;
  }

  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    let totalM2 = 0;
    for (const poly of geom.coordinates) {
      totalM2 += polygonAreaM2(poly);
    }
    const areaKm2 = totalM2 / 1e6;
    return areaKm2 > 0 && Number.isFinite(areaKm2) ? areaKm2 : null;
  }

  return null;
}

/**
 * Builds an authoritative `CVEGEO -> surface area (km²)` lookup.
 *
 * Priority rules (strict):
 * 1. Authoritative surfaces precomputed from 100% unsimplified official INEGI
 *    Marco Geoestadístico geometries (`superficies_oficiales.json`) ALWAYS take
 *    precedence over simplified display geometries (`entidades_nacional`,
 *    `municipios_estatal`).
 * 2. Any dynamically fetched or user-uploaded valid Polygon/MultiPolygon feature
 *    not present in the precomputed catalog (e.g., live WSCATGEO urban locality
 *    polygons) is computed on the fly with exact WGS84 ellipsoidal geodesic area.
 * 3. Rural point localities (`localidades_rurales` or `hasPolygonGeometry === false`)
 *    are NEVER included in the lookup, guaranteeing `N/D` for density.
 */
export function buildOfficialAreaKm2Lookup(
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
  officialCatalog?: OfficialAreasCatalog | null,
): Record<string, number> {
  const lookup: Record<string, number> = {};

  // 1. Authoritative unsimplified official INEGI surfaces first
  if (officialCatalog) {
    if (typeof officialCatalog.nationalKm2 === 'number' && officialCatalog.nationalKm2 > 0) {
      lookup['00'] = officialCatalog.nationalKm2;
    }
    for (const [cveEnt, km2] of Object.entries(officialCatalog.states || {})) {
      if (typeof km2 === 'number' && km2 > 0) lookup[cveEnt] = km2;
    }
    for (const [cveMun, km2] of Object.entries(officialCatalog.municipalities || {})) {
      if (typeof km2 === 'number' && km2 > 0) lookup[cveMun] = km2;
    }
    for (const [cveLoc, km2] of Object.entries(officialCatalog.urbanLocalities || {})) {
      if (typeof km2 === 'number' && km2 > 0) lookup[cveLoc] = km2;
    }
  }

  // 2. Fallback WGS84 geodesic area only for valid polygon features absent from catalog
  const polygonLayerIds: GeometricLayerId[] = [
    'entidades',
    'municipios',
    'localidades_urbanas',
  ];

  for (const layerId of polygonLayerIds) {
    const asset = mapLayers[layerId];
    if (!asset) continue;
    for (const indexed of asset.indexedFeatures) {
      if (!indexed.cvegeo || !indexed.hasPolygonGeometry) continue;
      if (typeof lookup[indexed.cvegeo] === 'number' && lookup[indexed.cvegeo] > 0) continue;
      const areaKm2 = computeGeoFeatureAreaKm2(indexed.feature);
      if (areaKm2 !== null && areaKm2 > 0) {
        lookup[indexed.cvegeo] = areaKm2;
      }
    }
  }

  // 3. Fallback national surface only if official catalog wasn't loaded
  if (
    typeof lookup['00'] !== 'number' &&
    mapLayers.entidades &&
    mapLayers.entidades.indexedFeatures.length === 32
  ) {
    let nationalSum = 0;
    let validStates = 0;
    for (const st of mapLayers.entidades.indexedFeatures) {
      const a = lookup[st.cvegeo];
      if (typeof a === 'number' && a > 0) {
        nationalSum += a;
        validStates += 1;
      }
    }
    if (validStates === 32 && nationalSum > 0) {
      lookup['00'] = nationalSum;
    }
  }

  return lookup;
}

/**
 * Builds a CVEGEO -> official Marco Geoestadístico ambito ('URBANO' | 'RURAL') map
 * from loaded urban polygon and rural point locality layers.
 */
export function buildOfficialAmbitoLookup(
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
): Record<string, 'URBANO' | 'RURAL'> {
  const lookup: Record<string, 'URBANO' | 'RURAL'> = {};

  for (const feat of mapLayers.localidades_urbanas?.indexedFeatures ?? []) {
    if (feat.cvegeo) lookup[feat.cvegeo] = 'URBANO';
  }
  for (const feat of mapLayers.localidades_rurales?.indexedFeatures ?? []) {
    if (feat.cvegeo && !lookup[feat.cvegeo]) lookup[feat.cvegeo] = 'RURAL';
  }

  return lookup;
}
