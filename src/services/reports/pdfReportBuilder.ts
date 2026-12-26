import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FEDERAL_ENTITIES_BY_CODE,
  TERRITORIAL_LEVELS,
  type BasemapOption,
  type HillshadeConfig,
} from '../../config';
import {
  CLASSIFICATION_METHODS,
  formatIndicatorValue,
  isDensityOrSurfaceIndicator,
  resolveIndicatorMetric,
  type DensityAnalysisBundle,
  type MetricResolutionContext,
} from '../statistics';
import {
  classifyIdhOfficialCategory,
  type HistoricalComparisonBundle,
  type IdhCategoryDistributionRow,
  type IdhRegionalSummary,
  type PobrezaRegionalAggregate,
} from '../data';
import {
  generateInterpretiveSummary,
  type InterpretiveSummaryInput,
} from './interpretiveSummary';
import {
  renderEditorialPdfCharts,
  type TerritorialReferencePoint,
} from './pdfChartRenderer';
import { composeEditorialPdfMap } from './pdfMapComposer';
import type {
  CartographicLayerId,
  CensusCellStatus,
  CensusRecord,
  CensusTerritorialScope,
  ClassBreak,
  ClassificationMethod,
  DescriptiveStatistics,
  GeometricLayerId,
  IndexedGeoFeature,
  IndicatorDefinition,
  IndicatorValueFormat,
  IndicatorValueMode,
  InstitutionalSourceSpec,
  LayerVisualSettings,
  LoadedCartographicAsset,
  LoadedTabularDataset,
  MapExtentSnapshot,
  PdfGenerationProgress,
  PdfGenerationResult,
  ReportOptions,
  RuntimeTemporalCompatibilityDiagnostics,
  ScopePrecisionSummary,
  StatisticalPrecisionDetail,
  TerritorialFilter,
  TerritorialRankingEntry,
} from '../../types';

export interface BuildPdfReportInput {
  options: ReportOptions;
  customSummaryText?: string | null;
  customSummarySource?: 'rules' | 'ai' | 'edited';
  filter: TerritorialFilter;
  scopeLabel: string;
  activeIndicator: IndicatorDefinition;
  effectiveValueMode: IndicatorValueMode;
  effectiveFormat: IndicatorValueFormat;
  effectiveUnit: string;
  metricContext: MetricResolutionContext;
  classificationMethod: ClassificationMethod;
  classBreaks: ClassBreak[];
  statistics: DescriptiveStatistics | null;
  scopeWeightedMetric: number | null;
  ranking: TerritorialRankingEntry[];
  filteredRecords: CensusRecord[];
  tabularDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  nationalRecord: CensusRecord | null;
  selectedRecord: CensusRecord | null;
  selectedCvegeo: string | null;
  selectedGeoFeature: IndexedGeoFeature | null;
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>;
  layerSettings: Record<CartographicLayerId, LayerVisualSettings>;
  valueLookup: Record<string, number | null>;
  cellStatusLookup: Record<string, CensusCellStatus>;
  post2020MunicipalitySet: Set<string>;
  activeBasemap: BasemapOption;
  basemapOpacity: number;
  hypsometricHillshadeEnabled: boolean;
  hillshadeConfig: HillshadeConfig;
  cartographyEditionLabel: string;
  datasetFileName: string | null;
  activeFilterCount: number;
  mapExtent: MapExtentSnapshot | null;
  activeDataSource?: InstitutionalSourceSpec;
  isSurveySource?: boolean;
  activePrecisionDetail?: StatisticalPrecisionDetail | null;
  scopePrecisionSummary?: ScopePrecisionSummary | null;
  densityAnalysis?: DensityAnalysisBundle | null;
  activePobrezaYear?: number;
  pobrezaRegionalAggregate?: PobrezaRegionalAggregate | null;
  activeIdhYear?: number;
  idhRegionalSummary?: IdhRegionalSummary | null;
  idhCategoryDistribution?: IdhCategoryDistributionRow[];
  historicalComparisonBundle?: HistoricalComparisonBundle | null;
  isProjectionsSource?: boolean;
  projectionYear?: number;
  projectionGrowthFromYear?: number;
  projectionGrowthToYear?: number;
  isMigracionSource?: boolean;
  migracionYear?: number;
  isDiversidadSource?: boolean;
  isVitalesSource?: boolean;
  vitalesYear?: number;
  vitalesGeoBasis?: string;
  vitalesTimeBasis?: string;
  vitalesSex?: string;
  vitalesAgeGroup?: string;
  isInfraSource?: boolean;
  isDistribucionSource?: boolean;
  distribucionLayerMeta?: {
    provider: string;
    productLabel: string;
    year: number;
    resolutionLabel: string;
    unitLabel: string;
    unitKind: string;
    unitVerificationNote: string;
  } | null;
  distribucionZonalResult?: {
    aoiName: string;
    aoiMode: string;
    estimatedPopulation: number;
    areaKm2: number;
    densityPerKm2: number;
    inhabitedAreaPct: number;
    inhabitedThresholdDensity: number;
    totalPixelsTouched: number;
    partialBoundaryPixels: number;
    fractionalMethodDocumentation: string;
  } | null;
  temporalDiagnostics?: RuntimeTemporalCompatibilityDiagnostics | null;
  signal?: AbortSignal;
  onProgress?: (progress: PdfGenerationProgress) => void;
}

const MARGIN_MM = 15;
const FOOTER_RESERVE_MM = 12;
const HEADER_CONTINUATION_MM = 12;

const COLOR_PETROL_DARK: [number, number, number] = [7, 44, 58]; // #072c3a
const COLOR_PETROL_MAIN: [number, number, number] = [14, 77, 100]; // #0e4d64
const COLOR_INK_DARK: [number, number, number] = [15, 23, 42]; // #0f172a
const COLOR_INK_MUTED: [number, number, number] = [71, 85, 105]; // #475569
const COLOR_BORDER: [number, number, number] = [203, 213, 225]; // #cbd5e1
const COLOR_SURFACE: [number, number, number] = [248, 250, 252]; // #f8fafc

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Generación de PDF cancelada por el usuario.', 'AbortError');
  }
}

async function yieldToUi(signal?: AbortSignal): Promise<void> {
  checkAborted(signal);
  await new Promise<void>((resolve) => {
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(resolve, 0);
    } else {
      setTimeout(resolve, 0);
    }
  });
  checkAborted(signal);
}

/**
 * Normalizes strings for jsPDF standard WinAnsi Helvetica font:
 * preserves all Spanish accented characters (ÁÉÍÓÚáéíóúÑñÜü¿¡°%·—–)
 * while converting non-WinAnsi math/ellipsis glyphs to crisp Latin-1 equivalents.
 */
export function toPdfSafeText(text: string): string {
  return text
    .replace(/\u2026/g, '...')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2194/g, '<->')
    .replace(/\u2192/g, '->')
    .replace(/\u2212/g, '-')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '');
}

export function buildPdfFileName(
  indicatorCode: string,
  scopeLabel: string,
  date = new Date(),
): string {
  const safeCode = indicatorCode
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_|_$/g, '');
  const safeScope = scopeLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 42);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `geosocial_mexico_${safeCode || 'indicador'}_${safeScope || 'mexico'}_${yyyy}-${mm}-${dd}.pdf`;
}

export function resolveTerritorialReferences(input: {
  filter: TerritorialFilter;
  activeIndicator: IndicatorDefinition;
  effectiveValueMode: IndicatorValueMode;
  metricContext: MetricResolutionContext;
  tabularDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  nationalRecord: CensusRecord | null;
  selectedRecord: CensusRecord | null;
}): {
  stateReference: { label: string; value: number } | null;
  nationalReference: { label: string; value: number } | null;
  selectedUnit: { cvegeo: string; name: string; value: number | null } | null;
} {
  const {
    filter,
    activeIndicator,
    effectiveValueMode,
    metricContext,
    tabularDatasets,
    nationalRecord,
    selectedRecord,
  } = input;

  // State reference from official ENTIDAD record when a specific entity is active
  let stateReference: { label: string; value: number } | null = null;
  const activeCveEnt = filter.cveEnt || selectedRecord?.cveEnt || '';
  if (activeCveEnt) {
    const entRec = tabularDatasets.entidad?.records.find((r) => r.cvegeo === activeCveEnt);
    if (entRec) {
      const res = resolveIndicatorMetric(
        entRec,
        activeIndicator,
        effectiveValueMode,
        metricContext,
      );
      if (res.value !== null && Number.isFinite(res.value)) {
        const entName = FEDERAL_ENTITIES_BY_CODE[activeCveEnt]?.name ?? entRec.name;
        stateReference = { label: entName, value: res.value };
      }
    }
  }

  // National reference from ENTIDAD 00 record (or aggregated entity dataset if missing)
  let nationalReference: { label: string; value: number } | null = null;
  if (nationalRecord) {
    const res = resolveIndicatorMetric(
      nationalRecord,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
    if (res.value !== null && Number.isFinite(res.value)) {
      nationalReference = { label: 'Nacional (Estados Unidos Mexicanos)', value: res.value };
    }
  }

  let selectedUnit: { cvegeo: string; name: string; value: number | null } | null = null;
  if (selectedRecord) {
    const res = resolveIndicatorMetric(
      selectedRecord,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
    selectedUnit = {
      cvegeo: selectedRecord.cvegeo,
      name: selectedRecord.name,
      value: res.value,
    };
  }

  return { stateReference, nationalReference, selectedUnit };
}

export function buildInterpretiveSummaryInputFromReport(
  input: BuildPdfReportInput,
): InterpretiveSummaryInput | null {
  if (!input.statistics) return null;
  const { stateReference, nationalReference, selectedUnit } = resolveTerritorialReferences({
    filter: input.filter,
    activeIndicator: input.activeIndicator,
    effectiveValueMode: input.effectiveValueMode,
    metricContext: input.metricContext,
    tabularDatasets: input.tabularDatasets,
    nationalRecord: input.nationalRecord,
    selectedRecord: input.selectedRecord,
  });

  return {
    indicator: input.activeIndicator,
    effectiveValueMode: input.effectiveValueMode,
    effectiveFormat: input.effectiveFormat,
    effectiveUnit: input.effectiveUnit,
    territorialLevel: input.filter.level,
    scopeLabel: input.scopeLabel,
    statistics: input.statistics,
    scopeWeightedMetric: input.scopeWeightedMetric,
    ranking: input.ranking,
    classBreaks: input.classBreaks,
    classificationMethod: input.classificationMethod,
    stateReference,
    nationalReference,
    selectedUnit,
    activeFilterCount: input.activeFilterCount,
    cartographyEditionLabel: input.cartographyEditionLabel,
    dataSource: input.activeDataSource,
    isSurveySource: input.isSurveySource,
    scopePrecisionSummary: input.scopePrecisionSummary,
    isProjectionsSource: input.isProjectionsSource,
    projectionYear: input.projectionYear,
    projectionGrowthFromYear: input.projectionGrowthFromYear,
    projectionGrowthToYear: input.projectionGrowthToYear,
    isMigracionSource: input.isMigracionSource,
    migracionYear: input.migracionYear,
    isDiversidadSource: input.isDiversidadSource,
    isVitalesSource: input.isVitalesSource,
    vitalesYear: input.vitalesYear,
    vitalesGeoBasis: input.vitalesGeoBasis,
    vitalesTimeBasis: input.vitalesTimeBasis,
    vitalesSex: input.vitalesSex,
    vitalesAgeGroup: input.vitalesAgeGroup,
    isInfraSource: input.isInfraSource,
    isDistribucionSource: input.isDistribucionSource,
  };
}

/**
 * Generates a complete, publication-grade multi-page PDF document fully in the browser
 * using jsPDF + jspdf-autotable with 15 mm uniform margins, selectable text, high-DPI
 * cartographic composition & statistical charts, automatic page breaks, and cancellation.
 */
export async function generateEditorialPdfReport(
  input: BuildPdfReportInput,
): Promise<PdfGenerationResult> {
  const {
    options,
    filter,
    scopeLabel,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    metricContext,
    classificationMethod,
    classBreaks,
    statistics,
    scopeWeightedMetric,
    ranking,
    filteredRecords,
    activeBasemap,
    cartographyEditionLabel,
    datasetFileName,
    activeFilterCount,
    signal,
    onProgress,
  } = input;

  const reportProgress = (
    stage: PdfGenerationProgress['stage'],
    percent: number,
    detail: string,
  ) => {
    onProgress?.({ stage, percent, detail });
  };

  reportProgress('preparing', 6, 'Validando selección territorial, filtros e indicador activo...');
  await yieldToUi(signal);

  const generatedAt = new Date();
  const generatedAtIso = generatedAt.toISOString();
  const dateDisplay = generatedAt.toLocaleString('es-MX', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod);
  const isPercentage = effectiveFormat === 'percentage' || effectiveValueMode === 'percentage';
  const isSummableAbsolute = effectiveFormat === 'integer' && effectiveValueMode === 'absolute';

  const { stateReference, nationalReference, selectedUnit } = resolveTerritorialReferences({
    filter,
    activeIndicator,
    effectiveValueMode,
    metricContext,
    tabularDatasets: input.tabularDatasets,
    nationalRecord: input.nationalRecord,
    selectedRecord: input.selectedRecord,
  });

  const isSurvey = Boolean(input.isSurveySource);
  const isPobrezaDomain = activeIndicator.domain === 'pobreza_carencias';
  const isIdhDomain = activeIndicator.domain === 'desarrollo_humano';
  const isIdhOfficialCat = activeIndicator.format === 'categorical_idh';
  const pobrezaYear = input.activePobrezaYear ?? 2020;
  const idhYear = input.activeIdhYear ?? 2020;
  const pobrezaInstitution = pobrezaYear >= 2022 ? 'INEGI (ENIGH)' : 'CONEVAL';
  const sourceAcronym = isPobrezaDomain
    ? `${pobrezaYear >= 2022 ? 'INEGI' : 'CONEVAL'} Pobreza ${pobrezaYear}`
    : isIdhDomain
      ? `PNUD IDH ${idhYear}`
      : (input.activeDataSource?.acronym ?? 'INEGI Censo 2020 (ITER)');
  const sourceFullName = isPobrezaDomain
    ? `${pobrezaInstitution}, Medición de la Pobreza Multidimensional ${pobrezaYear}`
    : isIdhDomain
      ? `PNUD México, Informe de Desarrollo Humano Municipal 2010–2020 (corte ${idhYear})`
      : input.activeDataSource
        ? `${input.activeDataSource.institution}, ${input.activeDataSource.fullName}`
        : 'INEGI, Censo de Población y Vivienda 2020 (ITER)';
  const sourceNatureLabel = isSurvey
    ? `Estimación por encuesta probabilística (IC ${input.activeDataSource?.confidenceLevelPercent ?? 90}%)`
    : isPobrezaDomain
      ? pobrezaYear >= 2022
        ? `Estimación oficial de pobreza multidimensional INEGI ${pobrezaYear} (ENIGH; nacional y estatal)`
        : `Estimación oficial de pobreza municipal y estatal CONEVAL ${pobrezaYear}`
      : isIdhDomain
        ? `Índice compuesto oficial PNUD ${idhYear} (promedio regional ponderado por población; sin suma de índices)`
        : 'Conteo censal exhaustivo';

  // 1. Compose independent editorial map plate (if enabled)
  let mapResult: Awaited<ReturnType<typeof composeEditorialPdfMap>> | null = null;
  if (options.includeMap && typeof document !== 'undefined') {
    reportProgress(
      'rendering-map',
      22,
      'Renderizando composición cartográfica editorial en lienzo independiente...',
    );
    await yieldToUi(signal);
    mapResult = await composeEditorialPdfMap({
      orientation: options.orientation,
      filter,
      scopeLabel,
      indicator: activeIndicator,
      effectiveUnit,
      classificationMethod,
      classBreaks,
      valueLookup: input.valueLookup,
      cellStatusLookup: input.cellStatusLookup,
      mapLayers: input.mapLayers,
      layerSettings: input.layerSettings,
      selectedCvegeo: input.selectedCvegeo,
      selectedGeoFeature: input.selectedGeoFeature,
      post2020MunicipalitySet: input.post2020MunicipalitySet,
      incompatibleMapCvegeos: input.temporalDiagnostics?.incompatibleMapCvegeos,
      partialCoverageNotice: input.temporalDiagnostics?.partialCoverage.reason ?? null,
      activeBasemap,
      basemapOpacity: input.basemapOpacity,
      hypsometricHillshadeEnabled: input.hypsometricHillshadeEnabled,
      hillshadeConfig: input.hillshadeConfig,
      cartographyEditionLabel,
      sourceLabel: sourceAcronym,
      isSurveySource: isSurvey,
      localityCoverageNote:
        isSurvey && filter.level === 'localidad'
          ? 'Cobertura: solo 233 localidades de 50,000+ hab.'
          : null,
      mapExtent: input.mapExtent,
      signal,
      timeoutMs: 5000,
    });
    checkAborted(signal);
  }

  // 2. Render adaptive statistical charts (if enabled)
  let renderedCharts: ReturnType<typeof renderEditorialPdfCharts> = [];
  if (options.includeCharts && statistics && typeof document !== 'undefined') {
    reportProgress('rendering-charts', 48, 'Generando gráficos estadísticos de alta resolución...');
    await yieldToUi(signal);

    const validValues: number[] = [];
    for (const rec of filteredRecords) {
      const res = resolveIndicatorMetric(rec, activeIndicator, effectiveValueMode, metricContext);
      if (res.value !== null && Number.isFinite(res.value)) {
        validValues.push(res.value);
      }
    }

    const referencePoints: TerritorialReferencePoint[] = [];
    if (selectedUnit && selectedUnit.value !== null) {
      referencePoints.push({
        label: `Selección: ${selectedUnit.name}`,
        value: selectedUnit.value,
        accentColor: '#d97706',
      });
    }
    if (scopeWeightedMetric !== null) {
      referencePoints.push({
        label: isPercentage ? `Ponderado: ${scopeLabel}` : `Ámbito: ${scopeLabel}`,
        value: scopeWeightedMetric,
        accentColor: '#0e4d64',
      });
    } else if (!selectedUnit) {
      referencePoints.push({
        label: `Media ámbito: ${scopeLabel}`,
        value: statistics.mean,
        accentColor: '#0e4d64',
      });
    }
    if (stateReference && (isPercentage || filter.level !== 'entidad')) {
      referencePoints.push({
        label: `Estatal: ${stateReference.label}`,
        value: stateReference.value,
        accentColor: '#1b7a56',
      });
    }
    if (nationalReference && (isPercentage || effectiveFormat !== 'integer')) {
      referencePoints.push({
        label: 'Referencia nacional',
        value: nationalReference.value,
        accentColor: '#475569',
      });
    }

    const isDensitySuite = isDensityOrSurfaceIndicator(activeIndicator.code);
    const densitySeriesForPdf =
      isDensitySuite && input.densityAnalysis
        ? input.densityAnalysis.regionalTimeSeries.some((p) => p.densityKm2 !== null)
          ? input.densityAnalysis.regionalTimeSeries
          : input.densityAnalysis.targetTimeSeries
        : undefined;

    renderedCharts = renderEditorialPdfCharts({
      indicator: activeIndicator,
      effectiveFormat,
      effectiveUnit,
      scopeLabel,
      statistics,
      ranking,
      classBreaks,
      referencePoints,
      validValues,
      densityTimeSeries: densitySeriesForPdf,
    });
    await yieldToUi(signal);
  }

  // 3. Optional Interpretive Summary (strictly disabled by default; only runs if toggled ON)
  let finalSummaryText: string | null = null;
  let finalSummaryProvenance = 'Síntesis estadística determinista basada en reglas';
  if (options.includeInterpretiveSummary && statistics) {
    reportProgress(
      'generating-summary',
      66,
      'Integrando resumen interpretativo técnico...',
    );
    await yieldToUi(signal);

    if (input.customSummaryText && input.customSummaryText.trim().length > 0) {
      finalSummaryText = input.customSummaryText.trim();
      finalSummaryProvenance =
        input.customSummarySource === 'edited'
          ? 'Resumen interpretativo editado por el analista'
          : input.customSummarySource === 'ai'
            ? 'Síntesis estadística asistida por servicio configurado'
            : 'Síntesis estadística determinista basada en reglas (local)';
    } else {
      const summaryInput = buildInterpretiveSummaryInputFromReport(input);
      if (summaryInput) {
        const generated = await generateInterpretiveSummary(summaryInput, signal);
        finalSummaryText = generated.fullText;
        finalSummaryProvenance =
          generated.source === 'ai'
            ? 'Síntesis estadística asistida por servicio configurado'
            : 'Síntesis estadística determinista basada en reglas (local)';
      }
    }
    checkAborted(signal);
  }

  // 4. Construct jsPDF document with strict 15 mm margins & automatic pagination
  reportProgress('building-pdf', 80, 'Maquetando documento PDF editorial y tablas...');
  await yieldToUi(signal);

  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: options.paperSize,
    compress: true,
    putOnlyUsedFonts: true,
  });

  doc.setProperties({
    title: toPdfSafeText(options.title || `Reporte Técnico Territorial — ${sourceAcronym}`),
    subject: toPdfSafeText(`${activeIndicator.label} (${activeIndicator.code}) — ${scopeLabel}`),
    author: toPdfSafeText(options.author || 'GeoSOCIAL México'),
    creator: toPdfSafeText(`GeoSOCIAL México (${sourceAcronym})`),
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN_MM * 2;
  const maxBodyY = pageHeight - MARGIN_MM - FOOTER_RESERVE_MM;

  let cursorY = MARGIN_MM;

  const startNewPage = () => {
    doc.addPage();
    cursorY = MARGIN_MM + HEADER_CONTINUATION_MM;
  };

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > maxBodyY) {
      startNewPage();
    }
  };

  const drawSectionHeading = (sectionNum: string, title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 18 : 13);
    // Small petrol-blue vertical bar + title
    doc.setFillColor(...COLOR_PETROL_MAIN);
    doc.rect(MARGIN_MM, cursorY, 2.5, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...COLOR_PETROL_DARK);
    doc.text(toPdfSafeText(`${sectionNum}. ${title}`), MARGIN_MM + 5.5, cursorY + 4.8);
    cursorY += 8.2;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_INK_MUTED);
      const wrapped = doc.splitTextToSize(toPdfSafeText(subtitle), contentWidth);
      doc.text(wrapped, MARGIN_MM, cursorY);
      cursorY += wrapped.length * 3.8 + 2.5;
    }
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_MM, cursorY, pageWidth - MARGIN_MM, cursorY);
    cursorY += 4.5;
  };

  // ==================== COVER / EDITORIAL HEADER ====================
  // Top institutional petrol-blue header banner
  const bannerH = 26;
  doc.setFillColor(...COLOR_PETROL_DARK);
  doc.rect(MARGIN_MM, cursorY, contentWidth, bannerH, 'F');
  doc.setFillColor(...COLOR_PETROL_MAIN);
  doc.rect(MARGIN_MM, cursorY + bannerH - 2, contentWidth, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(186, 230, 253);
  doc.text(
    toPdfSafeText('GEOSOCIAL MÉXICO  |  SISTEMA DE ANÁLISIS GEOESPACIAL Y SOCIODEMOGRÁFICO'),
    MARGIN_MM + 5,
    cursorY + 6,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(
    toPdfSafeText(options.title.trim() || `Reporte Técnico Territorial — ${sourceAcronym}`),
    contentWidth - 10,
  );
  doc.text(titleLines.slice(0, 2), MARGIN_MM + 5, cursorY + 13.5);

  if (options.subtitle.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(226, 232, 240);
    const subLines = doc.splitTextToSize(toPdfSafeText(options.subtitle.trim()), contentWidth - 10);
    doc.text(subLines[0], MARGIN_MM + 5, cursorY + 21.5);
  }
  cursorY += bannerH + 4.5;

  // Compact metadata grid
  const metaRows: Array<[string, string, string, string]> = [
    [
      'Indicador activo',
      `${activeIndicator.label} (${activeIndicator.code})`,
      'Unidad de medida',
      effectiveUnit,
    ],
    [
      'Nivel territorial',
      isSurvey && filter.level === 'localidad'
        ? `${levelSpec.label} (50,000+ hab.)`
        : levelSpec.label,
      'Ámbito geográfico',
      scopeLabel,
    ],
    [
      'Clasificación',
      activeIndicator.isOfficialGrade
        ? isIdhOfficialCat
          ? 'Oficial PNUD (4 categorías · sin cuantiles)'
          : 'Oficial institucional (5 grados · sin cuantiles)'
        : `${methodSpec?.label ?? classificationMethod} (${classBreaks.length} clases)`,
      'Fecha de emisión',
      dateDisplay,
    ],
    [
      'Fuente estadística',
      `${sourceFullName}${datasetFileName ? ` (${datasetFileName})` : ''}`,
      'Cartografía oficial',
      cartographyEditionLabel,
    ],
    [
      'Naturaleza',
      sourceNatureLabel,
      'Filtros activos',
      activeFilterCount > 0 ? `${activeFilterCount} filtro(s) aplicado(s)` : 'Sin filtros adicionales',
    ],
  ];
  if (options.author.trim()) {
    metaRows.push([
      'Autor / área',
      options.author.trim(),
      'Referencia URL',
      input.activeDataSource?.officialPortalUrl ?? 'https://www.inegi.org.mx/programas/ccpv/2020/',
    ]);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: MARGIN_MM, right: MARGIN_MM },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 2.2, bottom: 2.2, left: 2.8, right: 2.8 },
      lineColor: COLOR_BORDER,
      lineWidth: 0.2,
      textColor: COLOR_INK_DARK,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { fillColor: COLOR_SURFACE, fontStyle: 'bold', textColor: COLOR_PETROL_DARK, cellWidth: 28 },
      1: { cellWidth: (contentWidth - 56) / 2 },
      2: { fillColor: COLOR_SURFACE, fontStyle: 'bold', textColor: COLOR_PETROL_DARK, cellWidth: 28 },
      3: { cellWidth: (contentWidth - 56) / 2 },
    },
    body: metaRows.map((row) => row.map((cell) => toPdfSafeText(cell))),
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 28) + 7;

  let sectionCounter = 1;

  // ==================== SECTION: CARTOGRAPHIC COMPOSITION ====================
  if (options.includeMap && mapResult) {
    drawSectionHeading(
      String(sectionCounter++),
      'Composición cartográfica temática',
      `Extensión analizada: ${scopeLabel}. Mapa base: ${activeBasemap.label}. Escala aproximada: ${mapResult.scaleText}.`,
    );

    const aspect = mapResult.width / mapResult.height;
    let imgW = contentWidth;
    let imgH = imgW / aspect;
    const availH = maxBodyY - cursorY - 12;

    if (imgH > availH) {
      if (availH < 85) {
        startNewPage();
      }
      const maxPlateH = maxBodyY - cursorY - 12;
      if (imgH > maxPlateH) {
        imgH = maxPlateH;
        imgW = imgH * aspect;
      }
    }

    const imgX = MARGIN_MM + (contentWidth - imgW) / 2;
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.35);
    doc.addImage(mapResult.dataUrl, 'PNG', imgX, cursorY, imgW, imgH, undefined, 'FAST');
    doc.rect(imgX, cursorY, imgW, imgH);
    cursorY += imgH + 3.5;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLOR_INK_MUTED);
    const mapCaption = mapResult.corsNotice
      ? `Nota cartográfica: ${mapResult.corsNotice} Fuente: ${cartographyEditionLabel} y ${sourceFullName}.`
      : `Fuente: ${cartographyEditionLabel}; datos de ${sourceFullName} (${sourceNatureLabel}). Mapa base: ${activeBasemap.label} (${activeBasemap.attributionPlain}).`;
    const capLines = doc.splitTextToSize(toPdfSafeText(mapCaption), contentWidth);
    ensureSpace(capLines.length * 3.5 + 3);
    doc.text(capLines, MARGIN_MM, cursorY);
    cursorY += capLines.length * 3.5 + 6;
  }

  // ==================== SECTION: DESCRIPTIVE STATISTICS ====================
  if (options.includeDescriptiveStats && statistics) {
    drawSectionHeading(
      String(sectionCounter++),
      'Estadísticas descriptivas del ámbito seleccionado',
      isSurvey
        ? `Indicador ${activeIndicator.label} (${activeIndicator.code}) expresado en ${effectiveUnit} (${sourceNatureLabel}). Los registros con muestra insuficiente (MI) y no disponibles (NA) se excluyen de los estadísticos y nunca se convierten en cero.`
        : `Indicador ${activeIndicator.label} (${activeIndicator.code}) expresado en ${effectiveUnit}. Los registros confidenciales (*) y no disponibles (N/D) se excluyen de los estadísticos y nunca se convierten en cero.`,
    );

    // Executive KPI summary cards (4 crisp cards)
    ensureSpace(22);
    const isDensitySuite = isDensityOrSurfaceIndicator(activeIndicator.code);
    const isSurfaceInd =
      activeIndicator.code === 'CALC_SUP_KM2' || activeIndicator.code === 'CALC_SUP_HA';
    const isDensityInd =
      activeIndicator.code === 'CALC_DENS_POB' || activeIndicator.code === 'CALC_DENS_POB_HA';
    const kpiItems: Array<{ label: string; value: string; hint: string }> = [
      {
        label: 'UNIDADES VÁLIDAS',
        value: `${statistics.validCount.toLocaleString('es-MX')} / ${statistics.totalUnits.toLocaleString('es-MX')}`,
        hint: isSurvey
          ? `Ceros: ${statistics.zeroCount} | MI: ${statistics.insufficientSampleCount} | NA: ${statistics.unavailableCount}`
          : `Ceros: ${statistics.zeroCount} | *: ${statistics.confidentialCount} | N/D: ${statistics.unavailableCount}`,
      },
      isSummableAbsolute
        ? {
            label: 'TOTAL ACUMULADO',
            value: formatIndicatorValue(statistics.sum, effectiveFormat),
            hint: `Suma de unidades válidas (${effectiveUnit})`,
          }
        : isSurfaceInd
          ? {
              label: 'SUPERFICIE TOTAL',
              value:
                scopeWeightedMetric !== null
                  ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                  : formatIndicatorValue(statistics.sum, effectiveFormat),
              hint: `Geodésica WGS84 (${effectiveUnit})`,
            }
          : isDensityInd
            ? {
                label: 'DENSIDAD REGIONAL',
                value:
                  scopeWeightedMetric !== null
                    ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                    : 'N/D',
                hint: 'Cociente Σ POBTOT / Σ Superficie',
              }
            : {
                label: isPercentage ? 'PORCENTAJE PONDERADO' : 'VALOR AGREGADO PONDERADO',
                value:
                  scopeWeightedMetric !== null
                    ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                    : 'N/D',
                hint: isDensitySuite
                  ? 'Calculado sobre Σ Pob / Σ Superficie'
                  : activeIndicator.denominatorCode
                    ? `Numerador / ${activeIndicator.denominatorCode}`
                    : 'Agregación oficial ponderada',
              },
      {
        label:
          isPercentage || isDensityInd ? 'MEDIA TERRITORIAL SIMPLE' : 'MEDIA ARITMÉTICA',
        value: formatIndicatorValue(
          statistics.mean,
          isPercentage ? 'percentage' : 'decimal',
        ),
        hint: isDensityInd
          ? 'Promedio simple (no usar como densidad regional)'
          : isPercentage
            ? 'Promedio simple entre unidades'
            : 'Promedio por unidad territorial',
      },
      {
        label: 'MEDIANA (P50)',
        value: formatIndicatorValue(
          statistics.median,
          isPercentage ? 'percentage' : 'decimal',
        ),
        hint: `RIC (P75-P25): ${formatIndicatorValue(statistics.iqr, isPercentage ? 'percentage' : 'decimal')}`,
      },
    ];

    const cardGap = 3;
    const cardW = (contentWidth - cardGap * 3) / 4;
    const cardH = 19;
    kpiItems.forEach((kpi, idx) => {
      const cx = MARGIN_MM + idx * (cardW + cardGap);
      doc.setFillColor(...COLOR_SURFACE);
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.25);
      doc.rect(cx, cursorY, cardW, cardH, 'FD');
      doc.setFillColor(...COLOR_PETROL_MAIN);
      doc.rect(cx, cursorY, cardW, 1.3, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...COLOR_PETROL_MAIN);
      doc.text(toPdfSafeText(kpi.label), cx + 2.5, cursorY + 4.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...COLOR_INK_DARK);
      doc.text(toPdfSafeText(kpi.value), cx + 2.5, cursorY + 11.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(...COLOR_INK_MUTED);
      const hintLine = doc.splitTextToSize(toPdfSafeText(kpi.hint), cardW - 5)[0] ?? '';
      doc.text(hintLine, cx + 2.5, cursorY + 16.3);
    });
    cursorY += cardH + 5;

    // Full descriptive stats table (2-column pairs for compact readability)
    const fmtStat = (v: number | null, preferDecimal = false) =>
      formatIndicatorValue(
        v,
        isPercentage ? 'percentage' : preferDecimal ? 'decimal' : effectiveFormat,
      );

    const statsRows: Array<[string, string, string, string]> = [
      [
        'Unidades territoriales válidas',
        `${statistics.validCount.toLocaleString('es-MX')} de ${statistics.totalUnits.toLocaleString('es-MX')}`,
        'Desviación estándar',
        fmtStat(statistics.standardDeviation, true),
      ],
      [
        isSummableAbsolute
          ? 'Total acumulado (suma)'
          : isPercentage
            ? 'Porcentaje agregado ponderado'
            : 'Valor agregado ponderado',
        isSummableAbsolute
          ? formatIndicatorValue(statistics.sum, effectiveFormat)
          : scopeWeightedMetric !== null
            ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
            : 'No aplicable',
        'Coeficiente de variación',
        statistics.coefficientOfVariation !== null && statistics.mean > 0
          ? `${statistics.coefficientOfVariation.toFixed(2)}%`
          : 'No interpretable',
      ],
      [
        isPercentage ? 'Media territorial simple' : 'Media aritmética',
        fmtStat(statistics.mean, true),
        'Percentil 10 (P10)',
        fmtStat(statistics.p10),
      ],
      [
        'Mediana (P50)',
        fmtStat(statistics.median, true),
        'Cuartil 1 (P25)',
        fmtStat(statistics.p25),
      ],
      [
        'Mínimo observado',
        fmtStat(statistics.min),
        'Cuartil 3 (P75)',
        fmtStat(statistics.p75),
      ],
      [
        'Máximo observado',
        fmtStat(statistics.max),
        'Percentil 90 (P90)',
        fmtStat(statistics.p90),
      ],
      [
        'Rango intercuartílico (P75 - P25)',
        fmtStat(statistics.iqr, true),
        'Registros con valor cero real (0)',
        statistics.zeroCount.toLocaleString('es-MX'),
      ],
      [
        isSurvey ? 'Registros con muestra insuficiente (MI)' : 'Registros confidenciales (*)',
        (isSurvey ? (statistics.insufficientSampleCount ?? 0) : statistics.confidentialCount).toLocaleString('es-MX'),
        isSurvey ? 'Registros no disponibles (NA)' : 'Registros no disponibles (N/D)',
        statistics.unavailableCount.toLocaleString('es-MX'),
      ],
    ];

    if (isDensitySuite && input.densityAnalysis?.regionalTotalAreaKm2) {
      statsRows.push([
        'Superficie territorial total (geodésica WGS84)',
        `${input.densityAnalysis.regionalTotalAreaKm2.toLocaleString('es-MX', { maximumFractionDigits: 2 })} km²`,
        'Superficie territorial en hectáreas',
        `${(input.densityAnalysis.regionalTotalAreaHa ?? 0).toLocaleString('es-MX', { maximumFractionDigits: 0 })} ha`,
      ]);
      if (input.densityAnalysis.regionalDensityKm2 !== null) {
        statsRows.push([
          'Densidad regional oficial (Σ POBTOT / Σ Sup)',
          `${input.densityAnalysis.regionalDensityKm2.toLocaleString('es-MX', { maximumFractionDigits: 2 })} hab./km²`,
          'Densidad regional en hectáreas',
          `${(input.densityAnalysis.regionalDensityHa ?? 0).toLocaleString('es-MX', { maximumFractionDigits: 3 })} hab./ha`,
        ]);
      }
    }

    if (isPobrezaDomain && input.pobrezaRegionalAggregate && input.pobrezaRegionalAggregate.denominatorSum > 0) {
      const agg = input.pobrezaRegionalAggregate;
      statsRows.push([
        'Total regional (Σ personas numerador)',
        `${Math.round(agg.numeratorSum).toLocaleString('es-MX')} pers.`,
        'Porcentaje regional (Σ num. / Σ pob. ref.)',
        agg.weightedPercentage !== null
          ? `${agg.weightedPercentage.toFixed(2)}% (Ref.: ${Math.round(agg.denominatorSum).toLocaleString('es-MX')})`
          : 'No disponible',
      ]);
    }

    if (isIdhDomain && input.idhRegionalSummary && !isIdhOfficialCat) {
      const idhSum = input.idhRegionalSummary;
      statsRows.push([
        'Promedio regional ponderado (Σ índice·Pob / Σ Pob)',
        formatIndicatorValue(idhSum.weightedMean, effectiveFormat),
        'Regla de agregación PNUD',
        `Sin suma de índices (Pob. ref.: ${Math.round(idhSum.populationCovered).toLocaleString('es-MX')})`,
      ]);
    }

    if (stateReference || nationalReference) {
      statsRows.push([
        stateReference ? `Referencia estatal (${stateReference.label})` : 'Referencia estatal',
        stateReference ? formatIndicatorValue(stateReference.value, effectiveFormat) : 'No aplicable en este ámbito',
        `Referencia nacional (${sourceAcronym})`,
        nationalReference ? formatIndicatorValue(nationalReference.value, effectiveFormat) : 'No disponible',
      ]);
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: MARGIN_MM, right: MARGIN_MM, bottom: MARGIN_MM + FOOTER_RESERVE_MM },
      showHead: 'everyPage',
      head: [['Estadístico', 'Valor', 'Estadístico / Cobertura', 'Valor']],
      headStyles: {
        fillColor: COLOR_PETROL_DARK,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.2,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 2.3, bottom: 2.3, left: 2.8, right: 2.8 },
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
        textColor: COLOR_INK_DARK,
      },
      alternateRowStyles: {
        fillColor: COLOR_SURFACE,
      },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: contentWidth * 0.31 },
        1: { halign: 'right', cellWidth: contentWidth * 0.19 },
        2: { fontStyle: 'bold', cellWidth: contentWidth * 0.31 },
        3: { halign: 'right', cellWidth: contentWidth * 0.19 },
      },
      body: statsRows.map((row) => row.map((cell) => toPdfSafeText(cell))),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 50) + 5;

    // Selected municipality/entity dimensional profile table for PNUD Desarrollo Humano
    if (isIdhDomain && input.selectedRecord) {
      const sel = input.selectedRecord;
      const selCat = classifyIdhOfficialCategory(sel.values['IDH']);
      const fmt3 = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isFinite(v) ? v.toFixed(3) : 'N/D';
      const fmtDec = (v: number | null | undefined, suffix = '') =>
        typeof v === 'number' && Number.isFinite(v)
          ? `${v.toLocaleString('es-MX', { maximumFractionDigits: 2 })}${suffix}`
          : 'N/D';

      const profileRows: Array<[string, string, string, string]> = [
        [
          'Unidad seleccionada',
          `${sel.name} (CVEGEO ${sel.cvegeo})`,
          'Categoría oficial PNUD',
          selCat ? `${selCat.label} (${selCat.rangeLabel})` : 'N/D',
        ],
        [
          `IDH (${idhYear})`,
          fmt3(sel.values['IDH']),
          'Índice de salud (SS)',
          fmt3(sel.values['IDH_SALUD']),
        ],
        [
          'Índice de educación (SE)',
          fmt3(sel.values['IDH_EDUC']),
          'Índice de ingreso (SI)',
          fmt3(sel.values['IDH_INGRESO']),
        ],
        [
          'Escolaridad promedio / esperada',
          `${fmtDec(sel.values['IDH_APE'], ' años')} / ${fmtDec(sel.values['IDH_AEE'], ' años')}`,
          'Ingreso per cápita mensual',
          typeof sel.values['IDH_ICTPC'] === 'number'
            ? `$${Math.round(sel.values['IDH_ICTPC']).toLocaleString('es-MX')} MXN`
            : 'N/D',
        ],
      ];

      if (idhYear === 2020) {
        profileRows.push([
          'Desigualdad de género (IDG 2020)',
          fmt3(sel.values['IDG']),
          'Capacidades municipales (ICFM 2018)',
          fmt3(sel.values['ICFM']),
        ]);
      }

      if (sel.oaxacaDistrict) {
        profileRows.push([
          'Distrito PNUD Oaxaca (IDH)',
          `${sel.oaxacaDistrict.code} - ${sel.oaxacaDistrict.name}`,
          'Región Oaxaca',
          sel.oaxacaDistrict.region,
        ]);
      }

      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLOR_PETROL_MAIN);
      doc.text(
        toPdfSafeText(`Perfil dimensional PNUD de la unidad seleccionada (${idhYear})`),
        MARGIN_MM,
        cursorY,
      );
      cursorY += 3;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: MARGIN_MM, right: MARGIN_MM, bottom: MARGIN_MM + FOOTER_RESERVE_MM },
        showHead: 'everyPage',
        head: [['Dimensión / Indicador', 'Valor', 'Dimensión / Referencia', 'Valor']],
        headStyles: {
          fillColor: COLOR_PETROL_MAIN,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        styles: {
          font: 'helvetica',
          fontSize: 7.8,
          cellPadding: { top: 2.1, bottom: 2.1, left: 2.6, right: 2.6 },
          lineColor: COLOR_BORDER,
          lineWidth: 0.2,
          textColor: COLOR_INK_DARK,
        },
        alternateRowStyles: {
          fillColor: COLOR_SURFACE,
        },
        body: profileRows.map((row) => row.map((cell) => toPdfSafeText(cell))),
      });

      cursorY =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
          cursorY + 34) + 5;
    }

    // Official Statistical Precision Summary Block for EIC 2025 (probabilistic survey)
    if (isSurvey && (input.scopePrecisionSummary || input.activePrecisionDetail)) {
      const precisionRows: Array<[string, string, string, string]> = [];
      const pDetail = input.activePrecisionDetail;
      if (pDetail) {
        precisionRows.push([
          `Precisión del territorio focal (${selectedUnit?.name ?? scopeLabel})`,
          pDetail.tierLabel,
          'Coeficiente de variación (CV %)',
          pDetail.cvPercent !== null ? `${pDetail.cvPercent.toFixed(2)}%` : pDetail.tier === 'censado' ? '0.00% (Censado *)' : 'N/D',
        ]);
        precisionRows.push([
          'Error estándar oficial (EE)',
          pDetail.standardError !== null ? pDetail.standardError.toLocaleString('es-MX', { maximumFractionDigits: 2 }) : pDetail.tier === 'censado' ? '0' : 'N/D',
          'Intervalo de confianza al 90%',
          pDetail.ciLower90 !== null && pDetail.ciUpper90 !== null
            ? `[${pDetail.ciLower90.toLocaleString('es-MX', { maximumFractionDigits: 1 })}, ${pDetail.ciUpper90.toLocaleString('es-MX', { maximumFractionDigits: 1 })}]`
            : 'N/D',
        ]);
      }
      const pSum = input.scopePrecisionSummary;
      if (pSum) {
        precisionRows.push([
          'Precisión alta (CV < 15%)',
          `${pSum.altaCount.toLocaleString('es-MX')} unidades`,
          'Precisión moderada (CV 15%–30%)',
          `${pSum.moderadaCount.toLocaleString('es-MX')} unidades`,
        ]);
        precisionRows.push([
          'Precisión baja (CV >= 30%, cautela)',
          `${pSum.bajaCount.toLocaleString('es-MX')} unidades`,
          'Censados (*) / Muestra insuf. (MI)',
          `${pSum.censadoCount.toLocaleString('es-MX')} / ${pSum.insufficientSampleCount.toLocaleString('es-MX')}`,
        ]);
      }

      if (precisionRows.length > 0) {
        ensureSpace(26);
        autoTable(doc, {
          startY: cursorY,
          margin: { left: MARGIN_MM, right: MARGIN_MM, bottom: MARGIN_MM + FOOTER_RESERVE_MM },
          showHead: 'everyPage',
          head: [['Precisión estadística oficial (EIC 2025 · IC 90%)', 'Valor', 'Criterio INEGI', 'Valor']],
          headStyles: {
            fillColor: [146, 64, 14], // warm amber-800 institutional badge for survey estimates
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
          },
          styles: {
            font: 'helvetica',
            fontSize: 7.8,
            cellPadding: { top: 2.1, bottom: 2.1, left: 2.6, right: 2.6 },
            lineColor: COLOR_BORDER,
            lineWidth: 0.2,
            textColor: COLOR_INK_DARK,
          },
          alternateRowStyles: {
            fillColor: [255, 251, 235],
          },
          columnStyles: {
            0: { fontStyle: 'bold', cellWidth: contentWidth * 0.32 },
            1: { halign: 'right', cellWidth: contentWidth * 0.18 },
            2: { fontStyle: 'bold', cellWidth: contentWidth * 0.30 },
            3: { halign: 'right', cellWidth: contentWidth * 0.20 },
          },
          body: precisionRows.map((row) => row.map((cell) => toPdfSafeText(cell))),
        });
        cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 26) + 6;
      }
    } else {
      cursorY += 2;
    }
  }

  // ==================== SECTION: STATISTICAL CHARTS ====================
  if (options.includeCharts && renderedCharts.length > 0) {
    drawSectionHeading(
      String(sectionCounter++),
      'Gráficos estadísticos',
      `Visualizaciones generadas a partir de los ${statistics?.validCount.toLocaleString('es-MX') ?? 0} registros numéricos válidos del ámbito «${scopeLabel}».`,
    );

    const cols = options.orientation === 'landscape' ? 2 : 2;
    const gapMm = 5;
    const chartW = (contentWidth - gapMm * (cols - 1)) / cols;
    const chartAspect = renderedCharts[0].width / renderedCharts[0].height;
    const chartH = chartW / chartAspect;

    for (let i = 0; i < renderedCharts.length; i += cols) {
      ensureSpace(chartH + 5);
      const rowCharts = renderedCharts.slice(i, i + cols);
      rowCharts.forEach((chart, colIdx) => {
        const cx =
          rowCharts.length === 1
            ? MARGIN_MM + (contentWidth - chartW) / 2
            : MARGIN_MM + colIdx * (chartW + gapMm);
        doc.addImage(chart.dataUrl, 'PNG', cx, cursorY, chartW, chartH, undefined, 'FAST');
      });
      cursorY += chartH + 5.5;
    }
    cursorY += 2;
  }

  // ==================== SECTION: OPTIONAL INTERPRETIVE SUMMARY ====================
  if (options.includeInterpretiveSummary && finalSummaryText) {
    drawSectionHeading(
      String(sectionCounter++),
      'Resumen interpretativo',
      `${finalSummaryProvenance}. Contenido estrictamente basado en los resultados estadísticos de la consulta activa.`,
    );

    const blocks = finalSummaryText.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const hasHeading = lines.length > 1 && /^\d+\.\s+/.test(lines[0]);

      if (hasHeading) {
        const headingText = toPdfSafeText(lines[0]);
        const bodyText = toPdfSafeText(lines.slice(1).join(' '));
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const bodyLines = doc.splitTextToSize(bodyText, contentWidth);
        // Keep heading together with at least first 3 lines of its paragraph
        ensureSpace(7 + Math.min(3, bodyLines.length) * 4.2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...COLOR_PETROL_MAIN);
        doc.text(headingText, MARGIN_MM, cursorY);
        cursorY += 4.8;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...COLOR_INK_DARK);
        for (const bl of bodyLines) {
          ensureSpace(4.4);
          doc.text(bl, MARGIN_MM, cursorY);
          cursorY += 4.2;
        }
        cursorY += 3;
      } else {
        const para = toPdfSafeText(lines.join(' '));
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...COLOR_INK_DARK);
        const wrapped = doc.splitTextToSize(para, contentWidth);
        for (const wl of wrapped) {
          ensureSpace(4.4);
          doc.text(wl, MARGIN_MM, cursorY);
          cursorY += 4.2;
        }
        cursorY += 3;
      }
    }
    cursorY += 3;
  }

  // ==================== SECTION: DETAILED TERRITORIAL TABLE ====================
  if (options.includeRankingTable && ranking.length > 0) {
    const limit = Math.max(10, Math.min(5000, options.maxTableRows || 100));
    const rows = ranking.slice(0, limit);
    const truncatedNote =
      ranking.length > limit
        ? ` Mostrando las primeras ${rows.length.toLocaleString('es-MX')} de ${ranking.length.toLocaleString('es-MX')} unidades territoriales ordenadas.`
        : ` Total de ${rows.length.toLocaleString('es-MX')} unidades territoriales ordenadas.`;

    drawSectionHeading(
      String(sectionCounter++),
      'Tabla territorial detallada',
      `Desglose de claves oficiales CVEGEO y valores de ${activeIndicator.shortLabel} (${activeIndicator.code}).${truncatedNote}`,
    );

    const includeParentCol = filter.level !== 'entidad';
    const includePctOfTotal = isSummableAbsolute;
    const includeDenomPct =
      !isPercentage && Boolean(activeIndicator.denominatorCode) && !activeIndicator.isDerived;
    const includePrecisionCols = isSurvey && effectiveValueMode === 'absolute';

    const headRow: string[] = ['#', 'CVEGEO', 'Unidad territorial'];
    if (includeParentCol) {
      headRow.push(filter.level === 'municipio' ? 'Entidad' : 'Municipio / Entidad');
    }
    headRow.push(`${activeIndicator.code}${isPercentage ? ' (%)' : ''}`);
    if (includePctOfTotal && !includePrecisionCols) headRow.push('% ámbito');
    if (includeDenomPct && !includePrecisionCols) headRow.push(`% / ${activeIndicator.denominatorCode}`);
    if (includePrecisionCols) {
      headRow.push('EE', 'CV (%)', 'Precisión');
    } else {
      headRow.push('Estado');
    }

    const bodyRows = rows.map((item) => {
      const cells: string[] = [String(item.rank), item.cvegeo, item.name];
      if (includeParentCol) {
        const parentStr =
          filter.level === 'municipio'
            ? item.entityName ?? item.cveEnt
            : [item.municipalityName, item.entityName].filter(Boolean).join(', ') || item.cveEnt;
        cells.push(parentStr);
      }
      cells.push(formatIndicatorValue(item.value, effectiveFormat, item.cellStatus, true));
      if (includePctOfTotal && !includePrecisionCols) {
        cells.push(item.shareOfTotal !== null ? `${item.shareOfTotal.toFixed(2)}%` : '—');
      }
      if (includeDenomPct && !includePrecisionCols) {
        cells.push(
          item.denominatorPercentage !== null ? `${item.denominatorPercentage.toFixed(2)}%` : '—',
        );
      }
      if (includePrecisionCols) {
        cells.push(
          item.precision?.standardError != null
            ? item.precision.standardError.toLocaleString('es-MX', { maximumFractionDigits: 1 })
            : item.samplingStatus === 'censado'
              ? '0'
              : 'N/D',
        );
        cells.push(
          item.precision?.cvPercent != null
            ? `${item.precision.cvPercent.toFixed(2)}%`
            : item.samplingStatus === 'censado'
              ? '0.00%'
              : 'N/D',
        );
        cells.push(
          item.cellStatus === 'insufficient_sample'
            ? 'Muestra insuf. (MI)'
            : item.precision?.tierLabel ??
                (item.samplingStatus === 'censado' ? 'Censado (*)' : 'N/D'),
        );
      } else {
        const statusLabel =
          item.cellStatus === 'confidential'
            ? 'Confidencial (*)'
            : item.cellStatus === 'insufficient_sample'
              ? 'Muestra insuf. (MI)'
              : item.cellStatus === 'unavailable'
                ? isSurvey
                  ? 'No disponible (NA)'
                  : 'No disponible'
                : item.cellStatus === 'zero'
                  ? 'Cero real'
                  : 'Válido';
        cells.push(statusLabel);
      }
      return cells.map((c) => toPdfSafeText(c));
    });

    const valueColIdx = includeParentCol ? 4 : 3;
    const colStyles: Record<number, { halign?: 'left' | 'right' | 'center'; cellWidth?: number }> = {
      0: { halign: 'right', cellWidth: 10 },
      1: { halign: 'left', cellWidth: filter.level === 'localidad' ? 21 : 17 },
      [valueColIdx]: { halign: 'right' },
    };
    if (includePrecisionCols) {
      colStyles[valueColIdx + 1] = { halign: 'right', cellWidth: 18 };
      colStyles[valueColIdx + 2] = { halign: 'right', cellWidth: 16 };
      colStyles[valueColIdx + 3] = { halign: 'left', cellWidth: 24 };
    } else {
      if (includePctOfTotal) {
        colStyles[valueColIdx + 1] = { halign: 'right', cellWidth: 18 };
      }
      if (includeDenomPct) {
        colStyles[valueColIdx + (includePctOfTotal ? 2 : 1)] = { halign: 'right', cellWidth: 20 };
      }
    }

    autoTable(doc, {
      startY: cursorY,
      margin: {
        top: MARGIN_MM + HEADER_CONTINUATION_MM,
        left: MARGIN_MM,
        right: MARGIN_MM,
        bottom: MARGIN_MM + FOOTER_RESERVE_MM,
      },
      showHead: 'everyPage',
      head: [headRow.map((h) => toPdfSafeText(h))],
      body: bodyRows,
      headStyles: {
        fillColor: COLOR_PETROL_DARK,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.8,
      },
      styles: {
        font: 'helvetica',
        fontSize: 7.6,
        cellPadding: { top: 2, bottom: 2, left: 2.2, right: 2.2 },
        lineColor: COLOR_BORDER,
        lineWidth: 0.18,
        textColor: COLOR_INK_DARK,
        overflow: 'linebreak',
      },
      alternateRowStyles: {
        fillColor: COLOR_SURFACE,
      },
      columnStyles: colStyles,
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 40) + 7;
  }

  // ==================== SECTION: METHODOLOGY & ANALYST NOTES ====================
  if (options.includeMethodologyNotes || options.notes.trim()) {
    drawSectionHeading(
      String(sectionCounter++),
      'Notas metodológicas, fuentes y trazabilidad',
    );

    const methodBullets: string[] = [
      `Fuente estadística: ${sourceFullName} (${sourceNatureLabel}). Archivo activo: ${datasetFileName ?? 'Datos oficiales precargados'}.`,
      `Fuente cartográfica: ${cartographyEditionLabel}. Vinculación territorial estricta mediante claves oficiales CVEGEO (2 dígitos entidad, 5 municipio, 9 localidad) con ceros iniciales conservados.`,
      `Simbología y clasificación: ${
        activeIndicator.isOfficialGrade
          ? isIdhOfficialCat
            ? 'clasificación oficial PNUD en 4 categorías (Bajo <0.550, Medio 0.550–0.699, Alto 0.700–0.799 y Muy alto >=0.800) sin recálculo por cuantiles'
            : 'clasificación oficial institucional en 5 grados (Muy bajo, Bajo, Medio, Alto y Muy alto) sin recálculo por cuantiles'
          : `método «${methodSpec?.label ?? classificationMethod}» con ${classBreaks.length} intervalos`
      }. Mapa base: ${activeBasemap.label} (${activeBasemap.attributionPlain}).`,
      activeIndicator.domain === 'marginacion_rezago'
        ? `Metodología institucional (Marginación y rezago social): se conservan exactamente los cinco grados oficiales publicados por CONAPO (DP2; Dalenius y Hodges 2010–2020 y mediana L1 en 2025) y CONEVAL (IRS por ACP; Dalenius y Hodges 2000–2020). Los índices sintéticos IM/IMN e IRS no son comparables por resta directa entre ediciones; los cambios temporales deben evaluarse sobre indicadores porcentuales de carencias (Δ pp) y matrices 5×5 de transición de grados.`
        : isIdhDomain
          ? `Metodología PNUD México (Informe de Desarrollo Humano Municipal 2010–2020): el IDH es la media geométrica de los subíndices de salud, educación e ingreso (escala 0–1) y se clasifica en cuatro categorías fijas (Bajo <0.550, Medio 0.550–0.699, Alto 0.700–0.799 y Muy alto >=0.800) sin recálculo por cuantiles. Los valores estatales y regionales se obtienen estrictamente como promedio ponderado por población (Σ índice × Población / Σ Población) y nunca mediante suma de índices municipales. Para Oaxaca, el IDH se estima en 30 distritos oficiales; el IDG municipal se publica para el corte 2020.`
          : isSurvey
            ? `Precisión muestral y valores especiales (EIC 2025): las estimaciones provienen de encuesta probabilística con nivel de confianza del 90%, error estándar (EE) y coeficiente de variación (CV %). Criterios oficiales del INEGI: Alta (CV < 15%), Moderada (15%–30%) y Baja (>= 30%). Los municipios censados (*) poseen error de muestreo cero; los registros con muestra insuficiente (MI / **) y no disponibles (NA) jamás se sustituyen por cero.`
            : `Integridad de datos censales: el valor cero (0) representa magnitud real nula; el asterisco (*) indica supresión por confidencialidad estadística del INEGI; N/D indica ausencia de dato. Ningún registro confidencial o no disponible se sustituye por cero.`,
    ];
    if (isSurvey && filter.level === 'localidad') {
      methodBullets.push(
        `Cobertura de localidades en la EIC 2025: los tabulados oficiales publicados abarcan únicamente 233 localidades de 50,000 y más habitantes y no equivalen a la cobertura exhaustiva de localidades del Censo de Población y Vivienda 2020.`,
      );
    }
    if (isDensityOrSurfaceIndicator(activeIndicator.code)) {
      methodBullets.push(
        `Superficie y densidad poblacional: las superficies territoriales se calculan con método geodésico elipsoidal WGS84 a partir de los polígonos originales sin simplificar del Marco Geoestadístico INEGI (sin usar geometrías simplificadas ni Web Mercator EPSG:3857). En conjuntos municipales se reporta la densidad regional ponderada (Σ POBTOT / Σ Superficie) diferenciada de la media simple.${isSurvey ? ' En la EIC 2025 la densidad poblacional hereda el CV % de POBTOT.' : ''} Las localidades puntuales sin polígono oficial conservan valor N/D.`,
      );
    }
    if (input.temporalDiagnostics && !input.temporalDiagnostics.isTemporallyAligned) {
      methodBullets.push(
        `Compatibilidad temporal cartográfica: se emplea ${input.temporalDiagnostics.activeEditionLabel} junto con la fuente estadística ${input.temporalDiagnostics.statisticalSourceYear}. Los municipios de nueva creación posteriores a 2020 se representan en gris con tramado diagonal bajo la etiqueta «Sin correspondencia territorial para el año seleccionado» sin asignar ceros ni duplicar datos de municipios de origen. ${
          input.temporalDiagnostics.partialCoverage.isPartial &&
          input.temporalDiagnostics.partialCoverage.reason
            ? input.temporalDiagnostics.partialCoverage.reason
            : 'Ninguna población histórica se divide entre superficies municipales con delimitación modificada.'
        }`,
      );
    }
    if (input.historicalComparisonBundle) {
      const hb = input.historicalComparisonBundle;
      methodBullets.push(
        `Análisis histórico y temporal (${hb.yearFrom}–${hb.yearTo}, Δt = ${hb.elapsedYears.toFixed(2)} años exactos): ${hb.editionFrom.label} frente a ${hb.editionTo.label}. Se emplea rampa divergente centrada en cero (carmesí = disminución, neutro = estabilidad, petróleo = incremento). ${hb.compatibleCount.toLocaleString('es-MX')} unidades compatibles y ${hb.incompatibleRecords.length.toLocaleString('es-MX')} unidades excluidas automáticamente por creación, segregación, modificación de límites o ausencia de dato oficial. ${hb.indicatorComparability.reason}`,
      );
    }
    if (input.isProjectionsSource && input.projectionYear) {
      const phaseTxt =
        input.projectionYear <= 2019
          ? 'Población reconstruida (Conciliación Demográfica 1950–2019)'
          : 'Proyección demográfica prospectiva (Proyecciones 2020–2070 — NO constituye dato censal observado del INEGI)';
      const growthTxt =
        input.projectionGrowthFromYear && input.projectionGrowthToYear
          ? ` Periodo de análisis de crecimiento: ${input.projectionGrowthFromYear}–${input.projectionGrowthToYear}.`
          : '';
      methodBullets.push(
        `Proyecciones demográficas municipales CONAPO 1990–2040 (SGCONAPO, 2024): año de referencia ${input.projectionYear} a mitad de año (1 de julio) — ${phaseTxt}.${growthTxt} Valores oficiales publicados por CONAPO para 2,475 municipios (marco municipal 2022). Portal oficial: https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040.`,
      );
    }
    if (input.isMigracionSource) {
      methodBullets.push(
        `Migración e intensidad migratoria (CONAPO 2000–2020 + INEGI Censo 2020 / EIC 2025): corte IIM activo ${input.migracionYear ?? 2020}. Los seis grados oficiales (Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto) y el índice DP2 (polaridad: menor valor = mayor intensidad migratoria) provienen de CONAPO (https://www.gob.mx/conapo/documentos/indices-de-intensidad-migratoria-mexico-estados-unidos-2020). Los flujos de migración interna, internacional, de retorno y causas provienen de los tabulados oficiales de Migración (04_migracion) del Censo 2020 del INEGI, complementados con el corte probabilístico de la Encuesta Intercensal 2025 (IC 90%).`,
      );
    }
    if (input.isDiversidadSource) {
      methodBullets.push(
        `Diversidad cultural, pueblos indígenas y afromexicano (INPI 2020 + INEGI Censo 2020 / EIC 2025 + INALI): fuente oficial INPI (https://www.inpi.gob.mx/indicadores2020/) y tabulados de Etnicidad (05_etnicidad) del INEGI. Se separan estrictamente cuatro universos no equivalentes: (1) hablantes de lengua indígena 3+ años (criterio lingüístico censal), (2) población indígena por criterio de hogar (INPI), (3) población indígena por autoadscripción 3+ años (Muestra Censal 2020, IC 90%, conservando «MI» en municipios con muestra insuficiente: 04012, 07125 y 29048 sin asignar cero) y (4) población afromexicana o afrodescendiente. Las tipologías municipales oficiales del INPI (4 indígenas y 5 afromexicanas) se conservan sin recálculo por cuantiles.`,
      );
    }
    if (input.isVitalesSource) {
      methodBullets.push(
        `Estadísticas vitales y dinámica poblacional (INEGI ENR, EDR, EMAT y ED 2019–2025 + denominadores CONAPO 1990–2040): año activo ${input.vitalesYear ?? 2024}, criterio temporal ${input.vitalesTimeBasis === 'ocurrencia' ? 'año de ocurrencia' : 'año de registro'}, criterio geográfico de conteo ${input.vitalesGeoBasis ?? 'residencia'}. Las tasas demográficas (por 1,000 hab., por 1,000 nacimientos vivos en TMI y por 100,000 hab. en causas CIE-10) se calculan exclusivamente sobre municipio de residencia habitual para mantener compatibilidad estricta con la población media CONAPO, distinguiéndolo del municipio de ocurrencia y de registro. En municipios con menos de 10,000 habitantes o menos de 20 eventos se advierte inestabilidad estadística por varianza Poisson (RSE = 100 / √eventos). Fuentes oficiales: https://www.inegi.org.mx/programas/natalidad/, https://www.inegi.org.mx/programas/edr/, https://www.inegi.org.mx/programas/nupcialidad/ y https://www.gob.mx/conapo/.`,
      );
    }
    if (input.isInfraSource) {
      methodBullets.push(
        `Infraestructura, servicios y actividad económica (CLUES 2026-11 · SEP CCT corte abierto 2018-02 · INEGI DENUE 11/2026 · Censos Económicos 2024 ref. económica 2023 · ITER 2020): integra 41,900 unidades médicas en operación (CLUES), 274,100 centros escolares activos (SEP CCT, conservando registros sin coordenadas en totales municipales y clasificando por separado 48 CCT con sostenimiento no especificado), el universo DENUE 11/2026 (5,621,636 establecimientos en totales municipales excluyendo SCIAN 11, 55, 61, 62 y 93; capa puntual de mapa con muestra estratificada de 104,025 unidades) y resultados definitivos de Censos Económicos 2024 (ref. 2023), preservando como confidenciales (Art. 38 Ley SNIEG) o N/D los valores suprimidos o ausentes sin convertirlos a cero. Las tasas por población usan ITER 2020 (los 9 municipios creados tras 2020 conservan N/D). Las distancias y coberturas por área de influencia (1–50 km sobre 189,432 localidades ITER 2020; buffer interactivo en mapa sobre 69,137 localidades ≥50 hab., 99.05% de la población nacional) son cálculos geodésicos en línea recta (Haversine WGS84) y NO representan rutas viales ni tiempos reales de traslado. Fuentes oficiales: https://www.inegi.org.mx/app/mapa/denue/, https://www.dgis.salud.gob.mx/contenidos/intercambio/clues_gobmx.html, https://www.planeacion.sep.gob.mx/ y https://www.inegi.org.mx/programas/ce/2024/.`,
      );
    }
    if (input.isDistribucionSource) {
      const lm = input.distribucionLayerMeta;
      const zr = input.distribucionZonalResult;
      const layerDesc = lm
        ? `${lm.provider} — ${lm.productLabel} (${lm.year}, ${lm.resolutionLabel}, unidades verificadas: ${lm.unitLabel} [${lm.unitKind}]). ${lm.unitVerificationNote}`
        : 'WorldPop y Copernicus / EC JRC GHS-POP R2023A en formato Cloud Optimized GeoTIFF (COG).';
      const zonalDesc = zr
        ? ` Área de interés activa (${zr.aoiMode}): ${zr.aoiName} — Población estimada modelada: ${Math.round(zr.estimatedPopulation).toLocaleString('es-MX')} hab.; superficie geodésica WGS84: ${zr.areaKm2.toLocaleString('es-MX', { maximumFractionDigits: 2 })} km²; densidad modelada: ${zr.densityPerKm2.toFixed(1)} hab./km²; superficie habitada (umbral >= ${zr.inhabitedThresholdDensity} hab./km²): ${zr.inhabitedAreaPct.toFixed(2)}%; píxeles intersectados: ${zr.totalPixelsTouched.toLocaleString('es-MX')} (${zr.partialBoundaryPixels.toLocaleString('es-MX')} parciales en borde). ${zr.fractionalMethodDocumentation}`
        : '';
      methodBullets.push(
        `Distribución espacial de la población (ESTIMACIÓN POBLACIONAL MODELADA — no equivale a conteo censal directo del INEGI): ${layerDesc}${zonalDesc} Fuentes oficiales: https://hub.worldpop.org/ y https://human-settlement.emergency.copernicus.eu/download.php?ds=pop.`,
      );
    }
    if (options.notes.trim()) {
      methodBullets.push(`Observaciones del analista: ${options.notes.trim()}`);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...COLOR_INK_MUTED);

    for (const item of methodBullets) {
      const wrapped = doc.splitTextToSize(toPdfSafeText(`• ${item}`), contentWidth);
      ensureSpace(wrapped.length * 4 + 2.5);
      doc.text(wrapped, MARGIN_MM, cursorY);
      cursorY += wrapped.length * 3.9 + 2;
    }
  }

  // ==================== RUNNING HEADERS & FOOTERS (Página X de Y) ====================
  const totalPages = doc.getNumberOfPages();
  const shortHeaderTitle = toPdfSafeText(
    `${options.title.trim() || 'Reporte Técnico Territorial'}  |  ${activeIndicator.code} · ${scopeLabel}`,
  );

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);

    // Subtle running header from Page 2 onward
    if (p > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_INK_MUTED);
      doc.text(shortHeaderTitle.slice(0, 105), MARGIN_MM, MARGIN_MM + 4);
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_MM, MARGIN_MM + 6.5, pageWidth - MARGIN_MM, MARGIN_MM + 6.5);
    }

    // Running footer on every page
    const footerRuleY = pageHeight - MARGIN_MM - 5.5;
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_MM, footerRuleY, pageWidth - MARGIN_MM, footerRuleY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_INK_MUTED);
    doc.text(
      toPdfSafeText(`GeoSOCIAL México  |  ${sourceAcronym}  |  ${dateDisplay}`),
      MARGIN_MM,
      pageHeight - MARGIN_MM - 1.5,
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLOR_PETROL_DARK);
    doc.text(
      toPdfSafeText(`Página ${p} de ${totalPages}`),
      pageWidth - MARGIN_MM,
      pageHeight - MARGIN_MM - 1.5,
      { align: 'right' },
    );
  }

  checkAborted(signal);
  reportProgress('completed', 100, 'Documento PDF editorial generado correctamente.');

  const blob = doc.output('blob');
  const blobUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(blob)
      : '';
  const fileName = buildPdfFileName(activeIndicator.code, scopeLabel, generatedAt);

  return {
    blob,
    blobUrl,
    fileName,
    pageCount: totalPages,
    sizeBytes: blob.size,
    generatedAtIso,
    usedNeutralMapFallback: mapResult?.usedNeutralFallback ?? false,
    corsNotice: mapResult?.corsNotice ?? null,
    mapPreviewDataUrl: mapResult?.dataUrl ?? null,
  };
}

export function triggerPdfBlobDownload(result: PdfGenerationResult): void {
  const link = document.createElement('a');
  link.href = result.blobUrl;
  link.download = result.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
