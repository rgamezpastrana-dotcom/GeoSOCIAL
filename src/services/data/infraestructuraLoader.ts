import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
} from '../../types';

export type InfraCategoryId =
  | 'hospitales'
  | 'clinicas'
  | 'escuelas'
  | 'comercio'
  | 'industria'
  | 'servicios';

export interface InfraCategoryMeta {
  id: InfraCategoryId;
  index: number;
  label: string;
  shortLabel: string;
  sourceLabel: string;
  color: string;
  strokeColor: string;
}

export const INFRA_CATEGORIES: InfraCategoryMeta[] = [
  {
    id: 'hospitales',
    index: 0,
    label: 'Hospitales',
    shortLabel: 'Hospitales',
    sourceLabel: 'DGIS CLUES',
    color: '#b91c1c',
    strokeColor: '#7f1d1d',
  },
  {
    id: 'clinicas',
    index: 1,
    label: 'Clínicas y centros de salud',
    shortLabel: 'Clínicas / CS',
    sourceLabel: 'DGIS CLUES',
    color: '#0f766e',
    strokeColor: '#115e59',
  },
  {
    id: 'escuelas',
    index: 2,
    label: 'Escuelas',
    shortLabel: 'Escuelas',
    sourceLabel: 'SEP CCT',
    color: '#1d4ed8',
    strokeColor: '#1e3a8a',
  },
  {
    id: 'comercio',
    index: 3,
    label: 'Establecimientos comerciales',
    shortLabel: 'Comercio',
    sourceLabel: 'INEGI DENUE',
    color: '#b45309',
    strokeColor: '#78350f',
  },
  {
    id: 'industria',
    index: 4,
    label: 'Establecimientos industriales',
    shortLabel: 'Industria',
    sourceLabel: 'INEGI DENUE',
    color: '#6d28d9',
    strokeColor: '#4c1d95',
  },
  {
    id: 'servicios',
    index: 5,
    label: 'Servicios',
    shortLabel: 'Servicios',
    sourceLabel: 'INEGI DENUE',
    color: '#0369a1',
    strokeColor: '#0c4a6e',
  },
];

export const INFRA_CATEGORY_BY_ID: Record<InfraCategoryId, InfraCategoryMeta> = Object.fromEntries(
  INFRA_CATEGORIES.map((c) => [c.id, c]),
) as Record<InfraCategoryId, InfraCategoryMeta>;

export const INFRA_CATEGORY_BY_INDEX: InfraCategoryMeta[] = [...INFRA_CATEGORIES].sort(
  (a, b) => a.index - b.index,
);

export const INFRA_BUFFER_RADIUS_OPTIONS_KM = [1, 3, 5, 10, 15, 25] as const;

export const INFRA_STRAIGHT_LINE_DISCLAIMER =
  'Todas las distancias y áreas de influencia se calculan en línea recta (fórmula geodésica Haversine sobre WGS84) y NO representan distancias viales ni tiempos reales de desplazamiento por carretera.';

export interface InfraUnitRecord {
  cvegeo: string;
  cveEnt: string;
  name: string;
  entityName: string;
  pob: number | null;
  hosp: number;
  clin: number;
  saludTot: number;
  saludInst: {
    ssaImssb: number;
    imss: number;
    issste: number;
    priv: number;
    otras: number;
  };
  /** [Primer nivel, Segundo nivel, Tercer nivel] */
  saludNivel: [number, number, number];
  escTot: number;
  escPub: number;
  escPriv: number;
  /** Escuelas activas SEP con sostenimiento vacío/no especificado (no imputadas como públicas ni privadas) */
  escSostNoEsp?: number;
  escBasica: number;
  escMediaSup: number;
  escSuperior: number;
  escInmuebles: number;
  denCom: number;
  denInd: number;
  denServ: number;
  denTot: number;
  ceUe: number | null;
  cePo: number | null;
  cePbt: number | null;
  ceVacb: number | null;
  ceUeCom: number | null;
  ceUeInd: number | null;
  ceUeServ: number | null;
  /** Estado de publicación CE 2024: 'ok', 'confidential' (Art. 38 Ley SNIEG) o 'unavailable' */
  ceStatus?: 'ok' | 'confidential' | 'unavailable';
  /** Sectores SCIAN con celdas suprimidas por confidencialidad estadística (Art. 38 Ley SNIEG) */
  ceConfSectors?: string[];
  escX1k: number | null;
  saludX10k: number | null;
  hospX100k: number | null;
  ueX1k: number | null;
  distHospKm: number | null;
  distSaludKm: number | null;
  distEscKm: number | null;
  /** % población cubierta a [1, 3, 5, 10, 15] km en línea recta de cualquier unidad CLUES */
  covSalud: (number | null)[];
  /** % población cubierta a [5, 10, 15, 25, 50] km en línea recta de un hospital CLUES */
  covHosp: (number | null)[];
  /** % población cubierta a [1, 3, 5, 10] km en línea recta de una escuela SEP */
  covEsc: (number | null)[];
}

export interface InfraNacEntFile {
  healthRadiiKm: number[];
  hospRadiiKm: number[];
  escRadiiKm: number[];
  units: Record<string, InfraUnitRecord>;
}

export interface InfraMunicipiosFile {
  count: number;
  healthRadiiKm: number[];
  hospRadiiKm: number[];
  escRadiiKm: number[];
  units: Record<string, InfraUnitRecord>;
}

export interface InfraManifest {
  schemaVersion: string;
  sourceId: 'infraestructura_servicios_economia';
  title: string;
  institutions: string[];
  officialUrls: {
    denue: string;
    clues: string;
    sep: string;
    censosEconomicos: string;
  };
  referencePeriod: string;
  entityCount: number;
  municipalityCount: number;
  tileCount: number;
  totalGeoreferencedPoints: number;
  totalTilesSizeMb: number;
  nationalTotals: {
    poblacionBase2020: number;
    hospitalesClues: number;
    clinicasClues: number;
    saludTotalClues: number;
    escuelasSepCct: number;
    escuelasSepPublicas?: number;
    escuelasSepPrivadas?: number;
    escuelasSepSostNoEsp?: number;
    plantelesSepGeoref: number;
    denueComercioUniverso: number;
    denueIndustriaUniverso: number;
    denueServiciosUniverso: number;
    ce2024UnidadesEconomicas: number;
    ce2024PersonalOcupado: number;
    ce2024ValorAgregadoMdp: number;
    ce2024MunicipiosTotalConfidencial?: number;
    ce2024MunicipiosSinPublicacion?: number;
    escuelasPorMilHab: number | null;
    saludPorDiezMilHab: number | null;
    distMediaHospKm: number | null;
    distMediaSaludKm: number | null;
    distMediaEscKm: number | null;
    coberturaSalud5kmPct: number | null;
    coberturaHosp15kmPct: number | null;
    coberturaEsc3kmPct: number | null;
    iterLocalidadesEvaluadas: number;
  };
  pointLayerCoverage: Record<InfraCategoryId, string>;
  methodologicalNotes: string[];
}

export interface InfraTileIndexEntry {
  id: string;
  /** [southLat, westLon, northLat, eastLon] */
  bbox: [number, number, number, number];
  /** [centerLat, centerLon] */
  center: [number, number];
  counts: Record<InfraCategoryId, number>;
  total: number;
  locs: number;
  bytes: number;
}

export interface InfraTileIndexFile {
  tileDeg: number;
  categories: InfraCategoryId[];
  tileCount: number;
  totalPoints: number;
  totalBytes: number;
  tiles: InfraTileIndexEntry[];
}

/**
 * Compact wire format emitted per spatial tile:
 * [lat, lon, catIdx, officialId, name, cveMun, subLabel, orgOrSize]
 */
export type InfraPointTuple = [number, number, number, string, string, string, string, string];

export interface InfraPoint {
  lat: number;
  lon: number;
  category: InfraCategoryId;
  catIndex: number;
  id: string;
  name: string;
  cveMun: string;
  subLabel: string;
  orgOrSize: string;
}

export interface InfraTileBundle {
  id: string;
  bbox: [number, number, number, number];
  points: InfraPointTuple[];
  /** Localities >= 50 hab from ITER 2020: [lat, lon, pob] */
  locs: [number, number, number][];
}

export interface InfraViewportBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface InfraClusterItem {
  isCluster: boolean;
  lat: number;
  lon: number;
  count: number;
  dominantCategory: InfraCategoryId;
  categoryCounts: Partial<Record<InfraCategoryId, number>>;
  point?: InfraPoint;
}

export interface InfraNearestResult {
  category: InfraCategoryId;
  distanceKm: number;
  point: InfraPoint;
}

export interface InfraBufferResult {
  lat: number;
  lon: number;
  radiusKm: number;
  estimatedPopulation: number;
  localitiesInside: number;
  countsByCategory: Record<InfraCategoryId, number>;
  totalFacilitiesInside: number;
  tilesEvaluated: number;
}

// ---------------------------------------------------------------------------
// Hosted static asset loaders with in-memory LRU tile cache (zero API Key)
// ---------------------------------------------------------------------------
let manifestCache: InfraManifest | null = null;
let nacEntCache: InfraNacEntFile | null = null;
let munCache: InfraMunicipiosFile | null = null;
let tileIndexCache: InfraTileIndexFile | null = null;
const tileMemoryCache = new Map<string, InfraTileBundle>();
const tileInFlight = new Map<string, Promise<InfraTileBundle | null>>();
const MAX_CACHED_TILES = 28;

async function fetchJsonStrict<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: 'force-cache' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al cargar ${path}`);
  }
  const text = await res.text();
  if (text.trimStart().startsWith('<')) {
    throw new Error(`Respuesta HTML inesperada al cargar ${path}`);
  }
  return JSON.parse(text) as T;
}

export async function loadInfraManifest(): Promise<InfraManifest> {
  if (manifestCache) return manifestCache;
  manifestCache = await fetchJsonStrict<InfraManifest>('./data/infraestructura/manifest.json');
  return manifestCache;
}

export async function loadInfraNacEnt(): Promise<InfraNacEntFile> {
  if (nacEntCache) return nacEntCache;
  nacEntCache = await fetchJsonStrict<InfraNacEntFile>(
    './data/infraestructura/nacional_entidades.json',
  );
  return nacEntCache;
}

export async function loadInfraMunicipios(): Promise<InfraMunicipiosFile> {
  if (munCache) return munCache;
  munCache = await fetchJsonStrict<InfraMunicipiosFile>('./data/infraestructura/municipios.json');
  return munCache;
}

export async function loadInfraTileIndex(): Promise<InfraTileIndexFile> {
  if (tileIndexCache) return tileIndexCache;
  tileIndexCache = await fetchJsonStrict<InfraTileIndexFile>(
    './data/infraestructura/tile_index.json',
  );
  return tileIndexCache;
}

export async function loadInfraTile(tileId: string): Promise<InfraTileBundle | null> {
  const cached = tileMemoryCache.get(tileId);
  if (cached) {
    // Refresh LRU position
    tileMemoryCache.delete(tileId);
    tileMemoryCache.set(tileId, cached);
    return cached;
  }

  const inflight = tileInFlight.get(tileId);
  if (inflight) return inflight;

  const promise = fetchJsonStrict<InfraTileBundle>(`./data/infraestructura/tiles/${tileId}.json`)
    .then((bundle) => {
      tileMemoryCache.set(tileId, bundle);
      while (tileMemoryCache.size > MAX_CACHED_TILES) {
        const oldestKey = tileMemoryCache.keys().next().value;
        if (!oldestKey) break;
        tileMemoryCache.delete(oldestKey);
      }
      tileInFlight.delete(tileId);
      return bundle;
    })
    .catch(() => {
      tileInFlight.delete(tileId);
      return null;
    });

  tileInFlight.set(tileId, promise);
  return promise;
}

export function getCachedInfraTile(tileId: string): InfraTileBundle | undefined {
  return tileMemoryCache.get(tileId);
}

// ---------------------------------------------------------------------------
// Spatial Engine: Haversine, tile intersection, grid clustering, buffers
// ---------------------------------------------------------------------------
const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;
  const a =
    Math.sin(dLat * 0.5) * Math.sin(dLat * 0.5) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon * 0.5) * Math.sin(dLon * 0.5);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function findIntersectingTiles(
  tileIndex: InfraTileIndexFile,
  bounds: InfraViewportBounds,
  padDeg = 0.05,
): InfraTileIndexEntry[] {
  const s = bounds.south - padDeg;
  const w = bounds.west - padDeg;
  const n = bounds.north + padDeg;
  const e = bounds.east + padDeg;

  return tileIndex.tiles.filter((tile) => {
    const [ts, tw, tn, te] = tile.bbox;
    return tn >= s && ts <= n && te >= w && tw <= e;
  });
}

export function findTilesWithinRadius(
  tileIndex: InfraTileIndexFile,
  lat: number,
  lon: number,
  radiusKm: number,
): InfraTileIndexEntry[] {
  const dLat = radiusKm / 111.0 + 0.1;
  const cosLat = Math.max(0.25, Math.cos(lat * DEG_TO_RAD));
  const dLon = radiusKm / (111.0 * cosLat) + 0.1;
  return findIntersectingTiles(
    tileIndex,
    {
      south: lat - dLat,
      north: lat + dLat,
      west: lon - dLon,
      east: lon + dLon,
    },
    0,
  );
}

export function tupleToInfraPoint(t: InfraPointTuple): InfraPoint {
  const meta = INFRA_CATEGORY_BY_INDEX[t[2]] ?? INFRA_CATEGORIES[0];
  return {
    lat: t[0],
    lon: t[1],
    catIndex: t[2],
    category: meta.id,
    id: t[3],
    name: t[4],
    cveMun: t[5],
    subLabel: t[6],
    orgOrSize: t[7],
  };
}

/**
 * Fast viewport-scoped spatial grid clustering (O(N)) without external dependencies.
 * Never attempts to render thousands of raw DOM markers simultaneously.
 */
export function clusterInfraPoints(
  tiles: InfraTileBundle[],
  enabledCategories: Record<InfraCategoryId, boolean>,
  zoom: number,
  bounds: InfraViewportBounds,
  maxIndividualPoints = 360,
): {
  items: InfraClusterItem[];
  visibleRawPoints: number;
} {
  const allowedIndices = new Set<number>();
  for (const cat of INFRA_CATEGORIES) {
    if (enabledCategories[cat.id]) allowedIndices.add(cat.index);
  }
  if (allowedIndices.size === 0 || tiles.length === 0) {
    return { items: [], visibleRawPoints: 0 };
  }

  const latPad = (bounds.north - bounds.south) * 0.08;
  const lonPad = (bounds.east - bounds.west) * 0.08;
  const minLat = bounds.south - latPad;
  const maxLat = bounds.north + latPad;
  const minLon = bounds.west - lonPad;
  const maxLon = bounds.east + lonPad;

  // Determine grid cell size in degrees proportional to viewport span and zoom
  const showRaw = zoom >= 14;
  const spanLat = Math.max(0.02, bounds.north - bounds.south);
  const spanLon = Math.max(0.02, bounds.east - bounds.west);
  const gridDivisor = zoom >= 12 ? 15 : zoom >= 10 ? 12 : 10;
  const cellLat = spanLat / gridDivisor;
  const cellLon = spanLon / gridDivisor;

  interface Bucket {
    sumLat: number;
    sumLon: number;
    count: number;
    catCounts: number[];
    sampleTuple: InfraPointTuple;
  }

  const buckets = new Map<string, Bucket>();
  const rawCollected: InfraPointTuple[] = [];
  let visibleRawPoints = 0;

  for (const tile of tiles) {
    const pts = tile.points;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!allowedIndices.has(p[2])) continue;
      const lat = p[0];
      const lon = p[1];
      if (lat < minLat || lat > maxLat || lon < minLon || lon > maxLon) continue;
      visibleRawPoints++;

      if (showRaw && rawCollected.length < maxIndividualPoints) {
        rawCollected.push(p);
      }

      const gx = Math.floor(lat / cellLat);
      const gy = Math.floor(lon / cellLon);
      const key = `${gx}:${gy}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          sumLat: lat,
          sumLon: lon,
          count: 1,
          catCounts: [0, 0, 0, 0, 0, 0],
          sampleTuple: p,
        };
        b.catCounts[p[2]] = 1;
        buckets.set(key, b);
      } else {
        b.sumLat += lat;
        b.sumLon += lon;
        b.count += 1;
        b.catCounts[p[2]] += 1;
      }
    }
  }

  if (showRaw && visibleRawPoints <= maxIndividualPoints) {
    const items: InfraClusterItem[] = rawCollected.map((t) => {
      const pt = tupleToInfraPoint(t);
      return {
        isCluster: false,
        lat: pt.lat,
        lon: pt.lon,
        count: 1,
        dominantCategory: pt.category,
        categoryCounts: { [pt.category]: 1 },
        point: pt,
      };
    });
    return { items, visibleRawPoints };
  }

  const items: InfraClusterItem[] = [];
  for (const b of buckets.values()) {
    if (b.count === 1) {
      const pt = tupleToInfraPoint(b.sampleTuple);
      items.push({
        isCluster: false,
        lat: pt.lat,
        lon: pt.lon,
        count: 1,
        dominantCategory: pt.category,
        categoryCounts: { [pt.category]: 1 },
        point: pt,
      });
    } else {
      let bestIdx = 0;
      let bestVal = -1;
      const catCounts: Partial<Record<InfraCategoryId, number>> = {};
      for (let c = 0; c < 6; c++) {
        if (b.catCounts[c] > 0) {
          const cid = INFRA_CATEGORY_BY_INDEX[c].id;
          catCounts[cid] = b.catCounts[c];
          if (b.catCounts[c] > bestVal) {
            bestVal = b.catCounts[c];
            bestIdx = c;
          }
        }
      }
      items.push({
        isCluster: true,
        lat: b.sumLat / b.count,
        lon: b.sumLon / b.count,
        count: b.count,
        dominantCategory: INFRA_CATEGORY_BY_INDEX[bestIdx].id,
        categoryCounts: catCounts,
      });
    }
  }

  return { items, visibleRawPoints };
}

export function computeNearestFacilitiesFromPoint(
  lat: number,
  lon: number,
  tiles: InfraTileBundle[],
  enabledCategories?: Record<InfraCategoryId, boolean>,
): InfraNearestResult[] {
  const bestDist: (number | null)[] = [null, null, null, null, null, null];
  const bestTuple: (InfraPointTuple | null)[] = [null, null, null, null, null, null];

  for (const tile of tiles) {
    const pts = tile.points;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const ci = p[2];
      const catId = INFRA_CATEGORY_BY_INDEX[ci]?.id;
      if (!catId) continue;
      if (enabledCategories && !enabledCategories[catId]) continue;

      const d = haversineDistanceKm(lat, lon, p[0], p[1]);
      const cur = bestDist[ci];
      if (cur === null || d < cur) {
        bestDist[ci] = d;
        bestTuple[ci] = p;
      }
    }
  }

  const results: InfraNearestResult[] = [];
  for (let c = 0; c < 6; c++) {
    const dist = bestDist[c];
    const tup = bestTuple[c];
    if (dist !== null && tup !== null) {
      results.push({
        category: INFRA_CATEGORY_BY_INDEX[c].id,
        distanceKm: Number(dist.toFixed(2)),
        point: tupleToInfraPoint(tup),
      });
    }
  }
  return results;
}

export function computeBufferCoverageFromPoint(
  lat: number,
  lon: number,
  radiusKm: number,
  tiles: InfraTileBundle[],
): InfraBufferResult {
  const dLatBound = radiusKm / 110.5 + 0.02;
  const cosLat = Math.max(0.25, Math.cos(lat * DEG_TO_RAD));
  const dLonBound = radiusKm / (110.5 * cosLat) + 0.02;

  const counts: Record<InfraCategoryId, number> = {
    hospitales: 0,
    clinicas: 0,
    escuelas: 0,
    comercio: 0,
    industria: 0,
    servicios: 0,
  };
  let totalFacilitiesInside = 0;
  let estimatedPopulation = 0;
  let localitiesInside = 0;

  for (const tile of tiles) {
    for (let i = 0; i < tile.points.length; i++) {
      const p = tile.points[i];
      if (Math.abs(p[0] - lat) > dLatBound || Math.abs(p[1] - lon) > dLonBound) continue;
      if (haversineDistanceKm(lat, lon, p[0], p[1]) <= radiusKm) {
        const catId = INFRA_CATEGORY_BY_INDEX[p[2]]?.id;
        if (catId) {
          counts[catId] += 1;
          totalFacilitiesInside += 1;
        }
      }
    }
    for (let j = 0; j < tile.locs.length; j++) {
      const loc = tile.locs[j];
      if (Math.abs(loc[0] - lat) > dLatBound || Math.abs(loc[1] - lon) > dLonBound) continue;
      if (haversineDistanceKm(lat, lon, loc[0], loc[1]) <= radiusKm) {
        estimatedPopulation += loc[2];
        localitiesInside += 1;
      }
    }
  }

  return {
    lat,
    lon,
    radiusKm,
    estimatedPopulation,
    localitiesInside,
    countsByCategory: counts,
    totalFacilitiesInside,
    tilesEvaluated: tiles.length,
  };
}

// ---------------------------------------------------------------------------
// Choropleth Indicator Definitions & Tabular Dataset Builders
// ---------------------------------------------------------------------------
export function buildInfraestructuraIndicators(): IndicatorDefinition[] {
  const levels: CensusTerritorialScope[] = ['nacional', 'entidad', 'municipio'];
  return [
    {
      code: 'INF_SALUD_X10K',
      label: 'Unidades de salud por cada 10,000 habitantes (CLUES)',
      shortLabel: 'Salud / 10,000 hab.',
      domain: 'infraestructura_economia',
      subgroup: 'Tasas de infraestructura',
      unit: 'unidades / 10,000 hab.',
      format: 'decimal',
      description:
        'Total de establecimientos médicos en operación del Catálogo CLUES (hospitales, clínicas y centros de salud) por cada 10,000 habitantes (población base ITER 2020).',
      territorialLevels: levels,
      referenceUniverse: 'Unidades CLUES en operación / Población ITER 2020',
      denominatorCode: null,
      derivedFormula: '(Unidades CLUES en operación / Población total 2020) × 10,000',
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_ESC_X1K',
      label: 'Escuelas activas por cada 1,000 habitantes (SEP CCT)',
      shortLabel: 'Escuelas / 1,000 hab.',
      domain: 'infraestructura_economia',
      subgroup: 'Tasas de infraestructura',
      unit: 'escuelas / 1,000 hab.',
      format: 'decimal',
      description:
        'Total de escuelas activas del Catálogo Nacional de Centros de Trabajo (SEP, corte abierto 2018-02) por cada 1,000 habitantes (población base ITER 2020).',
      territorialLevels: levels,
      referenceUniverse: 'Centros de trabajo escolares SEP activos (corte 2018-02) / Población ITER 2020',
      denominatorCode: null,
      derivedFormula: '(Escuelas activas SEP / Población total 2020) × 1,000',
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2018,
    },
    {
      code: 'INF_HOSP_X100K',
      label: 'Hospitales por cada 100,000 habitantes (CLUES)',
      shortLabel: 'Hospitales / 100,000 hab.',
      domain: 'infraestructura_economia',
      subgroup: 'Tasas de infraestructura',
      unit: 'hospitales / 100,000 hab.',
      format: 'decimal',
      description:
        'Establecimientos CLUES en operación de tipo hospitalización por cada 100,000 habitantes (población base ITER 2020).',
      territorialLevels: levels,
      referenceUniverse: 'Hospitales CLUES en operación / Población ITER 2020',
      denominatorCode: null,
      derivedFormula: '(Hospitales CLUES / Población total 2020) × 100,000',
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_UE_X1K',
      label: 'Unidades económicas por cada 1,000 habitantes (CE 2024)',
      shortLabel: 'Unidades econ. / 1,000 hab.',
      domain: 'infraestructura_economia',
      subgroup: 'Actividad económica (CE 2024)',
      unit: 'UE / 1,000 hab.',
      format: 'decimal',
      description:
        'Unidades económicas censadas en los Censos Económicos 2024 del INEGI (resultados definitivos, periodo de referencia económica 2023) por cada 1,000 habitantes (población base ITER 2020).',
      territorialLevels: levels,
      referenceUniverse: 'Censos Económicos 2024 INEGI (ref. 2023) / Población ITER 2020',
      denominatorCode: null,
      derivedFormula: '(Unidades económicas CE 2024 / Población total 2020) × 1,000',
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2024,
    },
    {
      code: 'INF_CE_UE',
      label: 'Unidades económicas totales (Censos Económicos 2024)',
      shortLabel: 'Unidades económicas (CE 2024)',
      domain: 'infraestructura_economia',
      subgroup: 'Actividad económica (CE 2024)',
      unit: 'establecimientos',
      format: 'integer',
      description:
        'Total de unidades económicas (establecimientos) registradas por el INEGI en los Censos Económicos 2024 (resultados definitivos, ref. económica 2023).',
      territorialLevels: levels,
      referenceUniverse: 'Censos Económicos 2024 (INEGI, ref. 2023)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2024,
    },
    {
      code: 'INF_CE_PO',
      label: 'Personal ocupado total en unidades económicas (CE 2024)',
      shortLabel: 'Personal ocupado (CE 2024)',
      domain: 'infraestructura_economia',
      subgroup: 'Actividad económica (CE 2024)',
      unit: 'personas',
      format: 'integer',
      description:
        'Personal ocupado total (variable H001A) en las unidades económicas censadas en los Censos Económicos 2024 (ref. económica 2023). Los municipios con confidencialidad estadística (Art. 38 Ley SNIEG) conservan valor confidencial sin imputar cero.',
      territorialLevels: levels,
      referenceUniverse: 'Censos Económicos 2024 (INEGI, ref. 2023)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2024,
    },
    {
      code: 'INF_CE_VACB',
      label: 'Valor agregado censal bruto (VACB · CE 2024)',
      shortLabel: 'Valor agregado (MDP)',
      domain: 'infraestructura_economia',
      subgroup: 'Actividad económica (CE 2024)',
      unit: 'millones de pesos',
      format: 'decimal',
      description:
        'Valor agregado censal bruto (variable A131A) generado en 2023 según los Censos Económicos 2024 del INEGI, en millones de pesos. Los valores protegidos por Art. 38 de la Ley del SNIEG se preservan como confidenciales.',
      territorialLevels: levels,
      referenceUniverse: 'Censos Económicos 2024 (INEGI, ref. 2023)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2024,
    },
    {
      code: 'INF_CE_PBT',
      label: 'Producción bruta total (CE 2024)',
      shortLabel: 'Producción bruta (MDP)',
      domain: 'infraestructura_economia',
      subgroup: 'Actividad económica (CE 2024)',
      unit: 'millones de pesos',
      format: 'decimal',
      description:
        'Producción bruta total (variable A111A) referida al año 2023 en los Censos Económicos 2024 del INEGI, en millones de pesos. Los valores protegidos por confidencialidad estadística se preservan sin imputar cero.',
      territorialLevels: levels,
      referenceUniverse: 'Censos Económicos 2024 (INEGI, ref. 2023)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2024,
    },
    {
      code: 'INF_DIST_HOSP_KM',
      label: 'Distancia media en línea recta al hospital más cercano (km)',
      shortLabel: 'Dist. hospital (km línea recta)',
      domain: 'infraestructura_economia',
      subgroup: 'Distancias en línea recta (Haversine)',
      unit: 'km (línea recta)',
      format: 'decimal',
      description:
        'Distancia geodésica promedio en línea recta (ponderada por población de localidades ITER 2020) al hospital CLUES en operación más cercano. NO equivale a distancia ni tiempo de traslado por carretera.',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 vs. Hospitales CLUES',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: false,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_DIST_SALUD_KM',
      label: 'Distancia media en línea recta a unidad de salud más cercana (km)',
      shortLabel: 'Dist. salud (km línea recta)',
      domain: 'infraestructura_economia',
      subgroup: 'Distancias en línea recta (Haversine)',
      unit: 'km (línea recta)',
      format: 'decimal',
      description:
        'Distancia geodésica promedio en línea recta (ponderada por población ITER 2020) a la unidad médica CLUES más cercana (hospital, clínica o centro de salud). NO equivale a ruta vial.',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 vs. Unidades CLUES',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: false,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_DIST_ESC_KM',
      label: 'Distancia media en línea recta a escuela más cercana (km)',
      shortLabel: 'Dist. escuela (km línea recta)',
      domain: 'infraestructura_economia',
      subgroup: 'Distancias en línea recta (Haversine)',
      unit: 'km (línea recta)',
      format: 'decimal',
      description:
        'Distancia geodésica promedio en línea recta (ponderada por población ITER 2020) al plantel escolar SEP georreferenciado más cercano (corte abierto 2018-02). NO equivale a distancia ni tiempo vial.',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 vs. Escuelas SEP CCT (corte 2018-02)',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: false,
      institutionalSource: 'inegi',
      referenceYear: 2018,
    },
    {
      code: 'INF_COB_SALUD_5KM',
      label: 'Cobertura poblacional aproximada a ≤ 5 km de unidad de salud (%)',
      shortLabel: 'Cobertura salud ≤ 5 km (%)',
      domain: 'infraestructura_economia',
      subgroup: 'Áreas de influencia (buffers)',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje aproximado de población residente en localidades del ITER 2020 ubicadas dentro de un radio en línea recta de 5 km respecto a alguna unidad de salud CLUES.',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 (área de influencia geodésica 5 km)',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_COB_HOSP_15KM',
      label: 'Cobertura poblacional aproximada a ≤ 15 km de hospital (%)',
      shortLabel: 'Cobertura hospital ≤ 15 km (%)',
      domain: 'infraestructura_economia',
      subgroup: 'Áreas de influencia (buffers)',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje aproximado de población residente en localidades del ITER 2020 ubicadas dentro de un radio en línea recta de 15 km respecto a un hospital CLUES en operación.',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 (área de influencia geodésica 15 km)',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_COB_ESC_3KM',
      label: 'Cobertura poblacional aproximada a ≤ 3 km de escuela (%)',
      shortLabel: 'Cobertura escuela ≤ 3 km (%)',
      domain: 'infraestructura_economia',
      subgroup: 'Áreas de influencia (buffers)',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje aproximado de población residente en localidades del ITER 2020 ubicadas dentro de un radio en línea recta de 3 km respecto a un plantel escolar SEP georreferenciado (corte abierto 2018-02).',
      territorialLevels: levels,
      referenceUniverse: 'Localidades habitadas ITER 2020 (área de influencia geodésica 3 km · SEP 2018-02)',
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'inegi',
      referenceYear: 2018,
    },
    {
      code: 'INF_HOSP',
      label: 'Hospitales en operación (CLUES)',
      shortLabel: 'Hospitales (CLUES)',
      domain: 'infraestructura_economia',
      subgroup: 'Infraestructura de salud y educación',
      unit: 'hospitales',
      format: 'integer',
      description:
        'Total de establecimientos de hospitalización en operación registrados en el Catálogo CLUES de la DGIS / Secretaría de Salud.',
      territorialLevels: levels,
      referenceUniverse: 'Catálogo CLUES (DGIS / Secretaría de Salud)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_CLIN',
      label: 'Clínicas y centros de salud en operación (CLUES)',
      shortLabel: 'Clínicas y CS (CLUES)',
      domain: 'infraestructura_economia',
      subgroup: 'Infraestructura de salud y educación',
      unit: 'unidades',
      format: 'integer',
      description:
        'Total de unidades de consulta externa, apoyo y asistencia social en operación registradas en el Catálogo CLUES.',
      territorialLevels: levels,
      referenceUniverse: 'Catálogo CLUES (DGIS / Secretaría de Salud)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_SALUD_TOT',
      label: 'Unidades de salud totales en operación (CLUES)',
      shortLabel: 'Total salud (CLUES)',
      domain: 'infraestructura_economia',
      subgroup: 'Infraestructura de salud y educación',
      unit: 'unidades de salud',
      format: 'integer',
      description:
        'Suma de hospitales, clínicas, centros de salud y unidades de apoyo en operación en el Catálogo CLUES.',
      territorialLevels: levels,
      referenceUniverse: 'Catálogo CLUES (DGIS / Secretaría de Salud)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_ESC_TOT',
      label: 'Escuelas activas (SEP Catálogo CCT)',
      shortLabel: 'Escuelas (SEP)',
      domain: 'infraestructura_economia',
      subgroup: 'Infraestructura de salud y educación',
      unit: 'escuelas',
      format: 'integer',
      description:
        'Total de centros de trabajo escolares activos publicados por la Secretaría de Educación Pública (SEP, corte abierto 2018-02; incluye registros sin coordenadas válidas en agregados municipales y clasifica por separado los 48 CCT con sostenimiento no especificado).',
      territorialLevels: levels,
      referenceUniverse: 'Catálogo Nacional de Centros de Trabajo (SEP, corte abierto 2018-02)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2018,
    },
    {
      code: 'INF_DEN_COM',
      label: 'Establecimientos comerciales (DENUE)',
      shortLabel: 'Comercio (DENUE)',
      domain: 'infraestructura_economia',
      subgroup: 'Directorio DENUE por sector',
      unit: 'establecimientos',
      format: 'integer',
      description:
        'Total de establecimientos del sector comercio (SCIAN 43 y 46) en el universo del Directorio Estadístico Nacional de Unidades Económicas (DENUE) del INEGI.',
      territorialLevels: levels,
      referenceUniverse: 'INEGI DENUE 11/2026 (universo completo)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_DEN_IND',
      label: 'Establecimientos industriales (DENUE)',
      shortLabel: 'Industria (DENUE)',
      domain: 'infraestructura_economia',
      subgroup: 'Directorio DENUE por sector',
      unit: 'establecimientos',
      format: 'integer',
      description:
        'Total de establecimientos industriales (minería, energía, construcción y manufacturas SCIAN 21–33) en el universo DENUE 11/2026 del INEGI.',
      territorialLevels: levels,
      referenceUniverse: 'INEGI DENUE 11/2026 (universo completo)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
    {
      code: 'INF_DEN_SERV',
      label: 'Establecimientos de servicios (DENUE)',
      shortLabel: 'Servicios (DENUE)',
      domain: 'infraestructura_economia',
      subgroup: 'Directorio DENUE por sector',
      unit: 'establecimientos',
      format: 'integer',
      description:
        'Total de establecimientos de servicios privados no financieros, transporte, financieros, profesionales, alojamiento y otros (SCIAN 48–54, 56, 71–81; excluye 55, 61, 62 y 93) en el universo DENUE 11/2026 del INEGI.',
      territorialLevels: levels,
      referenceUniverse: 'INEGI DENUE 11/2026 (universo completo; excl. SCIAN 11, 55, 61, 62 y 93)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2026,
    },
  ];
}

function unitToValues(u: InfraUnitRecord): Record<string, number | null> {
  return {
    POBTOT: u.pob,
    INF_SALUD_X10K: u.saludX10k,
    INF_ESC_X1K: u.escX1k,
    INF_HOSP_X100K: u.hospX100k,
    INF_UE_X1K: u.ueX1k,
    INF_CE_UE: u.ceUe,
    INF_CE_PO: u.cePo,
    INF_CE_VACB: u.ceVacb,
    INF_CE_PBT: u.cePbt,
    INF_DIST_HOSP_KM: u.distHospKm,
    INF_DIST_SALUD_KM: u.distSaludKm,
    INF_DIST_ESC_KM: u.distEscKm,
    INF_COB_SALUD_5KM: u.covSalud?.[2] ?? null,
    INF_COB_HOSP_15KM: u.covHosp?.[2] ?? null,
    INF_COB_ESC_3KM: u.covEsc?.[1] ?? null,
    INF_HOSP: u.hosp,
    INF_CLIN: u.clin,
    INF_SALUD_TOT: u.saludTot,
    INF_ESC_TOT: u.escTot,
    INF_DEN_COM: u.denCom,
    INF_DEN_IND: u.denInd,
    INF_DEN_SERV: u.denServ,
  };
}

function unitToCellStatuses(
  u: InfraUnitRecord,
): Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'> | undefined {
  const statuses: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'> = {};
  const vals = unitToValues(u);
  const ceConfCodes = new Set(['INF_CE_UE', 'INF_CE_PO', 'INF_CE_VACB', 'INF_CE_PBT']);
  for (const [code, val] of Object.entries(vals)) {
    if (val === null || val === undefined) {
      if (u.ceStatus === 'confidential' && ceConfCodes.has(code)) {
        statuses[code] = 'confidential';
      } else {
        statuses[code] = 'unavailable';
      }
    }
  }
  return Object.keys(statuses).length > 0 ? statuses : undefined;
}

export function buildInfraestructuraTabularDatasets(
  nacEnt: InfraNacEntFile,
  munFile: InfraMunicipiosFile | null,
): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const indicators = buildInfraestructuraIndicators();
  const codes = indicators.map((i) => i.code);
  const nowIso = new Date().toISOString();

  const nacUnit = nacEnt.units['00'];
  const nacRecords: CensusRecord[] = nacUnit
    ? [
        {
          cvegeo: '00',
          cveEnt: '00',
          name: 'Estados Unidos Mexicanos',
          entityName: 'Estados Unidos Mexicanos',
          level: 'nacional',
          values: unitToValues(nacUnit),
          cellStatuses: unitToCellStatuses(nacUnit),
        },
      ]
    : [];

  const entRecords: CensusRecord[] = [];
  for (let i = 1; i <= 32; i++) {
    const key = String(i).padStart(2, '0');
    const u = nacEnt.units[key];
    if (!u) continue;
    entRecords.push({
      cvegeo: key,
      cveEnt: key,
      name: u.name,
      entityName: u.entityName,
      level: 'entidad',
      values: unitToValues(u),
      cellStatuses: unitToCellStatuses(u),
    });
  }

  const munRecords: CensusRecord[] = [];
  if (munFile) {
    for (const u of Object.values(munFile.units)) {
      munRecords.push({
        cvegeo: u.cvegeo,
        cveEnt: u.cveEnt,
        cveMun: u.cvegeo.slice(2, 5),
        name: u.name,
        entityName: u.entityName,
        municipalityName: u.name,
        level: 'municipio',
        values: unitToValues(u),
        cellStatuses: unitToCellStatuses(u),
      });
    }
  }

  const makeDataset = (
    level: CensusTerritorialScope,
    fileName: string,
    records: CensusRecord[],
  ): LoadedTabularDataset => {
    let zeroCellCount = 0;
    let confidentialCellCount = 0;
    let unavailableCellCount = 0;
    for (const r of records) {
      for (const c of codes) {
        const v = r.values[c];
        if (v === 0) zeroCellCount++;
        else if (v === null || v === undefined) {
          if (r.cellStatuses?.[c] === 'confidential') confidentialCellCount++;
          else unavailableCellCount++;
        }
      }
    }
    return {
      id: `infra_${level}`,
      level,
      fileName,
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: records.length,
      detectedIndicatorCodes: codes,
      zeroCellCount,
      confidentialCellCount,
      unavailableCellCount,
      suppressedCellCount: confidentialCellCount,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records,
    };
  };

  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {
    nacional: makeDataset('nacional', 'infraestructura/nacional_entidades.json', nacRecords),
    entidad: makeDataset('entidad', 'infraestructura/nacional_entidades.json', entRecords),
  };
  if (munRecords.length > 0) {
    result.municipio = makeDataset('municipio', 'infraestructura/municipios.json', munRecords);
  }
  return result;
}
