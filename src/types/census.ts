import type { TerritorialLevel } from './territory';

export type CensusDomain =
  | 'demografia'
  | 'fecundidad'
  | 'migracion'
  | 'educacion'
  | 'indigena_afromexicana'
  | 'discapacidad'
  | 'salud'
  | 'economia'
  | 'hogares'
  | 'vivienda'
  | 'servicios'
  | 'conectividad'
  | 'marginacion_rezago'
  | 'pobreza_carencias'
  | 'desarrollo_humano'
  | 'analisis_historico'
  | 'proyecciones_demograficas'
  | 'estadisticas_vitales'
  | 'infraestructura_economia'
  | 'distribucion_espacial';

export type IndicatorValueFormat =
  | 'integer'
  | 'decimal'
  | 'index_01'
  | 'percentage'
  | 'ratio'
  | 'categorical_grade'
  | 'categorical_idh'
  | 'categorical_iim'
  | 'categorical_inpi_ind'
  | 'categorical_inpi_afro';

export interface OfficialGradeCategory {
  /** Código ordinal oficial: 1 = Muy bajo, 2 = Bajo, 3 = Medio, 4 = Alto, 5 = Muy alto */
  value: 1 | 2 | 3 | 4 | 5;
  label: 'Muy bajo' | 'Bajo' | 'Medio' | 'Alto' | 'Muy alto';
  color: string;
}

export type IndicatorValueMode = 'absolute' | 'percentage';

export type CensusTerritorialScope = 'nacional' | TerritorialLevel;

/**
 * Explicit distinction between genuine zero, positive/negative numeric value,
 * INEGI confidentiality suppression ('*'), insufficient survey sample ('MI'),
 * and unavailable / not applicable ('N/D' / 'NA' / empty).
 */
export type CensusCellStatus =
  | 'value'
  | 'zero'
  | 'confidential'
  | 'insufficient_sample'
  | 'unavailable';

/**
 * Sampling nature of an individual territorial unit in probabilistic surveys (e.g. INEGI EIC 2025):
 * - 'encuesta': standard probabilistic sample estimate with SE, IC 90%, CV.
 * - 'censado': municipality enumerated exhaustively ('*' in INEGI EIC 2025 — 750 municipios).
 * - 'muestra_insuficiente': municipality with insufficient sample ('**' in INEGI EIC 2025 — 7 municipios).
 */
export type SurveySamplingStatus = 'encuesta' | 'censado' | 'muestra_insuficiente';

/**
 * Official INEGI coefficient of variation (CV %) precision tiers for EIC 2025:
 * - alta: CV < 15%
 * - moderada: 15% <= CV < 30%
 * - baja: CV >= 30%
 * - censado: exhaustive enumeration in survey frame ('*')
 * - muestra_insuficiente: suppressed due to insufficient sample ('MI' / '**')
 * - no_disponible: no precision estimator reported (e.g. derived or NA)
 */
export type PrecisionTier =
  | 'alta'
  | 'moderada'
  | 'baja'
  | 'censado'
  | 'muestra_insuficiente'
  | 'no_disponible';

/**
 * Compact 4-tuple of official INEGI EIC 2025 precision estimators:
 * [standardError, ciLower90, ciUpper90, cvPercent]
 */
export type StatisticalPrecisionTuple = [
  number | null,
  number | null,
  number | null,
  number | null,
];

export interface StatisticalPrecisionDetail {
  indicatorCode: string;
  estimate: number | null;
  standardError: number | null;
  ciLower90: number | null;
  ciUpper90: number | null;
  cvPercent: number | null;
  confidenceLevelPercent: number;
  samplingStatus: SurveySamplingStatus;
  tier: PrecisionTier;
  tierLabel: string;
  tierDescription: string;
}

export interface ScopePrecisionSummary {
  totalUnits: number;
  altaCount: number;
  moderadaCount: number;
  bajaCount: number;
  censadoCount: number;
  insufficientSampleCount: number;
  unavailableCount: number;
  medianCvPercent: number | null;
  confidenceLevelPercent: number;
}

export interface IndicatorDefinition {
  /** Clave censal oficial (ITER 2020 / EIC 2025 INEGI / CONAPO / CONEVAL) o clave derivada documentada */
  code: string;
  /** Nombre completo del indicador */
  label: string;
  shortLabel: string;
  /** Categoría temática */
  domain: CensusDomain;
  /** Subtema dentro del módulo */
  subgroup?: string;
  /** Unidad de medida */
  unit: string;
  format: IndicatorValueFormat;
  /** Descripción oficial de la variable */
  description: string;
  /** Niveles territoriales en los que aplica el indicador */
  territorialLevels: CensusTerritorialScope[];
  /** Universo de referencia censal o de encuesta */
  referenceUniverse: string;
  /** Denominador aplicable para cálculo de porcentajes (null si no aplica metodológicamente) */
  denominatorCode: string | null;
  /** Fórmula explícita para indicadores derivados construidos exclusivamente con campos ITER/EIC/MG */
  derivedFormula?: string;
  isDerived?: boolean;
  isCatalogOfficial?: boolean;
  /** True únicamente para grados oficiales publicados por CONAPO o CONEVAL (nunca se recalculan con cuantiles) */
  isOfficialGrade?: boolean;
  /** Categorías oficiales fijas (Muy bajo, Bajo, Medio, Alto, Muy alto) */
  officialGradeCategories?: OfficialGradeCategory[];
  /** True si un valor numérico mayor implica mejor situación socioeconómica (p. ej. CONAPO IM / IMN por DP2) */
  higherIsBetter?: boolean;
  /** Institución productora cuando pertenece a módulos institucionales específicos */
  institutionalSource?: 'conapo' | 'coneval' | 'inegi' | 'pnud' | 'inpi';
  /** Año de edición del índice institucional */
  referenceYear?: number;
}

export interface CensusRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  name: string;
  entityName?: string;
  municipalityName?: string;
  level: CensusTerritorialScope;
  /** Clasificación oficial ITER 2020 de tamaño de localidad (1–4 rural, 5–14 urbana; null si no aplica) */
  tamloc?: number | null;
  /** Clasificación oficial del ámbito territorial cuando existe ('URBANO' | 'RURAL') */
  ambito?: 'URBANO' | 'RURAL' | null;
  /** Naturaleza muestral de la unidad territorial en encuestas probabilísticas (EIC 2025) */
  samplingStatus?: SurveySamplingStatus;
  /** Etiqueta oficial del grado publicado por CONAPO o CONEVAL (Muy bajo .. Muy alto) */
  officialGradeLabel?: string | null;
  /** True en CONAPO 2025 para los 7 municipios imputados con media de vecinos por muestra insuficiente en EIC 2025 */
  imputedNeighborMean?: boolean;
  /** Referencia al Distrito oficial de Oaxaca cuando PNUD publica IDH por distrito (30 distritos en 2010-2020) */
  oaxacaDistrict?: {
    code: string;
    name: string;
    region: string;
  };
  /**
   * Numeric values keyed by official indicator code.
   * Genuine zero is stored as 0.
   * Confidential ('*'), insufficient sample ('MI'), and unavailable ('N/D' / 'NA') are stored as null (never 0).
   */
  values: Record<string, number | null>;
  /**
   * Sparse status map for non-numeric cells to strictly distinguish '*' (confidential),
   * 'MI' (insufficient_sample), and 'N/D' / 'NA' (unavailable).
   */
  cellStatuses?: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'>;
  /**
   * Official statistical precision estimators keyed by indicator code (for probabilistic surveys like EIC 2025):
   * [standardError, ciLower90, ciUpper90, cvPercent].
   */
  precision?: Record<string, StatisticalPrecisionTuple>;
}

export interface LoadedTabularDataset {
  id: string;
  level: CensusTerritorialScope;
  fileName: string;
  fileSizeBytes: number;
  loadedAtIso: string;
  sourceOrigin: 'manual' | 'hosted';
  recordCount: number;
  detectedIndicatorCodes: string[];
  zeroCellCount: number;
  confidentialCellCount: number;
  insufficientSampleCellCount?: number;
  unavailableCellCount: number;
  /** Backward-compatible alias for confidentialCellCount */
  suppressedCellCount: number;
  duplicateRowsSkipped: number;
  excludedAggregateRows: number;
  records: CensusRecord[];
}

export interface LoadedCartographyLayer {
  id: string;
  level: TerritorialLevel;
  fileName: string;
  fileSizeBytes: number;
  loadedAtIso: string;
  featureCount: number;
  matchedKeyField: string;
  geojson: import('./territory').TerritorialFeatureCollection;
}

export interface DataImportValidation {
  ok: boolean;
  warnings: string[];
  errors: string[];
}

export interface HostedIterAutoLoadState {
  status: 'checking' | 'loaded' | 'unavailable' | 'error';
  message: string;
  checkedManifestPath: string;
  loadedFiles: string[];
}
