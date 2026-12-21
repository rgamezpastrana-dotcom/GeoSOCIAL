import { FEDERAL_ENTITIES_BY_CODE } from '../../config';
import type { CensusRecord } from '../../types';
import { HECTARES_PER_KM2 } from '../cartography/geodesicArea';
import type { HistoricalPopulationLookup } from '../data/historicalPopulationLoader';

export interface DensityTierDefinition {
  id: string;
  label: string;
  rangeLabel: string;
  minInclusive: number;
  maxExclusive: number | null;
  color: string;
}

export const DEMOGRAPHIC_DENSITY_TIERS: DensityTierDefinition[] = [
  {
    id: 'muy-baja',
    label: 'Muy baja',
    rangeLabel: '< 20 hab./km²',
    minInclusive: 0,
    maxExclusive: 20,
    color: '#fde2a7',
  },
  {
    id: 'baja',
    label: 'Baja',
    rangeLabel: '20 – 50 hab./km²',
    minInclusive: 20,
    maxExclusive: 50,
    color: '#f7b267',
  },
  {
    id: 'media',
    label: 'Media',
    rangeLabel: '50 – 150 hab./km²',
    minInclusive: 50,
    maxExclusive: 150,
    color: '#eb7a44',
  },
  {
    id: 'alta',
    label: 'Alta',
    rangeLabel: '150 – 500 hab./km²',
    minInclusive: 150,
    maxExclusive: 500,
    color: '#d1493f',
  },
  {
    id: 'muy-alta',
    label: 'Muy alta',
    rangeLabel: '≥ 500 hab./km²',
    minInclusive: 500,
    maxExclusive: null,
    color: '#881b2f',
  },
];

export interface DensityTierSummary {
  tier: DensityTierDefinition;
  unitCount: number;
  unitSharePct: number;
  accumulatedPopulation: number;
  populationSharePct: number;
  accumulatedAreaKm2: number;
  areaSharePct: number;
  tierRegionalDensityKm2: number | null;
}

export interface DensityTimeSeriesPoint {
  year: number;
  population: number | null;
  areaKm2: number | null;
  densityKm2: number | null;
  densityHa: number | null;
  stateDensityKm2: number | null;
  nationalDensityKm2: number | null;
  changeAbsFromPrev: number | null;
  changePctFromPrev: number | null;
}

export interface DensityHistogramBucket {
  label: string;
  min: number;
  max: number;
  count: number;
  sharePct: number;
}

export interface DensityBenchmarkItem {
  id: 'target' | 'regional' | 'state' | 'national';
  label: string;
  population: number | null;
  areaKm2: number | null;
  areaHa: number | null;
  densityKm2: number | null;
  densityHa: number | null;
}

export interface DensityAnalysisBundle {
  targetCvegeo: string | null;
  targetLabel: string;
  targetIsPointWithoutPolygon: boolean;
  /** True when target unit's territorial delimitation changed between active cartography and census year */
  targetExcludedByTemporalMismatch: boolean;
  targetTemporalExclusionReason: string | null;
  /** Target territory single-unit metrics (from unsimplified WGS84 geodesic area) */
  targetPopulation2020: number | null;
  targetAreaKm2: number | null;
  targetAreaHa: number | null;
  targetDensityKm2: number | null;
  targetDensityHa: number | null;
  /** Comparable intercensal change for target territory */
  compareFromYear: number;
  compareToYear: number;
  targetChangeAbsKm2: number | null;
  targetChangePct: number | null;
  /** Regional aggregation across active scope (STRICT: Σ POBTOT / Σ Superficie) */
  scopeUnitCount: number;
  scopeValidPolygonUnits: number;
  scopeExcludedPointOrNoAreaUnits: number;
  scopeExcludedTemporalMismatchUnits: number;
  /** True when regional municipal density excludes new or boundary-modified municipalities */
  isPartialTerritorialCoverage: boolean;
  partialCoverageNotice: string | null;
  activeCartographicEditionLabel: string;
  regionalAccumulatedPopulation: number | null;
  regionalTotalAreaKm2: number | null;
  regionalTotalAreaHa: number | null;
  regionalDensityKm2: number | null;
  regionalDensityHa: number | null;
  simpleUnweightedMeanDensityKm2: number | null;
  regionalChangeAbsKm2: number | null;
  regionalChangePct: number | null;
  regionalComparableUnitsCount: number;
  /** State and National official reference benchmarks (always from matching state/national official population & surface) */
  stateReference: DensityBenchmarkItem | null;
  nationalReference: DensityBenchmarkItem | null;
  benchmarks: DensityBenchmarkItem[];
  /** Classification of active scope units into demographic density tiers */
  densityTiers: DensityTierSummary[];
  /** Distribution histogram of valid unit densities */
  histogram: DensityHistogramBucket[];
  /** Official comparable census time series (2000, 2005, 2010, 2020) */
  availableYears: number[];
  targetTimeSeries: DensityTimeSeriesPoint[];
  regionalTimeSeries: DensityTimeSeriesPoint[];
}

function resolveYearPop(
  cvegeo: string,
  year: number,
  historicalLookup: HistoricalPopulationLookup,
  fallback2020Pop: number | null,
): number | null {
  const histVal = historicalLookup[cvegeo]?.[year];
  if (typeof histVal === 'number' && Number.isFinite(histVal)) return histVal;
  if (year === 2020 && typeof fallback2020Pop === 'number' && Number.isFinite(fallback2020Pop)) {
    return fallback2020Pop;
  }
  return null;
}

function buildDensityHistogram(values: number[]): DensityHistogramBucket[] {
  if (values.length === 0) return [];
  // Demographic scale buckets handle extreme right-skew (1 hab/km² up to 17,000+ hab/km²) legibly
  const edges = [0, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, Infinity];
  const labels = [
    '<10',
    '10–25',
    '25–50',
    '50–100',
    '100–250',
    '250–500',
    '500–1k',
    '1k–2.5k',
    '2.5k–5k',
    '≥5k',
  ];

  const counts = new Array<number>(labels.length).fill(0);
  for (const v of values) {
    for (let i = 0; i < labels.length; i += 1) {
      const low = edges[i];
      const high = edges[i + 1];
      if (v >= low && (high === Infinity || v < high)) {
        counts[i] += 1;
        break;
      }
    }
  }

  // Trim trailing empty high buckets above the maximum observed value
  let lastNonEmpty = counts.length - 1;
  while (lastNonEmpty > 3 && counts[lastNonEmpty] === 0) {
    lastNonEmpty -= 1;
  }

  const total = values.length;
  const buckets: DensityHistogramBucket[] = [];
  for (let i = 0; i <= lastNonEmpty; i += 1) {
    buckets.push({
      label: labels[i],
      min: edges[i],
      max: edges[i + 1],
      count: counts[i],
      sharePct: total > 0 ? (counts[i] / total) * 100 : 0,
    });
  }
  return buckets;
}

export function buildDensityAnalysisBundle(params: {
  targetRecord: CensusRecord | null;
  targetLabel: string;
  scopeRecords: CensusRecord[];
  stateRecords: CensusRecord[];
  nationalRecord: CensusRecord | null;
  activeCveEnt: string;
  areaKm2Lookup: Record<string, number>;
  historicalPopLookup: HistoricalPopulationLookup;
  availableYears: number[];
  compareFromYear: number;
  compareToYear: number;
  densityIncompatibleCvegeos?: Set<string>;
  temporalIssueReasonsByCvegeo?: Record<string, string>;
  externalPartialCoverageNotice?: string | null;
  externalPartialCoverageExcludedCount?: number;
  activeCartographicEditionLabel?: string;
}): DensityAnalysisBundle {
  const {
    targetRecord,
    targetLabel,
    scopeRecords,
    stateRecords,
    nationalRecord,
    activeCveEnt,
    areaKm2Lookup,
    historicalPopLookup,
    availableYears,
    compareFromYear,
    compareToYear,
    densityIncompatibleCvegeos,
    temporalIssueReasonsByCvegeo,
    externalPartialCoverageNotice,
    externalPartialCoverageExcludedCount = 0,
    activeCartographicEditionLabel = 'INEGI. Marco Geoestadístico, Censo 2020',
  } = params;

  const years = availableYears.length > 0 ? [...availableYears].sort((a, b) => a - b) : [2020];

  // 1. National benchmark (always from official national population & matching official national surface)
  const natPop =
    (typeof nationalRecord?.values?.POBTOT === 'number' ? nationalRecord.values.POBTOT : null) ??
    historicalPopLookup['00']?.[2020] ??
    null;
  const natArea = typeof areaKm2Lookup['00'] === 'number' && areaKm2Lookup['00'] > 0 ? areaKm2Lookup['00'] : null;
  const nationalReference: DensityBenchmarkItem | null =
    natPop !== null && natArea !== null
      ? {
          id: 'national',
          label: 'Nacional (Estados Unidos Mexicanos)',
          population: natPop,
          areaKm2: natArea,
          areaHa: natArea * HECTARES_PER_KM2,
          densityKm2: natPop / natArea,
          densityHa: natPop / (natArea * HECTARES_PER_KM2),
        }
      : null;

  // 2. State benchmark (always computed from official state population and official state surface)
  const effectiveEnt =
    (targetRecord && targetRecord.level !== 'nacional' ? targetRecord.cveEnt : activeCveEnt) || '';
  let stateReference: DensityBenchmarkItem | null = null;
  if (effectiveEnt && effectiveEnt !== '00') {
    const stateRec = stateRecords.find((r) => r.cvegeo === effectiveEnt) ?? null;
    const stPop =
      (typeof stateRec?.values?.POBTOT === 'number' ? stateRec.values.POBTOT : null) ??
      historicalPopLookup[effectiveEnt]?.[2020] ??
      null;
    const stArea =
      typeof areaKm2Lookup[effectiveEnt] === 'number' && areaKm2Lookup[effectiveEnt] > 0
        ? areaKm2Lookup[effectiveEnt]
        : null;
    const stName =
      stateRec?.name ?? FEDERAL_ENTITIES_BY_CODE[effectiveEnt]?.name ?? `Entidad ${effectiveEnt}`;
    if (stPop !== null && stArea !== null) {
      stateReference = {
        id: 'state',
        label: `Estatal (${stName})`,
        population: stPop,
        areaKm2: stArea,
        areaHa: stArea * HECTARES_PER_KM2,
        densityKm2: stPop / stArea,
        densityHa: stPop / (stArea * HECTARES_PER_KM2),
      };
    }
  }

  // 3. Target territory metrics (strictly null for density if delimitation changed across editions)
  const targetCvegeo = targetRecord?.cvegeo ?? null;
  const targetExcludedByTemporalMismatch = Boolean(
    targetCvegeo && densityIncompatibleCvegeos?.has(targetCvegeo),
  );
  const targetTemporalExclusionReason =
    targetExcludedByTemporalMismatch && targetCvegeo
      ? temporalIssueReasonsByCvegeo?.[targetCvegeo] ??
        'Delimitación territorial modificada entre la edición cartográfica activa y la fuente censal: no se divide la población censal entre una superficie de delimitación distinta.'
      : null;

  const targetPop2020 =
    typeof targetRecord?.values?.POBTOT === 'number' && Number.isFinite(targetRecord.values.POBTOT)
      ? targetRecord.values.POBTOT
      : null;
  const targetAreaKm2 =
    targetCvegeo && typeof areaKm2Lookup[targetCvegeo] === 'number' && areaKm2Lookup[targetCvegeo] > 0
      ? areaKm2Lookup[targetCvegeo]
      : null;
  const targetAreaHa = targetAreaKm2 !== null ? targetAreaKm2 * HECTARES_PER_KM2 : null;
  const targetDensityKm2 =
    !targetExcludedByTemporalMismatch && targetPop2020 !== null && targetAreaKm2 !== null
      ? targetPop2020 / targetAreaKm2
      : null;
  const targetDensityHa =
    !targetExcludedByTemporalMismatch && targetPop2020 !== null && targetAreaHa !== null
      ? targetPop2020 / targetAreaHa
      : null;
  const targetIsPointWithoutPolygon = Boolean(
    targetRecord && targetRecord.level === 'localidad' && targetAreaKm2 === null,
  );

  // Target intercensal change
  let targetChangeAbsKm2: number | null = null;
  let targetChangePct: number | null = null;
  if (!targetExcludedByTemporalMismatch && targetCvegeo && targetAreaKm2 !== null) {
    const pFrom = resolveYearPop(targetCvegeo, compareFromYear, historicalPopLookup, targetPop2020);
    const pTo = resolveYearPop(targetCvegeo, compareToYear, historicalPopLookup, targetPop2020);
    if (pFrom !== null && pTo !== null) {
      const dFrom = pFrom / targetAreaKm2;
      const dTo = pTo / targetAreaKm2;
      targetChangeAbsKm2 = dTo - dFrom;
      targetChangePct = dFrom > 0 ? ((dTo - dFrom) / dFrom) * 100 : null;
    }
  }

  // 4. Regional aggregation across active scope (STRICT: Σ POBTOT / Σ Superficie over compatible polygons only)
  let validUnits = 0;
  let excludedPointOrNoAreaUnits = 0;
  let excludedTemporalMismatchUnits = 0;
  let accPop = 0;
  let accArea = 0;
  const validUnitDensities: number[] = [];

  const tierAcc = DEMOGRAPHIC_DENSITY_TIERS.map((tier) => ({
    tier,
    unitCount: 0,
    accumulatedPopulation: 0,
    accumulatedAreaKm2: 0,
  }));

  for (const rec of scopeRecords) {
    if (densityIncompatibleCvegeos?.has(rec.cvegeo)) {
      excludedTemporalMismatchUnits += 1;
      continue;
    }
    const p = rec.values?.POBTOT;
    const a = areaKm2Lookup[rec.cvegeo];
    if (typeof p === 'number' && Number.isFinite(p) && typeof a === 'number' && Number.isFinite(a) && a > 0) {
      const d = p / a;
      validUnits += 1;
      accPop += p;
      accArea += a;
      validUnitDensities.push(d);

      const bucket = tierAcc.find(
        (t) =>
          d >= t.tier.minInclusive &&
          (t.tier.maxExclusive === null || d < t.tier.maxExclusive),
      );
      if (bucket) {
        bucket.unitCount += 1;
        bucket.accumulatedPopulation += p;
        bucket.accumulatedAreaKm2 += a;
      }
    } else {
      excludedPointOrNoAreaUnits += 1;
    }
  }

  const regionalDensityKm2 = accArea > 0 ? accPop / accArea : null;
  const regionalDensityHa = accArea > 0 ? accPop / (accArea * HECTARES_PER_KM2) : null;
  const simpleUnweightedMeanDensityKm2 =
    validUnitDensities.length > 0
      ? validUnitDensities.reduce((s, v) => s + v, 0) / validUnitDensities.length
      : null;

  // Detect explicit partial territorial coverage (when viewing municipal level under a mismatched edition or excluding units)
  const isMunicipalScope = scopeRecords.some((r) => r.level === 'municipio');
  const totalTemporalExcluded = Math.max(
    excludedTemporalMismatchUnits,
    isMunicipalScope ? externalPartialCoverageExcludedCount : 0,
  );
  const isPartialTerritorialCoverage =
    (isMunicipalScope && totalTemporalExcluded > 0) ||
    excludedTemporalMismatchUnits > 0;

  const partialCoverageNotice = isPartialTerritorialCoverage
    ? externalPartialCoverageNotice ||
      `Cobertura territorial parcial: densidad regional calculada exclusivamente con ${validUnits.toLocaleString('es-MX')} unidades con correspondencia territorial exacta (${totalTemporalExcluded.toLocaleString('es-MX')} unidad(es) excluida(s) por modificación de delimitación o nueva creación). Para densidad estatal completa consulte el referente estatal oficial.`
    : null;

  // Regional intercensal density change (over units with compatible polygon + both years)
  let regPopFrom = 0;
  let regPopTo = 0;
  let regCompArea = 0;
  let regionalComparableUnitsCount = 0;
  for (const rec of scopeRecords) {
    if (densityIncompatibleCvegeos?.has(rec.cvegeo)) continue;
    const a = areaKm2Lookup[rec.cvegeo];
    if (typeof a !== 'number' || !Number.isFinite(a) || a <= 0) continue;
    const fallback2020 = typeof rec.values?.POBTOT === 'number' ? rec.values.POBTOT : null;
    const pFrom = resolveYearPop(rec.cvegeo, compareFromYear, historicalPopLookup, fallback2020);
    const pTo = resolveYearPop(rec.cvegeo, compareToYear, historicalPopLookup, fallback2020);
    if (pFrom !== null && pTo !== null) {
      regPopFrom += pFrom;
      regPopTo += pTo;
      regCompArea += a;
      regionalComparableUnitsCount += 1;
    }
  }
  let regionalChangeAbsKm2: number | null = null;
  let regionalChangePct: number | null = null;
  if (regCompArea > 0) {
    const dFrom = regPopFrom / regCompArea;
    const dTo = regPopTo / regCompArea;
    regionalChangeAbsKm2 = dTo - dFrom;
    regionalChangePct = dFrom > 0 ? ((dTo - dFrom) / dFrom) * 100 : null;
  }

  // 5. Density classification tiers
  const densityTiers: DensityTierSummary[] = tierAcc.map((item) => ({
    tier: item.tier,
    unitCount: item.unitCount,
    unitSharePct: validUnits > 0 ? (item.unitCount / validUnits) * 100 : 0,
    accumulatedPopulation: item.accumulatedPopulation,
    populationSharePct: accPop > 0 ? (item.accumulatedPopulation / accPop) * 100 : 0,
    accumulatedAreaKm2: item.accumulatedAreaKm2,
    areaSharePct: accArea > 0 ? (item.accumulatedAreaKm2 / accArea) * 100 : 0,
    tierRegionalDensityKm2:
      item.accumulatedAreaKm2 > 0
        ? item.accumulatedPopulation / item.accumulatedAreaKm2
        : null,
  }));

  // 6. Time series for target territory & active regional scope (2000, 2005, 2010, 2020)
  const targetTimeSeries: DensityTimeSeriesPoint[] = [];
  let prevTargetDens: number | null = null;
  for (const yr of years) {
    const pop = targetCvegeo
      ? resolveYearPop(targetCvegeo, yr, historicalPopLookup, targetPop2020)
      : null;
    const densKm2 =
      !targetExcludedByTemporalMismatch && pop !== null && targetAreaKm2 !== null
        ? pop / targetAreaKm2
        : null;
    const densHa = densKm2 !== null ? densKm2 / HECTARES_PER_KM2 : null;

    const stPopYr = effectiveEnt ? historicalPopLookup[effectiveEnt]?.[yr] ?? null : null;
    const stDensYr =
      stPopYr !== null && stateReference?.areaKm2 ? stPopYr / stateReference.areaKm2 : null;
    const natPopYr = historicalPopLookup['00']?.[yr] ?? null;
    const natDensYr =
      natPopYr !== null && nationalReference?.areaKm2 ? natPopYr / nationalReference.areaKm2 : null;

    const changeAbsFromPrev =
      densKm2 !== null && prevTargetDens !== null ? densKm2 - prevTargetDens : null;
    const changePctFromPrev =
      densKm2 !== null && prevTargetDens !== null && prevTargetDens > 0
        ? ((densKm2 - prevTargetDens) / prevTargetDens) * 100
        : null;
    if (densKm2 !== null) prevTargetDens = densKm2;

    targetTimeSeries.push({
      year: yr,
      population: pop,
      areaKm2: targetExcludedByTemporalMismatch ? null : targetAreaKm2,
      densityKm2: densKm2,
      densityHa: densHa,
      stateDensityKm2: stDensYr,
      nationalDensityKm2: natDensYr,
      changeAbsFromPrev,
      changePctFromPrev,
    });
  }

  const regionalTimeSeries: DensityTimeSeriesPoint[] = [];
  let prevRegDens: number | null = null;
  for (const yr of years) {
    let popSum = 0;
    let areaSum = 0;
    for (const rec of scopeRecords) {
      if (densityIncompatibleCvegeos?.has(rec.cvegeo)) continue;
      const a = areaKm2Lookup[rec.cvegeo];
      if (typeof a !== 'number' || !Number.isFinite(a) || a <= 0) continue;
      const fallback2020 = typeof rec.values?.POBTOT === 'number' ? rec.values.POBTOT : null;
      const p = resolveYearPop(rec.cvegeo, yr, historicalPopLookup, fallback2020);
      if (p !== null) {
        popSum += p;
        areaSum += a;
      }
    }
    const densKm2 = areaSum > 0 ? popSum / areaSum : null;
    const densHa = densKm2 !== null ? densKm2 / HECTARES_PER_KM2 : null;
    const stPopYr = effectiveEnt ? historicalPopLookup[effectiveEnt]?.[yr] ?? null : null;
    const stDensYr =
      stPopYr !== null && stateReference?.areaKm2 ? stPopYr / stateReference.areaKm2 : null;
    const natPopYr = historicalPopLookup['00']?.[yr] ?? null;
    const natDensYr =
      natPopYr !== null && nationalReference?.areaKm2 ? natPopYr / nationalReference.areaKm2 : null;

    const changeAbsFromPrev =
      densKm2 !== null && prevRegDens !== null ? densKm2 - prevRegDens : null;
    const changePctFromPrev =
      densKm2 !== null && prevRegDens !== null && prevRegDens > 0
        ? ((densKm2 - prevRegDens) / prevRegDens) * 100
        : null;
    if (densKm2 !== null) prevRegDens = densKm2;

    regionalTimeSeries.push({
      year: yr,
      population: areaSum > 0 ? popSum : null,
      areaKm2: areaSum > 0 ? areaSum : null,
      densityKm2: densKm2,
      densityHa: densHa,
      stateDensityKm2: stDensYr,
      nationalDensityKm2: natDensYr,
      changeAbsFromPrev,
      changePctFromPrev,
    });
  }

  // 7. Benchmarks list for direct comparative visualization
  const benchmarks: DensityBenchmarkItem[] = [];
  if (targetRecord && targetRecord.level !== 'nacional') {
    benchmarks.push({
      id: 'target',
      label: targetExcludedByTemporalMismatch
        ? `${targetRecord.name} (delimitación modificada)`
        : targetRecord.name,
      population: targetPop2020,
      areaKm2: targetAreaKm2,
      areaHa: targetAreaHa,
      densityKm2: targetDensityKm2,
      densityHa: targetDensityHa,
    });
  }
  if (validUnits > 1 && regionalDensityKm2 !== null) {
    benchmarks.push({
      id: 'regional',
      label: isPartialTerritorialCoverage
        ? `Conjunto compatible (${validUnits} unid. · cobertura parcial)`
        : `Conjunto activo (${validUnits} unid.)`,
      population: accPop,
      areaKm2: accArea,
      areaHa: accArea * HECTARES_PER_KM2,
      densityKm2: regionalDensityKm2,
      densityHa: regionalDensityHa,
    });
  }
  if (stateReference && stateReference.label !== targetRecord?.name) {
    benchmarks.push(stateReference);
  }
  if (nationalReference) {
    benchmarks.push(nationalReference);
  }

  return {
    targetCvegeo,
    targetLabel,
    targetIsPointWithoutPolygon,
    targetExcludedByTemporalMismatch,
    targetTemporalExclusionReason,
    targetPopulation2020: targetPop2020,
    targetAreaKm2,
    targetAreaHa,
    targetDensityKm2,
    targetDensityHa,
    compareFromYear,
    compareToYear,
    targetChangeAbsKm2,
    targetChangePct,
    scopeUnitCount: scopeRecords.length,
    scopeValidPolygonUnits: validUnits,
    scopeExcludedPointOrNoAreaUnits: excludedPointOrNoAreaUnits,
    scopeExcludedTemporalMismatchUnits: totalTemporalExcluded,
    isPartialTerritorialCoverage,
    partialCoverageNotice,
    activeCartographicEditionLabel,
    regionalAccumulatedPopulation: validUnits > 0 ? accPop : null,
    regionalTotalAreaKm2: validUnits > 0 ? accArea : null,
    regionalTotalAreaHa: validUnits > 0 ? accArea * HECTARES_PER_KM2 : null,
    regionalDensityKm2,
    regionalDensityHa,
    simpleUnweightedMeanDensityKm2,
    regionalChangeAbsKm2,
    regionalChangePct,
    regionalComparableUnitsCount,
    stateReference,
    nationalReference,
    benchmarks,
    densityTiers,
    histogram: buildDensityHistogram(validUnitDensities),
    availableYears: years,
    targetTimeSeries,
    regionalTimeSeries,
  };
}
