import type {
  GeometricLayerId,
  LoadedCartographicAsset,
  TerritorialGeoFeature,
} from '../../types';

const EARTH_MEAN_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;

function ringAreaKm2(ring: unknown): number {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let total = 0;
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const p1 = ring[i] as number[];
    const p2 = ring[(i + 1) % n] as number[];
    const p3 = ring[(i + 2) % n] as number[];
    if (
      !Array.isArray(p1) ||
      !Array.isArray(p2) ||
      !Array.isArray(p3) ||
      p1.length < 2 ||
      p2.length < 2 ||
      p3.length < 2
    ) {
      continue;
    }
    const lon1 = p1[0] * DEG_TO_RAD;
    const lat2 = p2[1] * DEG_TO_RAD;
    const lon3 = p3[0] * DEG_TO_RAD;
    total += (lon3 - lon1) * Math.sin(lat2);
  }
  return Math.abs((total * EARTH_MEAN_RADIUS_KM * EARTH_MEAN_RADIUS_KM) / 2);
}

function polygonAreaKm2(rings: unknown): number {
  if (!Array.isArray(rings) || rings.length === 0) return 0;
  let area = ringAreaKm2(rings[0]);
  for (let i = 1; i < rings.length; i += 1) {
    area -= ringAreaKm2(rings[i]);
  }
  return Math.max(0, area);
}

/**
 * Computes geodesic surface area in km² for official Polygon / MultiPolygon geometries
 * (Chamberlain–Duquette spherical excess on WGS84 mean radius).
 * Returns null for Point / MultiPoint geometries where no valid surface area exists.
 */
export function computeGeoFeatureAreaKm2(feature: TerritorialGeoFeature): number | null {
  const geom = feature.geometry;
  if (!geom) return null;

  if (geom.type === 'Polygon') {
    const area = polygonAreaKm2(geom.coordinates);
    return area > 0 && Number.isFinite(area) ? area : null;
  }

  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    let total = 0;
    for (const poly of geom.coordinates) {
      total += polygonAreaKm2(poly);
    }
    return total > 0 && Number.isFinite(total) ? total : null;
  }

  return null;
}

/**
 * Builds a CVEGEO -> valid geodesic surface area (km²) map across all loaded polygon layers.
 * Rural point localities are intentionally excluded (returns undefined -> density shown as N/D).
 */
export function buildOfficialAreaKm2Lookup(
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
): Record<string, number> {
  const lookup: Record<string, number> = {};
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
      const areaKm2 = computeGeoFeatureAreaKm2(indexed.feature);
      if (areaKm2 !== null && areaKm2 > 0) {
        lookup[indexed.cvegeo] = areaKm2;
      }
    }
  }

  // National total surface area (sum of all 32 official state polygons when loaded)
  if (mapLayers.entidades && mapLayers.entidades.indexedFeatures.length === 32) {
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
