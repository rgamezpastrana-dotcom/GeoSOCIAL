import { fromUrl, type GeoTIFF, type GeoTIFFImage } from 'geotiff';
import type {
  CensusRecord,
  IndicatorDefinition,
  LoadedTabularDataset,
} from '../../types';

export type RasterUnitKind = 'count_per_pixel' | 'density_per_km2';
export type RasterColorRampId = 'inferno' | 'viridis' | 'ylorrd';
export type DistribucionAoiMode =
  | 'entidad'
  | 'municipio'
  | 'cuenca'
  | 'subcuenca'
  | 'anp'
  | 'poligono_dibujado'
  | 'archivo_externo';

export interface DistribucionLayerMeta {
  id: string;
  productId: string;
  productLabel: string;
  provider: string;
  year: number;
  isProjection: boolean;
  resolutionArcSec: number;
  resolutionLabel: string;
  unitKind: RasterUnitKind;
  unitLabel: string;
  unitVerificationNote: string;
  methodology: string;
  sourceUrl: string;
  sourcePortalUrl: string;
  cogPath: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  tileSize: number;
  overviewCount: number;
  bbox: [number, number, number, number];
  pixelScale: [number, number];
  nodata: number;
  stats: {
    validPixels: number;
    populatedPixels: number;
    rawSum: number;
    maxPixelValue: number;
    p50Positive: number;
    p90Positive: number;
    p99Positive: number;
  };
  nationalSummary: {
    estimatedPopulation: number;
    areaKm2: number;
    densityPerKm2: number;
    inhabitedAreaKm2: number;
    inhabitedAreaPct: number;
  };
}

export interface DistribucionManifest {
  sourceId: string;
  title: string;
  generatedAtIso: string;
  defaultLayerId: string;
  modelingDisclaimer: string;
  zonalMethodDocumentation: string;
  aoiLayers: {
    anp: { path: string; label: string; source: string; count: number };
    cuencas: { path: string; label: string; source: string; count: number };
    subcuencas: { path: string; label: string; source: string; count: number };
  };
  layers: DistribucionLayerMeta[];
}

export interface DistribucionStateBaselineRow {
  cvegeo: string;
  name: string;
  estimatedPopulation: number;
  areaKm2: number;
  densityPerKm2: number;
  inhabitedAreaKm2: number;
  inhabitedAreaPct: number;
}

export interface DistribucionStateBaselines {
  generatedAtIso: string;
  byLayer: Record<string, DistribucionStateBaselineRow[]>;
}

export interface DistribucionBundle {
  manifest: DistribucionManifest;
  stateBaselines: DistribucionStateBaselines;
}

export interface DistribucionAoiFeature {
  id: string;
  name: string;
  subtitle?: string;
  category?: string;
  states?: string;
  region?: string;
  officialAreaKm2?: number;
  firstDecree?: string | null;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  bbox: [number, number, number, number];
}

export interface DistribucionAoiCollection {
  kind: 'anp' | 'cuencas' | 'subcuencas';
  title: string;
  source: string;
  url: string;
  features: DistribucionAoiFeature[];
}

export interface DistribucionDensityBin {
  id: string;
  label: string;
  minDensity: number;
  maxDensity: number | null;
  population: number;
  populationSharePct: number;
  areaKm2: number;
  areaSharePct: number;
}

export interface ClippedRasterPayload {
  width: number;
  height: number;
  minLon: number;
  maxLat: number;
  scaleX: number;
  scaleY: number;
  nodata: number;
  data: Float32Array;
}

export interface DistribucionZonalResult {
  layerId: string;
  layerLabel: string;
  provider: string;
  year: number;
  isProjection: boolean;
  resolutionLabel: string;
  unitKind: RasterUnitKind;
  unitLabel: string;
  unitVerificationNote: string;
  aoiMode: DistribucionAoiMode;
  aoiId: string;
  aoiName: string;
  aoiSubtitle?: string;
  inhabitedThresholdDensity: number;
  estimatedPopulation: number;
  areaKm2: number;
  areaHa: number;
  densityPerKm2: number;
  densityPerHa: number;
  inhabitedAreaKm2: number;
  inhabitedAreaPct: number;
  uninhabitedAreaKm2: number;
  totalPixelsTouched: number;
  validPixels: number;
  populatedPixels: number;
  partialBoundaryPixels: number;
  fractionalPixelSum: number;
  minPixelVal: number | null;
  maxPixelVal: number | null;
  meanPixelVal: number | null;
  medianPixelVal: number | null;
  p90PixelVal: number | null;
  concentrationTop10Pct: number | null;
  distributionBins: DistribucionDensityBin[];
  fractionalMethodDocumentation: string;
  modelingDisclaimer: string;
  computedMs: number;
  clippedRaster?: ClippedRasterPayload;
}

export interface DistribucionPixelSample {
  lon: number;
  lat: number;
  rawValue: number | null;
  unitKind: RasterUnitKind;
  unitLabel: string;
  pixelAreaKm2: number;
  estimatedPixelPopulation: number | null;
  estimatedDensityPerKm2: number | null;
  layerLabel: string;
  year: number;
  resolutionLabel: string;
}

export interface DistribucionMultiLayerComparisonRow {
  layerId: string;
  provider: string;
  productLabel: string;
  year: number;
  isProjection: boolean;
  resolutionLabel: string;
  unitKind: RasterUnitKind;
  unitLabel: string;
  estimatedPopulation: number;
  densityPerKm2: number;
  inhabitedAreaPct: number;
  areaKm2: number;
}

// ============================================================================
// CACHES & MANIFEST LOADING
// ============================================================================

const BASE_PATH = './data/distribucion_espacial';
let bundlePromise: Promise<DistribucionBundle> | null = null;
const aoiCollectionCache = new Map<'anp' | 'cuencas' | 'subcuencas', Promise<DistribucionAoiCollection>>();
const cogTiffCache = new Map<string, Promise<GeoTIFF>>();

export async function loadDistribucionEspacialBundle(): Promise<DistribucionBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const [mRes, sRes] = await Promise.all([
        fetch(`${BASE_PATH}/manifest.json`),
        fetch(`${BASE_PATH}/entidades_resumen.json`),
      ]);
      if (!mRes.ok) {
        throw new Error(`No se pudo cargar el manifiesto raster (${mRes.status}).`);
      }
      const manifest = (await mRes.json()) as DistribucionManifest;
      const stateBaselines: DistribucionStateBaselines = sRes.ok
        ? ((await sRes.json()) as DistribucionStateBaselines)
        : { generatedAtIso: manifest.generatedAtIso, byLayer: {} };
      return { manifest, stateBaselines };
    })();
  }
  return bundlePromise;
}

function computeGeometryBbox(
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon,
): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const poly of polys) {
    for (const ring of poly) {
      for (const coord of ring) {
        const x = coord[0];
        const y = coord[1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return [minX, minY, maxX, maxY];
}

export async function loadDistribucionAoiCollection(
  kind: 'anp' | 'cuencas' | 'subcuencas',
): Promise<DistribucionAoiCollection> {
  const existing = aoiCollectionCache.get(kind);
  if (existing) return existing;

  const p = (async () => {
    const fileName =
      kind === 'anp'
        ? 'aoi_anp.json'
        : kind === 'cuencas'
          ? 'aoi_cuencas.json'
          : 'aoi_subcuencas.json';
    const res = await fetch(`${BASE_PATH}/${fileName}`);
    if (!res.ok) {
      throw new Error(`No se pudo cargar la capa oficial de AOI (${fileName}).`);
    }
    const raw = (await res.json()) as {
      metadata?: { title?: string; source?: string; url?: string };
      features: Array<{
        properties: Record<string, unknown>;
        geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
      }>;
    };

    const features: DistribucionAoiFeature[] = [];
    for (const f of raw.features) {
      if (!f.geometry || (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon')) {
        continue;
      }
      const props = f.properties || {};
      const id = String(props.id ?? '').trim();
      const name = String(props.name ?? id).trim();
      let subtitle = '';
      if (kind === 'anp') {
        subtitle = [props.category, props.states].filter(Boolean).join(' · ');
      } else if (kind === 'cuencas') {
        subtitle = [props.region, props.basinType].filter(Boolean).join(' · ');
      } else {
        subtitle = [props.basin, props.region].filter(Boolean).join(' · ');
      }

      features.push({
        id,
        name,
        subtitle,
        category: props.category ? String(props.category) : props.basinType ? String(props.basinType) : undefined,
        states: props.states ? String(props.states) : undefined,
        region: props.region ? String(props.region) : undefined,
        officialAreaKm2: typeof props.officialAreaKm2 === 'number' ? props.officialAreaKm2 : undefined,
        firstDecree: typeof props.firstDecree === 'string' ? props.firstDecree : null,
        geometry: f.geometry,
        bbox: computeGeometryBbox(f.geometry),
      });
    }

    features.sort((a, b) => a.name.localeCompare(b.name, 'es'));

    return {
      kind,
      title: raw.metadata?.title ?? kind.toUpperCase(),
      source: raw.metadata?.source ?? 'CONABIO / CONANP / CONAGUA',
      url: raw.metadata?.url ?? '',
      features,
    };
  })();

  aoiCollectionCache.set(kind, p);
  return p;
}

// ============================================================================
// INDICATORS & TABULAR BASELINES FOR CHOROPLETH / ANALYTICS INTEGRATION
// ============================================================================

export function buildDistribucionEspacialIndicators(
  activeLayer: DistribucionLayerMeta | null,
): IndicatorDefinition[] {
  const layerSuffix = activeLayer
    ? `${activeLayer.provider} ${activeLayer.year} (${activeLayer.resolutionLabel})`
    : 'WorldPop / GHS-POP';
  const refYear = activeLayer?.year ?? 2020;

  return [
    {
      code: 'DIST_POB_EST',
      label: `Población estimada modelada (${layerSuffix})`,
      shortLabel: 'Población modelada',
      domain: 'distribucion_espacial',
      subgroup: 'Estimación poblacional raster (modelada)',
      unit: 'personas (estimación modelada)',
      format: 'integer',
      description:
        'Población total estimada mediante integración zonal exacta con píxeles fraccionales sobre la capa raster seleccionada. Estimación modelada; no equivale a conteo censal directo del INEGI.',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: `Estimación poblacional modelada — ${layerSuffix}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      referenceYear: refYear,
    },
    {
      code: 'DIST_DENS_KM2',
      label: `Densidad poblacional modelada (${layerSuffix})`,
      shortLabel: 'Densidad modelada',
      domain: 'distribucion_espacial',
      subgroup: 'Densidad y concentración espacial',
      unit: 'hab./km²',
      format: 'decimal',
      description:
        'Razón entre la población estimada modelada y la superficie territorial geodésica WGS84 del área analizada.',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: `Estimación poblacional modelada — ${layerSuffix}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      referenceYear: refYear,
    },
    {
      code: 'DIST_HAB_PCT',
      label: `Proporción de superficie habitada ≥ 1 hab./km² (${layerSuffix})`,
      shortLabel: 'Superficie habitada (%)',
      domain: 'distribucion_espacial',
      subgroup: 'Huella poblacional y territorio habitado',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje de la superficie territorial con densidad modelada igual o superior a 1 habitante por km².',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: `Estimación poblacional modelada — ${layerSuffix}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      referenceYear: refYear,
    },
    {
      code: 'DIST_HAB_KM2',
      label: `Superficie habitada ≥ 1 hab./km² (${layerSuffix})`,
      shortLabel: 'Superficie habitada (km²)',
      domain: 'distribucion_espacial',
      subgroup: 'Huella poblacional y territorio habitado',
      unit: 'km²',
      format: 'decimal',
      description:
        'Extensión territorial geodésica con densidad poblacional modelada ≥ 1 hab./km².',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: `Estimación poblacional modelada — ${layerSuffix}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      referenceYear: refYear,
    },
    {
      code: 'DIST_SUP_KM2',
      label: 'Superficie territorial geodésica WGS84',
      shortLabel: 'Superficie (km²)',
      domain: 'distribucion_espacial',
      subgroup: 'Geometría territorial',
      unit: 'km²',
      format: 'decimal',
      description:
        'Superficie territorial geodésica calculada sobre el elipsoide WGS84 para la unidad analizada.',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: 'Marco Geoestadístico INEGI / Elipsoide WGS84',
      denominatorCode: null,
      isCatalogOfficial: true,
      referenceYear: refYear,
    },
  ];
}

export function buildDistribucionTabularDatasets(
  bundle: DistribucionBundle,
  layerId: string,
): Partial<Record<'nacional' | 'entidad', LoadedTabularDataset>> {
  const layer =
    bundle.manifest.layers.find((l) => l.id === layerId) ?? bundle.manifest.layers[0];
  if (!layer) return {};

  // Fallback to matching 30" baseline if a 15" layer is selected
  const baselineLayerId = bundle.stateBaselines.byLayer[layer.id]
    ? layer.id
    : layer.id === 'ghspop_r2023a_2025_15ss'
      ? 'ghspop_r2023a_2025_30ss'
      : 'worldpop_r2024b_cn_2020_30ss';
  const rows = bundle.stateBaselines.byLayer[baselineLayerId] ?? [];

  const entidadRecords: CensusRecord[] = rows.map((r) => ({
    cvegeo: r.cvegeo,
    cveEnt: r.cvegeo,
    name: r.name,
    entityName: r.name,
    level: 'entidad',
    values: {
      DIST_POB_EST: r.estimatedPopulation,
      DIST_DENS_KM2: r.densityPerKm2,
      DIST_HAB_PCT: r.inhabitedAreaPct,
      DIST_HAB_KM2: r.inhabitedAreaKm2,
      DIST_SUP_KM2: r.areaKm2,
    },
  }));

  const nat = layer.nationalSummary;
  const nacionalRecord: CensusRecord = {
    cvegeo: '00',
    cveEnt: '00',
    name: 'Estados Unidos Mexicanos',
    level: 'nacional',
    values: {
      DIST_POB_EST: nat.estimatedPopulation,
      DIST_DENS_KM2: nat.densityPerKm2,
      DIST_HAB_PCT: nat.inhabitedAreaPct,
      DIST_HAB_KM2: nat.inhabitedAreaKm2,
      DIST_SUP_KM2: nat.areaKm2,
    },
  };

  const indicatorCodes = [
    'DIST_POB_EST',
    'DIST_DENS_KM2',
    'DIST_HAB_PCT',
    'DIST_HAB_KM2',
    'DIST_SUP_KM2',
  ];

  return {
    nacional: {
      id: `distribucion-nacional-${layer.id}`,
      level: 'nacional',
      fileName: layer.cogPath,
      fileSizeBytes: layer.fileSizeBytes,
      loadedAtIso: bundle.manifest.generatedAtIso,
      sourceOrigin: 'hosted',
      recordCount: 1,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: [nacionalRecord],
    },
    entidad: {
      id: `distribucion-entidad-${layer.id}`,
      level: 'entidad',
      fileName: layer.cogPath,
      fileSizeBytes: layer.fileSizeBytes,
      loadedAtIso: bundle.manifest.generatedAtIso,
      sourceOrigin: 'hosted',
      recordCount: entidadRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: entidadRecords,
    },
  };
}

// ============================================================================
// TRUE CLOUD OPTIMIZED GEOTIFF (COG) RANGE READER
// ============================================================================

export async function openCogTiff(layer: DistribucionLayerMeta): Promise<GeoTIFF> {
  const url = `${BASE_PATH}/${layer.cogPath}`;
  let promise = cogTiffCache.get(url);
  if (!promise) {
    // Allow fallback to full file only if server omits 206, otherwise geotiff uses HTTP Range headers!
    promise = fromUrl(url, { allowFullFile: true });
    cogTiffCache.set(url, promise);
  }
  return promise;
}

/**
 * Selects the optimal COG overview IFD for a given Leaflet zoom level so viewport
 * rendering only fetches minimal tiled bytes via HTTP Range requests.
 */
async function selectOverviewImageForZoom(
  tiff: GeoTIFF,
  zoom: number,
  resolutionArcSec: number,
): Promise<GeoTIFFImage> {
  const count = await tiff.getImageCount();
  let targetIdx = 0;
  if (resolutionArcSec <= 15) {
    if (zoom <= 5) targetIdx = Math.min(3, count - 1);
    else if (zoom <= 7) targetIdx = Math.min(2, count - 1);
    else if (zoom <= 9) targetIdx = Math.min(1, count - 1);
    else targetIdx = 0;
  } else {
    if (zoom <= 5) targetIdx = Math.min(2, count - 1);
    else if (zoom <= 7) targetIdx = Math.min(1, count - 1);
    else targetIdx = 0;
  }
  return tiff.getImage(targetIdx);
}

// ============================================================================
// SCIENTIFIC COLOR RAMPS & WEB-MERCATOR ACCURATE RASTER CANVAS RENDERER
// ============================================================================

const COLOR_STOPS: Record<RasterColorRampId, Array<[number, number, number, number]>> = {
  inferno: [
    [0.0, 20, 11, 52],
    [0.2, 87, 16, 110],
    [0.42, 165, 44, 96],
    [0.64, 224, 92, 46],
    [0.84, 250, 175, 32],
    [1.0, 252, 255, 164],
  ],
  viridis: [
    [0.0, 68, 1, 84],
    [0.25, 59, 82, 139],
    [0.5, 33, 145, 140],
    [0.75, 94, 201, 98],
    [1.0, 253, 231, 37],
  ],
  ylorrd: [
    [0.0, 255, 243, 176],
    [0.25, 254, 204, 92],
    [0.5, 253, 141, 60],
    [0.75, 240, 59, 32],
    [1.0, 153, 0, 13],
  ],
};

export function sampleRampRgb(
  rampId: RasterColorRampId,
  t: number,
): [number, number, number] {
  const stops = COLOR_STOPS[rampId] ?? COLOR_STOPS.inferno;
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped >= a[0] && clamped <= b[0]) {
      const span = b[0] - a[0] || 1;
      const f = (clamped - a[0]) / span;
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

export function getRampCssGradient(rampId: RasterColorRampId): string {
  const stops = COLOR_STOPS[rampId] ?? COLOR_STOPS.inferno;
  return `linear-gradient(90deg, ${stops
    .map(([p, r, g, b]) => `rgb(${r},${g},${b}) ${Math.round(p * 100)}%`)
    .join(', ')})`;
}

function latToMercatorY(latDeg: number): number {
  const rad = (Math.max(-85.0511, Math.min(85.0511, latDeg)) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

function mercatorYToLat(mercY: number): number {
  return ((2 * Math.atan(Math.exp(mercY)) - Math.PI / 2) * 180) / Math.PI;
}

export interface RenderedRasterOverlay {
  dataUrl: string;
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
  scaleMax: number;
  ifdLevel: number;
  widthPx: number;
  heightPx: number;
}

/**
 * Reads ONLY the COG overview tiles intersecting the visible map viewport via HTTP Range
 * requests, and projects EPSG:4326 rows accurately into Web Mercator so pixels align
 * crisply with Leaflet vector boundaries across all latitudes of Mexico.
 */
export async function renderCogViewportOverlay(opts: {
  layer: DistribucionLayerMeta;
  viewportBbox: [number, number, number, number]; // [west, south, east, north]
  zoom: number;
  rampId: RasterColorRampId;
  minVisibleValue?: number;
  maxCanvasDim?: number;
}): Promise<RenderedRasterOverlay | null> {
  const { layer, viewportBbox, zoom, rampId, minVisibleValue = 0.25, maxCanvasDim = 760 } = opts;
  const [lMinLon, lMinLat, lMaxLon, lMaxLat] = layer.bbox;
  const west = Math.max(lMinLon, viewportBbox[0]);
  const south = Math.max(lMinLat, viewportBbox[1]);
  const east = Math.min(lMaxLon, viewportBbox[2]);
  const north = Math.min(lMaxLat, viewportBbox[3]);

  if (west >= east || south >= north) return null;

  const tiff = await openCogTiff(layer);
  const img = await selectOverviewImageForZoom(tiff, zoom, layer.resolutionArcSec);
  const imgW = img.getWidth();
  const imgH = img.getHeight();
  const [iMinLon, _iMinLat, _iMaxLon, iMaxLat] = img.getBoundingBox();
  const [resX, resY] = img.getResolution();
  const sX = Math.abs(resX);
  const sY = Math.abs(resY);

  const c0 = Math.max(0, Math.floor((west - iMinLon) / sX));
  const c1 = Math.min(imgW, Math.ceil((east - iMinLon) / sX));
  const r0 = Math.max(0, Math.floor((iMaxLat - north) / sY));
  const r1 = Math.min(imgH, Math.ceil((iMaxLat - south) / sY));
  if (c0 >= c1 || r0 >= r1) return null;

  const winW = c1 - c0;
  const winH = r1 - r0;
  const actualWest = iMinLon + c0 * sX;
  const actualEast = iMinLon + c1 * sX;
  const actualNorth = iMaxLat - r0 * sY;
  const actualSouth = iMaxLat - r1 * sY;

  const rasters = await img.readRasters({
    window: [c0, r0, c1, r1],
    interleave: false,
  });
  const band = rasters[0] as Float32Array | Float64Array;

  // Compute output canvas dimensions preserving Web Mercator aspect ratio
  const mercN = latToMercatorY(actualNorth);
  const mercS = latToMercatorY(actualSouth);
  const mercSpanY = Math.max(1e-6, mercN - mercS);
  const mercSpanX = Math.max(1e-6, ((actualEast - actualWest) * Math.PI) / 180);

  let outW = Math.min(maxCanvasDim, Math.max(winW, 256));
  let outH = Math.round(outW * (mercSpanY / mercSpanX));
  if (outH > maxCanvasDim) {
    outH = maxCanvasDim;
    outW = Math.max(64, Math.round(outH * (mercSpanX / mercSpanY)));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(outW, outH);
  const px = imgData.data;

  // Log1p perceptual stretch anchored to robust high percentile (so cities glow while rural towns stay legible!)
  const scaleMax = Math.max(layer.stats.p99Positive * 3.5, layer.unitKind === 'density_per_km2' ? 2500 : 1200);
  const logDenom = Math.log1p(scaleMax);
  const nodata = layer.nodata;

  for (let py = 0; py < outH; py++) {
    const mercY = mercN - ((py + 0.5) / outH) * mercSpanY;
    const lat = mercatorYToLat(mercY);
    const srcRow = Math.min(winH - 1, Math.max(0, Math.floor((actualNorth - lat) / sY)));
    const srcRowOff = srcRow * winW;
    const dstRowOff = py * outW * 4;

    for (let pxX = 0; pxX < outW; pxX++) {
      const srcCol = Math.min(winW - 1, Math.max(0, Math.floor(((pxX + 0.5) / outW) * winW)));
      const val = band[srcRowOff + srcCol];
      if (!Number.isFinite(val) || val === nodata || val < minVisibleValue) {
        continue; // transparent
      }
      const norm = Math.min(1, Math.log1p(val) / logDenom);
      const [r, g, b] = sampleRampRgb(rampId, norm);
      const o = dstRowOff + pxX * 4;
      px[o] = r;
      px[o + 1] = g;
      px[o + 2] = b;
      // Smoothly ramp opacity for ultra-low values so uninhabited background stays crisp
      px[o + 3] = norm < 0.08 ? Math.round(135 + norm * 1400) : 242;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    bounds: [
      [actualSouth, actualWest],
      [actualNorth, actualEast],
    ],
    scaleMax: Math.round(scaleMax),
    ifdLevel: Math.round(Math.log2(layer.width / imgW)),
    widthPx: outW,
    heightPx: outH,
  };
}

// ============================================================================
// GEODESIC WGS84 PIXEL AREA & PIXEL INSPECTOR
// ============================================================================

const WGS84_A = 6378137.0;
const WGS84_E2 = 0.0066943799901413165;

export function pixelGeodesicAreaKm2(
  latCenterDeg: number,
  dLonDeg: number,
  dLatDeg: number,
): number {
  const phi = (latCenterDeg * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const denom = 1 - WGS84_E2 * sinPhi * sinPhi;
  const N = WGS84_A / Math.sqrt(denom);
  const M = (WGS84_A * (1 - WGS84_E2)) / Math.pow(denom, 1.5);
  const widthM = N * cosPhi * ((dLonDeg * Math.PI) / 180);
  const heightM = M * ((dLatDeg * Math.PI) / 180);
  return Math.abs(widthM * heightM) / 1e6;
}

export async function sampleCogPixelAtLonLat(
  layer: DistribucionLayerMeta,
  lon: number,
  lat: number,
): Promise<DistribucionPixelSample | null> {
  const [minLon, minLat, maxLon, maxLat] = layer.bbox;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return null;

  const tiff = await openCogTiff(layer);
  const img = await tiff.getImage(0); // Native resolution IFD 0
  const [iMinLon, _iMinLat, _iMaxLon, iMaxLat] = img.getBoundingBox();
  const [resX, resY] = img.getResolution();
  const sX = Math.abs(resX);
  const sY = Math.abs(resY);

  const col = Math.floor((lon - iMinLon) / sX);
  const row = Math.floor((iMaxLat - lat) / sY);
  if (col < 0 || col >= img.getWidth() || row < 0 || row >= img.getHeight()) return null;

  const rasters = await img.readRasters({
    window: [col, row, col + 1, row + 1],
    interleave: false,
  });
  const val = (rasters[0] as Float32Array | Float64Array)[0];
  const pixAreaKm2 = pixelGeodesicAreaKm2(lat, sX, sY);
  const valid = Number.isFinite(val) && val !== layer.nodata && val >= 0;

  return {
    lon,
    lat,
    rawValue: valid ? Number(val.toFixed(2)) : null,
    unitKind: layer.unitKind,
    unitLabel: layer.unitLabel,
    pixelAreaKm2: Number(pixAreaKm2.toFixed(4)),
    estimatedPixelPopulation: valid
      ? Number((layer.unitKind === 'count_per_pixel' ? val : val * pixAreaKm2).toFixed(2))
      : null,
    estimatedDensityPerKm2: valid
      ? Number((layer.unitKind === 'count_per_pixel' ? val / pixAreaKm2 : val).toFixed(2))
      : null,
    layerLabel: layer.productLabel,
    year: layer.year,
    resolutionLabel: layer.resolutionLabel,
  };
}

// ============================================================================
// EXACT FRACTIONAL-PIXEL ZONAL STATISTICS ENGINE (SUTHERLAND-HODGMAN + SCANLINE)
// ============================================================================

type Pt = [number, number];

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface PreparedRing {
  pts: Pt[];
  bbox: [number, number, number, number];
  segs: Seg[];
}

interface PreparedPoly {
  bbox: [number, number, number, number];
  outer: PreparedRing;
  holes: PreparedRing[];
}

function buildPreparedRing(coords: number[][]): PreparedRing {
  const pts: Pt[] = coords.map((c) => [c[0], c[1]]);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    if (ax < minX) minX = ax;
    if (ax > maxX) maxX = ax;
    if (ay < minY) minY = ay;
    if (ay > maxY) maxY = ay;
    if (ax === bx && ay === by) continue;
    segs.push({
      ax,
      ay,
      bx,
      by,
      minX: ax < bx ? ax : bx,
      maxX: ax > bx ? ax : bx,
      minY: ay < by ? ay : by,
      maxY: ay > by ? ay : by,
    });
  }
  return { pts, bbox: [minX, minY, maxX, maxY], segs };
}

function preparePolygons(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): PreparedPoly[] {
  const polys: PreparedPoly[] = [];
  const rawPolys =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of rawPolys) {
    if (!rings.length || rings[0].length < 3) continue;
    const outer = buildPreparedRing(rings[0]);
    const holes: PreparedRing[] = [];
    for (let h = 1; h < rings.length; h++) {
      if (rings[h].length >= 3) holes.push(buildPreparedRing(rings[h]));
    }
    polys.push({ bbox: outer.bbox, outer, holes });
  }
  return polys;
}

function clipRingAxis(ring: Pt[], edge: 'left' | 'right' | 'bottom' | 'top', val: number): Pt[] {
  if (ring.length === 0) return [];
  const inside = (p: Pt) => {
    switch (edge) {
      case 'left':
        return p[0] >= val;
      case 'right':
        return p[0] <= val;
      case 'bottom':
        return p[1] >= val;
      case 'top':
        return p[1] <= val;
    }
  };
  const intersect = (a: Pt, b: Pt): Pt => {
    if (edge === 'left' || edge === 'right') {
      const dx = b[0] - a[0];
      const t = dx === 0 ? 0 : (val - a[0]) / dx;
      return [val, a[1] + t * (b[1] - a[1])];
    }
    const dy = b[1] - a[1];
    const t = dy === 0 ? 0 : (val - a[1]) / dy;
    return [a[0] + t * (b[0] - a[0]), val];
  };

  const out: Pt[] = [];
  let prev = ring[ring.length - 1];
  let prevIn = inside(prev);
  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i];
    const currIn = inside(curr);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevIn = currIn;
  }
  return out;
}

function ringAreaDeg2(ring: Pt[]): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(sum) * 0.5;
}

function clipRingToRectArea(ring: Pt[], x0: number, y0: number, x1: number, y1: number): number {
  let r = clipRingAxis(ring, 'left', x0);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'right', x1);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'bottom', y0);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'top', y1);
  if (r.length < 3) return 0;
  return ringAreaDeg2(r);
}

function pointInRingUsingSegs(x: number, y: number, activeSegs: Seg[]): boolean {
  let inside = false;
  for (let i = 0; i < activeSegs.length; i++) {
    const s = activeSegs[i];
    if (s.ay > y !== s.by > y) {
      const xHit = ((s.bx - s.ax) * (y - s.ay)) / (s.by - s.ay) + s.ax;
      if (x < xHit) inside = !inside;
    }
  }
  return inside;
}

function ringOverlapFraction(
  ring: PreparedRing,
  rowSegs: Seg[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cellAreaDeg2: number,
): number {
  if (x1 < ring.bbox[0] || x0 > ring.bbox[2]) return 0;
  let touchesEdge = false;
  for (let i = 0; i < rowSegs.length; i++) {
    const s = rowSegs[i];
    if (s.maxX >= x0 && s.minX <= x1) {
      touchesEdge = true;
      break;
    }
  }
  if (!touchesEdge) {
    return pointInRingUsingSegs((x0 + x1) * 0.5, (y0 + y1) * 0.5, rowSegs) ? 1 : 0;
  }
  const area = clipRingToRectArea(ring.pts, x0, y0, x1, y1);
  return Math.min(1, Math.max(0, area / cellAreaDeg2));
}

const DENSITY_CLASS_DEFS: Array<{
  id: string;
  label: string;
  minDensity: number;
  maxDensity: number | null;
}> = [
  { id: 'uninhabited', label: '< 1 hab./km²', minDensity: 0, maxDensity: 1 },
  { id: 'very_low', label: '1 – 10 hab./km²', minDensity: 1, maxDensity: 10 },
  { id: 'low', label: '10 – 50 hab./km²', minDensity: 10, maxDensity: 50 },
  { id: 'rural_dense', label: '50 – 300 hab./km²', minDensity: 50, maxDensity: 300 },
  { id: 'periurban', label: '300 – 1,500 hab./km²', minDensity: 300, maxDensity: 1500 },
  { id: 'urban', label: '1,500 – 5,000 hab./km²', minDensity: 1500, maxDensity: 5000 },
  { id: 'urban_high', label: '> 5,000 hab./km²', minDensity: 5000, maxDensity: null },
];

export async function computeDistribucionZonalStats(opts: {
  layer: DistribucionLayerMeta;
  manifest: DistribucionManifest;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  aoiMode: DistribucionAoiMode;
  aoiId: string;
  aoiName: string;
  aoiSubtitle?: string;
  inhabitedThresholdDensity: number;
  includeClippedRaster?: boolean;
}): Promise<DistribucionZonalResult> {
  const t0 = performance.now();
  const {
    layer,
    manifest,
    geometry,
    aoiMode,
    aoiId,
    aoiName,
    aoiSubtitle,
    inhabitedThresholdDensity,
    includeClippedRaster = true,
  } = opts;

  const polys = preparePolygons(geometry);
  let gMinX = Infinity,
    gMinY = Infinity,
    gMaxX = -Infinity,
    gMaxY = -Infinity;
  for (const p of polys) {
    if (p.bbox[0] < gMinX) gMinX = p.bbox[0];
    if (p.bbox[1] < gMinY) gMinY = p.bbox[1];
    if (p.bbox[2] > gMaxX) gMaxX = p.bbox[2];
    if (p.bbox[3] > gMaxY) gMaxY = p.bbox[3];
  }

  // Open COG and read ONLY the AOI bbox window from IFD 0 (native full resolution) via HTTP Range!
  const tiff = await openCogTiff(layer);
  const img = await tiff.getImage(0);
  const imgW = img.getWidth();
  const imgH = img.getHeight();
  const [iMinLon, _iMinLat, _iMaxLon, iMaxLat] = img.getBoundingBox();
  const [resX, resY] = img.getResolution();
  const sX = Math.abs(resX);
  const sY = Math.abs(resY);

  const c0 = Math.max(0, Math.floor((gMinX - iMinLon) / sX));
  const c1 = Math.min(imgW, Math.ceil((gMaxX - iMinLon) / sX));
  const r0 = Math.max(0, Math.floor((iMaxLat - gMaxY) / sY));
  const r1 = Math.min(imgH, Math.ceil((iMaxLat - gMinY) / sY));

  const winW = Math.max(0, c1 - c0);
  const winH = Math.max(0, r1 - r0);

  if (winW === 0 || winH === 0 || polys.length === 0) {
    return {
      layerId: layer.id,
      layerLabel: layer.productLabel,
      provider: layer.provider,
      year: layer.year,
      isProjection: layer.isProjection,
      resolutionLabel: layer.resolutionLabel,
      unitKind: layer.unitKind,
      unitLabel: layer.unitLabel,
      unitVerificationNote: layer.unitVerificationNote,
      aoiMode,
      aoiId,
      aoiName,
      aoiSubtitle,
      inhabitedThresholdDensity,
      estimatedPopulation: 0,
      areaKm2: 0,
      areaHa: 0,
      densityPerKm2: 0,
      densityPerHa: 0,
      inhabitedAreaKm2: 0,
      inhabitedAreaPct: 0,
      uninhabitedAreaKm2: 0,
      totalPixelsTouched: 0,
      validPixels: 0,
      populatedPixels: 0,
      partialBoundaryPixels: 0,
      fractionalPixelSum: 0,
      minPixelVal: null,
      maxPixelVal: null,
      meanPixelVal: null,
      medianPixelVal: null,
      p90PixelVal: null,
      concentrationTop10Pct: null,
      distributionBins: DENSITY_CLASS_DEFS.map((b) => ({
        ...b,
        population: 0,
        populationSharePct: 0,
        areaKm2: 0,
        areaSharePct: 0,
      })),
      fractionalMethodDocumentation: manifest.zonalMethodDocumentation,
      modelingDisclaimer: manifest.modelingDisclaimer,
      computedMs: Math.round(performance.now() - t0),
    };
  }

  const rasters = await img.readRasters({
    window: [c0, r0, c1, r1],
    interleave: false,
  });
  const band = rasters[0] as Float32Array | Float64Array;

  // Optionally prepare clipped raster buffer for real GeoTIFF download (cap size safely at 6M pixels)
  const canExportClip = includeClippedRaster && winW * winH <= 6_000_000;
  const clippedData = canExportClip ? new Float32Array(winW * winH) : null;
  if (clippedData) clippedData.fill(layer.nodata);

  const cellAreaDeg2 = sX * sY;
  const binPop = new Float64Array(DENSITY_CLASS_DEFS.length);
  const binArea = new Float64Array(DENSITY_CLASS_DEFS.length);

  let estPop = 0;
  let totalAreaKm2 = 0;
  let inhabitedAreaKm2 = 0;
  let totalPixelsTouched = 0;
  let validPixels = 0;
  let populatedPixels = 0;
  let partialBoundaryPixels = 0;
  let fractionalPixelSum = 0;
  let minPixelVal = Infinity;
  let maxPixelVal = -Infinity;
  let sumPixelValWeighted = 0;

  const inhabitedCells: Array<{ density: number; pop: number; area: number }> = [];
  const sampledRawVals: number[] = [];
  const sampleStride = winW * winH > 120_000 ? Math.ceil((winW * winH) / 120_000) : 1;

  for (let ry = 0; ry < winH; ry++) {
    const absRow = r0 + ry;
    const y1 = iMaxLat - absRow * sY;
    const y0 = y1 - sY;
    const latMid = (y0 + y1) * 0.5;
    const pixAreaKm2 = pixelGeodesicAreaKm2(latMid, sX, sY);

    const rowItems: Array<{ poly: PreparedPoly; outerRowSegs: Seg[]; holeRowSegs: Seg[][] }> = [];
    for (const p of polys) {
      if (p.bbox[1] > y1 || p.bbox[3] < y0) continue;
      const outerRowSegs = p.outer.segs.filter((s) => s.maxY >= y0 && s.minY <= y1);
      const holeRowSegs = p.holes.map((h) => h.segs.filter((s) => s.maxY >= y0 && s.minY <= y1));
      rowItems.push({ poly: p, outerRowSegs, holeRowSegs });
    }
    if (rowItems.length === 0) continue;

    const rowOff = ry * winW;
    for (let rx = 0; rx < winW; rx++) {
      const absCol = c0 + rx;
      const x0 = iMinLon + absCol * sX;
      const x1 = x0 + sX;

      let frac = 0;
      for (let k = 0; k < rowItems.length; k++) {
        const item = rowItems[k];
        if (x1 < item.poly.bbox[0] || x0 > item.poly.bbox[2]) continue;
        const outerFrac = ringOverlapFraction(
          item.poly.outer,
          item.outerRowSegs,
          x0,
          y0,
          x1,
          y1,
          cellAreaDeg2,
        );
        if (outerFrac <= 0) continue;
        let holeFrac = 0;
        for (let h = 0; h < item.poly.holes.length; h++) {
          holeFrac += ringOverlapFraction(
            item.poly.holes[h],
            item.holeRowSegs[h],
            x0,
            y0,
            x1,
            y1,
            cellAreaDeg2,
          );
        }
        frac += Math.max(0, outerFrac - holeFrac);
      }

      if (frac <= 1e-7) continue;
      if (frac > 1) frac = 1;

      totalPixelsTouched++;
      fractionalPixelSum += frac;
      if (frac < 0.999) partialBoundaryPixels++;

      const areaContribution = pixAreaKm2 * frac;
      totalAreaKm2 += areaContribution;

      const idx = rowOff + rx;
      const v = band[idx];
      if (!Number.isFinite(v) || v === layer.nodata || v < 0) {
        binArea[0] += areaContribution;
        continue;
      }

      validPixels++;
      if (clippedData) clippedData[idx] = v;

      // STRICT UNIT VERIFICATION: count_per_pixel vs density_per_km2
      const popContribution =
        layer.unitKind === 'count_per_pixel' ? v * frac : v * pixAreaKm2 * frac;
      const densityVal = layer.unitKind === 'count_per_pixel' ? v / pixAreaKm2 : v;

      estPop += popContribution;
      sumPixelValWeighted += v * frac;
      if (v < minPixelVal) minPixelVal = v;
      if (v > maxPixelVal) maxPixelVal = v;
      if (idx % sampleStride === 0) sampledRawVals.push(v);

      // Threshold comparison: > 0 when threshold === 0, otherwise >= threshold (hab./km²)
      const isInhabited =
        inhabitedThresholdDensity <= 0
          ? densityVal > 0
          : densityVal >= inhabitedThresholdDensity;
      if (isInhabited) {
        inhabitedAreaKm2 += areaContribution;
        populatedPixels++;
        if (inhabitedCells.length < 250_000) {
          inhabitedCells.push({ density: densityVal, pop: popContribution, area: areaContribution });
        }
      }

      // Assign density class bin
      let binIdx = 0;
      for (let b = 0; b < DENSITY_CLASS_DEFS.length; b++) {
        const def = DENSITY_CLASS_DEFS[b];
        if (
          densityVal >= def.minDensity &&
          (def.maxDensity === null || densityVal < def.maxDensity)
        ) {
          binIdx = b;
          break;
        }
      }
      binPop[binIdx] += popContribution;
      binArea[binIdx] += areaContribution;
    }
  }

  sampledRawVals.sort((a, b) => a - b);
  const quantile = (q: number) =>
    sampledRawVals.length > 0
      ? Number(
          sampledRawVals[Math.min(sampledRawVals.length - 1, Math.floor(sampledRawVals.length * q))].toFixed(2),
        )
      : null;

  // Concentration: % of AOI population living in the densest 10% of inhabited area
  let concentrationTop10Pct: number | null = null;
  if (inhabitedCells.length >= 5 && estPop > 0 && inhabitedAreaKm2 > 0) {
    inhabitedCells.sort((a, b) => b.density - a.density);
    const targetArea = inhabitedAreaKm2 * 0.1;
    let accArea = 0;
    let accPop = 0;
    for (const cell of inhabitedCells) {
      if (accArea + cell.area <= targetArea) {
        accArea += cell.area;
        accPop += cell.pop;
      } else {
        const rem = Math.max(0, targetArea - accArea);
        accPop += cell.pop * (cell.area > 0 ? rem / cell.area : 0);
        break;
      }
    }
    concentrationTop10Pct = Number(Math.min(100, (accPop / estPop) * 100).toFixed(1));
  }

  const distributionBins: DistribucionDensityBin[] = DENSITY_CLASS_DEFS.map((def, i) => ({
    ...def,
    population: Math.round(binPop[i]),
    populationSharePct: estPop > 0 ? Number(((binPop[i] / estPop) * 100).toFixed(2)) : 0,
    areaKm2: Number(binArea[i].toFixed(2)),
    areaSharePct: totalAreaKm2 > 0 ? Number(((binArea[i] / totalAreaKm2) * 100).toFixed(2)) : 0,
  }));

  return {
    layerId: layer.id,
    layerLabel: layer.productLabel,
    provider: layer.provider,
    year: layer.year,
    isProjection: layer.isProjection,
    resolutionLabel: layer.resolutionLabel,
    unitKind: layer.unitKind,
    unitLabel: layer.unitLabel,
    unitVerificationNote: layer.unitVerificationNote,
    aoiMode,
    aoiId,
    aoiName,
    aoiSubtitle,
    inhabitedThresholdDensity,
    estimatedPopulation: Math.round(estPop),
    areaKm2: Number(totalAreaKm2.toFixed(2)),
    areaHa: Number((totalAreaKm2 * 100).toFixed(1)),
    densityPerKm2: totalAreaKm2 > 0 ? Number((estPop / totalAreaKm2).toFixed(2)) : 0,
    densityPerHa: totalAreaKm2 > 0 ? Number((estPop / (totalAreaKm2 * 100)).toFixed(4)) : 0,
    inhabitedAreaKm2: Number(inhabitedAreaKm2.toFixed(2)),
    inhabitedAreaPct:
      totalAreaKm2 > 0 ? Number(((inhabitedAreaKm2 / totalAreaKm2) * 100).toFixed(2)) : 0,
    uninhabitedAreaKm2: Number(Math.max(0, totalAreaKm2 - inhabitedAreaKm2).toFixed(2)),
    totalPixelsTouched,
    validPixels,
    populatedPixels,
    partialBoundaryPixels,
    fractionalPixelSum: Number(fractionalPixelSum.toFixed(2)),
    minPixelVal: validPixels > 0 ? Number(minPixelVal.toFixed(2)) : null,
    maxPixelVal: validPixels > 0 ? Number(maxPixelVal.toFixed(2)) : null,
    meanPixelVal:
      validPixels > 0 && fractionalPixelSum > 0
        ? Number((sumPixelValWeighted / fractionalPixelSum).toFixed(2))
        : null,
    medianPixelVal: quantile(0.5),
    p90PixelVal: quantile(0.9),
    concentrationTop10Pct,
    distributionBins,
    fractionalMethodDocumentation: manifest.zonalMethodDocumentation,
    modelingDisclaimer: manifest.modelingDisclaimer,
    computedMs: Math.round(performance.now() - t0),
    clippedRaster: clippedData
      ? {
          width: winW,
          height: winH,
          minLon: iMinLon + c0 * sX,
          maxLat: iMaxLat - r0 * sY,
          scaleX: sX,
          scaleY: sY,
          nodata: layer.nodata,
          data: clippedData,
        }
      : undefined,
  };
}

/**
 * Computes multi-year & cross-product comparison over the exact same AOI polygon
 * using the 30" layers (fast range reads) so the user can compare WorldPop vs. GHS-POP
 * and temporal evolution (2000–2030) on ANY municipality, ANP, basin, or drawn polygon!
 */
export async function computeAoiMultiLayerComparison(opts: {
  manifest: DistribucionManifest;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  aoiMode: DistribucionAoiMode;
  aoiId: string;
  aoiName: string;
  inhabitedThresholdDensity: number;
}): Promise<DistribucionMultiLayerComparisonRow[]> {
  const { manifest, geometry, aoiMode, aoiId, aoiName, inhabitedThresholdDensity } = opts;
  const candidateIds = [
    'worldpop_unadj_2000_30ss',
    'worldpop_unadj_2010_30ss',
    'worldpop_unadj_2015_30ss',
    'worldpop_unadj_2020_30ss',
    'worldpop_density_2020_30ss',
    'worldpop_r2024b_cn_2015_30ss',
    'worldpop_r2024b_cn_2020_30ss',
    'worldpop_r2024b_cn_2025_30ss',
    'worldpop_r2024b_cn_2030_30ss',
    'ghspop_r2023a_2025_30ss',
  ];

  const layers = candidateIds
    .map((id) => manifest.layers.find((l) => l.id === id))
    .filter((l): l is DistribucionLayerMeta => Boolean(l));

  const results: DistribucionMultiLayerComparisonRow[] = [];
  for (const layer of layers) {
    const z = await computeDistribucionZonalStats({
      layer,
      manifest,
      geometry,
      aoiMode,
      aoiId,
      aoiName,
      inhabitedThresholdDensity,
      includeClippedRaster: false,
    });
    results.push({
      layerId: layer.id,
      provider: layer.provider,
      productLabel: layer.productLabel,
      year: layer.year,
      isProjection: layer.isProjection,
      resolutionLabel: layer.resolutionLabel,
      unitKind: layer.unitKind,
      unitLabel: layer.unitLabel,
      estimatedPopulation: z.estimatedPopulation,
      densityPerKm2: z.densityPerKm2,
      inhabitedAreaPct: z.inhabitedAreaPct,
      areaKm2: z.areaKm2,
    });
  }
  return results;
}

// ============================================================================
// SAFE CLIENT-SIDE GEOJSON & KML AOI PARSER
// ============================================================================

export function parseAoiUploadFile(
  rawText: string,
  fileName: string,
): {
  ok: boolean;
  error?: string;
  aoi?: DistribucionAoiFeature;
} {
  const lower = fileName.trim().toLowerCase();
  const baseName = fileName.replace(/\.(geo)?json$|\.kml$/i, '').trim() || 'Polígono importado';

  if (lower.endsWith('.kml') || rawText.trimStart().startsWith('<?xml') || rawText.includes('<kml')) {
    try {
      const parser = new DOMParser();
      const xml = parser.parseFromString(rawText, 'application/xml');
      if (xml.querySelector('parsererror')) {
        return { ok: false, error: 'El archivo KML no tiene una estructura XML válida.' };
      }

      const polygons: number[][][][] = [];
      const polygonEls = Array.from(xml.getElementsByTagName('Polygon'));

      const parseCoordsText = (txt: string): number[][] => {
        const ring: number[][] = [];
        const tokens = txt.trim().split(/\s+/);
        for (const tok of tokens) {
          const parts = tok.split(',');
          if (parts.length >= 2) {
            const lon = Number(parts[0]);
            const lat = Number(parts[1]);
            if (Number.isFinite(lon) && Number.isFinite(lat)) {
              ring.push([lon, lat]);
            }
          }
        }
        if (ring.length >= 3) {
          const first = ring[0];
          const last = ring[ring.length - 1];
          if (first[0] !== last[0] || first[1] !== last[1]) {
            ring.push([first[0], first[1]]);
          }
        }
        return ring;
      };

      for (const polyEl of polygonEls) {
        const outerEl = polyEl.getElementsByTagName('outerBoundaryIs')[0];
        const outerCoordsEl = outerEl?.getElementsByTagName('coordinates')[0];
        if (!outerCoordsEl?.textContent) continue;
        const outerRing = parseCoordsText(outerCoordsEl.textContent);
        if (outerRing.length < 4) continue;
        const rings: number[][][] = [outerRing];

        const innerEls = Array.from(polyEl.getElementsByTagName('innerBoundaryIs'));
        for (const inner of innerEls) {
          const innerCoordsEl = inner.getElementsByTagName('coordinates')[0];
          if (!innerCoordsEl?.textContent) continue;
          const hole = parseCoordsText(innerCoordsEl.textContent);
          if (hole.length >= 4) rings.push(hole);
        }
        polygons.push(rings);
      }

      if (polygons.length === 0) {
        return {
          ok: false,
          error: 'El archivo KML no contiene polígonos (<Polygon><outerBoundaryIs><coordinates>).',
        };
      }

      const docName =
        xml.getElementsByTagName('Placemark')[0]?.getElementsByTagName('name')[0]?.textContent?.trim() ||
        xml.getElementsByTagName('Document')[0]?.getElementsByTagName('name')[0]?.textContent?.trim() ||
        baseName;

      const geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon =
        polygons.length === 1
          ? { type: 'Polygon', coordinates: polygons[0] }
          : { type: 'MultiPolygon', coordinates: polygons };

      const bbox = computeGeometryBbox(geometry);
      if (bbox[2] < -120 || bbox[0] > -84 || bbox[3] < 12 || bbox[1] > 35) {
        return {
          ok: false,
          error:
            'El polígono KML se encuentra fuera de la cobertura geográfica de México (WGS84 lon -118.4 a -86.7, lat 14.5 a 32.8).',
        };
      }

      return {
        ok: true,
        aoi: {
          id: `kml-${Date.now()}`,
          name: docName,
          subtitle: `Archivo KML importado (${fileName} · ${polygons.length} polígono${polygons.length > 1 ? 's' : ''})`,
          geometry,
          bbox,
        },
      };
    } catch {
      return { ok: false, error: 'Error al interpretar el archivo KML.' };
    }
  }

  // GeoJSON / JSON parsing
  try {
    const parsed = JSON.parse(rawText) as {
      type?: string;
      features?: Array<{ properties?: Record<string, unknown>; geometry?: GeoJSON.Geometry }>;
      geometry?: GeoJSON.Geometry;
      properties?: Record<string, unknown>;
      coordinates?: unknown;
    };

    const polygons: number[][][][] = [];
    let detectedName = '';

    const collectGeom = (g?: GeoJSON.Geometry | null) => {
      if (!g) return;
      if (g.type === 'Polygon') {
        polygons.push(g.coordinates);
      } else if (g.type === 'MultiPolygon') {
        for (const p of g.coordinates) polygons.push(p);
      } else if (g.type === 'GeometryCollection') {
        for (const sub of g.geometries) collectGeom(sub);
      }
    };

    if (parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
      for (const f of parsed.features) {
        collectGeom(f.geometry);
        if (!detectedName && f.properties) {
          const cand =
            f.properties.NOMBRE ?? f.properties.NOMGEO ?? f.properties.name ?? f.properties.Name;
          if (typeof cand === 'string' && cand.trim()) detectedName = cand.trim();
        }
      }
    } else if (parsed.type === 'Feature' && parsed.geometry) {
      collectGeom(parsed.geometry);
      if (parsed.properties) {
        const cand =
          parsed.properties.NOMBRE ??
          parsed.properties.NOMGEO ??
          parsed.properties.name ??
          parsed.properties.Name;
        if (typeof cand === 'string' && cand.trim()) detectedName = cand.trim();
      }
    } else if (parsed.type === 'Polygon' || parsed.type === 'MultiPolygon') {
      collectGeom(parsed as unknown as GeoJSON.Polygon | GeoJSON.MultiPolygon);
    }

    if (polygons.length === 0) {
      return {
        ok: false,
        error:
          'El archivo GeoJSON no contiene geometrías de tipo Polygon o MultiPolygon en coordenadas WGS84 (EPSG:4326).',
      };
    }

    const geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon =
      polygons.length === 1
        ? { type: 'Polygon', coordinates: polygons[0] }
        : { type: 'MultiPolygon', coordinates: polygons };
    const bbox = computeGeometryBbox(geometry);
    if (bbox[2] < -120 || bbox[0] > -84 || bbox[3] < 12 || bbox[1] > 35) {
      return {
        ok: false,
        error:
          'El polígono GeoJSON está fuera de la cobertura de México (verifique que use coordenadas geográficas WGS84 EPSG:4326 y no metros UTM/CCL).',
      };
    }

    return {
      ok: true,
      aoi: {
        id: `geojson-${Date.now()}`,
        name: detectedName || baseName,
        subtitle: `Archivo GeoJSON importado (${fileName} · ${polygons.length} polígono${polygons.length > 1 ? 's' : ''})`,
        geometry,
        bbox,
      },
    };
  } catch {
    return { ok: false, error: 'El archivo seleccionado no es un GeoJSON ni un KML válido.' };
  }
}

// ============================================================================
// REAL BINARY IEEE-754 FLOAT32 GEOTIFF WRITER (CLIENT-SIDE AOI EXPORT)
// ============================================================================

/**
 * Encodes a clipped AOI Float32 raster as a standards-compliant GeoTIFF (.tif)
 * with EPSG:4326 WGS84 GeoKeys, ModelPixelScaleTag, ModelTiepointTag, and GDAL_NODATA.
 * Compatible with QGIS, ArcGIS, GDAL, rasterio, and terra/stars in R.
 */
export function encodeClippedFloat32GeoTiff(payload: ClippedRasterPayload): Blob {
  const { width, height, minLon, maxLat, scaleX, scaleY, nodata, data } = payload;
  const pixelBytes = new Uint8Array(data.buffer, data.byteOffset, width * height * 4);
  const nodataStr = `${nodata}\0`;
  const nodataBytes = new TextEncoder().encode(nodataStr);

  const pixelScale = new Float64Array([scaleX, scaleY, 0]);
  const tiepoint = new Float64Array([0, 0, 0, minLon, maxLat, 0]);
  const geoKeys = new Uint16Array([
    1, 1, 0, 3,
    1024, 0, 1, 2,
    1025, 0, 1, 1,
    2048, 0, 1, 4326,
  ]);

  interface Tag {
    tag: number;
    type: number;
    count: number;
    inlineVal?: number;
    extraBytes?: Uint8Array;
  }

  const tags: Tag[] = [
    { tag: 256, type: 4, count: 1, inlineVal: width },
    { tag: 257, type: 4, count: 1, inlineVal: height },
    { tag: 258, type: 3, count: 1, inlineVal: 32 },
    { tag: 259, type: 3, count: 1, inlineVal: 1 }, // Uncompressed (universally readable everywhere)
    { tag: 262, type: 3, count: 1, inlineVal: 1 }, // MinIsBlack
    { tag: 273, type: 4, count: 1, inlineVal: 0 }, // StripOffsets (filled below)
    { tag: 277, type: 3, count: 1, inlineVal: 1 }, // SamplesPerPixel
    { tag: 278, type: 4, count: 1, inlineVal: height }, // RowsPerStrip
    { tag: 279, type: 4, count: 1, inlineVal: pixelBytes.byteLength }, // StripByteCounts
    { tag: 284, type: 3, count: 1, inlineVal: 1 }, // PlanarConfiguration
    { tag: 339, type: 3, count: 1, inlineVal: 3 }, // SampleFormat = IEEE Float
    { tag: 33550, type: 12, count: 3, extraBytes: new Uint8Array(pixelScale.buffer) },
    { tag: 33922, type: 12, count: 6, extraBytes: new Uint8Array(tiepoint.buffer) },
    { tag: 34735, type: 3, count: geoKeys.length, extraBytes: new Uint8Array(geoKeys.buffer) },
    { tag: 42113, type: 2, count: nodataBytes.length, extraBytes: nodataBytes },
  ];

  tags.sort((a, b) => a.tag - b.tag);

  const align2 = (n: number) => (n % 2 === 0 ? n : n + 1);
  const ifdStart = 8;
  let cursor = ifdStart + 2 + tags.length * 12 + 4;
  const extraOffsets = new Map<number, number>();
  for (const t of tags) {
    if (t.extraBytes) {
      cursor = align2(cursor);
      extraOffsets.set(t.tag, cursor);
      cursor += t.extraBytes.byteLength;
    }
  }
  cursor = align2(cursor);
  const stripOffset = cursor;
  const totalBytes = stripOffset + pixelBytes.byteLength;

  const stripTag = tags.find((t) => t.tag === 273);
  if (stripTag) stripTag.inlineVal = stripOffset;

  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Little-endian TIFF header
  u8[0] = 0x49;
  u8[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdStart, true);

  let p = ifdStart;
  view.setUint16(p, tags.length, true);
  p += 2;
  for (const t of tags) {
    view.setUint16(p, t.tag, true);
    view.setUint16(p + 2, t.type, true);
    view.setUint32(p + 4, t.count, true);
    if (t.extraBytes) {
      const off = extraOffsets.get(t.tag)!;
      view.setUint32(p + 8, off, true);
      u8.set(t.extraBytes, off);
    } else {
      view.setUint32(p + 8, t.inlineVal ?? 0, true);
    }
    p += 12;
  }
  view.setUint32(p, 0, true); // next IFD = 0
  u8.set(pixelBytes, stripOffset);

  return new Blob([buf], { type: 'image/tiff' });
}

// ============================================================================
// CSV EXPORTER WITH FULL METADATA & METHODOLOGICAL DOCUMENTATION
// ============================================================================

export function buildDistribucionZonalCsv(
  result: DistribucionZonalResult,
  multiLayerRows?: DistribucionMultiLayerComparisonRow[],
): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [
    '# GeoSOCIAL México — Distribución espacial de la población (Estimación poblacional modelada)',
    `# Área de interés,${esc(result.aoiName)}`,
    `# Tipo de delimitación,${esc(result.aoiMode)}`,
    `# Producto raster,${esc(result.layerLabel)}`,
    `# Fuente oficial,${esc(result.provider)}`,
    `# Año,${result.year}${result.isProjection ? ' (Proyección modelada)' : ' (Estimación modelada)'}`,
    `# Resolución espacial,${esc(result.resolutionLabel)}`,
    `# Unidades verificadas del raster,${esc(`${result.unitLabel} (${result.unitKind})`)}`,
    `# Verificación de unidades,${esc(result.unitVerificationNote)}`,
    `# Método de píxeles fraccionales,${esc(result.fractionalMethodDocumentation)}`,
    `# Aviso metodológico,${esc(result.modelingDisclaimer)}`,
    '',
    'Sección,Indicador,Valor,Unidad',
    `Resumen zonal,Población estimada modelada,${result.estimatedPopulation},habitantes (estimación modelada)`,
    `Resumen zonal,Superficie territorial geodésica WGS84,${result.areaKm2},km²`,
    `Resumen zonal,Superficie territorial en hectáreas,${result.areaHa},ha`,
    `Resumen zonal,Densidad poblacional modelada,${result.densityPerKm2},hab./km²`,
    `Resumen zonal,Densidad poblacional por hectárea,${result.densityPerHa},hab./ha`,
    `Resumen zonal,Umbral de superficie habitada,${result.inhabitedThresholdDensity},hab./km²`,
    `Resumen zonal,Superficie habitada,${result.inhabitedAreaKm2},km²`,
    `Resumen zonal,Proporción de superficie habitada,${result.inhabitedAreaPct},%`,
    `Resumen zonal,Superficie no habitada (< umbral),${result.uninhabitedAreaKm2},km²`,
    `Resumen zonal,Píxeles totales intersectados,${result.totalPixelsTouched},píxeles`,
    `Resumen zonal,Píxeles parciales en borde (ponderación fraccional),${result.partialBoundaryPixels},píxeles`,
    `Resumen zonal,Suma de pesos fraccionales de píxeles,${result.fractionalPixelSum},píxeles equivalentes`,
    `Resumen zonal,Valor mínimo de píxel,${result.minPixelVal ?? 'N/D'},${result.unitLabel}`,
    `Resumen zonal,Mediana de píxel,${result.medianPixelVal ?? 'N/D'},${result.unitLabel}`,
    `Resumen zonal,Percentil 90 de píxel,${result.p90PixelVal ?? 'N/D'},${result.unitLabel}`,
    `Resumen zonal,Valor máximo de píxel,${result.maxPixelVal ?? 'N/D'},${result.unitLabel}`,
    `Resumen zonal,Concentración en el 10% más denso de la superficie habitada,${result.concentrationTop10Pct ?? 'N/D'},% de población`,
    '',
    'Clase de densidad,Población estimada,Participación poblacional (%),Superficie (km²),Participación territorial (%)',
    ...result.distributionBins.map(
      (b) =>
        `${esc(b.label)},${b.population},${b.populationSharePct},${b.areaKm2},${b.areaSharePct}`,
    ),
  ];

  if (multiLayerRows && multiLayerRows.length > 0) {
    lines.push(
      '',
      'Comparación multitemporal y entre fuentes sobre la misma AOI',
      'Fuente,Producto,Año,Resolución,Unidades,Población estimada,Densidad (hab./km²),Superficie habitada (%)',
      ...multiLayerRows.map(
        (r) =>
          `${esc(r.provider)},${esc(r.productLabel)},${r.year},${esc(r.resolutionLabel)},${esc(r.unitLabel)},${r.estimatedPopulation},${r.densityPerKm2},${r.inhabitedAreaPct}`,
      ),
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}
