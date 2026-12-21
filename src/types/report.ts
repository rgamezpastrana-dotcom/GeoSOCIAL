import type { ClassificationMethod, DescriptiveStatistics, TerritorialRankingEntry } from './statistics';
import type {
  IndicatorDefinition,
  ScopePrecisionSummary,
  StatisticalPrecisionDetail,
} from './census';
import type { InstitutionalSourceSpec } from './externalSources';
import type { TerritorialLevel } from './territory';

export type ReportFormat = 'csv' | 'json' | 'html' | 'pdf';

export type PdfPaperSize = 'a4' | 'letter';
export type PdfOrientation = 'portrait' | 'landscape';

export interface MapExtentSnapshot {
  south: number;
  west: number;
  north: number;
  east: number;
  zoom: number;
  centerLat: number;
  centerLng: number;
  /** Optional clean WebGL basemap canvas data URL (used for OpenFreeMap vector styles without Leaflet controls) */
  basemapCanvasDataUrl?: string | null;
}

export interface ReportOptions {
  title: string;
  subtitle: string;
  author: string;
  notes: string;
  orientation: PdfOrientation;
  paperSize: PdfPaperSize;
  includeMap: boolean;
  includeDescriptiveStats: boolean;
  includeCharts: boolean;
  includeRankingTable: boolean;
  includeMethodologyNotes: boolean;
  /** Disabled by default; only generated when explicitly enabled by the user */
  includeInterpretiveSummary: boolean;
  maxTableRows: number;
}

export const DEFAULT_REPORT_OPTIONS: ReportOptions = {
  title: 'Reporte Técnico Territorial — GeoSOCIAL México',
  subtitle: 'Análisis cartográfico y estadístico sociodemográfico',
  author: '',
  notes: '',
  orientation: 'portrait',
  paperSize: 'letter',
  includeMap: true,
  includeDescriptiveStats: true,
  includeCharts: true,
  includeRankingTable: true,
  includeMethodologyNotes: true,
  includeInterpretiveSummary: false,
  maxTableRows: 100,
};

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
  dataSource?: InstitutionalSourceSpec;
  isSurveySource?: boolean;
  activePrecisionDetail?: StatisticalPrecisionDetail | null;
  scopePrecisionSummary?: ScopePrecisionSummary | null;
  basemapLabel?: string;
  basemapAttribution?: string;
  isHypsometricBasemap?: boolean;
  mapSnapshotDataUrl?: string | null;
  areaKm2Lookup?: Record<string, number>;
  scopeWeightedMetric?: number | null;
  densitySummary?: {
    regionalDensityKm2: number | null;
    regionalDensityHa: number | null;
    regionalTotalAreaKm2: number | null;
    regionalTotalAreaHa: number | null;
    regionalAccumulatedPopulation: number | null;
    compareFromYear: number;
    compareToYear: number;
    regionalChangeAbsKm2: number | null;
    regionalChangePct: number | null;
    timeSeries: Array<{
      year: number;
      population: number | null;
      densityKm2: number | null;
      densityHa: number | null;
    }>;
  } | null;
  temporalCompatibility?: {
    cartographyEditionLabel: string;
    statisticalSourceYear: number;
    isTemporallyAligned: boolean;
    isPartialTerritorialCoverage: boolean;
    partialCoverageNotice: string | null;
    incompatibleUnitsCount: number;
    densityIncompatibleUnitsCount: number;
  } | null;
}

export interface InterpretiveSummaryResult {
  /** Full editable prose with clear section headings */
  fullText: string;
  sections: Array<{
    id: string;
    heading: string;
    body: string;
  }>;
  source: 'rules' | 'ai' | 'edited';
  generatedAtIso: string;
  warningNote?: string | null;
}

export type PdfGenerationStage =
  | 'idle'
  | 'preparing'
  | 'rendering-map'
  | 'rendering-charts'
  | 'generating-summary'
  | 'building-pdf'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface PdfGenerationProgress {
  stage: PdfGenerationStage;
  percent: number;
  detail: string;
}

export interface PdfGenerationResult {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  generatedAtIso: string;
  usedNeutralMapFallback: boolean;
  corsNotice: string | null;
  mapPreviewDataUrl: string | null;
}
