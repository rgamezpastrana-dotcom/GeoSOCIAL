import type { ClassificationMethod, DescriptiveStatistics, TerritorialRankingEntry } from './statistics';
import type { IndicatorDefinition } from './census';
import type { TerritorialLevel } from './territory';

export type ReportFormat = 'csv' | 'json' | 'html';

export interface ReportOptions {
  title: string;
  author: string;
  notes: string;
  includeDescriptiveStats: boolean;
  includeRankingTable: boolean;
  includeMethodologyNotes: boolean;
  maxTableRows: number;
}

export interface ReportPayload {
  generatedAtIso: string;
  options: ReportOptions;
  territorialLevel: TerritorialLevel;
  scopeLabel: string;
  indicator: IndicatorDefinition;
  classificationMethod: ClassificationMethod;
  datasetFileName: string | null;
  statistics: DescriptiveStatistics | null;
  ranking: TerritorialRankingEntry[];
  basemapLabel?: string;
  basemapAttribution?: string;
  isHypsometricBasemap?: boolean;
  mapSnapshotDataUrl?: string | null;
}

