import { CARTOGRAPHIC_LAYER_SPECS } from '../../config';
import type {
  FeatureBBox,
  GeoJsonGeometry,
  GeometricLayerId,
  IndexedGeoFeature,
  LoadedCartographicAsset,
  TerritorialFilter,
  TerritorialGeoFeature,
} from '../../types';

export interface ViewportBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface ProgressiveQueryResult {
  features: IndexedGeoFeature[];
  totalInRegion: number;
  deferredByZoom: boolean;
  requiredZoom: number;
  truncatedToCap: boolean;
}

export interface ProgressiveLabelItem {
  id: string;
  text: string;
  lat: number;
  lng: number;
  tier: 'entidad' | 'municipio' | 'localidad_urbana' | 'localidad_rural';
}

const MAX_FEATURES_PER_RENDER_PASS: Record<GeometricLayerId, number> = {
  entidades: 64,
  municipios: 2600,
  localidades_urbanas: 2500,
  localidades_rurales: 3500,
};

function updateBBox(bbox: FeatureBBox, lng: number, lat: number): void {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  if (lat < bbox[0]) bbox[0] = lat;
  if (lng < bbox[1]) bbox[1] = lng;
  if (lat > bbox[2]) bbox[2] = lat;
  if (lng > bbox[3]) bbox[3] = lng;
}

function walkCoordinates(coords: unknown, bbox: FeatureBBox): void {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    updateBBox(bbox, coords[0], coords[1]);
    return;
  }
  for (const child of coords) {
    walkCoordinates(child, bbox);
  }
}

/**
 * Computes signed planar ring area and centroid [lat, lng] of a GeoJSON coordinate ring [[lng, lat], ...].
 */
export function computeRingAreaAndCentroid(
  ring: number[][],
): { area: number; lat: number; lng: number } {
  if (!Array.isArray(ring) || ring.length < 3) {
    const first = ring?.[0];
    return {
      area: 0,
      lat: Array.isArray(first) && typeof first[1] === 'number' ? first[1] : 23.6345,
      lng: Array.isArray(first) && typeof first[0] === 'number' ? first[0] : -102.5528,
    };
  }

  let twiceArea = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    twiceArea += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }

  if (Math.abs(twiceArea) < 1e-12) {
    let sumX = 0;
    let sumY = 0;
    for (const pt of ring) {
      sumX += pt[0];
      sumY += pt[1];
    }
    return { area: 0, lat: sumY / ring.length, lng: sumX / ring.length };
  }

  const area = Math.abs(twiceArea) / 2;
  const factor = 1 / (3 * twiceArea);
  return {
    area,
    lng: cx * factor,
    lat: cy * factor,
  };
}

/**
 * Extracts bounding box and a representative geographic coordinate [lat, lng] from any GeoJSON geometry.
 */
export function computeGeometryMetrics(geometry: GeoJsonGeometry | null): {
  bbox: FeatureBBox;
  centroid: [number, number];
  hasPolygonGeometry: boolean;
} {
  const bbox: FeatureBBox = [Infinity, Infinity, -Infinity, -Infinity];
  if (!geometry) {
    return {
      bbox: [23.6345, -102.5528, 23.6345, -102.5528],
      centroid: [23.6345, -102.5528],
      hasPolygonGeometry: false,
    };
  }

  walkCoordinates(geometry.coordinates, bbox);
  if (!Number.isFinite(bbox[0])) {
    return {
      bbox: [23.6345, -102.5528, 23.6345, -102.5528],
      centroid: [23.6345, -102.5528],
      hasPolygonGeometry: false,
    };
  }

  if (geometry.type === 'Point') {
    const coords = geometry.coordinates as number[];
    return {
      bbox,
      centroid: [coords[1], coords[0]],
      hasPolygonGeometry: false,
    };
  }

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    const outer = rings[0];
    const { lat, lng } = computeRingAreaAndCentroid(outer);
    return { bbox, centroid: [lat, lng], hasPolygonGeometry: true };
  }

  if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates as number[][][][];
    let bestArea = -1;
    let bestCentroid: [number, number] = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];

    for (const poly of polygons) {
      if (!poly || !poly[0]) continue;
      const { area, lat, lng } = computeRingAreaAndCentroid(poly[0]);
      if (area > bestArea) {
        bestArea = area;
        bestCentroid = [lat, lng];
      }
    }
    return { bbox, centroid: bestCentroid, hasPolygonGeometry: true };
  }

  return {
    bbox,
    centroid: [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2],
    hasPolygonGeometry: false,
  };
}

export function bboxIntersectsViewport(bbox: FeatureBBox, viewport: ViewportBounds): boolean {
  const padLat = (viewport.north - viewport.south) * 0.15;
  const padLng = (viewport.east - viewport.west) * 0.15;
  const s = viewport.south - padLat;
  const n = viewport.north + padLat;
  const w = viewport.west - padLng;
  const e = viewport.east + padLng;

  return !(bbox[2] < s || bbox[0] > n || bbox[3] < w || bbox[1] > e);
}

/**
 * Progressively selects geometries from an indexed layer according to zoom threshold,
 * active territorial region filter, optional active analytical filter set, and current map viewport.
 */
export function queryProgressiveLayerFeatures(
  asset: LoadedCartographicAsset | undefined,
  zoom: number,
  viewport: ViewportBounds | null,
  filter: TerritorialFilter,
  progressiveEnabled: boolean,
  analyticalAllowedCvegeos: Set<string> | null,
): ProgressiveQueryResult {
  if (!asset) {
    return {
      features: [],
      totalInRegion: 0,
      deferredByZoom: false,
      requiredZoom: 4,
      truncatedToCap: false,
    };
  }

  const spec = CARTOGRAPHIC_LAYER_SPECS[asset.layerId];
  const requiredZoom = spec.minProgressiveZoom;

  // Step 1: Filter by active territorial region (Entidad / Municipio / Localidad)
  const regionFeatures = asset.indexedFeatures.filter((item) => {
    if (filter.cveEnt && item.cveEnt && item.cveEnt !== filter.cveEnt) {
      return false;
    }
    if (
      asset.layerId !== 'entidades' &&
      filter.cveMun &&
      item.cveMun &&
      item.cveMun !== filter.cveMun
    ) {
      return false;
    }
    if (
      (asset.layerId === 'localidades_urbanas' || asset.layerId === 'localidades_rurales') &&
      filter.cveLoc &&
      item.cveLoc &&
      item.cveLoc !== filter.cveLoc
    ) {
      return false;
    }
    if (analyticalAllowedCvegeos && item.cvegeo && !analyticalAllowedCvegeos.has(item.cvegeo)) {
      return false;
    }
    return true;
  });

  // Allow progressive override when user explicitly drills down to a specific entity/municipality
  const regionDrilledDown =
    (asset.layerId === 'municipios' && Boolean(filter.cveEnt)) ||
    ((asset.layerId === 'localidades_urbanas' || asset.layerId === 'localidades_rurales') &&
      Boolean(filter.cveMun));

  if (progressiveEnabled && !regionDrilledDown && zoom < requiredZoom) {
    return {
      features: [],
      totalInRegion: regionFeatures.length,
      deferredByZoom: true,
      requiredZoom,
      truncatedToCap: false,
    };
  }

  // Step 2: Spatial viewport culling
  const inViewport = viewport
    ? regionFeatures.filter((item) => bboxIntersectsViewport(item.bbox, viewport))
    : regionFeatures;

  const cap = MAX_FEATURES_PER_RENDER_PASS[asset.layerId];
  const truncatedToCap = inViewport.length > cap;
  const features = truncatedToCap ? inViewport.slice(0, cap) : inViewport;

  return {
    features,
    totalInRegion: regionFeatures.length,
    deferredByZoom: false,
    requiredZoom,
    truncatedToCap,
  };
}

/**
 * Generates non-overlapping progressive territorial labels based on zoom tier and current viewport.
 */
export function queryProgressiveLabels(
  layers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
  zoom: number,
  viewport: ViewportBounds | null,
  filter: TerritorialFilter,
): ProgressiveLabelItem[] {
  const labels: ProgressiveLabelItem[] = [];
  const maxLabels = zoom >= 11 ? 75 : zoom >= 8 ? 55 : 36;

  const appendFromAsset = (
    asset: LoadedCartographicAsset | undefined,
    tier: ProgressiveLabelItem['tier'],
  ) => {
    if (!asset || labels.length >= maxLabels) return;
    for (const item of asset.indexedFeatures) {
      if (labels.length >= maxLabels) break;
      if (filter.cveEnt && item.cveEnt && item.cveEnt !== filter.cveEnt) continue;
      if (
        tier !== 'entidad' &&
        filter.cveMun &&
        item.cveMun &&
        item.cveMun !== filter.cveMun
      ) {
        continue;
      }
      if (viewport && !bboxIntersectsViewport(item.bbox, viewport)) continue;
      if (!item.name) continue;
      labels.push({
        id: `${tier}-${item.id}`,
        text: item.name,
        lat: item.centroid[0],
        lng: item.centroid[1],
        tier,
      });
    }
  };

  if (zoom <= 7) {
    appendFromAsset(layers.entidades, 'entidad');
  } else if (zoom <= 10) {
    appendFromAsset(layers.municipios, 'municipio');
    if (labels.length === 0) appendFromAsset(layers.entidades, 'entidad');
  } else {
    appendFromAsset(layers.localidades_urbanas, 'localidad_urbana');
    appendFromAsset(layers.localidades_rurales, 'localidad_rural');
    if (labels.length < 15) appendFromAsset(layers.municipios, 'municipio');
  }

  return labels;
}

/**
 * Converts a point-fallback feature (locality without official polygon) into a GeoJSON Point feature.
 */
export function ensurePointFeature(
  feature: TerritorialGeoFeature,
  centroid: [number, number],
): TerritorialGeoFeature {
  if (feature.geometry?.type === 'Point' || feature.geometry?.type === 'MultiPoint') {
    return feature;
  }
  return {
    type: 'Feature',
    properties: feature.properties,
    geometry: {
      type: 'Point',
      coordinates: [centroid[1], centroid[0]],
    },
  };
}
