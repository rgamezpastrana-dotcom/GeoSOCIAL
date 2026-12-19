import type {
  CensusRecord,
  GeometricLayerId,
  LoadedCartographicAsset,
  LoadedTabularDataset,
} from '../../types';
import { ingestOfficialCartographicAsset } from './cartographyService';
import { buildLocalidadKey, isSpecialAggregateLocalityCode } from './geostatisticalKeys';

export const INEGI_WSCATGEO_BASE = 'https://gaia.inegi.org.mx/wscatgeo/v2';
const HOSTED_GEO_MANIFEST_PATH = './data/geo/manifest.json';

export interface GeoEditionMetadata {
  source: string;
  editionLabel: string;
  isPost2020Edition: boolean;
  editionNotice: string;
  liveApiBase: string;
  availableMunicipalityEntities: string[];
  precachedLocalityMunicipalities: string[];
  census2020Correspondence?: {
    statesGeoCount: number;
    statesCensus2020Count: number;
    municipalitiesGeoCount: number;
    municipalitiesCensus2020Count: number;
    municipalitiesMatched: number;
    post2020MunicipalitiesWithout2020Census: string[];
    census2020MunicipalitiesWithoutGeo: string[];
  };
}

export interface AutoCartographyLoadResult {
  asset: LoadedCartographicAsset | null;
  sourceOrigin: 'hosted' | 'live_inegi';
  editionLabel: string;
  error?: string;
}

export interface AutoLocalityBundleResult {
  urbanAsset: LoadedCartographicAsset | null;
  ruralAsset: LoadedCartographicAsset | null;
  wscatgeoCensusDataset: LoadedTabularDataset | null;
  sourceOrigin: 'hosted' | 'live_inegi' | 'hybrid';
  editionLabel: string;
  error?: string;
}

function looksLikeHtml(text: string): boolean {
  const sample = text.trimStart().slice(0, 80).toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html');
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || looksLikeHtml(text)) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Reads the official repository-hosted cartographic manifest (with edition date & 2020 key audit).
 */
export async function fetchGeoManifest(): Promise<GeoEditionMetadata | null> {
  return fetchJsonSafe<GeoEditionMetadata>(HOSTED_GEO_MANIFEST_PATH);
}

/**
 * Merges two LoadedCartographicAssets of the same layerId without duplicating features by CVEGEO.
 */
export function mergeCartographicAssets(
  existing: LoadedCartographicAsset | undefined,
  incoming: LoadedCartographicAsset,
): LoadedCartographicAsset {
  if (!existing) return incoming;

  const seen = new Map(existing.indexedFeatures.map((f) => [f.cvegeo || f.id, f]));
  for (const feat of incoming.indexedFeatures) {
    const key = feat.cvegeo || feat.id;
    seen.set(key, feat);
  }

  const mergedIndexed = Array.from(seen.values());
  let polygonCount = 0;
  let pointCount = 0;
  for (const f of mergedIndexed) {
    if (f.hasPolygonGeometry) polygonCount += 1;
    else pointCount += 1;
  }

  return {
    ...existing,
    fileName: existing.fileName.includes(incoming.fileName)
      ? existing.fileName
      : `${existing.fileName} + ${incoming.fileName}`,
    fileSizeBytes: existing.fileSizeBytes + incoming.fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    featureCount: mergedIndexed.length,
    polygonCount,
    pointCount,
    indexedFeatures: mergedIndexed,
    geojson: {
      type: 'FeatureCollection',
      features: mergedIndexed.map((item) => item.feature),
    },
  };
}

/**
 * Automatically loads official polygons for all 32 federal entities:
 *   1) Repository-hosted optimized GeoJSON (./data/geo/entidades.geojson)
 *   2) Fallback to live INEGI wscatgeo/v2/geo/mgee/
 */
export async function loadOfficialStatesCartography(): Promise<AutoCartographyLoadResult> {
  const localUrl = './data/geo/entidades.geojson';
  try {
    const res = await fetch(localUrl);
    if (res.ok) {
      const text = await res.text();
      if (text && !looksLikeHtml(text)) {
        const parsedMeta = JSON.parse(text) as {
          metadatos?: { Fuente_informacion_vectorial?: string };
        };
        const editionLabel =
          parsedMeta.metadatos?.Fuente_informacion_vectorial ||
          'INEGI. Marco Geoestadístico (repositorio oficial)';
        const { asset, validation } = ingestOfficialCartographicAsset(
          text,
          'entidades.geojson (INEGI oficial)',
          new Blob([text]).size,
          'entidades',
        );
        if (asset && validation.ok) {
          return { asset, sourceOrigin: 'hosted', editionLabel };
        }
      }
    }
  } catch {
    // Fall through to live INEGI service
  }

  // Fallback: live INEGI wscatgeo/v2
  try {
    const liveUrl = `${INEGI_WSCATGEO_BASE}/geo/mgee/`;
    const res = await fetch(liveUrl);
    if (res.ok) {
      const text = await res.text();
      if (text && !looksLikeHtml(text)) {
        const parsedMeta = JSON.parse(text) as {
          metadatos?: { Fuente_informacion_vectorial?: string };
        };
        const editionLabel =
          parsedMeta.metadatos?.Fuente_informacion_vectorial ||
          'INEGI. Marco Geoestadístico (wscatgeo/v2)';
        const { asset, validation } = ingestOfficialCartographicAsset(
          text,
          'wscatgeo_v2_mgee.geojson',
          new Blob([text]).size,
          'entidades',
        );
        if (asset && validation.ok) {
          return { asset, sourceOrigin: 'live_inegi', editionLabel };
        }
      }
    }
  } catch {
    // Handled below
  }

  return {
    asset: null,
    sourceOrigin: 'live_inegi',
    editionLabel: '',
    error: 'No fue posible obtener los límites estatales desde el repositorio ni desde INEGI wscatgeo/v2.',
  };
}

/**
 * Progressively loads official municipal polygons for a selected federal entity (2 digits):
 *   1) Repository-hosted partition ./data/geo/municipios/{cveEnt}.geojson
 *   2) Live INEGI wscatgeo/v2/geo/mgem/{cveEnt}
 */
export async function loadOfficialMunicipalitiesForEntity(
  cveEnt: string,
): Promise<AutoCartographyLoadResult> {
  const paddedEnt = cveEnt.padStart(2, '0');
  const localUrl = `./data/geo/municipios/${paddedEnt}.geojson`;

  try {
    const res = await fetch(localUrl);
    if (res.ok) {
      const text = await res.text();
      if (text && !looksLikeHtml(text)) {
        const parsedMeta = JSON.parse(text) as {
          metadatos?: { Fuente_informacion_vectorial?: string };
        };
        const editionLabel =
          parsedMeta.metadatos?.Fuente_informacion_vectorial ||
          'INEGI. Marco Geoestadístico (repositorio oficial)';
        const { asset, validation } = ingestOfficialCartographicAsset(
          text,
          `municipios_${paddedEnt}.geojson`,
          new Blob([text]).size,
          'municipios',
        );
        if (asset && validation.ok) {
          return { asset, sourceOrigin: 'hosted', editionLabel };
        }
      }
    }
  } catch {
    // Fall through to live INEGI service
  }

  try {
    const liveUrl = `${INEGI_WSCATGEO_BASE}/geo/mgem/${paddedEnt}`;
    const res = await fetch(liveUrl);
    if (res.ok) {
      const text = await res.text();
      if (text && !looksLikeHtml(text)) {
        const parsedMeta = JSON.parse(text) as {
          metadatos?: { Fuente_informacion_vectorial?: string };
        };
        const editionLabel =
          parsedMeta.metadatos?.Fuente_informacion_vectorial ||
          'INEGI. Marco Geoestadístico (wscatgeo/v2)';
        const { asset, validation } = ingestOfficialCartographicAsset(
          text,
          `wscatgeo_mgem_${paddedEnt}.geojson`,
          new Blob([text]).size,
          'municipios',
        );
        if (asset && validation.ok) {
          return { asset, sourceOrigin: 'live_inegi', editionLabel };
        }
      }
    }
  } catch {
    // Handled below
  }

  return {
    asset: null,
    sourceOrigin: 'live_inegi',
    editionLabel: '',
    error: `No fue posible cargar los límites municipales para la entidad ${paddedEnt}.`,
  };
}

interface WsCatGeoLocalityRow {
  cvegeo?: string;
  cve_ent?: string;
  cve_mun?: string;
  cve_loc?: string;
  nomgeo?: string;
  nom_loc?: string;
  ambito?: string;
  latitud?: string | number;
  longitud?: string | number;
  pob_total?: string | number;
  total_viviendas_habitadas?: string | number;
}

function parseWsNumeric(val: unknown): { value: number | null; kind: 'value' | 'zero' | 'confidential' | 'unavailable' } {
  if (val === null || val === undefined) return { value: null, kind: 'unavailable' };
  const s = String(val).trim();
  if (s === '*') return { value: null, kind: 'confidential' };
  if (!s || s.toUpperCase() === 'N/D' || s === '-') return { value: null, kind: 'unavailable' };
  const n = Number(s.replace(/,/g, ''));
  if (!Number.isFinite(n)) return { value: null, kind: 'unavailable' };
  return n === 0 ? { value: 0, kind: 'zero' } : { value: n, kind: 'value' };
}

function buildWscatgeoLocalityCensusDataset(
  rows: WsCatGeoLocalityRow[],
  cveEnt: string,
  cveMun: string,
): LoadedTabularDataset | null {
  const records: CensusRecord[] = [];
  let zeroCellCount = 0;
  let confidentialCellCount = 0;
  let unavailableCellCount = 0;

  for (const row of rows) {
    if (isSpecialAggregateLocalityCode(row.cve_loc)) continue;
    const cvegeo = buildLocalidadKey(row.cve_ent ?? cveEnt, row.cve_mun ?? cveMun, row.cve_loc);
    if (!cvegeo || cvegeo.endsWith('0000')) continue;

    const pob = parseWsNumeric(row.pob_total);
    const viv = parseWsNumeric(row.total_viviendas_habitadas);
    const values: Record<string, number | null> = {
      POBTOT: pob.value,
      TVIVPARHAB: viv.value,
    };
    const cellStatuses: Record<string, 'confidential' | 'unavailable'> = {};
    for (const [k, parsed] of [
      ['POBTOT', pob],
      ['TVIVPARHAB', viv],
    ] as const) {
      if (parsed.kind === 'zero') zeroCellCount += 1;
      else if (parsed.kind === 'confidential') {
        confidentialCellCount += 1;
        cellStatuses[k] = 'confidential';
      } else if (parsed.kind === 'unavailable') {
        unavailableCellCount += 1;
        cellStatuses[k] = 'unavailable';
      }
    }

    const rawAmbito = String(row.ambito ?? '').trim().toUpperCase();
    const ambito: 'URBANO' | 'RURAL' | null = rawAmbito.startsWith('U')
      ? 'URBANO'
      : rawAmbito.startsWith('R')
        ? 'RURAL'
        : null;

    records.push({
      cvegeo,
      cveEnt: cvegeo.slice(0, 2),
      cveMun: cvegeo.slice(2, 5),
      cveLoc: cvegeo.slice(5, 9),
      name: String(row.nomgeo ?? row.nom_loc ?? cvegeo).trim(),
      level: 'localidad',
      ambito,
      values,
      cellStatuses: Object.keys(cellStatuses).length > 0 ? cellStatuses : undefined,
    });
  }

  if (records.length === 0) return null;

  return {
    id: `wscatgeo-loc-${cveEnt}${cveMun}-${Date.now()}`,
    level: 'localidad',
    fileName: `INEGI wscatgeo/v2 localidades ${cveEnt}${cveMun} (Censo 2020)`,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: ['POBTOT', 'TVIVPARHAB'],
    zeroCellCount,
    confidentialCellCount,
    unavailableCellCount,
    suppressedCellCount: confidentialCellCount,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };
}

/**
 * Progressively loads official urban locality polygons and rural locality points for a municipality:
 *   1) Repository-hosted ./data/geo/localidades/{cveEnt}/{cveMun}_urbanas.geojson & _rurales.geojson
 *   2) Live INEGI wscatgeo/v2/geo/localidades/pol/{cveEnt}/{cveMun} + /localidades/{cveEnt}/{cveMun}
 */
export async function loadOfficialLocalitiesForMunicipality(
  cveEnt: string,
  cveMun: string,
): Promise<AutoLocalityBundleResult> {
  const ent = cveEnt.padStart(2, '0');
  const mun = cveMun.padStart(3, '0');

  let urbanAsset: LoadedCartographicAsset | null = null;
  let ruralAsset: LoadedCartographicAsset | null = null;
  let editionLabel = 'INEGI. Marco Geoestadístico';
  let usedHosted = false;
  let usedLive = false;

  // 1. Try pre-cached repository files first
  const [localUrbanRes, localRuralRes] = await Promise.all([
    fetch(`./data/geo/localidades/${ent}/${mun}_urbanas.geojson`).catch(() => null),
    fetch(`./data/geo/localidades/${ent}/${mun}_rurales.geojson`).catch(() => null),
  ]);

  if (localUrbanRes && localUrbanRes.ok) {
    const text = await localUrbanRes.text();
    if (text && !looksLikeHtml(text)) {
      const parsed = JSON.parse(text) as {
        metadatos?: { Fuente_informacion_vectorial?: string };
        features?: unknown[];
      };
      if (parsed.metadatos?.Fuente_informacion_vectorial) {
        editionLabel = parsed.metadatos.Fuente_informacion_vectorial;
      }
      if (Array.isArray(parsed.features) && parsed.features.length > 0) {
        const res = ingestOfficialCartographicAsset(
          text,
          `localidades_urbanas_${ent}${mun}.geojson`,
          new Blob([text]).size,
          'localidades_urbanas',
        );
        if (res.asset && res.validation.ok) {
          urbanAsset = res.asset;
          usedHosted = true;
        }
      }
    }
  }

  if (localRuralRes && localRuralRes.ok) {
    const text = await localRuralRes.text();
    if (text && !looksLikeHtml(text)) {
      const parsed = JSON.parse(text) as {
        metadatos?: { Fuente_informacion_vectorial?: string };
        features?: unknown[];
      };
      if (parsed.metadatos?.Fuente_informacion_vectorial) {
        editionLabel = parsed.metadatos.Fuente_informacion_vectorial;
      }
      if (Array.isArray(parsed.features) && parsed.features.length > 0) {
        const res = ingestOfficialCartographicAsset(
          text,
          `localidades_rurales_${ent}${mun}.geojson`,
          new Blob([text]).size,
          'localidades_rurales',
        );
        if (res.asset && res.validation.ok) {
          ruralAsset = res.asset;
          usedHosted = true;
        }
      }
    }
  }

  // 2. If not pre-cached locally, fetch live from official INEGI wscatgeo/v2 (CORS-enabled)
  let wscatgeoCensusDataset: LoadedTabularDataset | null = null;
  if (!urbanAsset && !ruralAsset) {
    const [polJson, allLocsJson] = await Promise.all([
      fetchJsonSafe<{
        metadatos?: { Fuente_informacion_vectorial?: string };
        features?: Array<{
          type: 'Feature';
          properties: WsCatGeoLocalityRow;
          geometry: unknown;
        }>;
      }>(`${INEGI_WSCATGEO_BASE}/geo/localidades/pol/${ent}/${mun}`),
      fetchJsonSafe<{ datos?: WsCatGeoLocalityRow[] }>(
        `${INEGI_WSCATGEO_BASE}/localidades/${ent}/${mun}`,
      ),
    ]);

    if (polJson?.metadatos?.Fuente_informacion_vectorial) {
      editionLabel = polJson.metadatos.Fuente_informacion_vectorial;
    }

    const urbanPolygonKeys = new Set<string>();
    const urbanFeatures = (polJson?.features ?? [])
      .filter((f) => String(f.properties?.ambito ?? '').toUpperCase().startsWith('U'))
      .map((f) => {
        const key = buildLocalidadKey(
          f.properties?.cve_ent ?? ent,
          f.properties?.cve_mun ?? mun,
          f.properties?.cve_loc,
        );
        if (key) urbanPolygonKeys.add(key);
        return f;
      });

    // Urban localities without official polygon delimitation -> point fallback
    const allRows = allLocsJson?.datos ?? [];
    for (const row of allRows) {
      if (!String(row.ambito ?? '').toUpperCase().startsWith('U')) continue;
      const key = buildLocalidadKey(row.cve_ent ?? ent, row.cve_mun ?? mun, row.cve_loc);
      if (!key || urbanPolygonKeys.has(key)) continue;
      const lat = Number(row.latitud);
      const lon = Number(row.longitud);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      urbanFeatures.push({
        type: 'Feature',
        properties: row,
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }

    if (urbanFeatures.length > 0) {
      const serialized = JSON.stringify({ type: 'FeatureCollection', features: urbanFeatures });
      const res = ingestOfficialCartographicAsset(
        serialized,
        `wscatgeo_loc_urbanas_${ent}${mun}.geojson`,
        new Blob([serialized]).size,
        'localidades_urbanas',
      );
      if (res.asset && res.validation.ok) {
        urbanAsset = res.asset;
        usedLive = true;
      }
    }

    const ruralFeatures = allRows
      .filter((row) => String(row.ambito ?? '').toUpperCase().startsWith('R'))
      .filter((row) => !isSpecialAggregateLocalityCode(row.cve_loc))
      .filter((row) => Number.isFinite(Number(row.latitud)) && Number.isFinite(Number(row.longitud)))
      .map((row) => ({
        type: 'Feature',
        properties: row,
        geometry: {
          type: 'Point',
          coordinates: [Number(row.longitud), Number(row.latitud)],
        },
      }));

    if (ruralFeatures.length > 0) {
      const serialized = JSON.stringify({ type: 'FeatureCollection', features: ruralFeatures });
      const res = ingestOfficialCartographicAsset(
        serialized,
        `wscatgeo_loc_rurales_${ent}${mun}.geojson`,
        new Blob([serialized]).size,
        'localidades_rurales',
      );
      if (res.asset && res.validation.ok) {
        ruralAsset = res.asset;
        usedLive = true;
      }
    }

    if (allRows.length > 0) {
      wscatgeoCensusDataset = buildWscatgeoLocalityCensusDataset(allRows, ent, mun);
    }
  }

  return {
    urbanAsset,
    ruralAsset,
    wscatgeoCensusDataset,
    sourceOrigin: usedHosted && usedLive ? 'hybrid' : usedHosted ? 'hosted' : 'live_inegi',
    editionLabel,
    error:
      !urbanAsset && !ruralAsset
        ? `No se encontraron localidades cartográficas para el municipio ${ent}${mun}.`
        : undefined,
  };
}

export function isValidGeometricLayerId(id: string): id is GeometricLayerId {
  return (
    id === 'entidades' ||
    id === 'municipios' ||
    id === 'localidades_urbanas' ||
    id === 'localidades_rurales'
  );
}
