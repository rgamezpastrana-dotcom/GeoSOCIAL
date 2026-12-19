import type { CensusCellStatus, CensusTerritorialScope } from './census';
import type { TerritorialLevel } from './territory';

/**
 * Independent official Mexican institutional data sources.
 * Every source is strictly separated by provenance and never silently blended with INEGI ITER 2020.
 */
export type InstitutionalSourceId =
  | 'inegi_iter_2020'
  | 'coneval'
  | 'conapo'
  | 'inegi_censos_economicos';

export type ExternalInstitutionalSourceId = Exclude<InstitutionalSourceId, 'inegi_iter_2020'>;

export type InstitutionalSourceStatus = 'active' | 'prepared_adapter';

export interface InstitutionalSourceIndicatorStub {
  code: string;
  label: string;
  unit: string;
  territorialScope: string;
}

export interface InstitutionalSourceSpec {
  id: InstitutionalSourceId;
  acronym: string;
  fullName: string;
  institution: string;
  officialPortalUrl: string;
  status: InstitutionalSourceStatus;
  supportedTerritorialLevels: CensusTerritorialScope[];
  joinKeyContract: string;
  thematicScope: string[];
  methodologicalSeparationNote: string;
  expectedKeyColumns: string[];
  plannedIndicators: InstitutionalSourceIndicatorStub[];
}

export interface ExternalSourceRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  name: string;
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
  fileSizeBytes: number;
  loadedAtIso: string;
  recordCount: number;
  detectedVariableCodes: string[];
  matchedKeyColumn: string;
  records: ExternalSourceRecord[];
}
