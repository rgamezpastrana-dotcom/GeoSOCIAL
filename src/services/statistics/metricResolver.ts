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
import { getCensusCellStatus } from './descriptiveStats';

export interface ResolvedMetricValue {
  value: number | null;
  status: CensusCellStatus;
}

export interface MetricResolutionContext {
  areaKm2Lookup?: Record<string, number>;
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
): string {
  if (getEffectiveValueMode(indicator, requestedMode) === 'percentage') {
    return `% sobre ${indicator.denominatorCode}`;
  }
  return indicator.unit;
}

function readRawCell(
  record: CensusRecord,
  code: string,
): { value: number | null; status: CensusCellStatus } {
  const status = getCensusCellStatus(record, code);
  if (status === 'confidential' || status === 'unavailable') {
    return { value: null, status };
  }
  return { value: record.values[code] as number, status };
}

function combineMissingStatus(statuses: CensusCellStatus[]): 'confidential' | 'unavailable' {
  return statuses.includes('confidential') ? 'confidential' : 'unavailable';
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

  // Derived Indicator 4: Population Density (POBTOT / valid polygon km²)
  if (code === 'CALC_DENS_POB') {
    const pob = readRawCell(record, 'POBTOT');
    if (pob.value === null) return { value: null, status: pob.status };
    const areaKm2 = context?.areaKm2Lookup?.[record.cvegeo];
    if (typeof areaKm2 !== 'number' || !Number.isFinite(areaKm2) || areaKm2 <= 0) {
      return { value: null, status: 'unavailable' };
    }
    const density = pob.value / areaKm2;
    return { value: density, status: density === 0 ? 'zero' : 'value' };
  }

  // Derived Indicators 5–11: Official Economy & Employment rates (exact INEGI denominators)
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
  let unavailableCount = 0;

  for (const rec of records) {
    const resolved = resolveIndicatorMetric(rec, indicator, requestedMode, context);
    if (resolved.status === 'confidential') {
      confidentialCount += 1;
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
  const missingCount = confidentialCount + unavailableCount;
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
 * Computes a weighted scope-level percentage/ratio (sum(num) / sum(den) * 100) for percentage
 * or derived indicators where summing individual unit rates would be methodologically invalid.
 */
export function computeScopeWeightedMetric(
  records: CensusRecord[],
  indicator: IndicatorDefinition,
  requestedMode: IndicatorValueMode,
  context?: MetricResolutionContext,
): number | null {
  const effectiveMode = getEffectiveValueMode(indicator, requestedMode);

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

  if (indicator.code === 'CALC_DENS_POB') {
    let pobSum = 0;
    let areaSum = 0;
    for (const rec of records) {
      const p = rec.values['POBTOT'];
      const a = context?.areaKm2Lookup?.[rec.cvegeo];
      if (typeof p === 'number' && typeof a === 'number' && a > 0) {
        pobSum += p;
        areaSum += a;
      }
    }
    return areaSum > 0 ? pobSum / areaSum : null;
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

  const validSum =
    effectiveMode === 'absolute' && indicator.format === 'integer'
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
