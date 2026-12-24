import type {
  CensusCellStatus,
  StatisticalPrecisionDetail,
  SurveySamplingStatus,
} from './census';
import type { TerritorialLevel } from './territory';

export type ClassificationMethod =
  | 'quantiles'
  | 'equalInterval'
  | 'naturalBreaks'
  | 'standardDeviation';

export interface ClassBreak {
  index: number;
  min: number;
  max: number;
  color: string;
  count: number;
  label: string;
  /** True cuando corresponde a categorías oficiales publicadas por CONAPO/CONEVAL (sin cuantiles) */
  isOfficialGrade?: boolean;
}

export interface DescriptiveStatistics {
  totalUnits: number;
  validCount: number;
  zeroCount: number;
  confidentialCount: number;
  insufficientSampleCount?: number;
  unavailableCount: number;
  missingCount: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  variance: number;
  standardDeviation: number;
  coefficientOfVariation: number | null;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  iqr: number;
}

export interface TerritorialRankingEntry {
  rank: number;
  cvegeo: string;
  cveEnt: string;
  name: string;
  entityName?: string;
  municipalityName?: string;
  level: TerritorialLevel;
  value: number | null;
  cellStatus: CensusCellStatus;
  shareOfTotal: number | null;
  denominatorPercentage: number | null;
  samplingStatus?: SurveySamplingStatus;
  precision?: StatisticalPrecisionDetail | null;
  officialGradeLabel?: string | null;
  imputedNeighborMean?: boolean;
}

export interface ColorRampOption {
  id: string;
  label: string;
  colors: string[];
}

export type QueryOperator = '>=' | '<=' | '>' | '<' | '=';

export interface AdvancedQueryRule {
  id: string;
  indicatorCode: string;
  operator: QueryOperator;
  value: string;
}

export interface ValueFilterOptions {
  searchText: string;
  minValue: string;
  maxValue: string;
  excludeMissing: boolean;
}

export type RightPanelTab =
  | 'resumen'
  | 'graficas'
  | 'tablas'
  | 'comparar'
  | 'exportar'
  | 'reportes';

