import type { TerritorialLevel } from './territory';

export type CensusDomain =
  | 'demografia'
  | 'educacion'
  | 'indigena_afromexicana'
  | 'migracion'
  | 'discapacidad'
  | 'economia'
  | 'salud'
  | 'hogares'
  | 'vivienda';

export type IndicatorValueFormat = 'integer' | 'decimal' | 'percentage' | 'ratio';

export type IndicatorValueMode = 'absolute' | 'percentage';

export type CensusTerritorialScope = 'nacional' | TerritorialLevel;

/**
 * Explicit distinction between genuine zero, positive/negative numeric value,
 * INEGI confidentiality suppression ('*'), and unavailable ('N/D' / empty).
 */
export type CensusCellStatus = 'value' | 'zero' | 'confidential' | 'unavailable';

export interface IndicatorDefinition {
  /** Clave censal oficial (ITER 2020 INEGI) o clave derivada documentada */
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
  /** Universo de referencia censal */
  referenceUniverse: string;
  /** Denominador aplicable para cálculo de porcentajes (null si no aplica metodológicamente) */
  denominatorCode: string | null;
  /** Fórmula explícita para indicadores derivados construidos exclusivamente con campos ITER/MG */
  derivedFormula?: string;
  isDerived?: boolean;
  isCatalogOfficial?: boolean;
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
  /**
   * Numeric values keyed by official INEGI indicator code.
   * Genuine zero is stored as 0.
   * Confidential ('*') and unavailable ('N/D' / empty) are stored as null (never 0).
   */
  values: Record<string, number | null>;
  /**
   * Sparse status map for non-numeric cells to strictly distinguish '*' (confidential)
   * from 'N/D' / blank (unavailable) without excessive memory overhead.
   */
  cellStatuses?: Record<string, 'confidential' | 'unavailable'>;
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
