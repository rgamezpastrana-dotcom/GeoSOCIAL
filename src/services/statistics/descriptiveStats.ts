import type {
  CensusCellStatus,
  CensusRecord,
  DescriptiveStatistics,
  IndicatorValueFormat,
} from '../../types';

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
 * Strictly distinguishes genuine zero (0), numeric value, confidential ('*'),
 * insufficient survey sample ('MI'), and unavailable ('N/D' / 'NA').
 */
export function getCensusCellStatus(
  record: CensusRecord,
  indicatorCode: string,
): CensusCellStatus {
  const val = record.values[indicatorCode];
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val === 0 ? 'zero' : 'value';
  }
  const sparse = record.cellStatuses?.[indicatorCode];
  if (sparse === 'confidential') return 'confidential';
  if (sparse === 'insufficient_sample') return 'insufficient_sample';
  return 'unavailable';
}

/**
 * Computes univariate descriptive statistics from CensusRecords, keeping
 * genuine zero counts separate from confidential ('*'), insufficient sample ('MI'),
 * and unavailable ('N/D') cells.
 */
export function computeRecordDescriptiveStatistics(
  records: CensusRecord[],
  indicatorCode: string,
): DescriptiveStatistics | null {
  const totalUnits = records.length;
  const valid: number[] = [];
  let zeroCount = 0;
  let confidentialCount = 0;
  let insufficientSampleCount = 0;
  let unavailableCount = 0;

  for (const rec of records) {
    const status = getCensusCellStatus(rec, indicatorCode);
    if (status === 'confidential') {
      confidentialCount += 1;
    } else if (status === 'insufficient_sample') {
      insufficientSampleCount += 1;
    } else if (status === 'unavailable') {
      unavailableCount += 1;
    } else {
      const num = rec.values[indicatorCode] as number;
      if (status === 'zero') zeroCount += 1;
      valid.push(num);
    }
  }

  if (valid.length === 0) {
    return null;
  }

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
 * Backward-compatible raw numeric array descriptive statistics helper.
 */
export function computeDescriptiveStatistics(
  values: Array<number | null | undefined>,
): DescriptiveStatistics | null {
  const totalUnits = values.length;
  const valid = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return null;
  }

  const zeroCount = valid.filter((v) => v === 0).length;
  const validCount = valid.length;
  const missingCount = totalUnits - validCount;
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
    confidentialCount: 0,
    insufficientSampleCount: 0,
    unavailableCount: missingCount,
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

export function formatIndicatorValue(
  value: number | null | undefined,
  format: IndicatorValueFormat = 'integer',
  cellStatus?: CensusCellStatus,
  verboseMissing = false,
): string {
  if (cellStatus === 'confidential') {
    return verboseMissing ? '* (Confidencial)' : '*';
  }
  if (cellStatus === 'insufficient_sample') {
    return verboseMissing ? 'MI (Muestra insuficiente)' : 'MI';
  }
  if (
    cellStatus === 'unavailable' ||
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return 'N/D';
  }

  if (format === 'categorical_grade') {
    const GRADE_LABELS: Record<number, string> = {
      1: 'Muy bajo',
      2: 'Bajo',
      3: 'Medio',
      4: 'Alto',
      5: 'Muy alto',
    };
    return GRADE_LABELS[Math.round(value)] ?? 'N/D';
  }

  if (format === 'categorical_idh') {
    const IDH_CATEGORY_LABELS: Record<number, string> = {
      1: 'Bajo',
      2: 'Medio',
      3: 'Alto',
      4: 'Muy alto',
    };
    return IDH_CATEGORY_LABELS[Math.round(value)] ?? 'N/D';
  }

  if (format === 'categorical_iim') {
    const IIM_LABELS: Record<number, string> = {
      0: 'Nulo',
      1: 'Muy bajo',
      2: 'Bajo',
      3: 'Medio',
      4: 'Alto',
      5: 'Muy alto',
    };
    return IIM_LABELS[Math.round(value)] ?? 'N/D';
  }

  if (format === 'categorical_inpi_ind') {
    const INPI_IND_LABELS: Record<number, string> = {
      1: 'Sin PI en hogares',
      2: '<40% PI y <5,000 PI',
      3: '<40% PI y ≥5,000 PI',
      4: '≥40% PI (Indígena)',
    };
    return INPI_IND_LABELS[Math.round(value)] ?? 'N/D';
  }

  if (format === 'categorical_inpi_afro') {
    const INPI_AFRO_LABELS: Record<number, string> = {
      1: 'Sin PAfro',
      2: '<30% y <5,000 PAfro',
      3: '<30% y ≥5,000 PAfro',
      4: '30% a <70% PAfro',
      5: '≥70% PAfro',
    };
    return INPI_AFRO_LABELS[Math.round(value)] ?? 'N/D';
  }

  if (format === 'index_01') {
    return value.toLocaleString('es-MX', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });
  }

  if (format === 'percentage') {
    return `${value.toLocaleString('es-MX', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}%`;
  }

  if (format === 'decimal' || format === 'ratio') {
    return value.toLocaleString('es-MX', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  return Math.round(value).toLocaleString('es-MX');
}

export function formatNumberCompact(value: number): string {
  return value.toLocaleString('es-MX', {
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
  });
}
