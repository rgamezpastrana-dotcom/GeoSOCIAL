import type {
  AdvancedQueryRule,
  CensusCellStatus,
  CensusRecord,
  DescriptiveStatistics,
  IndicatorDefinition,
  IndicatorValueFormat,
  IndicatorValueMode,
  TerritorialLevel,
  TerritorialRankingEntry,
  ValueFilterOptions,
} from '../../types';
import { INDICATORS_BY_CODE } from '../../config';
import { HECTARES_PER_KM2 } from '../cartography/geodesicArea';
import { resolveRecordPrecision } from '../data/eic2025Loader';
import { getCensusCellStatus } from './descriptiveStats';

export interface ResolvedMetricValue {
  value: number | null;
  status: CensusCellStatus;
}

export interface MetricResolutionContext {
  areaKm2Lookup?: Record<string, number>;
  historicalPopLookup?: Record<string, Record<number, number | null>>;
  densityCompareFromYear?: number;
  densityCompareToYear?: number;
  /** CVEGEOs whose territorial delimitation differs between active cartography and statistical source (strictly excluded from density) */
  densityIncompatibleCvegeos?: Set<string>;
  /** CVEGEOs without exact territorial correspondence excluded from exact territorial calculations */
  excludedFromExactCalcCvegeos?: Set<string>;
}

export const DENSITY_SURFACE_INDICATOR_CODES = new Set<string>([
  'CALC_DENS_POB',
  'CALC_DENS_POB_HA',
  'CALC_SUP_KM2',
  'CALC_SUP_HA',
  'CALC_DENS_CAMBIO_ABS',
  'CALC_DENS_CAMBIO_PCT',
]);

export const DENSITY_CHANGE_INDICATOR_CODES = new Set<string>([
  'CALC_DENS_CAMBIO_ABS',
  'CALC_DENS_CAMBIO_PCT',
]);

export function isDensityOrSurfaceIndicator(code: string): boolean {
  return DENSITY_SURFACE_INDICATOR_CODES.has(code);
}

export function isDensityChangeIndicator(code: string): boolean {
  return DENSITY_CHANGE_INDICATOR_CODES.has(code);
}

/**
 * Percentage representation is methodologically valid ONLY when the official
 * indicator defines an explicit census universe denominator (e.g. POBTOT, P_15YMAS, P_3YMAS).
 */
export function isPercentageModeValid(indicator: IndicatorDefinition): boolean {
  return Boolean(indicator.denominatorCode && !indicator.isDerived);
}

export function getEffectiveValueMode(
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
): IndicatorValueMode {
  if (requestedMode === 'percentage' && isPercentageModeValid(indicator)) {
    return 'percentage';
  }
  return 'absolute';
}

export function getEffectiveIndicatorFormat(
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
): IndicatorValueFormat {
  return getEffectiveValueMode(indicator, requestedMode) === 'percentage'
    ? 'percentage'
    : indicator.format;
}

export function getEffectiveIndicatorUnit(
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): string {
  if (getEffectiveValueMode(indicator, requestedMode) === 'percentage') {
    return `% sobre ${indicator.denominatorCode}`;
  }
  if (isDensityChangeIndicator(indicator.code)) {
    const fromY = context?.densityCompareFromYear ?? 2010;
    const toY = context?.densityCompareToYear ?? 2020;
    return `${indicator.unit} (${fromY}→${toY})`;
  }
  return indicator.unit;
}

function readRawCell(
  record: CensusRecord,
  code: string,
): { value: number | null; status: CensusCellStatus } {
  const status = getCensusCellStatus(record, code);
  if (
    status === 'confidential' ||
    status === 'insufficient_sample' ||
    status === 'unavailable'
  ) {
    return { value: null, status };
  }
  return { value: record.values[code] as number, status };
}

function combineMissingStatus(
  statuses: CensusCellStatus[],
): 'confidential' | 'insufficient_sample' | 'unavailable' {
  if (statuses.includes('insufficient_sample')) return 'insufficient_sample';
  if (statuses.includes('confidential')) return 'confidential';
  return 'unavailable';
}

function resolvePopulationForYear(
  record: CensusRecord,
  year: number,
  context?: MetricResolutionContext,
): { value: number | null; status: CensusCellStatus } {
  const histVal = context?.historicalPopLookup?.[record.cvegeo]?.[year];
  if (typeof histVal === 'number' && Number.isFinite(histVal)) {
    return { value: histVal, status: histVal === 0 ? 'zero' : 'value' };
  }
  if (year === 2020) {
    return readRawCell(record, 'POBTOT');
  }
  return { value: null, status: 'unavailable' };
}

/**
 * Resolves any official ITER 2020 indicator or methodologically valid derived index
 * in either absolute or percentage mode, strictly preserving 0 vs '*' vs 'N/D'.
 */
export function resolveIndicatorMetric(
  record: CensusRecord,
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode = 'absolute',
  context?: MetricResolutionContext,
): ResolvedMetricValue {
  const code = indicator.code;

  // Derived Indicator 1: Total Demographic Dependency Ratio ((POB0_14 + POB65_MAS) / POB15_64) * 100
  if (code === 'CALC_DEP_TOT') {
    const young = readRawCell(record, 'POB0_14');
    const adult = readRawCell(record, 'POB15_64');
    const elder = readRawCell(record, 'POB65_MAS');
    if (young.value === null || adult.value === null || elder.value === null) {
      return {
        value: null,
        status: combineMissingStatus([young.status, adult.status, elder.status]),
      };
    }
    if (adult.value <= 0) return { value: null, status: 'unavailable' };
    const ratio = ((young.value + elder.value) / adult.value) * 100;
    return { value: ratio, status: ratio === 0 ? 'zero' : 'value' };
  }

  // Derived Indicator 2: Youth Dependency Ratio (POB0_14 / POB15_64) * 100
  if (code === 'CALC_DEP_JUV') {
    const young = readRawCell(record, 'POB0_14');
    const adult = readRawCell(record, 'POB15_64');
    if (young.value === null || adult.value === null) {
      return { value: null, status: combineMissingStatus([young.status, adult.status]) };
    }
    if (adult.value <= 0) return { value: null, status: 'unavailable' };
    const ratio = (young.value / adult.value) * 100;
    return { value: ratio, status: ratio === 0 ? 'zero' : 'value' };
  }

  // Derived Indicator 3: Old-Age Dependency Ratio (POB65_MAS / POB15_64) * 100
  if (code === 'CALC_DEP_VEJ') {
    const elder = readRawCell(record, 'POB65_MAS');
    const adult = readRawCell(record, 'POB15_64');
    if (elder.value === null || adult.value === null) {
      return { value: null, status: combineMissingStatus([elder.status, adult.status]) };
    }
    if (adult.value <= 0) return { value: null, status: 'unavailable' };
    const ratio = (elder.value / adult.value) * 100;
    return { value: ratio, status: ratio === 0 ? 'zero' : 'value' };
  }

  // Derived Surface & Density Suite (strictly requires valid official polygon geodesic area
  // AND exact territorial delimitation correspondence between population and surface)
  if (
    code === 'CALC_SUP_KM2' ||
    code === 'CALC_SUP_HA' ||
    code === 'CALC_DENS_POB' ||
    code === 'CALC_DENS_POB_HA' ||
    code === 'CALC_DENS_CAMBIO_ABS' ||
    code === 'CALC_DENS_CAMBIO_PCT'
  ) {
    const areaKm2 = context?.areaKm2Lookup?.[record.cvegeo];
    if (typeof areaKm2 !== 'number' || !Number.isFinite(areaKm2) || areaKm2 <= 0) {
      return { value: null, status: 'unavailable' };
    }

    if (code === 'CALC_SUP_KM2') {
      return { value: areaKm2, status: 'value' };
    }

    if (code === 'CALC_SUP_HA') {
      return { value: areaKm2 * HECTARES_PER_KM2, status: 'value' };
    }

    // STRICT COHERENCE: Never divide historical/2020 population by a modified post-2020 surface
    if (context?.densityIncompatibleCvegeos?.has(record.cvegeo)) {
      return { value: null, status: 'unavailable' };
    }

    if (code === 'CALC_DENS_POB') {
      const pob = readRawCell(record, 'POBTOT');
      if (pob.value === null) return { value: null, status: pob.status };
      const density = pob.value / areaKm2;
      return { value: density, status: density === 0 ? 'zero' : 'value' };
    }

    if (code === 'CALC_DENS_POB_HA') {
      const pob = readRawCell(record, 'POBTOT');
      if (pob.value === null) return { value: null, status: pob.status };
      const densityHa = pob.value / (areaKm2 * HECTARES_PER_KM2);
      return { value: densityHa, status: densityHa === 0 ? 'zero' : 'value' };
    }

    // Intercensal density change (comparable official census years only)
    const fromYear = context?.densityCompareFromYear ?? 2010;
    const toYear = context?.densityCompareToYear ?? 2020;
    if (fromYear === toYear) {
      return { value: 0, status: 'zero' };
    }
    const popFrom = resolvePopulationForYear(record, fromYear, context);
    const popTo = resolvePopulationForYear(record, toYear, context);
    if (popFrom.value === null || popTo.value === null) {
      return { value: null, status: combineMissingStatus([popFrom.status, popTo.status]) };
    }
    const densFrom = popFrom.value / areaKm2;
    const densTo = popTo.value / areaKm2;

    if (code === 'CALC_DENS_CAMBIO_ABS') {
      const diff = densTo - densFrom;
      return { value: diff, status: diff === 0 ? 'zero' : 'value' };
    }

    // CALC_DENS_CAMBIO_PCT
    if (densFrom <= 0) return { value: null, status: 'unavailable' };
    const pct = ((densTo - densFrom) / densFrom) * 100;
    return { value: pct, status: pct === 0 ? 'zero' : 'value' };
  }

  // Derived Economy & Employment rates (exact INEGI denominators)
  const DERIVED_ECONOMIC_RATIO_MAP: Record<string, [string, string]> = {
    CALC_TASA_PART_ECON: ['PEA', 'P_12YMAS'],
    CALC_TASA_PART_ECON_F: ['PEA_F', 'P_12YMAS_F'],
    CALC_TASA_PART_ECON_M: ['PEA_M', 'P_12YMAS_M'],
    CALC_TASA_DESOCUP: ['PDESOCUP', 'PEA'],
    CALC_TASA_DESOCUP_F: ['PDESOCUP_F', 'PEA_F'],
    CALC_TASA_DESOCUP_M: ['PDESOCUP_M', 'PEA_M'],
    CALC_TASA_OCUP: ['POCUPADA', 'PEA'],
  };
  const econPair = DERIVED_ECONOMIC_RATIO_MAP[code];
  if (econPair) {
    const [numCode, denCode] = econPair;
    const num = readRawCell(record, numCode);
    const den = readRawCell(record, denCode);
    if (num.value === null || den.value === null) {
      return { value: null, status: combineMissingStatus([num.status, den.status]) };
    }
    if (den.value <= 0) return { value: null, status: 'unavailable' };
    const rate = (num.value / den.value) * 100;
    return { value: rate, status: rate === 0 ? 'zero' : 'value' };
  }

  // Official direct ITER 2020 field
  const raw = readRawCell(record, code);
  const effectiveMode = getEffectiveValueMode(indicator, requestedMode);

  if (effectiveMode === 'absolute') {
    return raw;
  }

  // Methodologically valid percentage: (value / denominator) * 100
  const denCode = indicator.denominatorCode!;
  const den = readRawCell(record, denCode);

  if (raw.value === null || den.value === null) {
    return { value: null, status: combineMissingStatus([raw.status, den.status]) };
  }
  if (den.value <= 0) {
    return { value: null, status: 'unavailable' };
  }
  const pct = (raw.value / den.value) * 100;
  return { value: pct, status: pct === 0 ? 'zero' : 'value' };
}

function percentileSorted(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const index = (p / 100) * (sortedValues.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedValues[lower];
  const weight = index - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

/**
 * Computes descriptive statistics over resolved metric values (absolute, percentage, or derived).
 */
export function computeResolvedDescriptiveStatistics(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): DescriptiveStatistics | null {
  const totalUnits = records.length;
  const valid: number[] = [];
  let zeroCount = 0;
  let confidentialCount = 0;
  let insufficientSampleCount = 0;
  let unavailableCount = 0;

  for (const rec of records) {
    const resolved = resolveIndicatorMetric(rec, indicator, requestedMode, context);
    if (resolved.status === 'confidential') {
      confidentialCount += 1;
    } else if (resolved.status === 'insufficient_sample') {
      insufficientSampleCount += 1;
    } else if (resolved.status === 'unavailable' || resolved.value === null) {
      unavailableCount += 1;
    } else {
      if (resolved.status === 'zero') zeroCount += 1;
      valid.push(resolved.value);
    }
  }

  if (valid.length === 0) return null;
  valid.sort((a, b) => a - b);

  const validCount = valid.length;
  const missingCount = confidentialCount + insufficientSampleCount + unavailableCount;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  const mean = sum / validCount;
  const min = valid[0];
  const max = valid[validCount - 1];
  const median = percentileSorted(valid, 50);
  const p10 = percentileSorted(valid, 10);
  const p25 = percentileSorted(valid, 25);
  const p75 = percentileSorted(valid, 75);
  const p90 = percentileSorted(valid, 90);
  const iqr = p75 - p25;

  const squaredDiffSum = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  const variance = squaredDiffSum / validCount;
  const standardDeviation = Math.sqrt(variance);
  const coefficientOfVariation = mean !== 0 ? (standardDeviation / Math.abs(mean)) * 100 : null;

  return {
    totalUnits,
    validCount,
    zeroCount,
    confidentialCount,
    insufficientSampleCount,
    unavailableCount,
    missingCount,
    sum,
    min,
    max,
    mean,
    median,
    variance,
    standardDeviation,
    coefficientOfVariation,
    p10,
    p25,
    p75,
    p90,
    iqr,
  };
}

/**
 * Computes a weighted scope-level percentage/ratio (sum(num) / sum(den)) for percentage
 * or derived indicators where averaging individual unit ratios would be methodologically invalid.
 *
 * For population density on multi-municipality / multi-state regions:
 * STRICTLY computes `Σ POBTOT / Σ Superficie` (NEVER the unweighted mean of municipal densities).
 */
export function computeScopeWeightedMetric(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): number | null {
  const effectiveMode = getEffectiveValueMode(indicator, requestedMode);

  // Human Development & Inequality (PNUD): NEVER sum municipal indices for regional/state values.
  // Compute strictly population-weighted mean: Σ(index_i × IDH_POB_i) / Σ(IDH_POB_i).
  if (
    indicator.domain === 'desarrollo_humano' &&
    indicator.code !== 'IDH_POB' &&
    indicator.code !== 'IDH_CAT'
  ) {
    let weightedSum = 0;
    let popSum = 0;
    for (const rec of records) {
      const val = rec.values[indicator.code];
      const pop = rec.values['IDH_POB'];
      if (typeof val === 'number' && Number.isFinite(val) && typeof pop === 'number' && pop > 0) {
        weightedSum += val * pop;
        popSum += pop;
      }
    }
    return popSum > 0 ? weightedSum / popSum : null;
  }

  if (effectiveMode === 'percentage' && indicator.denominatorCode) {
    let numSum = 0;
    let denSum = 0;
    for (const rec of records) {
      const n = rec.values[indicator.code];
      const d = rec.values[indicator.denominatorCode];
      if (typeof n === 'number' && Number.isFinite(n) && typeof d === 'number' && d > 0) {
        numSum += n;
        denSum += d;
      }
    }
    return denSum > 0 ? (numSum / denSum) * 100 : null;
  }

  if (indicator.code === 'CALC_DEP_TOT' || indicator.code === 'CALC_DEP_JUV' || indicator.code === 'CALC_DEP_VEJ') {
    let young = 0;
    let adult = 0;
    let elder = 0;
    for (const rec of records) {
      const y = rec.values['POB0_14'];
      const a = rec.values['POB15_64'];
      const e = rec.values['POB65_MAS'];
      if (typeof y === 'number' && typeof a === 'number' && typeof e === 'number' && a > 0) {
        young += y;
        adult += a;
        elder += e;
      }
    }
    if (adult <= 0) return null;
    if (indicator.code === 'CALC_DEP_JUV') return (young / adult) * 100;
    if (indicator.code === 'CALC_DEP_VEJ') return (elder / adult) * 100;
    return ((young + elder) / adult) * 100;
  }

  // Regional Surface Totals (Σ Superficie)
  if (indicator.code === 'CALC_SUP_KM2' || indicator.code === 'CALC_SUP_HA') {
    let areaSum = 0;
    let count = 0;
    for (const rec of records) {
      const a = context?.areaKm2Lookup?.[rec.cvegeo];
      if (typeof a === 'number' && Number.isFinite(a) && a > 0) {
        areaSum += a;
        count += 1;
      }
    }
    if (count === 0) return null;
    return indicator.code === 'CALC_SUP_HA' ? areaSum * HECTARES_PER_KM2 : areaSum;
  }

  // Regional Population Density (STRICT: Σ POBTOT / Σ Superficie over territorially compatible polygons only)
  if (indicator.code === 'CALC_DENS_POB' || indicator.code === 'CALC_DENS_POB_HA') {
    let pobSum = 0;
    let areaSum = 0;
    for (const rec of records) {
      if (context?.densityIncompatibleCvegeos?.has(rec.cvegeo)) continue;
      const p = rec.values['POBTOT'];
      const a = context?.areaKm2Lookup?.[rec.cvegeo];
      if (typeof p === 'number' && Number.isFinite(p) && typeof a === 'number' && Number.isFinite(a) && a > 0) {
        pobSum += p;
        areaSum += a;
      }
    }
    if (areaSum <= 0) return null;
    return indicator.code === 'CALC_DENS_POB_HA'
      ? pobSum / (areaSum * HECTARES_PER_KM2)
      : pobSum / areaSum;
  }

  // Regional Intercensal Density Change (STRICT: (Σ POB_t2 / Σ Sup) vs (Σ POB_t1 / Σ Sup) over compatible polygons only)
  if (indicator.code === 'CALC_DENS_CAMBIO_ABS' || indicator.code === 'CALC_DENS_CAMBIO_PCT') {
    const fromYear = context?.densityCompareFromYear ?? 2010;
    const toYear = context?.densityCompareToYear ?? 2020;
    let popFromSum = 0;
    let popToSum = 0;
    let areaSum = 0;
    for (const rec of records) {
      if (context?.densityIncompatibleCvegeos?.has(rec.cvegeo)) continue;
      const a = context?.areaKm2Lookup?.[rec.cvegeo];
      if (typeof a !== 'number' || !Number.isFinite(a) || a <= 0) continue;
      const pFrom = resolvePopulationForYear(rec, fromYear, context).value;
      const pTo = resolvePopulationForYear(rec, toYear, context).value;
      if (pFrom !== null && pTo !== null) {
        popFromSum += pFrom;
        popToSum += pTo;
        areaSum += a;
      }
    }
    if (areaSum <= 0) return null;
    const densFrom = popFromSum / areaSum;
    const densTo = popToSum / areaSum;
    if (indicator.code === 'CALC_DENS_CAMBIO_ABS') {
      return densTo - densFrom;
    }
    return densFrom > 0 ? ((densTo - densFrom) / densFrom) * 100 : null;
  }

  if (indicator.code === 'REL_H_M') {
    let mas = 0;
    let fem = 0;
    for (const rec of records) {
      const m = rec.values['POBMAS'];
      const f = rec.values['POBFEM'];
      if (typeof m === 'number' && typeof f === 'number' && f > 0) {
        mas += m;
        fem += f;
      }
    }
    return fem > 0 ? (mas / fem) * 100 : null;
  }

  const WEIGHTED_ECONOMIC_RATIO_MAP: Record<string, [string, string]> = {
    CALC_TASA_PART_ECON: ['PEA', 'P_12YMAS'],
    CALC_TASA_PART_ECON_F: ['PEA_F', 'P_12YMAS_F'],
    CALC_TASA_PART_ECON_M: ['PEA_M', 'P_12YMAS_M'],
    CALC_TASA_DESOCUP: ['PDESOCUP', 'PEA'],
    CALC_TASA_DESOCUP_F: ['PDESOCUP_F', 'PEA_F'],
    CALC_TASA_DESOCUP_M: ['PDESOCUP_M', 'PEA_M'],
    CALC_TASA_OCUP: ['POCUPADA', 'PEA'],
  };
  const weightedEconPair = WEIGHTED_ECONOMIC_RATIO_MAP[indicator.code];
  if (weightedEconPair) {
    const [numCode, denCode] = weightedEconPair;
    let numSum = 0;
    let denSum = 0;
    for (const rec of records) {
      const n = rec.values[numCode];
      const d = rec.values[denCode];
      if (typeof n === 'number' && Number.isFinite(n) && typeof d === 'number' && d > 0) {
        numSum += n;
        denSum += d;
      }
    }
    return denSum > 0 ? (numSum / denSum) * 100 : null;
  }

  return null;
}

function evaluateResolvedRule(
  record: CensusRecord,
  rule: AdvancedQueryRule,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): boolean {
  const threshold = Number(rule.value.replace(/,/g, '').trim());
  if (!rule.value.trim() || !Number.isFinite(threshold)) return true;

  const ind = INDICATORS_BY_CODE[rule.indicatorCode] ?? {
    code: rule.indicatorCode,
    label: rule.indicatorCode,
    shortLabel: rule.indicatorCode,
    domain: 'demografia' as const,
    unit: 'habitantes',
    format: 'integer' as const,
    description: '',
    territorialLevels: ['entidad' as const],
    referenceUniverse: '',
    denominatorCode: null,
  };

  const resolved = resolveIndicatorMetric(record, ind, requestedMode, context);
  if (resolved.value === null) return false;

  switch (rule.operator) {
    case '>=':
      return resolved.value >= threshold;
    case '<=':
      return resolved.value <= threshold;
    case '>':
      return resolved.value > threshold;
    case '<':
      return resolved.value < threshold;
    case '=':
      return Math.abs(resolved.value - threshold) < 1e-9;
    default:
      return true;
  }
}

export function applyResolvedAnalyticalFilters(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  valueFilter: ValueFilterOptions,
  advancedRules: AdvancedQueryRule[],
  combinator: 'AND' | 'OR',
  context?: MetricResolutionContext,
): CensusRecord[] {
  const search = valueFilter.searchText.trim().toLowerCase();
  const minVal =
    valueFilter.minValue.trim() !== '' ? Number(valueFilter.minValue.replace(/,/g, '')) : null;
  const maxVal =
    valueFilter.maxValue.trim() !== '' ? Number(valueFilter.maxValue.replace(/,/g, '')) : null;

  const activeRules = advancedRules.filter(
    (rule) =>
      rule.indicatorCode &&
      rule.value.trim() !== '' &&
      Number.isFinite(Number(rule.value.replace(/,/g, ''))),
  );

  return records.filter((record) => {
    if (search) {
      const matchName = record.name.toLowerCase().includes(search);
      const matchKey = record.cvegeo.toLowerCase().includes(search);
      const matchEnt = record.entityName?.toLowerCase().includes(search) ?? false;
      const matchMun = record.municipalityName?.toLowerCase().includes(search) ?? false;
      if (!matchName && !matchKey && !matchEnt && !matchMun) return false;
    }

    const resolved = resolveIndicatorMetric(record, indicator, requestedMode, context);
    const hasValidPrimary = resolved.value !== null;

    if (valueFilter.excludeMissing && !hasValidPrimary) return false;
    if (minVal !== null && Number.isFinite(minVal)) {
      if (!hasValidPrimary || resolved.value! < minVal) return false;
    }
    if (maxVal !== null && Number.isFinite(maxVal)) {
      if (!hasValidPrimary || resolved.value! > maxVal) return false;
    }

    if (activeRules.length > 0) {
      const passes =
        combinator === 'AND'
          ? activeRules.every((rule) => evaluateResolvedRule(record, rule, requestedMode, context))
          : activeRules.some((rule) => evaluateResolvedRule(record, rule, requestedMode, context));
      if (!passes) return false;
    }

    return true;
  });
}

export function computeResolvedTerritorialRanking(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  order: 'desc' | 'asc' = 'desc',
  context?: MetricResolutionContext,
): TerritorialRankingEntry[] {
  const effectiveMode = getEffectiveValueMode(indicator, requestedMode);
  const resolvedPairs = records.map((record) => ({
    record,
    resolved: resolveIndicatorMetric(record, indicator, requestedMode, context),
  }));

  const isAdditiveTotal =
    (effectiveMode === 'absolute' && indicator.format === 'integer') ||
    indicator.code === 'CALC_SUP_KM2' ||
    indicator.code === 'CALC_SUP_HA';

  const validSum = isAdditiveTotal
    ? resolvedPairs.reduce(
        (acc, item) => (item.resolved.value !== null ? acc + item.resolved.value : acc),
        0,
      )
    : 0;

  resolvedPairs.sort((a, b) => {
    const aValid = a.resolved.value !== null;
    const bValid = b.resolved.value !== null;
    if (!aValid && !bValid) return a.record.name.localeCompare(b.record.name, 'es-MX');
    if (!aValid) return 1;
    if (!bValid) return -1;
    return order === 'desc'
      ? b.resolved.value! - a.resolved.value!
      : a.resolved.value! - b.resolved.value!;
  });

  return resolvedPairs.map(({ record, resolved }, index) => {
    const shareOfTotal =
      resolved.value !== null && validSum > 0 ? (resolved.value / validSum) * 100 : null;

    let denominatorPercentage: number | null = null;
    if (indicator.denominatorCode && !indicator.isDerived) {
      const pctRes = resolveIndicatorMetric(record, indicator, 'percentage', context);
      denominatorPercentage = pctRes.value;
    }

    return {
      rank: index + 1,
      cvegeo: record.cvegeo,
      cveEnt: record.cveEnt,
      name: record.name,
      entityName: record.entityName,
      municipalityName: record.municipalityName,
      level: (record.level === 'nacional' ? 'entidad' : record.level) as TerritorialLevel,
      value: resolved.value,
      cellStatus: resolved.status,
      shareOfTotal,
      denominatorPercentage,
      samplingStatus: record.samplingStatus,
      officialGradeLabel: record.officialGradeLabel ?? null,
      imputedNeighborMean: record.imputedNeighborMean,
      precision:
        effectiveMode === 'absolute'
          ? resolveRecordPrecision(record, indicator.code)
          : null,
    };
  });
}

export function buildResolvedValueLookup(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): Record<string, number | null> {
  const map: Record<string, number | null> = {};
  for (const record of records) {
    map[record.cvegeo] = resolveIndicatorMetric(record, indicator, requestedMode, context).value;
  }
  return map;
}

export function buildResolvedCellStatusLookup(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): Record<string, CensusCellStatus> {
  const map: Record<string, CensusCellStatus> = {};
  for (const record of records) {
    map[record.cvegeo] = resolveIndicatorMetric(record, indicator, requestedMode, context).status;
  }
  return map;
}
