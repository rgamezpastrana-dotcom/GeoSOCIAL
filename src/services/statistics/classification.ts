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
): ClassBreak[] {
  const valid = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) return [];

  const min = valid[0];
  const max = valid[valid.length - 1];
  const uniqueValues = Array.from(new Set(valid));
  const effectiveClasses = Math.max(1, Math.min(classCount, uniqueValues.length));
  const colors = sampleRampColors(rampId, Math.max(2, effectiveClasses));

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
  const finalColors = sampleRampColors(rampId, Math.max(2, totalClasses));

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
