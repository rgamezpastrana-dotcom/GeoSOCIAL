import type {
  CensusCellStatus,
  CensusDomain,
  CensusTerritorialScope,
  IndicatorValueFormat,
} from './census';
import type { StatisticalSourceReferenceYear, TerritorialLevel } from './territory';

/**
 * Independent official Mexican institutional data sources.
 * Every source is strictly separated by provenance and never silently blended with INEGI ITER 2020.
 */
export type InstitutionalSourceId =
  | 'inegi_iter_2020'
  | 'inegi_intercensal_2025'
  | 'coneval'
  | 'conapo'
  | 'pobreza_coneval_inegi'
  | 'pnud_idh_2010_2020'
  | 'inegi_historico_1990_2025'
  | 'conapo_proyecciones_1990_2040'
  | 'conapo_migracion_2000_2020'
  | 'inpi_diversidad_2020'
  | 'inegi_vitales_2019_2025'
  | 'infraestructura_servicios_economia'
  | 'distribucion_espacial_poblacion';

export type ExternalInstitutionalSourceId = Exclude<InstitutionalSourceId, 'inegi_iter_2020'>;

export type InstitutionalSourceStatus = 'active' | 'prepared_adapter';

export type DataSourceAvailabilityStatus = 'available' | 'pending';

export type OpenDataFormat = 'CSV' | 'JSON' | 'GeoJSON' | 'TopoJSON' | 'GeoTIFF';

export type StatisticalNature =
  | 'censo'
  | 'encuesta_probabilistica'
  | 'estimacion_compuesta'
  | 'proyeccion_demografica'
  | 'registros_administrativos'
  | 'censo_economico'
  | 'estimacion_raster_modelada';

export interface SourceThematicModuleSpec {
  id: CensusDomain;
  label: string;
  description: string;
}

export interface InstitutionalSourceIndicatorStub {
  code: string;
  label: string;
  shortLabel?: string;
  domain?: CensusDomain;
  subgroup?: string;
  unit: string;
  format?: IndicatorValueFormat;
  description?: string;
  territorialScope: string;
  referenceUniverse?: string;
}

export interface InstitutionalSourceSpec {
  id: InstitutionalSourceId;
  acronym: string;
  /** Nombre completo del conjunto de datos */
  fullName: string;
  /** Institución responsable */
  institution: string;
  /** Naturaleza estadística oficial (censo exhaustivo vs. encuesta probabilística) */
  statisticalNature: StatisticalNature;
  /** Nivel de confianza de intervalos publicados cuando se trata de encuesta (p. ej. 90 en EIC 2025) */
  confidenceLevelPercent?: number;
  /** Advertencia metodológica específica sobre cobertura de localidades cuando no es exhaustiva */
  localityCoverageDisclaimer?: string;
  /** Año de referencia estadístico */
  referenceYear: StatisticalSourceReferenceYear;
  /** Etiqueta de referencia temporal (p. ej. "2020", "2025", "2024") */
  referenceYearLabel: string;
  /** Cobertura geográfica oficial */
  geographicCoverage: string;
  /** Niveles de desagregación territorial disponibles en la fuente (incluye nacional si aplica) */
  supportedTerritorialLevels: CensusTerritorialScope[];
  /** Niveles interactivos seleccionables en el visor cartográfico */
  interactiveTerritorialLevels: TerritorialLevel[];
  /** Módulos temáticos disponibles para esta fuente */
  thematicModules: SourceThematicModuleSpec[];
  /** Unidades de medida registradas en la fuente */
  unitsOfMeasure: string[];
  /** Metodología oficial y reglas de interpretación */
  methodology: string;
  /** URL oficial de la institución / programa (sin inventar endpoints) */
  officialPortalUrl: string;
  /** Fecha de actualización del registro o conjunto de datos */
  updatedAt: string;
  /** Disponibilidad real en la plataforma: disponible o pendiente de integración */
  availabilityStatus: DataSourceAvailabilityStatus;
  /** Formatos abiertos compatibles con despliegue estático (GitHub Pages, sin API Key) */
  openFormats: OpenDataFormat[];
  /** Ruta relativa del manifiesto local estático cuando existe (null si pendiente) */
  hostedManifestPath: string | null;
  /** Compatibilidad retroactiva con vistas previas */
  status: InstitutionalSourceStatus;
  joinKeyContract: string;
  thematicScope: string[];
  methodologicalSeparationNote: string;
  expectedKeyColumns: string[];
  plannedIndicators: InstitutionalSourceIndicatorStub[];
}

export interface SourceLoadState {
  sourceId: InstitutionalSourceId;
  status: 'ready' | 'loading' | 'pending' | 'loaded_manual' | 'error';
  message: string;
  loadedLevels: CensusTerritorialScope[];
  loadedAtIso?: string;
}

export interface ExternalSourceRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  name: string;
  entityName?: string;
  municipalityName?: string;
  level: TerritorialLevel;
  sourceId: ExternalInstitutionalSourceId;
  values: Record<string, number | null>;
  cellStatuses?: Record<string, Exclude<CensusCellStatus, 'value' | 'zero'>>;
}

export interface LoadedExternalDataset {
  id: string;
  sourceId: ExternalInstitutionalSourceId;
  sourceAcronym: string;
  sourceFullName: string;
  institution: string;
  editionLabel: string;
  level: TerritorialLevel;
  fileName: string;
  fileFormat: 'CSV' | 'JSON';
  fileSizeBytes: number;
  loadedAtIso: string;
  sourceOrigin: 'manual' | 'hosted';
  recordCount: number;
  detectedVariableCodes: string[];
  matchedKeyColumn: string;
  records: ExternalSourceRecord[];
}
