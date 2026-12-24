import { FEDERAL_ENTITIES_BY_CODE } from '../../config';
import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';

export type HistoricalEditionYear = 1990 | 1995 | 2000 | 2005 | 2010 | 2015 | 2020 | 2025;

export type HistoricalEditionType = 'censo' | 'conteo' | 'encuesta';

export type HistoricalChangeMetric =
  | 'tmac'
  | 'pct'
  | 'abs'
  | 'density_abs'
  | 'density_pct'
  | 'level_to';

export type HistoricalComparabilityStatus =
  | 'comparable'
  | 'comparable_con_nota'
  | 'no_comparable';

export type HistoricalTerritorialStatus =
  | 'compatible'
  | 'creado'
  | 'segregado'
  | 'delimitacion_modificada'
  | 'suprimido'
  | 'sin_dato';

export interface HistoricalEditionSpec {
  year: HistoricalEditionYear;
  label: string;
  shortLabel: string;
  type: HistoricalEditionType;
  referenceDate: string;
  sourceDataset: string;
  officialUrl: string;
  municipalityCount: number;
  notes: string;
}

export interface HistoricalMethodologicalBreak {
  blockedYears?: number[];
  splitBetween?: [number[], number[]];
  reason: string;
}

export interface HistoricalIndicatorSpec {
  code: string;
  label: string;
  shortLabel: string;
  category: 'poblacion' | 'edad_sexo' | 'educacion' | 'vivienda_servicios';
  unit: string;
  isRate: boolean;
  supportsTmac: boolean;
  supportsDensity: boolean;
  availableYears: HistoricalEditionYear[];
  methodologicalBreaks: HistoricalMethodologicalBreak[];
  cautionYears?: Record<string, string>;
  surveyNote?: string;
}

export interface HistoricalTerritorialEvent {
  type: 'creado' | 'segregado' | 'delimitacion_modificada' | 'suprimido';
  effectiveYear: number;
  relatedCvegeos: string[];
  detail: string;
}

export interface HistoricalManifest {
  sourceId: 'inegi_historico_1990_2025';
  title: string;
  years: HistoricalEditionYear[];
  defaultYearFrom: HistoricalEditionYear;
  defaultYearTo: HistoricalEditionYear;
  editions: HistoricalEditionSpec[];
  indicators: HistoricalIndicatorSpec[];
  territorialEvents: Record<string, HistoricalTerritorialEvent[]>;
  territorialEventCount: number;
  updatedAt: string;
}

export interface HistoricalMetricsSnapshot {
  POBTOT: number | null;
  POBMAS: number | null;
  POBFEM: number | null;
  REL_H_M: number | null;
  POB0_14: number | null;
  POB15_64: number | null;
  POB65_MAS: number | null;
  PCT_POB0_14: number | null;
  PCT_POB15_64: number | null;
  PCT_POB65_MAS: number | null;
  RAZON_DEP: number | null;
  IND_ENVEJ: number | null;
  PCT_ANALF: number | null;
  GRAPROES: number | null;
  TVIVPARHAB: number | null;
  PROM_OCUP: number | null;
  PCT_PISOTI: number | null;
  PCT_AGUA: number | null;
  PCT_DREN: number | null;
  PCT_ELEC: number | null;
  [key: string]: number | null;
}

export interface HistoricalNacionalEntidadesFile {
  years: HistoricalEditionYear[];
  records: Record<
    string,
    {
      cvegeo: string;
      nombre: string;
      series: Record<string, HistoricalMetricsSnapshot>;
    }
  >;
}

export interface HistoricalMunicipalityYearFile {
  year: HistoricalEditionYear;
  count: number;
  records: Record<
    string,
    {
      n: string;
      e: string;
      m: HistoricalMetricsSnapshot;
    }
  >;
}

export interface IndicatorComparabilityEvaluation {
  status: HistoricalComparabilityStatus;
  reason: string;
  isSurveyComparison: boolean;
  surveyEditions: HistoricalEditionYear[];
  allowedMetrics: HistoricalChangeMetric[];
}

export interface TerritorialCompatibilityEvaluation {
  comparable: boolean;
  status: HistoricalTerritorialStatus;
  reason: string;
  events: HistoricalTerritorialEvent[];
}

export interface HistoricalChangeRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName: string;
  level: CensusTerritorialScope;
  valFrom: number | null;
  valTo: number | null;
  absChange: number | null;
  pctChange: number | null;
  tmacPct: number | null;
  areaKm2: number | null;
  densityFrom: number | null;
  densityTo: number | null;
  densityAbsChange: number | null;
  densityPctChange: number | null;
  activeValue: number | null;
  compatibility: TerritorialCompatibilityEvaluation;
  metricsFrom: HistoricalMetricsSnapshot | null;
  metricsTo: HistoricalMetricsSnapshot | null;
}

export interface HistoricalSeriesPoint {
  year: HistoricalEditionYear;
  type: HistoricalEditionType;
  shortLabel: string;
  referenceDate: string;
  value: number | null;
  densityKm2: number | null;
  metrics: HistoricalMetricsSnapshot | null;
}

export interface HistoricalComparisonBundle {
  yearFrom: HistoricalEditionYear;
  yearTo: HistoricalEditionYear;
  editionFrom: HistoricalEditionSpec;
  editionTo: HistoricalEditionSpec;
  elapsedYears: number;
  indicator: HistoricalIndicatorSpec;
  changeMetric: HistoricalChangeMetric;
  indicatorComparability: IndicatorComparabilityEvaluation;
  nationalRecord: HistoricalChangeRecord | null;
  records: HistoricalChangeRecord[];
  recordsByCvegeo: Record<string, HistoricalChangeRecord>;
  incompatibleCvegeos: Set<string>;
  incompatibleRecords: HistoricalChangeRecord[];
  compatibleCount: number;
  growingCount: number;
  decliningCount: number;
  stableCount: number;
  tabularDataset: LoadedTabularDataset;
}

const DATA_BASE = './data/historico';

let manifestPromise: Promise<HistoricalManifest | null> | null = null;
let nacionalEntidadesPromise: Promise<HistoricalNacionalEntidadesFile | null> | null = null;
const muniYearCache = new Map<HistoricalEditionYear, Promise<HistoricalMunicipalityYearFile | null>>();

export function loadHistoricalManifest(): Promise<HistoricalManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch(`${DATA_BASE}/manifest.json`)
      .then((res) => (res.ok ? (res.json() as Promise<HistoricalManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function loadHistoricalNacionalEntidades(): Promise<HistoricalNacionalEntidadesFile | null> {
  if (!nacionalEntidadesPromise) {
    nacionalEntidadesPromise = fetch(`${DATA_BASE}/nacional_entidades.json`)
      .then((res) => (res.ok ? (res.json() as Promise<HistoricalNacionalEntidadesFile>) : null))
      .catch(() => null);
  }
  return nacionalEntidadesPromise;
}

export function loadHistoricalMunicipalitiesYear(
  year: HistoricalEditionYear,
): Promise<HistoricalMunicipalityYearFile | null> {
  const existing = muniYearCache.get(year);
  if (existing) return existing;
  const p = fetch(`${DATA_BASE}/municipios_${year}.json`)
    .then((res) => (res.ok ? (res.json() as Promise<HistoricalMunicipalityYearFile>) : null))
    .catch(() => null);
  muniYearCache.set(year, p);
  return p;
}

export async function loadAllHistoricalMunicipalityYears(
  years: HistoricalEditionYear[],
): Promise<Partial<Record<HistoricalEditionYear, HistoricalMunicipalityYearFile>>> {
  const entries = await Promise.all(
    years.map(async (y) => [y, await loadHistoricalMunicipalitiesYear(y)] as const),
  );
  const out: Partial<Record<HistoricalEditionYear, HistoricalMunicipalityYearFile>> = {};
  for (const [y, data] of entries) {
    if (data) out[y] = data;
  }
  return out;
}

/**
 * Computes exact intercensal elapsed years (Δt) between two official INEGI reference dates.
 * Used for official demographic TMAC (Tasa Media Anual de Crecimiento).
 */
export function computeExactIntercensalYears(dateIsoFrom: string, dateIsoTo: string): number {
  const d1 = new Date(`${dateIsoFrom}T00:00:00Z`).getTime();
  const d2 = new Date(`${dateIsoTo}T00:00:00Z`).getTime();
  if (!Number.isFinite(d1) || !Number.isFinite(d2) || d2 <= d1) {
    return 0;
  }
  const MS_PER_YEAR = 365.2425 * 24 * 60 * 60 * 1000;
  return (d2 - d1) / MS_PER_YEAR;
}

/**
 * Evaluates methodological comparability of an indicator across two INEGI editions.
 * Hard-blocks automatic change computation when official definitions changed substantially.
 */
export function evaluateIndicatorComparability(
  indicator: HistoricalIndicatorSpec,
  yearFrom: HistoricalEditionYear,
  yearTo: HistoricalEditionYear,
  manifest: HistoricalManifest,
): IndicatorComparabilityEvaluation {
  const edFrom = manifest.editions.find((e) => e.year === yearFrom);
  const edTo = manifest.editions.find((e) => e.year === yearTo);
  const surveyEditions: HistoricalEditionYear[] = [];
  if (edFrom?.type === 'encuesta') surveyEditions.push(yearFrom);
  if (edTo?.type === 'encuesta' && yearTo !== yearFrom) surveyEditions.push(yearTo);
  const isSurveyComparison = surveyEditions.length > 0;

  const baseMetrics: HistoricalChangeMetric[] = indicator.isRate
    ? ['abs', 'pct', 'level_to']
    : indicator.supportsDensity
      ? ['tmac', 'pct', 'abs', 'density_abs', 'density_pct', 'level_to']
      : indicator.supportsTmac
        ? ['tmac', 'pct', 'abs', 'level_to']
        : ['pct', 'abs', 'level_to'];

  if (yearFrom === yearTo) {
    return {
      status: 'no_comparable',
      reason: 'Seleccione dos años distintos para calcular variación temporal, crecimiento o TMAC.',
      isSurveyComparison,
      surveyEditions,
      allowedMetrics: ['level_to'],
    };
  }

  // 1. Check availability in both selected years
  const hasFrom = indicator.availableYears.includes(yearFrom);
  const hasTo = indicator.availableYears.includes(yearTo);
  if (!hasFrom || !hasTo) {
    const breakReason =
      indicator.methodologicalBreaks.find(
        (b) =>
          b.blockedYears?.includes(yearFrom) || b.blockedYears?.includes(yearTo),
      )?.reason ??
      `El indicador «${indicator.label}» no se publicó con metodología homogénea en ${!hasFrom ? yearFrom : yearTo}.`;
    return {
      status: 'no_comparable',
      reason: breakReason,
      isSurveyComparison,
      surveyEditions,
      allowedMetrics: hasTo ? ['level_to'] : [],
    };
  }

  // 2. Check conceptual breaks splitting two eras (e.g. PCT_AGUA 1990-2000 vs 2005-2025)
  for (const brk of indicator.methodologicalBreaks) {
    if (brk.splitBetween) {
      const [eraA, eraB] = brk.splitBetween;
      const crosses =
        (eraA.includes(yearFrom) && eraB.includes(yearTo)) ||
        (eraB.includes(yearFrom) && eraA.includes(yearTo));
      if (crosses) {
        return {
          status: 'no_comparable',
          reason: brk.reason,
          isSurveyComparison,
          surveyEditions,
          allowedMetrics: ['level_to'],
        };
      }
    }
  }

  // 3. Collect caution notes (surveys, 1990 denominator, 1995 Chiapas)
  const notes: string[] = [];
  if (isSurveyComparison && indicator.surveyNote) {
    notes.push(indicator.surveyNote);
  }
  if (indicator.cautionYears) {
    if (indicator.cautionYears[String(yearFrom)]) {
      notes.push(indicator.cautionYears[String(yearFrom)]);
    }
    if (indicator.cautionYears[String(yearTo)]) {
      notes.push(indicator.cautionYears[String(yearTo)]);
    }
  }
  if (yearFrom === 1995 || yearTo === 1995) {
    notes.push(
      'El Conteo 1995 (ITER oficial) cubre 2,413 municipios enumerados; 15 municipios de Chiapas carecen de registro en 1995 y se excluyen automáticamente del cálculo de variación.',
    );
  }

  if (notes.length > 0) {
    return {
      status: 'comparable_con_nota',
      reason: notes.join(' '),
      isSurveyComparison,
      surveyEditions,
      allowedMetrics: baseMetrics,
    };
  }

  return {
    status: 'comparable',
    reason: `Indicador metodológicamente comparable entre ${edFrom?.shortLabel ?? yearFrom} y ${edTo?.shortLabel ?? yearTo}.`,
    isSurveyComparison: false,
    surveyEditions: [],
    allowedMetrics: baseMetrics,
  };
}

/**
 * Evaluates territorial compatibility of a state or municipality between [yearFrom, yearTo].
 * Strictly blocks delta computation when a municipality was created, split/segregated,
 * suppressed, or had significant boundary changes in the interval (yearFrom, yearTo].
 */
export function evaluateTerritorialUnitComparability(
  cvegeo: string,
  yearFrom: HistoricalEditionYear,
  yearTo: HistoricalEditionYear,
  manifest: HistoricalManifest,
  valFrom: number | null,
  valTo: number | null,
): TerritorialCompatibilityEvaluation {
  const yA = Math.min(yearFrom, yearTo);
  const yB = Math.max(yearFrom, yearTo);

  // Entities (2-digit) and Nacional (00) have stable federal boundaries across 1990-2025
  if (cvegeo.length <= 2) {
    if (valFrom === null || valTo === null) {
      return {
        comparable: false,
        status: 'sin_dato',
        reason: `Sin dato oficial en ${valFrom === null ? yA : yB} para esta unidad territorial.`,
        events: [],
      };
    }
    return {
      comparable: true,
      status: 'compatible',
      reason: 'Límites estatales compatibles en el periodo seleccionado.',
      events: [],
    };
  }

  const events = manifest.territorialEvents[cvegeo] ?? [];
  const blockingEvents: HistoricalTerritorialEvent[] = [];

  for (const ev of events) {
    if (ev.type === 'creado') {
      // If municipality was created after yA (or did not exist in yA), it cannot be compared with yA
      if (ev.effectiveYear > yA || valFrom === null) {
        blockingEvents.push(ev);
      }
    } else if (ev.type === 'suprimido') {
      if (ev.effectiveYear <= yB || valTo === null) {
        blockingEvents.push(ev);
      }
    } else if (ev.type === 'segregado' || ev.type === 'delimitacion_modificada') {
      // Any boundary modification or segregation strictly within (yA, yB] breaks territorial comparability
      if (ev.effectiveYear > yA && ev.effectiveYear <= yB) {
        blockingEvents.push(ev);
      }
    }
  }

  if (blockingEvents.length > 0) {
    // Prioritize creation/suppression over segregation/boundary change for clear messaging
    const primary =
      blockingEvents.find((e) => e.type === 'creado') ??
      blockingEvents.find((e) => e.type === 'suprimido') ??
      blockingEvents.find((e) => e.type === 'segregado') ??
      blockingEvents[0];
    return {
      comparable: false,
      status: primary.type,
      reason: primary.detail,
      events: blockingEvents,
    };
  }

  if (valFrom === null || valTo === null) {
    return {
      comparable: false,
      status: 'sin_dato',
      reason:
        valFrom === null && valTo === null
          ? `Sin registro oficial disponible en ${yA} ni en ${yB}.`
          : `Sin registro oficial en ${valFrom === null ? yA : yB}; no se calcula variación automática.`,
      events: [],
    };
  }

  return {
    comparable: true,
    status: 'compatible',
    reason: 'Delimitación municipal compatible en el periodo comparado.',
    events: [],
  };
}

export function getChangeMetricLabel(
  metric: HistoricalChangeMetric,
  indicator: HistoricalIndicatorSpec,
  yearFrom: HistoricalEditionYear,
  yearTo: HistoricalEditionYear,
): { label: string; shortLabel: string; unit: string; format: 'decimal' | 'percentage' | 'integer' } {
  switch (metric) {
    case 'tmac':
      return {
        label: `Tasa media anual de crecimiento (TMAC) · ${yearFrom}–${yearTo}`,
        shortLabel: `TMAC ${yearFrom}–${yearTo} (% anual)`,
        unit: '% anual',
        format: 'percentage',
      };
    case 'pct':
      return {
        label: `Cambio porcentual · ${yearFrom}–${yearTo}`,
        shortLabel: `Cambio % (${yearFrom}–${yearTo})`,
        unit: '%',
        format: 'percentage',
      };
    case 'abs':
      return {
        label: indicator.isRate
          ? `Cambio absoluto (${indicator.unit === '%' ? 'pp' : indicator.unit}) · ${yearFrom}–${yearTo}`
          : `Cambio absoluto (${indicator.unit}) · ${yearFrom}–${yearTo}`,
        shortLabel: indicator.isRate
          ? `Δ ${indicator.unit === '%' ? 'pp' : indicator.unit} (${yearFrom}–${yearTo})`
          : `Δ absoluto (${yearFrom}–${yearTo})`,
        unit: indicator.unit === '%' ? 'pp' : indicator.unit,
        format: indicator.isRate ? 'decimal' : 'integer',
      };
    case 'density_abs':
      return {
        label: `Cambio en densidad poblacional (hab./km²) · ${yearFrom}–${yearTo}`,
        shortLabel: `Δ Densidad (${yearFrom}–${yearTo})`,
        unit: 'hab./km²',
        format: 'decimal',
      };
    case 'density_pct':
      return {
        label: `Cambio porcentual de densidad poblacional · ${yearFrom}–${yearTo}`,
        shortLabel: `Δ % Densidad (${yearFrom}–${yearTo})`,
        unit: '%',
        format: 'percentage',
      };
    case 'level_to':
    default:
      return {
        label: `${indicator.label} (${yearTo})`,
        shortLabel: `${indicator.shortLabel} (${yearTo})`,
        unit: indicator.unit,
        format: indicator.unit === '%' ? 'percentage' : indicator.isRate ? 'decimal' : 'integer',
      };
  }
}

export function buildHistoricalIndicators(
  manifest: HistoricalManifest,
  yearFrom: HistoricalEditionYear,
  yearTo: HistoricalEditionYear,
  changeMetric: HistoricalChangeMetric,
): IndicatorDefinition[] {
  const subgroupMap: Record<HistoricalIndicatorSpec['category'], string> = {
    poblacion: 'Población total y dinámica demográfica',
    edad_sexo: 'Estructura por edad y sexo',
    educacion: 'Educación histórica (1990–2025)',
    vivienda_servicios: 'Vivienda y servicios básicos',
  };

  return manifest.indicators.map((ind) => {
    const metricMeta = getChangeMetricLabel(changeMetric, ind, yearFrom, yearTo);
    const effectiveMetric =
      changeMetric === 'tmac' && !ind.supportsTmac
        ? 'abs'
        : (changeMetric === 'density_abs' || changeMetric === 'density_pct') && !ind.supportsDensity
          ? 'abs'
          : changeMetric;
    const effectiveMeta = getChangeMetricLabel(effectiveMetric, ind, yearFrom, yearTo);
    return {
      code: ind.code,
      label:
        effectiveMetric === 'level_to'
          ? `${ind.label} (${yearTo})`
          : `${ind.label} — ${effectiveMeta.shortLabel}`,
      shortLabel: ind.shortLabel,
      domain: 'analisis_historico',
      subgroup: subgroupMap[ind.category],
      unit: effectiveMeta.unit,
      format: effectiveMeta.format,
      description: `${ind.label}. Comparación temporal oficial INEGI (${yearFrom}–${yearTo}) con control de compatibilidad territorial y metodológica. ${metricMeta.label}.`,
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `INEGI · Censos, Conteos y Encuestas Intercensales (${ind.availableYears[0]}–${ind.availableYears[ind.availableYears.length - 1]})`,
      denominatorCode: null,
      isDerived: effectiveMetric !== 'level_to',
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: yearTo,
    };
  });
}

function buildSingleChangeRecord(params: {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName: string;
  level: CensusTerritorialScope;
  metricsFrom: HistoricalMetricsSnapshot | null;
  metricsTo: HistoricalMetricsSnapshot | null;
  indicator: HistoricalIndicatorSpec;
  yearFrom: HistoricalEditionYear;
  yearTo: HistoricalEditionYear;
  elapsedYears: number;
  changeMetric: HistoricalChangeMetric;
  indicatorComparability: IndicatorComparabilityEvaluation;
  manifest: HistoricalManifest;
  areaKm2: number | null;
}): HistoricalChangeRecord {
  const {
    cvegeo,
    cveEnt,
    cveMun,
    name,
    entityName,
    level,
    metricsFrom,
    metricsTo,
    indicator,
    yearFrom,
    yearTo,
    elapsedYears,
    changeMetric,
    indicatorComparability,
    manifest,
    areaKm2,
  } = params;

  const valFrom = metricsFrom ? (metricsFrom[indicator.code] ?? null) : null;
  const valTo = metricsTo ? (metricsTo[indicator.code] ?? null) : null;

  const compatibility = evaluateTerritorialUnitComparability(
    cvegeo,
    yearFrom,
    yearTo,
    manifest,
    valFrom,
    valTo,
  );

  const canComputeDelta =
    indicatorComparability.status !== 'no_comparable' &&
    compatibility.comparable &&
    valFrom !== null &&
    valTo !== null;

  let absChange: number | null = null;
  let pctChange: number | null = null;
  let tmacPct: number | null = null;

  if (canComputeDelta && valFrom !== null && valTo !== null) {
    absChange = Number((valTo - valFrom).toFixed(indicator.isRate ? 2 : 0));
    if (valFrom > 0) {
      pctChange = Number((((valTo - valFrom) / valFrom) * 100).toFixed(2));
      if (indicator.supportsTmac && valTo > 0 && elapsedYears > 0) {
        tmacPct = Number(((Math.pow(valTo / valFrom, 1 / elapsedYears) - 1) * 100).toFixed(2));
      }
    }
  }

  // Population density change (strictly only if areaKm2 valid and territorially compatible!)
  const pobFrom = metricsFrom?.POBTOT ?? null;
  const pobTo = metricsTo?.POBTOT ?? null;
  const validArea = areaKm2 !== null && areaKm2 > 0;
  const densityFrom =
    validArea && pobFrom !== null && compatibility.comparable
      ? Number((pobFrom / areaKm2).toFixed(2))
      : null;
  const densityTo = validArea && pobTo !== null ? Number((pobTo / areaKm2).toFixed(2)) : null;

  let densityAbsChange: number | null = null;
  let densityPctChange: number | null = null;
  if (
    compatibility.comparable &&
    indicatorComparability.status !== 'no_comparable' &&
    densityFrom !== null &&
    densityTo !== null
  ) {
    densityAbsChange = Number((densityTo - densityFrom).toFixed(2));
    if (densityFrom > 0) {
      densityPctChange = Number((((densityTo - densityFrom) / densityFrom) * 100).toFixed(2));
    }
  }

  // Active value rendered on choropleth & descriptive stats
  let activeValue: number | null = null;
  if (changeMetric === 'level_to') {
    activeValue = valTo;
  } else if (canComputeDelta) {
    if (changeMetric === 'tmac') {
      activeValue = indicator.supportsTmac ? tmacPct : absChange;
    } else if (changeMetric === 'pct') {
      activeValue = pctChange;
    } else if (changeMetric === 'abs') {
      activeValue = absChange;
    } else if (changeMetric === 'density_abs') {
      activeValue = indicator.supportsDensity ? densityAbsChange : absChange;
    } else if (changeMetric === 'density_pct') {
      activeValue = indicator.supportsDensity ? densityPctChange : pctChange;
    }
  }

  return {
    cvegeo,
    cveEnt,
    cveMun,
    name,
    entityName,
    level,
    valFrom,
    valTo,
    absChange,
    pctChange,
    tmacPct,
    areaKm2: validArea ? areaKm2 : null,
    densityFrom,
    densityTo,
    densityAbsChange,
    densityPctChange,
    activeValue,
    compatibility,
    metricsFrom,
    metricsTo,
  };
}

/**
 * Builds the full HistoricalComparisonBundle for the active level, scope, year pair,
 * indicator, and change metric, including standard LoadedTabularDataset and blocked CVEGEOs.
 */
export function buildHistoricalComparisonBundle(params: {
  manifest: HistoricalManifest;
  nacionalEntidades: HistoricalNacionalEntidadesFile;
  muniFrom: HistoricalMunicipalityYearFile | null;
  muniTo: HistoricalMunicipalityYearFile | null;
  level: TerritorialLevel;
  selectedEntityCode: string | null;
  yearFrom: HistoricalEditionYear;
  yearTo: HistoricalEditionYear;
  indicatorCode: string;
  changeMetric: HistoricalChangeMetric;
  surfaceAreasByCvegeo: Record<string, { areaKm2: number }>;
}): HistoricalComparisonBundle {
  const {
    manifest,
    nacionalEntidades,
    muniFrom,
    muniTo,
    level,
    selectedEntityCode,
    yearFrom,
    yearTo,
    indicatorCode,
    changeMetric,
    surfaceAreasByCvegeo,
  } = params;

  const yA = yearFrom <= yearTo ? yearFrom : yearTo;
  const yB = yearFrom <= yearTo ? yearTo : yearFrom;
  const editionFrom = manifest.editions.find((e) => e.year === yA) ?? manifest.editions[0];
  const editionTo =
    manifest.editions.find((e) => e.year === yB) ??
    manifest.editions[manifest.editions.length - 1];
  const elapsedYears = computeExactIntercensalYears(
    editionFrom.referenceDate,
    editionTo.referenceDate,
  );
  const indicator =
    manifest.indicators.find((i) => i.code === indicatorCode) ?? manifest.indicators[0];

  const indicatorComparability = evaluateIndicatorComparability(indicator, yA, yB, manifest);

  // National benchmark record
  const natEntry = nacionalEntidades.records['00'];
  const natArea = surfaceAreasByCvegeo['00']?.areaKm2 ?? 1960646.7;
  const nationalRecord = natEntry
    ? buildSingleChangeRecord({
        cvegeo: '00',
        cveEnt: '00',
        name: 'Estados Unidos Mexicanos',
        entityName: 'Nacional',
        level: 'nacional',
        metricsFrom: natEntry.series[String(yA)] ?? null,
        metricsTo: natEntry.series[String(yB)] ?? null,
        indicator,
        yearFrom: yA,
        yearTo: yB,
        elapsedYears,
        changeMetric,
        indicatorComparability,
        manifest,
        areaKm2: natArea,
      })
    : null;

  const records: HistoricalChangeRecord[] = [];
  const recordsByCvegeo: Record<string, HistoricalChangeRecord> = {};
  const incompatibleCvegeos = new Set<string>();
  const incompatibleRecords: HistoricalChangeRecord[] = [];

  if (level === 'entidad') {
    for (const [cg, entry] of Object.entries(nacionalEntidades.records)) {
      if (cg === '00') continue;
      if (selectedEntityCode && cg !== selectedEntityCode) continue;
      const areaKm2 = surfaceAreasByCvegeo[cg]?.areaKm2 ?? null;
      const rec = buildSingleChangeRecord({
        cvegeo: cg,
        cveEnt: cg,
        name: entry.nombre,
        entityName: entry.nombre,
        level: 'entidad',
        metricsFrom: entry.series[String(yA)] ?? null,
        metricsTo: entry.series[String(yB)] ?? null,
        indicator,
        yearFrom: yA,
        yearTo: yB,
        elapsedYears,
        changeMetric,
        indicatorComparability,
        manifest,
        areaKm2,
      });
      records.push(rec);
      recordsByCvegeo[cg] = rec;
      if (!rec.compatibility.comparable && changeMetric !== 'level_to') {
        incompatibleCvegeos.add(cg);
        incompatibleRecords.push(rec);
      }
    }
  } else {
    // Municipio level: union of CVEGEOs from yA and yB (filtered by selectedEntityCode if active)
    const allKeys = new Set<string>();
    if (muniFrom) {
      for (const cg of Object.keys(muniFrom.records)) {
        if (!selectedEntityCode || cg.startsWith(selectedEntityCode)) allKeys.add(cg);
      }
    }
    if (muniTo) {
      for (const cg of Object.keys(muniTo.records)) {
        if (!selectedEntityCode || cg.startsWith(selectedEntityCode)) allKeys.add(cg);
      }
    }

    for (const cg of Array.from(allKeys).sort()) {
      const rFrom = muniFrom?.records[cg];
      const rTo = muniTo?.records[cg];
      const cveEnt = cg.slice(0, 2);
      const cveMun = cg.slice(2, 5);
      const name = rTo?.n ?? rFrom?.n ?? cg;
      const entityName = FEDERAL_ENTITIES_BY_CODE[cveEnt]?.name ?? cveEnt;
      const areaKm2 = surfaceAreasByCvegeo[cg]?.areaKm2 ?? null;

      const rec = buildSingleChangeRecord({
        cvegeo: cg,
        cveEnt,
        cveMun,
        name,
        entityName,
        level: 'municipio',
        metricsFrom: rFrom?.m ?? null,
        metricsTo: rTo?.m ?? null,
        indicator,
        yearFrom: yA,
        yearTo: yB,
        elapsedYears,
        changeMetric,
        indicatorComparability,
        manifest,
        areaKm2,
      });
      records.push(rec);
      recordsByCvegeo[cg] = rec;
      if (!rec.compatibility.comparable && changeMetric !== 'level_to') {
        incompatibleCvegeos.add(cg);
        incompatibleRecords.push(rec);
      }
    }
  }

  let compatibleCount = 0;
  let growingCount = 0;
  let decliningCount = 0;
  let stableCount = 0;

  for (const r of records) {
    if (r.compatibility.comparable) compatibleCount += 1;
    if (r.activeValue !== null && changeMetric !== 'level_to') {
      if (r.activeValue > 0.05) growingCount += 1;
      else if (r.activeValue < -0.05) decliningCount += 1;
      else stableCount += 1;
    }
  }

  // Build standard LoadedTabularDataset so MapViewport, StatisticsPanel & PDF work seamlessly
  let zeroCellCount = 0;
  let unavailableCellCount = 0;
  const censusRecords: CensusRecord[] = records.map((r) => {
    const values: Record<string, number | null> = {
      [indicator.code]: r.activeValue,
    };
    const cellStatuses: Record<string, 'unavailable'> = {};
    if (r.activeValue === 0) zeroCellCount += 1;
    if (r.activeValue === null) {
      unavailableCellCount += 1;
      cellStatuses[indicator.code] = 'unavailable';
    }
    return {
      cvegeo: r.cvegeo,
      cveEnt: r.cveEnt,
      cveMun: r.cveMun,
      name: r.name,
      entityName: r.entityName,
      municipalityName: r.level === 'municipio' ? r.name : undefined,
      level: r.level,
      values,
      cellStatuses: Object.keys(cellStatuses).length > 0 ? cellStatuses : undefined,
    };
  });

  const tabularDataset: LoadedTabularDataset = {
    id: `inegi-historico-${yA}-${yB}-${level}-${indicator.code}-${changeMetric}`,
    level,
    fileName: `historico_${yA}_${yB}_${level}.json`,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: censusRecords.length,
    detectedIndicatorCodes: manifest.indicators.map((i) => i.code),
    zeroCellCount,
    confidentialCellCount: 0,
    unavailableCellCount,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records: censusRecords,
  };

  return {
    yearFrom: yA,
    yearTo: yB,
    editionFrom,
    editionTo,
    elapsedYears,
    indicator,
    changeMetric,
    indicatorComparability,
    nationalRecord,
    records,
    recordsByCvegeo,
    incompatibleCvegeos,
    incompatibleRecords,
    compatibleCount,
    growingCount,
    decliningCount,
    stableCount,
    tabularDataset,
  };
}

/**
 * Extracts a full 1990–2025 historical time series for any selected territory (00, 2d state, or 5d municipality).
 */
export function extractUnitTimeSeries(params: {
  cvegeo: string;
  indicatorCode: string;
  manifest: HistoricalManifest;
  nacionalEntidades: HistoricalNacionalEntidadesFile;
  allMuniYears: Partial<Record<HistoricalEditionYear, HistoricalMunicipalityYearFile>>;
  areaKm2: number | null;
}): HistoricalSeriesPoint[] {
  const { cvegeo, indicatorCode, manifest, nacionalEntidades, allMuniYears, areaKm2 } = params;
  const isStateOrNat = cvegeo.length <= 2;

  return manifest.editions.map((ed) => {
    const metrics = isStateOrNat
      ? (nacionalEntidades.records[cvegeo]?.series[String(ed.year)] ?? null)
      : (allMuniYears[ed.year]?.records[cvegeo]?.m ?? null);
    const val = metrics ? (metrics[indicatorCode] ?? null) : null;
    const pob = metrics?.POBTOT ?? null;
    const densityKm2 =
      areaKm2 && areaKm2 > 0 && pob !== null ? Number((pob / areaKm2).toFixed(2)) : null;

    return {
      year: ed.year,
      type: ed.type,
      shortLabel: ed.shortLabel,
      referenceDate: ed.referenceDate,
      value: val,
      densityKm2,
      metrics,
    };
  });
}
