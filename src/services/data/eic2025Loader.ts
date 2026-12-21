import type {
  CensusDomain,
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  IndicatorValueFormat,
  LoadedCartographicAsset,
  LoadedTabularDataset,
  PrecisionTier,
  ScopePrecisionSummary,
  StatisticalPrecisionDetail,
  StatisticalPrecisionTuple,
  SurveySamplingStatus,
} from '../../types';
import { ingestOfficialCartographicAsset } from '../cartography/cartographyService';
import { formatIndicatorValue } from '../statistics/descriptiveStats';

export const EIC_2025_BASE_URL = './data/eic2025';
export const EIC_2025_CONFIDENCE_LEVEL_PERCENT = 90;

export interface Eic2025Manifest {
  sourceId: 'inegi_intercensal_2025';
  title: string;
  statisticalNature: 'encuesta_probabilistica';
  officialPortalUrl: string;
  officialBundleUrl: string;
  referenceDate: string;
  updatedAt: string;
  confidenceLevelPercent: number;
  cartographicEditionId: string;
  indicatorCount: number;
  counts: {
    nacional: number;
    entidad: number;
    municipio: number;
    localidad50k: number;
    localidad50kWithGeometry: number;
    censadoMunicipalities: number;
    insufficientSampleMunicipalities: number;
    excludedUnder50kResidualRows: number;
  };
  files: {
    dictionary: string;
    nacionalEntidades: string;
    municipalitiesPathTemplate: string;
    localidades50k: string;
    localidades50kGeo: string;
  };
  municipalitiesByEntity: Record<
    string,
    {
      path: string;
      count: number;
      censadoCount: number;
      insufficientSampleCount: number;
    }
  >;
}

interface Eic2025DictionaryPayload {
  source: string;
  indicatorCount: number;
  confidenceLevelPercent: number;
  indicators: Array<{
    code: string;
    label: string;
    shortLabel: string;
    description: string;
    section: string;
    domain: CensusDomain;
    subgroup: string;
    unit: string;
    format: IndicatorValueFormat;
    denominatorCode: string | null;
    range: string;
    referenceUniverse: string;
    territorialLevels: CensusTerritorialScope[];
    isCatalogOfficial: boolean;
  }>;
}

interface PackedEic2025Unit {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  name: string;
  entityName?: string;
  municipalityName?: string;
  level: CensusTerritorialScope;
  samplingStatus: SurveySamplingStatus;
  v: Array<number | null | 'NA' | 'MI'>;
  p?: Array<StatisticalPrecisionTuple | null>;
}

interface Eic2025NationalStatesPayload {
  format: string;
  source: string;
  referenceDate: string;
  confidenceLevelPercent: number;
  indicatorCodes: string[];
  nacional: PackedEic2025Unit[];
  entidades: PackedEic2025Unit[];
}

interface Eic2025PartitionPayload {
  format: string;
  cveEnt?: string;
  source?: string;
  referenceDate: string;
  confidenceLevelPercent: number;
  coverageNote?: string;
  indicatorCodes: string[];
  records: PackedEic2025Unit[];
}

/**
 * Derived surface & density indicators computed strictly from EIC 2025 POBTOT
 * divided by exact WGS84 geodesic area of Marco Geoestadístico 2025 polygons.
 */
export const EIC_2025_DERIVED_DENSITY_INDICATORS: IndicatorDefinition[] = [
  {
    code: 'CALC_DENS_POB',
    label: 'Densidad de población estimada 2025 (hab./km²)',
    shortLabel: 'Densidad 2025 (hab./km²)',
    domain: 'demografia',
    subgroup: 'Densidad poblacional y superficie (MG 2025)',
    unit: 'hab./km²',
    format: 'decimal',
    description:
      'Relación entre la población total estimada por la Encuesta Intercensal 2025 (POBTOT) y la superficie territorial geodésica oficial en kilómetros cuadrados del Marco Geoestadístico 2025 (WGS84). No disponible para localidades puntuales sin polígono.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse:
      'Entidades y municipios con polígono oficial MG 2025 y estimación POBTOT EIC 2025',
    denominatorCode: null,
    derivedFormula: 'POBTOT (EIC 2025) / Superficie geodésica oficial MG 2025 (km²)',
    isDerived: true,
    isCatalogOfficial: false,
  },
  {
    code: 'CALC_DENS_POB_HA',
    label: 'Densidad de población estimada 2025 (hab./ha)',
    shortLabel: 'Densidad 2025 (hab./ha)',
    domain: 'demografia',
    subgroup: 'Densidad poblacional y superficie (MG 2025)',
    unit: 'hab./ha',
    format: 'decimal',
    description:
      'Población total estimada por la Encuesta Intercensal 2025 dividida entre la superficie geodésica oficial en hectáreas del Marco Geoestadístico 2025.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse:
      'Entidades y municipios con polígono oficial MG 2025 y estimación POBTOT EIC 2025',
    denominatorCode: null,
    derivedFormula: 'POBTOT (EIC 2025) / (Superficie MG 2025 km² × 100)',
    isDerived: true,
    isCatalogOfficial: false,
  },
  {
    code: 'CALC_SUP_KM2',
    label: 'Superficie territorial geodésica MG 2025 (km²)',
    shortLabel: 'Superficie MG 2025 (km²)',
    domain: 'demografia',
    subgroup: 'Densidad poblacional y superficie (MG 2025)',
    unit: 'km²',
    format: 'decimal',
    description:
      'Superficie territorial calculada mediante área geodésica elipsoidal WGS84 a partir de las geometrías del Marco Geoestadístico 2025 del INEGI.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Polígonos oficiales del Marco Geoestadístico 2025 (INEGI)',
    denominatorCode: null,
    derivedFormula: 'Área geodésica elipsoidal WGS84 (MG 2025) en km²',
    isDerived: true,
    isCatalogOfficial: false,
  },
  {
    code: 'CALC_SUP_HA',
    label: 'Superficie territorial geodésica MG 2025 (hectáreas)',
    shortLabel: 'Superficie MG 2025 (ha)',
    domain: 'demografia',
    subgroup: 'Densidad poblacional y superficie (MG 2025)',
    unit: 'hectáreas',
    format: 'decimal',
    description:
      'Superficie territorial geodésica oficial del Marco Geoestadístico 2025 expresada en hectáreas (1 km² = 100 ha).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Polígonos oficiales del Marco Geoestadístico 2025 (INEGI)',
    denominatorCode: null,
    derivedFormula: 'Superficie geodésica MG 2025 (km²) × 100',
    isDerived: true,
    isCatalogOfficial: false,
  },
];

// In-memory caches so EIC 2025 files are loaded strictly on demand and never refetched
let manifestCache: Eic2025Manifest | null = null;
let dictionaryCache: IndicatorDefinition[] | null = null;
let nationalStatesCache: {
  nacional: LoadedTabularDataset;
  entidad: LoadedTabularDataset;
} | null = null;
const municipalityCache = new Map<string, LoadedTabularDataset>();
let localities50kCache: LoadedTabularDataset | null = null;
let localities50kGeoCache: LoadedCartographicAsset | null = null;

function looksLikeHtml(text: string): boolean {
  const sample = text.trimStart().slice(0, 64).toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html');
}

async function fetchJsonStrict<T>(url: string): Promise<{ data: T; byteSize: number }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`No se pudo cargar ${url} (HTTP ${res.status}).`);
  }
  const text = await res.text();
  if (!text || looksLikeHtml(text)) {
    throw new Error(`Respuesta inválida al consultar ${url}.`);
  }
  return {
    data: JSON.parse(text) as T,
    byteSize: new Blob([text]).size,
  };
}

function unpackEic2025Units(
  packedUnits: PackedEic2025Unit[],
  indicatorCodes: string[],
  level: CensusTerritorialScope,
  fileName: string,
  fileSizeBytes: number,
): LoadedTabularDataset {
  let zeroCellCount = 0;
  let unavailableCellCount = 0;
  let insufficientSampleCellCount = 0;

  const records: CensusRecord[] = packedUnits.map((unit) => {
    const values: Record<string, number | null> = {};
    const cellStatuses: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'> = {};
    let hasStatuses = false;
    let precision: Record<string, StatisticalPrecisionTuple> | undefined;

    for (let i = 0; i < indicatorCodes.length; i += 1) {
      const code = indicatorCodes[i];
      const raw = unit.v[i];
      if (raw === 'MI') {
        values[code] = null;
        cellStatuses[code] = 'insufficient_sample';
        insufficientSampleCellCount += 1;
        hasStatuses = true;
      } else if (raw === 'NA' || raw === null || raw === undefined) {
        values[code] = null;
        cellStatuses[code] = 'unavailable';
        unavailableCellCount += 1;
        hasStatuses = true;
      } else {
        values[code] = raw;
        if (raw === 0) zeroCellCount += 1;
      }

      if (unit.p) {
        const tuple = unit.p[i];
        if (tuple && (tuple[0] !== null || tuple[1] !== null || tuple[2] !== null || tuple[3] !== null)) {
          if (!precision) precision = {};
          precision[code] = tuple;
        }
      }
    }

    return {
      cvegeo: unit.cvegeo,
      cveEnt: unit.cveEnt,
      ...(unit.cveMun ? { cveMun: unit.cveMun } : {}),
      ...(unit.cveLoc ? { cveLoc: unit.cveLoc } : {}),
      name: unit.name,
      entityName: unit.entityName,
      ...(unit.municipalityName ? { municipalityName: unit.municipalityName } : {}),
      level: unit.level,
      samplingStatus: unit.samplingStatus,
      values,
      ...(hasStatuses ? { cellStatuses } : {}),
      ...(precision ? { precision } : {}),
    };
  });

  return {
    id: `eic2025_${level}_${fileName}`,
    level,
    fileName,
    fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: indicatorCodes,
    zeroCellCount,
    confidentialCellCount: 0,
    insufficientSampleCellCount,
    unavailableCellCount,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };
}

/**
 * Loads the official EIC 2025 static manifest on demand.
 */
export async function loadEic2025Manifest(): Promise<Eic2025Manifest> {
  if (manifestCache) return manifestCache;
  const { data } = await fetchJsonStrict<Eic2025Manifest>(`${EIC_2025_BASE_URL}/manifest.json`);
  manifestCache = data;
  return data;
}

/**
 * Loads the official 341-indicator INEGI EIC 2025 dictionary plus the 4 derived MG 2025 density indicators.
 */
export async function loadEic2025Dictionary(): Promise<IndicatorDefinition[]> {
  if (dictionaryCache) return dictionaryCache;
  const { data } = await fetchJsonStrict<Eic2025DictionaryPayload>(
    `${EIC_2025_BASE_URL}/dictionary.json`,
  );

  const official: IndicatorDefinition[] = data.indicators.map((item) => ({
    code: item.code,
    label: item.label,
    shortLabel: item.shortLabel || item.label,
    domain: item.domain,
    subgroup: item.subgroup,
    unit: item.unit,
    format: item.format,
    description: item.description,
    territorialLevels: item.territorialLevels,
    referenceUniverse: item.referenceUniverse,
    denominatorCode: item.denominatorCode,
    isCatalogOfficial: true,
  }));

  // Insert MG 2025 derived density indicators right after POBTOT inside Demografía
  const pobIndex = official.findIndex((i) => i.code === 'POBTOT');
  const combined =
    pobIndex >= 0
      ? [
          ...official.slice(0, pobIndex + 1),
          ...EIC_2025_DERIVED_DENSITY_INDICATORS,
          ...official.slice(pobIndex + 1),
        ]
      : [...EIC_2025_DERIVED_DENSITY_INDICATORS, ...official];

  dictionaryCache = combined;
  return combined;
}

/**
 * Loads National (1) and State (32) EIC 2025 official estimates and precision estimators on demand.
 */
export async function loadEic2025NationalAndStates(): Promise<{
  nacional: LoadedTabularDataset;
  entidad: LoadedTabularDataset;
}> {
  if (nationalStatesCache) return nationalStatesCache;
  const { data, byteSize } = await fetchJsonStrict<Eic2025NationalStatesPayload>(
    `${EIC_2025_BASE_URL}/nacional_entidades.json`,
  );

  const nacional = unpackEic2025Units(
    data.nacional,
    data.indicatorCodes,
    'nacional',
    'eic2025_nacional.json',
    Math.round(byteSize * 0.05),
  );
  const entidad = unpackEic2025Units(
    data.entidades,
    data.indicatorCodes,
    'entidad',
    'eic2025_entidades.json',
    Math.round(byteSize * 0.95),
  );

  nationalStatesCache = { nacional, entidad };
  return nationalStatesCache;
}

/**
 * Loads official EIC 2025 municipal estimates (with SE, IC 90%, CV) for a specific federative entity on demand.
 */
export async function loadEic2025MunicipalitiesForEntity(
  cveEnt: string,
): Promise<LoadedTabularDataset> {
  const cleanEnt = cveEnt.trim().padStart(2, '0');
  const cached = municipalityCache.get(cleanEnt);
  if (cached) return cached;

  const { data, byteSize } = await fetchJsonStrict<Eic2025PartitionPayload>(
    `${EIC_2025_BASE_URL}/municipios/${cleanEnt}.json`,
  );

  const dataset = unpackEic2025Units(
    data.records,
    data.indicatorCodes,
    'municipio',
    `eic2025_municipios_${cleanEnt}.json`,
    byteSize,
  );
  municipalityCache.set(cleanEnt, dataset);
  return dataset;
}

/**
 * Loads official EIC 2025 estimates for all 233 published localities of 50,000+ inhabitants on demand.
 */
export async function loadEic2025Localities50k(): Promise<LoadedTabularDataset> {
  if (localities50kCache) return localities50kCache;
  const { data, byteSize } = await fetchJsonStrict<Eic2025PartitionPayload>(
    `${EIC_2025_BASE_URL}/localidades_50k.json`,
  );

  const dataset = unpackEic2025Units(
    data.records,
    data.indicatorCodes,
    'localidad',
    'eic2025_localidades_50k.json',
    byteSize,
  );
  localities50kCache = dataset;
  return dataset;
}

/**
 * Loads official INEGI WGS84 coordinates for the 233 localities of 50,000+ inhabitants published in EIC 2025.
 */
export async function loadEic2025Localities50kGeo(): Promise<LoadedCartographicAsset | null> {
  if (localities50kGeoCache) return localities50kGeoCache;
  const res = await fetch(`${EIC_2025_BASE_URL}/localidades_50k_geo.geojson`);
  if (!res.ok) return null;
  const rawText = await res.text();
  if (!rawText || looksLikeHtml(rawText)) return null;

  const { asset } = ingestOfficialCartographicAsset(
    rawText,
    'eic2025_localidades_50k_geo.geojson',
    new Blob([rawText]).size,
    'localidades_urbanas',
  );
  if (asset) {
    localities50kGeoCache = asset;
  }
  return asset;
}

/**
 * Merges two LoadedTabularDataset instances (used when accumulating per-state EIC 2025 municipal partitions).
 */
export function mergeEic2025Datasets(
  existing: LoadedTabularDataset | undefined,
  incoming: LoadedTabularDataset,
): LoadedTabularDataset {
  if (!existing) return incoming;
  const byCvegeo = new Map<string, CensusRecord>();
  for (const r of existing.records) byCvegeo.set(r.cvegeo, r);
  for (const r of incoming.records) byCvegeo.set(r.cvegeo, r);
  const records = Array.from(byCvegeo.values()).sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));

  return {
    ...existing,
    fileName: `eic2025_municipios (${records.length} municipios cargados)`,
    fileSizeBytes: existing.fileSizeBytes + incoming.fileSizeBytes,
    loadedAtIso: incoming.loadedAtIso,
    recordCount: records.length,
    zeroCellCount: existing.zeroCellCount + incoming.zeroCellCount,
    insufficientSampleCellCount:
      (existing.insufficientSampleCellCount ?? 0) + (incoming.insufficientSampleCellCount ?? 0),
    unavailableCellCount: existing.unavailableCellCount + incoming.unavailableCellCount,
    records,
  };
}

/**
 * Classifies official INEGI EIC 2025 statistical precision according to Coefficient of Variation (CV %):
 * - Alta: CV < 15%
 * - Moderada: 15% <= CV < 30%
 * - Baja: CV >= 30%
 * Plus explicit recognition of censado municipalities ('*') and insufficient sample ('MI' / '**').
 */
export function classifyEic2025Precision(
  cvPercent: number | null,
  samplingStatus: SurveySamplingStatus = 'encuesta',
  cellStatus?: string,
): { tier: PrecisionTier; tierLabel: string; tierDescription: string } {
  if (cellStatus === 'insufficient_sample' || samplingStatus === 'muestra_insuficiente') {
    return {
      tier: 'muestra_insuficiente',
      tierLabel: 'Muestra insuficiente (MI)',
      tierDescription:
        'INEGI suprime la estimación (MI / **) por muestra insuficiente para garantizar confiabilidad estadística.',
    };
  }
  if (samplingStatus === 'censado') {
    return {
      tier: 'censado',
      tierLabel: 'Municipio censado (*)',
      tierDescription:
        'Enumeración completa en el operativo EIC 2025 (*); no presenta error muestral.',
    };
  }
  if (cvPercent === null || !Number.isFinite(cvPercent)) {
    return {
      tier: 'no_disponible',
      tierLabel: 'Sin estimador de precisión',
      tierDescription:
        'Indicador derivado o sin error muestral publicado para esta unidad territorial.',
    };
  }
  if (cvPercent < 15) {
    return {
      tier: 'alta',
      tierLabel: 'Alta (CV < 15%)',
      tierDescription: 'Estimación con alta precisión estadística conforme a los criterios del INEGI.',
    };
  }
  if (cvPercent < 30) {
    return {
      tier: 'moderada',
      tierLabel: 'Moderada (15%–30%)',
      tierDescription:
        'Estimación con precisión estadística moderada; interpretar considerando el intervalo de confianza al 90%.',
    };
  }
  return {
    tier: 'baja',
    tierLabel: 'Baja (CV ≥ 30%)',
    tierDescription:
      'Estimación con precisión estadística baja (alta variabilidad muestral); utilizar con reserva metodológica.',
  };
}

/**
 * Extracts official statistical precision detail (SE, IC 90%, CV %, precision tier)
 * for a specific territorial record and indicator code.
 */
export function resolveRecordPrecision(
  record: CensusRecord | null | undefined,
  indicatorCode: string,
  confidenceLevelPercent = EIC_2025_CONFIDENCE_LEVEL_PERCENT,
): StatisticalPrecisionDetail | null {
  if (!record) return null;
  const samplingStatus: SurveySamplingStatus = record.samplingStatus ?? 'encuesta';
  const cellStatus = record.cellStatuses?.[indicatorCode];
  const estimate = record.values[indicatorCode] ?? null;
  const tuple = record.precision?.[indicatorCode];

  // For derived density indicators, propagate POBTOT precision metadata (CV % is scale-invariant when dividing by exact geodesic area!)
  const isDensityDerived = indicatorCode === 'CALC_DENS_POB' || indicatorCode === 'CALC_DENS_POB_HA';
  const effectiveTuple = tuple ?? (isDensityDerived ? record.precision?.['POBTOT'] : undefined);

  if (!effectiveTuple && samplingStatus === 'encuesta' && cellStatus !== 'insufficient_sample') {
    return null;
  }

  const standardError = effectiveTuple && !isDensityDerived ? effectiveTuple[0] : null;
  const ciLower90 = effectiveTuple && !isDensityDerived ? effectiveTuple[1] : null;
  const ciUpper90 = effectiveTuple && !isDensityDerived ? effectiveTuple[2] : null;
  const cvPercent = effectiveTuple ? effectiveTuple[3] : null;

  const { tier, tierLabel, tierDescription } = classifyEic2025Precision(
    cvPercent,
    samplingStatus,
    cellStatus,
  );

  return {
    indicatorCode,
    estimate,
    standardError,
    ciLower90,
    ciUpper90,
    cvPercent,
    confidenceLevelPercent,
    samplingStatus,
    tier,
    tierLabel,
    tierDescription: isDensityDerived
      ? `${tierDescription} (CV heredado de POBTOT EIC 2025 sobre superficie exacta MG 2025).`
      : tierDescription,
  };
}

/**
 * Computes a territorial scope-level distribution of EIC 2025 statistical precision tiers
 * across all visible records for the active indicator.
 */
export function computeScopePrecisionSummary(
  records: CensusRecord[],
  indicatorCode: string,
  confidenceLevelPercent = EIC_2025_CONFIDENCE_LEVEL_PERCENT,
): ScopePrecisionSummary | null {
  if (records.length === 0) return null;

  let altaCount = 0;
  let moderadaCount = 0;
  let bajaCount = 0;
  let censadoCount = 0;
  let insufficientSampleCount = 0;
  let unavailableCount = 0;
  const cvs: number[] = [];
  let hasAnySurveyRecord = false;

  for (const rec of records) {
    if (rec.samplingStatus || rec.precision) hasAnySurveyRecord = true;
    const detail = resolveRecordPrecision(rec, indicatorCode, confidenceLevelPercent);
    if (!detail) {
      unavailableCount += 1;
      continue;
    }
    switch (detail.tier) {
      case 'alta':
        altaCount += 1;
        break;
      case 'moderada':
        moderadaCount += 1;
        break;
      case 'baja':
        bajaCount += 1;
        break;
      case 'censado':
        censadoCount += 1;
        break;
      case 'muestra_insuficiente':
        insufficientSampleCount += 1;
        break;
      default:
        unavailableCount += 1;
        break;
    }
    if (detail.cvPercent !== null && Number.isFinite(detail.cvPercent)) {
      cvs.push(detail.cvPercent);
    }
  }

  if (!hasAnySurveyRecord) return null;

  cvs.sort((a, b) => a - b);
  const medianCvPercent =
    cvs.length === 0
      ? null
      : cvs.length % 2 === 1
        ? cvs[Math.floor(cvs.length / 2)]
        : (cvs[cvs.length / 2 - 1] + cvs[cvs.length / 2]) / 2;

  return {
    totalUnits: records.length,
    altaCount,
    moderadaCount,
    bajaCount,
    censadoCount,
    insufficientSampleCount,
    unavailableCount,
    medianCvPercent,
    confidenceLevelPercent,
  };
}

/**
 * Formats a concise human-readable precision line (e.g. "EE: ±498,654 · IC 90%: [129,573,174 – 131,213,604] · CV: 0.38% (Alta)").
 */
export function formatPrecisionCompact(
  detail: StatisticalPrecisionDetail | null | undefined,
  format: IndicatorValueFormat = 'integer',
): string {
  if (!detail) return '';
  if (detail.tier === 'censado') return 'Municipio censado (*) · Sin error muestral';
  if (detail.tier === 'muestra_insuficiente') return 'MI · Muestra insuficiente';
  const parts: string[] = [];
  if (detail.standardError !== null) {
    parts.push(`EE: ±${formatIndicatorValue(detail.standardError, format)}`);
  }
  if (detail.ciLower90 !== null && detail.ciUpper90 !== null) {
    parts.push(
      `IC ${detail.confidenceLevelPercent}%: [${formatIndicatorValue(detail.ciLower90, format)} – ${formatIndicatorValue(detail.ciUpper90, format)}]`,
    );
  }
  if (detail.cvPercent !== null) {
    parts.push(
      `CV: ${detail.cvPercent.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% (${detail.tierLabel.split(' ')[0]})`,
    );
  }
  return parts.join(' · ');
}
