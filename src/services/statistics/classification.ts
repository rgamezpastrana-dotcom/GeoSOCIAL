import type { ClassBreak, ClassificationMethod, IndicatorValueFormat } from '../../types';
import { sampleRampColors } from '../cartography/colorRamps';
import { formatIndicatorValue } from './descriptiveStats';

export interface ClassificationMethodSpec {
  id: ClassificationMethod;
  label: string;
  description: string;
}

export const CLASSIFICATION_METHODS: ClassificationMethodSpec[] = [
  {
    id: 'quantiles',
    label: 'Cuantiles',
    description: 'Distribuye un número aproximadamente igual de unidades territoriales en cada clase.',
  },
  {
    id: 'equalInterval',
    label: 'Intervalos iguales',
    description: 'Divide el rango total (mínimo a máximo) en intervalos de amplitud constante.',
  },
  {
    id: 'naturalBreaks',
    label: 'Cortes naturales (Jenks)',
    description: 'Minimiza la varianza interna de cada clase y maximiza la diferencia entre clases.',
  },
  {
    id: 'standardDeviation',
    label: 'Desviación estándar',
    description: 'Agrupa los valores según su distancia respecto a la media aritmética territorial.',
  },
];

/**
 * Exact 1D Jenks Natural Breaks optimization (Fisher-Jenks dynamic programming).
 */
function computeJenksThresholds(sorted: number[], k: number): number[] {
  const n = sorted.length;
  if (n <= k) {
    return [sorted[0], ...sorted.slice(1)];
  }

  const lowerClassLimits: number[][] = Array.from({ length: n + 1 }, () =>
    Array(k + 1).fill(0),
  );
  const varianceCombinations: number[][] = Array.from({ length: n + 1 }, () =>
    Array(k + 1).fill(Infinity),
  );

  for (let i = 1; i <= k; i += 1) {
    lowerClassLimits[1][i] = 1;
    varianceCombinations[1][i] = 0;
  }

  for (let l = 2; l <= n; l += 1) {
    let sum = 0;
    let sumSquares = 0;
    let w = 0;

    for (let m = 1; m <= l; m += 1) {
      const lowerIdx = l - m + 1;
      const val = sorted[lowerIdx - 1];
      w += 1;
      sum += val;
      sumSquares += val * val;
      const variance = Math.max(0, sumSquares - (sum * sum) / w);

      if (lowerIdx > 1) {
        for (let j = 2; j <= k; j += 1) {
          const candidate = variance + varianceCombinations[lowerIdx - 1][j - 1];
          if (varianceCombinations[l][j] >= candidate) {
            lowerClassLimits[l][j] = lowerIdx;
            varianceCombinations[l][j] = candidate;
          }
        }
      }
    }
    lowerClassLimits[l][1] = 1;
    varianceCombinations[l][1] = Math.max(0, sumSquares - (sum * sum) / w);
  }

  const breaks: number[] = Array(k + 1).fill(0);
  breaks[k] = sorted[n - 1];
  breaks[0] = sorted[0];

  let kClass = n;
  for (let countNum = k; countNum >= 2; countNum -= 1) {
    const id = lowerClassLimits[kClass][countNum] - 1;
    breaks[countNum - 1] = sorted[Math.max(0, id - 1)];
    kClass = Math.max(1, lowerClassLimits[kClass][countNum] - 1);
  }

  return breaks;
}

/**
 * Builds choropleth class breaks using the selected statistical method.
 */
export function computeClassBreaks(
  values: Array<number | null | undefined>,
  method: ClassificationMethod,
  classCount: number,
  rampId: string,
  format: IndicatorValueFormat = 'integer',
  options?: { isOfficialGrade?: boolean; invertRamp?: boolean; divergentZeroCentered?: boolean },
): ClassBreak[] {
  // Zero-centered divergent breaks for temporal increase/decrease analysis:
  // Strictly separates decreases (< 0), near-zero stability (~0), and increases (> 0).
  if (options?.divergentZeroCentered) {
    const validDiv = values
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => a - b);
    if (validDiv.length === 0) return [];

    const minVal = validDiv[0];
    const maxVal = validDiv[validDiv.length - 1];
    const palette7 = sampleRampColors(rampId, 7);
    const colors7 = options.invertRamp ? [...palette7].reverse() : palette7;

    // Determine robust symmetric/semi-symmetric thresholds around 0 using 95th percentile magnitude
    const absSorted = validDiv.map((v) => Math.abs(v)).sort((a, b) => a - b);
    const p95 = absSorted[Math.min(absSorted.length - 1, Math.floor(absSorted.length * 0.95))] || 1;
    const scale = p95 > 0 ? p95 : Math.max(Math.abs(minVal), Math.abs(maxVal), 1);
    const tSmall = Number((scale * 0.08).toPrecision(2));
    const tMed = Number((scale * 0.35).toPrecision(2));
    const tHigh = Number((scale * 0.72).toPrecision(2));

    const negMin = Math.min(minVal, -tHigh * 1.15);
    const posMax = Math.max(maxVal, tHigh * 1.15);

    const bands: Array<{ low: number; high: number; color: string; prefix?: string }> = [
      { low: negMin, high: -tHigh, color: colors7[0] },
      { low: -tHigh, high: -tMed, color: colors7[1] },
      { low: -tMed, high: -tSmall, color: colors7[2] },
      { low: -tSmall, high: tSmall, color: colors7[3] },
      { low: tSmall, high: tMed, color: colors7[4] },
      { low: tMed, high: tHigh, color: colors7[5] },
      { low: tHigh, high: posMax, color: colors7[6] },
    ];

    const fmtSigned = (n: number) => {
      const s = formatIndicatorValue(n, format);
      return n > 0 && !s.startsWith('+') ? `+${s}` : s;
    };

    return bands.map((b, idx) => {
      const isLast = idx === bands.length - 1;
      const count = validDiv.filter((v) =>
        isLast ? v >= b.low && v <= b.high : v >= b.low && v < b.high,
      ).length;
      const label =
        idx === 0
          ? `< ${fmtSigned(b.high)}`
          : idx === bands.length - 1
            ? `≥ ${fmtSigned(b.low)}`
            : `${fmtSigned(b.low)} a ${fmtSigned(b.high)}`;
      return {
        index: idx,
        min: b.low,
        max: b.high,
        color: b.color,
        count,
        label,
      };
    });
  }

  // Official UNDP Human Development 4-tier categories (Bajo < 0.550, Medio 0.550–0.699,
  // Alto 0.700–0.799, Muy alto >= 0.800) — NEVER recalculated by quantiles.
  if (format === 'categorical_idh') {
    const OFFICIAL_IDH_CATEGORIES: Array<{ value: number; label: string; color: string }> = [
      { value: 1, label: 'Bajo (< 0.550)', color: '#b91c1c' },
      { value: 2, label: 'Medio (0.550–0.699)', color: '#d97706' },
      { value: 3, label: 'Alto (0.700–0.799)', color: '#0e7490' },
      { value: 4, label: 'Muy alto (≥ 0.800)', color: '#047857' },
    ];
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const code = Math.round(v);
        if (code >= 1 && code <= 4) counts[code] += 1;
      }
    }
    return OFFICIAL_IDH_CATEGORIES.map((c, idx) => ({
      index: idx,
      min: c.value,
      max: c.value,
      color: c.color,
      count: counts[c.value] ?? 0,
      label: c.label,
      isOfficialGrade: true,
    }));
  }

  // Official CONAPO Migratory Intensity Grades (Nulo, Muy bajo, Bajo, Medio, Alto, Muy alto)
  if (format === 'categorical_iim') {
    const IIM_GRADES: Array<{ value: number; label: string; color: string }> = [
      { value: 0, label: 'Nulo', color: '#cbd5e1' },
      { value: 1, label: 'Muy bajo', color: '#1b7a56' },
      { value: 2, label: 'Bajo', color: '#65a30d' },
      { value: 3, label: 'Medio', color: '#eab308' },
      { value: 4, label: 'Alto', color: '#ea580c' },
      { value: 5, label: 'Muy alto', color: '#b91c1c' },
    ];
    const counts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const code = Math.round(v);
        if (code >= 0 && code <= 5) counts[code] += 1;
      }
    }
    return IIM_GRADES.map((g, idx) => ({
      index: idx,
      min: g.value,
      max: g.value,
      color: g.color,
      count: counts[g.value] ?? 0,
      label: g.label,
      isOfficialGrade: true,
    }));
  }

  // Official INPI Municipal Indigenous Typology (4 published categories)
  if (format === 'categorical_inpi_ind') {
    const INPI_IND_CATS: Array<{ value: number; label: string; color: string }> = [
      { value: 1, label: 'Sin población indígena en hogares', color: '#e2e8f0' },
      { value: 2, label: '< 40% PI y < 5,000 personas', color: '#99d5c9' },
      { value: 3, label: '< 40% PI y ≥ 5,000 PI (o ag. <5k)', color: '#1b7a56' },
      { value: 4, label: 'Municipio indígena (≥ 40% PI)', color: '#0e4d64' },
    ];
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const code = Math.round(v);
        if (code >= 1 && code <= 4) counts[code] += 1;
      }
    }
    return INPI_IND_CATS.map((c, idx) => ({
      index: idx,
      min: c.value,
      max: c.value,
      color: c.color,
      count: counts[c.value] ?? 0,
      label: c.label,
      isOfficialGrade: true,
    }));
  }

  // Official INPI Municipal Afromexican Typology (5 published categories)
  if (format === 'categorical_inpi_afro') {
    const INPI_AFRO_CATS: Array<{ value: number; label: string; color: string }> = [
      { value: 1, label: 'Sin población afromexicana', color: '#e2e8f0' },
      { value: 2, label: '< 30% y < 5,000 personas', color: '#fde68a' },
      { value: 3, label: '< 30% y ≥ 5,000 personas', color: '#f59e0b' },
      { value: 4, label: '30% a menos de 70%', color: '#c2410c' },
      { value: 5, label: '70% y más afromexicana', color: '#7c2d12' },
    ];
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const code = Math.round(v);
        if (code >= 1 && code <= 5) counts[code] += 1;
      }
    }
    return INPI_AFRO_CATS.map((c, idx) => ({
      index: idx,
      min: c.value,
      max: c.value,
      color: c.color,
      count: counts[c.value] ?? 0,
      label: c.label,
      isOfficialGrade: true,
    }));
  }

  // CRITICAL METHODOLOGICAL RULE:
  // Official CONAPO (GM) and CONEVAL (GRS) grades MUST NEVER be recalculated via quantiles,
  // Jenks, equal intervals, or standard deviation. Always preserve the 5 published institutional categories.
  if (format === 'categorical_grade' || options?.isOfficialGrade) {
    const OFFICIAL_GRADES: Array<{ value: number; label: string; color: string }> = [
      { value: 1, label: 'Muy bajo', color: '#1b7a56' },
      { value: 2, label: 'Bajo', color: '#65a30d' },
      { value: 3, label: 'Medio', color: '#eab308' },
      { value: 4, label: 'Alto', color: '#ea580c' },
      { value: 5, label: 'Muy alto', color: '#b91c1c' },
    ];
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const code = Math.round(v);
        if (code >= 1 && code <= 5) counts[code] += 1;
      }
    }
    return OFFICIAL_GRADES.map((g, idx) => ({
      index: idx,
      min: g.value,
      max: g.value,
      color: g.color,
      count: counts[g.value] ?? 0,
      label: g.label,
      isOfficialGrade: true,
    }));
  }

  const valid = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) return [];

  const min = valid[0];
  const max = valid[valid.length - 1];
  const uniqueValues = Array.from(new Set(valid));
  const effectiveClasses = Math.max(1, Math.min(classCount, uniqueValues.length));
  const rawColors = sampleRampColors(rampId, Math.max(2, effectiveClasses));
  const colors = options?.invertRamp ? [...rawColors].reverse() : rawColors;

  if (effectiveClasses === 1 || min === max) {
    const label = formatIndicatorValue(min, format);
    return [
      {
        index: 0,
        min,
        max,
        color: colors[colors.length - 1],
        count: valid.length,
        label,
      },
    ];
  }

  let edges: number[] = [];

  if (method === 'equalInterval') {
    const step = (max - min) / effectiveClasses;
    edges = Array.from({ length: effectiveClasses + 1 }, (_, i) =>
      i === effectiveClasses ? max : min + i * step,
    );
  } else if (method === 'quantiles') {
    edges = Array.from({ length: effectiveClasses + 1 }, (_, i) => {
      if (i === 0) return min;
      if (i === effectiveClasses) return max;
      const idx = Math.floor((i / effectiveClasses) * (valid.length - 1));
      return valid[idx];
    });
  } else if (method === 'standardDeviation') {
    const mean = valid.reduce((acc, v) => acc + v, 0) / valid.length;
    const sd = Math.sqrt(valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / valid.length);
    const half = Math.floor(effectiveClasses / 2);
    const rawEdges = [min];
    for (let i = -half; i <= half; i += 1) {
      const point = mean + i * sd;
      if (point > min && point < max) {
        rawEdges.push(point);
      }
    }
    rawEdges.push(max);
    edges = Array.from(new Set(rawEdges)).sort((a, b) => a - b);
  } else {
    // Natural breaks (Jenks) — subsample deterministically if dataset is huge (> 2500 localities)
    const sample =
      valid.length > 2500
        ? Array.from({ length: 2500 }, (_, i) =>
            valid[Math.floor((i / 2499) * (valid.length - 1))],
          )
        : valid;
    edges = computeJenksThresholds(sample, effectiveClasses);
  }

  // Ensure strictly non-decreasing bounds and build breaks
  const breaks: ClassBreak[] = [];
  const totalClasses = Math.max(1, edges.length - 1);
  const sampledFinal = sampleRampColors(rampId, Math.max(2, totalClasses));
  const finalColors = options?.invertRamp ? [...sampledFinal].reverse() : sampledFinal;

  for (let i = 0; i < totalClasses; i += 1) {
    const low = edges[i];
    const high = edges[i + 1];
    const isLast = i === totalClasses - 1;
    const count = valid.filter((v) =>
      isLast ? v >= low && v <= high : v >= low && v < high,
    ).length;

    breaks.push({
      index: i,
      min: low,
      max: high,
      color: finalColors[Math.min(i, finalColors.length - 1)],
      count,
      label: `${formatIndicatorValue(low, format)} – ${formatIndicatorValue(high, format)}`,
    });
  }

  return breaks;
}
