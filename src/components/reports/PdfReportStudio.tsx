import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Maximize2,
  RefreshCw,
  Square,
} from 'lucide-react';
import { TERRITORIAL_LEVELS } from '../../config';
import {
  buildInterpretiveSummaryInputFromReport,
  buildRuleBasedInterpretiveSummary,
  downloadGeneratedReport,
  generateEditorialPdfReport,
  triggerPdfBlobDownload,
  type BuildPdfReportInput,
} from '../../services/reports';
import { CLASSIFICATION_METHODS, formatIndicatorValue } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type {
  PdfGenerationProgress,
  PdfGenerationResult,
  ReportFormat,
  ReportPayload,
} from '../../types';

interface PdfReportStudioProps {
  state: GeoSocialState;
  variant: 'sidebar' | 'expanded';
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function PdfReportStudio({ state, variant }: PdfReportStudioProps) {
  const {
    filter,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    metricContext,
    activeTabularDataset,
    activeSourceTabularDatasets,
    nationalRecord,
    selectedRecord,
    selectedCvegeo,
    selectedGeoFeature,
    mapLayers,
    layerSettings,
    valueLookup,
    cellStatusLookup,
    post2020MunicipalitySet,
    classificationMethod,
    classBreaks,
    statistics,
    scopeWeightedMetric,
    ranking,
    filteredRecords,
    scopeLabel,
    activeBasemap,
    setBasemapId,
    basemapOpacity,
    hypsometricHillshadeEnabled,
    hillshadeConfig,
    cartographyEditionLabel,
    activeFilterCount,
    getCurrentMapExtent,
    captureCurrentMapSnapshot,
    reportOptions,
    setReportOptions,
    setActiveModal,
    areaKm2Lookup,
    densityAnalysis,
    densityCompareFromYear,
    densityCompareToYear,
    temporalDiagnostics,
    activeDataSource,
    isSurveySource,
    activeMarginacionYear,
    activePobrezaYear,
    pobrezaRegionalAggregate,
    isIdhSource,
    activeIdhYear,
    idhRegionalSummary,
    idhCategoryDistribution,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    isMigracionSource,
    migracionYear,
    isDiversidadSource,
    isVitalesSource,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesSex,
    vitalesAgeGroup,
    isInfraSource,
    isDistribucionSource,
    activeDistribucionLayer,
    distribucionZonalResult,
    activePrecisionDetail,
    scopePrecisionSummary,
  } = state;

  const [summaryDraft, setSummaryDraft] = useState<string>('');
  const [summarySource, setSummarySource] = useState<'rules' | 'ai' | 'edited'>('rules');
  const [summaryContextKey, setSummaryContextKey] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progress, setProgress] = useState<PdfGenerationProgress>({
    stage: 'idle',
    percent: 0,
    detail: '',
  });
  const [pdfResult, setPdfResult] = useState<PdfGenerationResult | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'structured' | 'pdf'>('structured');

  const abortControllerRef = useRef<AbortController | null>(null);
  const latestBlobUrlRef = useRef<string | null>(null);

  const hasData = Boolean(activeTabularDataset && filteredRecords.length > 0 && statistics);
  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod);
  const isPercentage = effectiveFormat === 'percentage' || effectiveValueMode === 'percentage';
  const isSummableAbsolute = effectiveFormat === 'integer' && effectiveValueMode === 'absolute';

  const currentContextKey = useMemo(
    () =>
      [
        filter.level,
        filter.cveEnt,
        filter.cveMun,
        filter.cveLoc,
        activeIndicator.code,
        effectiveValueMode,
        classificationMethod,
        classBreaks.length,
        activeFilterCount,
        selectedCvegeo ?? '',
        statistics?.validCount ?? 0,
        densityCompareFromYear,
        densityCompareToYear,
        temporalDiagnostics.activeEditionId,
        activeDataSource.id,
        activeMarginacionYear,
        activePobrezaYear,
        activeIdhYear,
        historicalYearFrom,
        historicalYearTo,
        historicalChangeMetric,
        projectionYear,
        projectionGrowthFromYear,
        projectionGrowthToYear,
        migracionYear,
        vitalesYear,
        vitalesGeoBasis,
        vitalesTimeBasis,
        vitalesSex,
        vitalesAgeGroup,
      ].join('|'),
    [
      filter,
      activeIndicator.code,
      effectiveValueMode,
      classificationMethod,
      classBreaks.length,
      activeFilterCount,
      selectedCvegeo,
      statistics?.validCount,
      densityCompareFromYear,
      densityCompareToYear,
      temporalDiagnostics.activeEditionId,
      activeDataSource.id,
      activeMarginacionYear,
      activePobrezaYear,
      activeIdhYear,
      historicalYearFrom,
      historicalYearTo,
      historicalChangeMetric,
      projectionYear,
      projectionGrowthFromYear,
      projectionGrowthToYear,
      migracionYear,
      vitalesYear,
      vitalesGeoBasis,
      vitalesTimeBasis,
      vitalesSex,
      vitalesAgeGroup,
    ],
  );

  // Revoke object URL cleanly on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (latestBlobUrlRef.current) {
        URL.revokeObjectURL(latestBlobUrlRef.current);
        latestBlobUrlRef.current = null;
      }
    };
  }, []);

  const buildReportInput = useCallback(
    (signal?: AbortSignal): BuildPdfReportInput => ({
      options: reportOptions,
      customSummaryText: reportOptions.includeInterpretiveSummary ? summaryDraft : null,
      customSummarySource: summarySource,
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
      tabularDatasets: activeSourceTabularDatasets,
      nationalRecord,
      selectedRecord,
      selectedCvegeo,
      selectedGeoFeature,
      mapLayers,
      layerSettings,
      valueLookup,
      cellStatusLookup,
      post2020MunicipalitySet,
      activeBasemap,
      basemapOpacity,
      hypsometricHillshadeEnabled,
      hillshadeConfig,
      cartographyEditionLabel,
      datasetFileName: activeTabularDataset?.fileName ?? null,
      activeFilterCount,
      mapExtent: getCurrentMapExtent(),
      activeDataSource,
      isSurveySource,
      activePrecisionDetail,
      scopePrecisionSummary,
      densityAnalysis,
      activePobrezaYear,
      pobrezaRegionalAggregate,
      activeIdhYear,
      idhRegionalSummary,
      idhCategoryDistribution,
      historicalComparisonBundle,
      isProjectionsSource,
      projectionYear,
      projectionGrowthFromYear,
      projectionGrowthToYear,
      isMigracionSource,
      migracionYear,
      isDiversidadSource,
      isVitalesSource,
      vitalesYear,
      vitalesGeoBasis,
      vitalesTimeBasis,
      vitalesSex,
      vitalesAgeGroup,
      isInfraSource,
      isDistribucionSource,
      distribucionLayerMeta: activeDistribucionLayer,
      distribucionZonalResult,
      temporalDiagnostics,
      signal,
      onProgress: (p) => setProgress(p),
    }),
    [
      reportOptions,
      summaryDraft,
      summarySource,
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
      activeSourceTabularDatasets,
      nationalRecord,
      selectedRecord,
      selectedCvegeo,
      selectedGeoFeature,
      mapLayers,
      layerSettings,
      valueLookup,
      cellStatusLookup,
      post2020MunicipalitySet,
      activeBasemap,
      basemapOpacity,
      hypsometricHillshadeEnabled,
      hillshadeConfig,
      cartographyEditionLabel,
      activeTabularDataset?.fileName,
      activeFilterCount,
      getCurrentMapExtent,
      activeDataSource,
      isSurveySource,
      activePrecisionDetail,
      scopePrecisionSummary,
      densityAnalysis,
      activePobrezaYear,
      pobrezaRegionalAggregate,
      activeIdhYear,
      idhRegionalSummary,
      idhCategoryDistribution,
      historicalComparisonBundle,
      isProjectionsSource,
      projectionYear,
      projectionGrowthFromYear,
      projectionGrowthToYear,
      isMigracionSource,
      migracionYear,
      isDiversidadSource,
      isVitalesSource,
      vitalesYear,
      vitalesGeoBasis,
      vitalesTimeBasis,
      vitalesSex,
      vitalesAgeGroup,
      isInfraSource,
      isDistribucionSource,
      activeDistribucionLayer,
      distribucionZonalResult,
      temporalDiagnostics,
    ],
  );

  const regenerateRuleSummary = useCallback(() => {
    const summaryInput = buildInterpretiveSummaryInputFromReport(buildReportInput());
    if (!summaryInput) return;
    const generated = buildRuleBasedInterpretiveSummary(summaryInput);
    setSummaryDraft(generated.fullText);
    setSummarySource('rules');
    setSummaryContextKey(currentContextKey);
  }, [buildReportInput, currentContextKey]);

  // Auto-populate rule-based draft ONLY when user activates the optional interpretive summary
  useEffect(() => {
    if (!reportOptions.includeInterpretiveSummary || !hasData) return;
    if (!summaryDraft || (summarySource !== 'edited' && summaryContextKey !== currentContextKey)) {
      regenerateRuleSummary();
    }
  }, [
    reportOptions.includeInterpretiveSummary,
    hasData,
    summaryDraft,
    summarySource,
    summaryContextKey,
    currentContextKey,
    regenerateRuleSummary,
  ]);

  const handleToggleInterpretiveSummary = (checked: boolean) => {
    setReportOptions((prev) => ({ ...prev, includeInterpretiveSummary: checked }));
    if (checked && !summaryDraft && hasData) {
      const summaryInput = buildInterpretiveSummaryInputFromReport(buildReportInput());
      if (summaryInput) {
        const generated = buildRuleBasedInterpretiveSummary(summaryInput);
        setSummaryDraft(generated.fullText);
        setSummarySource('rules');
        setSummaryContextKey(currentContextKey);
      }
    }
  };

  const handleGeneratePdf = async (autoDownload: boolean) => {
    if (!hasData || isGenerating) return;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsGenerating(true);
    setPdfError(null);
    setProgress({
      stage: 'preparing',
      percent: 4,
      detail: 'Iniciando generación del reporte PDF editorial...',
    });

    try {
      const result = await generateEditorialPdfReport(buildReportInput(controller.signal));
      if (controller.signal.aborted) {
        if (result.blobUrl) URL.revokeObjectURL(result.blobUrl);
        return;
      }

      if (latestBlobUrlRef.current) {
        URL.revokeObjectURL(latestBlobUrlRef.current);
      }
      latestBlobUrlRef.current = result.blobUrl;
      setPdfResult(result);
      setPreviewMode('pdf');

      if (autoDownload) {
        triggerPdfBlobDownload(result);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgress({
          stage: 'cancelled',
          percent: 0,
          detail: 'Generación cancelada por el usuario.',
        });
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'No fue posible generar el documento PDF. Verifique la configuración e inténtelo nuevamente.';
        setPdfError(msg);
        setProgress({ stage: 'error', percent: 0, detail: msg });
      }
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort();
    setIsGenerating(false);
    setProgress({
      stage: 'cancelled',
      percent: 0,
      detail: 'Generación cancelada.',
    });
  };

  const handleLegacyExport = (format: Exclude<ReportFormat, 'pdf'>) => {
    if (!hasData) return;
    const snapshot = format === 'html' ? captureCurrentMapSnapshot() : null;
    const payload: ReportPayload = {
      generatedAtIso: new Date().toISOString(),
      options: reportOptions,
      territorialLevel: filter.level,
      scopeLabel,
      indicator: {
        ...activeIndicator,
        format: effectiveFormat,
        unit: effectiveUnit,
      },
      classificationMethod,
      datasetFileName: activeTabularDataset?.fileName ?? null,
      statistics,
      ranking,
      dataSource: activeDataSource,
      isSurveySource,
      activePrecisionDetail,
      scopePrecisionSummary,
      basemapLabel: activeBasemap.label,
      basemapAttribution: activeBasemap.attributionPlain,
      isHypsometricBasemap: activeBasemap.kind === 'terrain-hypsometric',
      mapSnapshotDataUrl: snapshot?.ok ? snapshot.dataUrl : null,
      areaKm2Lookup,
      scopeWeightedMetric,
      densitySummary: {
        regionalDensityKm2: densityAnalysis.regionalDensityKm2,
        regionalDensityHa: densityAnalysis.regionalDensityHa,
        regionalTotalAreaKm2: densityAnalysis.regionalTotalAreaKm2,
        regionalTotalAreaHa: densityAnalysis.regionalTotalAreaHa,
        regionalAccumulatedPopulation: densityAnalysis.regionalAccumulatedPopulation,
        compareFromYear: densityAnalysis.compareFromYear,
        compareToYear: densityAnalysis.compareToYear,
        regionalChangeAbsKm2: densityAnalysis.regionalChangeAbsKm2,
        regionalChangePct: densityAnalysis.regionalChangePct,
        timeSeries: densityAnalysis.regionalTimeSeries.map((pt) => ({
          year: pt.year,
          population: pt.population,
          densityKm2: pt.densityKm2,
          densityHa: pt.densityHa,
        })),
      },
      temporalCompatibility: {
        cartographyEditionLabel: temporalDiagnostics.activeEditionLabel,
        statisticalSourceYear: temporalDiagnostics.statisticalSourceYear,
        isTemporallyAligned: temporalDiagnostics.isTemporallyAligned,
        isPartialTerritorialCoverage: densityAnalysis.isPartialTerritorialCoverage,
        partialCoverageNotice:
          densityAnalysis.partialCoverageNotice ?? temporalDiagnostics.partialCoverage.reason,
        incompatibleUnitsCount: temporalDiagnostics.incompatibleMapCvegeos.size,
        densityIncompatibleUnitsCount: temporalDiagnostics.densityIncompatibleCvegeos.size,
      },
    };
    downloadGeneratedReport(payload, format);
  };

  const summaryStale =
    reportOptions.includeInterpretiveSummary &&
    summarySource === 'edited' &&
    summaryContextKey !== '' &&
    summaryContextKey !== currentContextKey;

  const isSidebar = variant === 'sidebar';

  const configForm = (
    <div className="space-y-3.5">
      {/* Title & Subtitle */}
      <div className="space-y-2.5">
        <div>
          <label
            htmlFor={`${variant}-pdf-title`}
            className="block text-xs font-medium text-slate-700"
          >
            Título del reporte
          </label>
          <input
            id={`${variant}-pdf-title`}
            type="text"
            value={reportOptions.title}
            onChange={(e) => setReportOptions((prev) => ({ ...prev, title: e.target.value }))}
            className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`${variant}-pdf-subtitle`}
            className="block text-xs font-medium text-slate-700"
          >
            Subtítulo
          </label>
          <input
            id={`${variant}-pdf-subtitle`}
            type="text"
            value={reportOptions.subtitle}
            onChange={(e) => setReportOptions((prev) => ({ ...prev, subtitle: e.target.value }))}
            placeholder="Ej. Análisis municipal de carencias o estructura demográfica"
            className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`${variant}-pdf-author`}
            className="block text-xs font-medium text-slate-700"
          >
            Autor o área responsable (opcional)
          </label>
          <input
            id={`${variant}-pdf-author`}
            type="text"
            value={reportOptions.author}
            onChange={(e) => setReportOptions((prev) => ({ ...prev, author: e.target.value }))}
            placeholder="Unidad de Análisis Geoespacial"
            className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
          />
        </div>
      </div>

      {/* Paper Size & Orientation */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            htmlFor={`${variant}-pdf-orientation`}
            className="block text-xs font-medium text-slate-700"
          >
            Orientación
          </label>
          <select
            id={`${variant}-pdf-orientation`}
            value={reportOptions.orientation}
            onChange={(e) =>
              setReportOptions((prev) => ({
                ...prev,
                orientation: e.target.value as 'portrait' | 'landscape',
              }))
            }
            className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
          >
            <option value="portrait">Vertical</option>
            <option value="landscape">Horizontal</option>
          </select>
        </div>

        <div>
          <label
            htmlFor={`${variant}-pdf-paper`}
            className="block text-xs font-medium text-slate-700"
          >
            Tamaño de papel
          </label>
          <select
            id={`${variant}-pdf-paper`}
            value={reportOptions.paperSize}
            onChange={(e) =>
              setReportOptions((prev) => ({
                ...prev,
                paperSize: e.target.value as 'a4' | 'letter',
              }))
            }
            className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
          >
            <option value="letter">Carta (Letter)</option>
            <option value="a4">A4</option>
          </select>
        </div>
      </div>

      {/* Section Toggles */}
      <fieldset className="space-y-2 rounded-md border border-slate-200 bg-slate-50/70 p-3">
        <legend className="px-1 text-xs font-semibold text-slate-800">
          Secciones del reporte PDF
        </legend>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={reportOptions.includeMap}
            onChange={(e) =>
              setReportOptions((prev) => ({ ...prev, includeMap: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-petrol-800"
          />
          <span>Mapa temático editorial (escala, norte, leyenda y localización)</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={reportOptions.includeDescriptiveStats}
            onChange={(e) =>
              setReportOptions((prev) => ({
                ...prev,
                includeDescriptiveStats: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-petrol-800"
          />
          <span>Estadísticas descriptivas y referencias estatal/nacional</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={reportOptions.includeCharts}
            onChange={(e) =>
              setReportOptions((prev) => ({ ...prev, includeCharts: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-petrol-800"
          />
          <span>Gráficos estadísticos (histograma, caja, Top 10, clases)</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={reportOptions.includeRankingTable}
            onChange={(e) =>
              setReportOptions((prev) => ({ ...prev, includeRankingTable: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-petrol-800"
          />
          <span>Tablas territoriales detalladas (multinivel CVEGEO)</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={reportOptions.includeMethodologyNotes}
            onChange={(e) =>
              setReportOptions((prev) => ({
                ...prev,
                includeMethodologyNotes: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-petrol-800"
          />
          <span>Notas metodológicas y trazabilidad INEGI</span>
        </label>

        <div className="border-t border-slate-200 pt-2 mt-2">
          <label className="flex items-start gap-2 text-xs font-medium text-petrol-900 cursor-pointer">
            <input
              type="checkbox"
              checked={reportOptions.includeInterpretiveSummary}
              onChange={(e) => handleToggleInterpretiveSummary(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-petrol-800"
            />
            <span>
              Generar resumen interpretativo{' '}
              <span className="font-normal text-slate-500">(opcional, editable)</span>
            </span>
          </label>
        </div>
      </fieldset>

      {/* Editable Interpretive Summary (ONLY shown when enabled by user) */}
      {reportOptions.includeInterpretiveSummary && (
        <div className="rounded-md border border-petrol-800/25 bg-petrol-800/[0.03] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-petrol-900">
              Texto del resumen interpretativo
            </span>
            <button
              type="button"
              disabled={!hasData}
              onClick={regenerateRuleSummary}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Regenerar
            </button>
          </div>
          <p className="text-[11px] leading-snug text-slate-600">
            Síntesis basada en reglas estadísticas locales (sin API Key). Puede editar libremente
            el texto antes de incluirlo en el PDF.
          </p>
          {summaryStale && (
            <div className="flex items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              <span>La selección territorial o el indicador cambió desde la última edición.</span>
              <button
                type="button"
                onClick={regenerateRuleSummary}
                className="font-semibold underline underline-offset-2 shrink-0 cursor-pointer"
              >
                Actualizar
              </button>
            </div>
          )}
          <textarea
            aria-label="Resumen interpretativo editable"
            rows={isSidebar ? 6 : 8}
            value={summaryDraft}
            onChange={(e) => {
              setSummaryDraft(e.target.value);
              setSummarySource('edited');
            }}
            className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-[11px] leading-relaxed text-slate-900 focus:border-petrol-800 focus:outline-none"
          />
        </div>
      )}

      {/* Table row limit & custom analyst notes */}
      <div className="grid grid-cols-1 gap-2.5">
        {reportOptions.includeRankingTable && (
          <div>
            <label
              htmlFor={`${variant}-pdf-rows`}
              className="block text-xs font-medium text-slate-700"
            >
              Límite de filas en tabla territorial
            </label>
            <select
              id={`${variant}-pdf-rows`}
              value={reportOptions.maxTableRows}
              onChange={(e) =>
                setReportOptions((prev) => ({ ...prev, maxTableRows: Number(e.target.value) }))
              }
              className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
            >
              <option value={32}>32 registros (estatal)</option>
              <option value={100}>100 registros</option>
              <option value={300}>300 registros</option>
              <option value={1000}>1,000 registros</option>
              <option value={5000}>Hasta 5,000 registros</option>
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor={`${variant}-pdf-notes`}
            className="block text-xs font-medium text-slate-700"
          >
            Observaciones metodológicas adicionales
          </label>
          <textarea
            id={`${variant}-pdf-notes`}
            rows={2}
            value={reportOptions.notes}
            onChange={(e) => setReportOptions((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder="Criterios de interpretación, cobertura o notas del analista..."
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
          />
        </div>
      </div>

      {/* Progress & Cancel bar */}
      {isGenerating && (
        <div className="rounded-md border border-petrol-800/30 bg-petrol-800/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-petrol-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Generando reporte PDF...
            </span>
            <span className="font-mono text-[11px] font-semibold text-petrol-800 tabular-nums">
              {progress.percent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-petrol-800 transition-all duration-200"
              style={{ width: `${Math.max(4, progress.percent)}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-600 truncate">{progress.detail}</span>
            <button
              type="button"
              onClick={handleCancelGeneration}
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 shrink-0 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Error feedback */}
      {pdfError && (
        <div className="rounded-md border border-red-300 bg-red-50 p-2.5 text-xs text-red-900 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <span>{pdfError}</span>
        </div>
      )}

      {/* Primary PDF Action Buttons */}
      <div className="space-y-2 pt-1">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasData || isGenerating}
            onClick={() => handleGeneratePdf(false)}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-petrol-800 px-3 py-2 text-xs font-semibold text-white hover:bg-petrol-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Generar PDF
          </button>

          <button
            type="button"
            disabled={!hasData || isGenerating}
            onClick={() => {
              if (pdfResult) {
                triggerPdfBlobDownload(pdfResult);
              } else {
                handleGeneratePdf(true);
              }
            }}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-sci-green-700 px-3 py-2 text-xs font-semibold text-white hover:bg-sci-green-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar PDF
          </button>
        </div>

        {isSidebar && (
          <button
            type="button"
            onClick={() => setActiveModal('reportes-ampliado')}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            Vista previa completa del documento
          </button>
        )}
      </div>

      {/* Compact PDF Ready Status Card (especially helpful in sidebar mode) */}
      {pdfResult && !isGenerating && (
        <div className="rounded-md border border-sci-green-700/30 bg-sci-green-700/5 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sci-green-700 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">
                  PDF listo ({pdfResult.pageCount}{' '}
                  {pdfResult.pageCount === 1 ? 'página' : 'páginas'} ·{' '}
                  {formatFileSize(pdfResult.sizeBytes)})
                </div>
                <div className="truncate font-mono text-[10px] text-slate-600">
                  {pdfResult.fileName}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => triggerPdfBlobDownload(pdfResult)}
              className="rounded border border-sci-green-700 bg-white px-2 py-1 text-[11px] font-semibold text-sci-green-800 hover:bg-sci-green-700/10 shrink-0 cursor-pointer"
            >
              Guardar
            </button>
          </div>
          {pdfResult.corsNotice && (
            <div className="rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950 space-y-1.5">
              <p className="leading-snug">{pdfResult.corsNotice}</p>
              <div className="flex flex-wrap gap-1">
                {[
                  { id: 'hypsometric', label: 'Hipsométrico' },
                  { id: 'hillshade', label: 'Relieve sombreado' },
                  { id: 'none', label: 'Sin mapa base' },
                ].map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => setBasemapId(alt.id)}
                    className="rounded border border-amber-400 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    Usar {alt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Secondary formats preserved cleanly */}
      <div className="border-t border-slate-200 pt-3">
        <div className="text-[11px] font-semibold text-slate-600 mb-2">
          Otros formatos de exportación local
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!hasData}
            onClick={() => handleLegacyExport('html')}
            className="inline-flex min-h-8 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <FileText className="h-3 w-3" />
            HTML
          </button>
          <button
            type="button"
            disabled={!hasData}
            onClick={() => handleLegacyExport('csv')}
            className="inline-flex min-h-8 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <FileSpreadsheet className="h-3 w-3" />
            CSV
          </button>
          <button
            type="button"
            disabled={!hasData}
            onClick={() => handleLegacyExport('json')}
            className="inline-flex min-h-8 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <FileCode2 className="h-3 w-3" />
            JSON
          </button>
        </div>
      </div>

      {!hasData && (
        <p className="text-[11px] text-slate-500">
          Cargue o espere los datos censales oficiales en{' '}
          <button
            type="button"
            onClick={() => setActiveModal('datos')}
            className="font-semibold text-petrol-800 underline underline-offset-2 cursor-pointer"
          >
            Gestión de datos
          </button>{' '}
          para habilitar la generación del reporte PDF.
        </p>
      )}
    </div>
  );

  if (isSidebar) {
    return (
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Reportes editoriales en PDF</h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Generación local con mapa temático, estadísticas, gráficos y tablas CVEGEO.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('reportes-ampliado')}
            title="Abrir vista previa y estudio completo de reportes"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-petrol-800 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
        {configForm}
      </div>
    );
  }

  // Expanded Modal View: Left Config Studio + Right Live & PDF Document Preview
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 p-4 sm:p-6 lg:grid-cols-12">
      <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
        <div className="mb-4 border-b border-slate-200 pb-3">
          <h2 className="text-sm font-bold text-slate-900">Configuración del documento PDF</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Todos los elementos se generan directamente en el navegador respetando la selección
            territorial y filtros activos.
          </p>
        </div>
        {configForm}
      </section>

      <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
        {/* Preview Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setPreviewMode('structured')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                previewMode === 'structured'
                  ? 'bg-petrol-800 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Vista previa estructurada
            </button>
            <button
              type="button"
              onClick={() => {
                if (pdfResult) {
                  setPreviewMode('pdf');
                } else if (hasData && !isGenerating) {
                  handleGeneratePdf(false);
                }
              }}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                previewMode === 'pdf'
                  ? 'bg-petrol-800 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              {pdfResult ? `Vista previa PDF (${pdfResult.pageCount} pág.)` : 'Previsualizar PDF'}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="font-mono">
              {reportOptions.paperSize === 'a4' ? 'A4' : 'Carta'} ·{' '}
              {reportOptions.orientation === 'landscape' ? 'Horizontal' : 'Vertical'} · 15 mm
            </span>
          </div>
        </div>

        {/* Mode A: Generated Embedded PDF Preview */}
        {previewMode === 'pdf' && pdfResult ? (
          <div className="mt-4 flex flex-1 flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">{pdfResult.fileName}</div>
                <div className="text-[11px] text-slate-600">
                  {pdfResult.pageCount} {pdfResult.pageCount === 1 ? 'página' : 'páginas'} ·{' '}
                  {formatFileSize(pdfResult.sizeBytes)} · Texto seleccionable
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleGeneratePdf(false)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizar
                </button>
                <button
                  type="button"
                  onClick={() => triggerPdfBlobDownload(pdfResult)}
                  className="inline-flex items-center gap-1 rounded bg-sci-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sci-green-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar PDF
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-md border border-slate-300 bg-slate-100">
              <iframe
                title="Vista previa del reporte PDF generado"
                src={`${pdfResult.blobUrl}#view=FitH`}
                className="h-[580px] w-full bg-white"
              />
            </div>

            {pdfResult.mapPreviewDataUrl && (
              <details className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                <summary className="font-semibold text-slate-800 cursor-pointer">
                  Inspeccionar lámina cartográfica de alta resolución incrustada en el PDF
                </summary>
                <img
                  src={pdfResult.mapPreviewDataUrl}
                  alt="Composición cartográfica editorial del reporte"
                  className="mt-3 w-full rounded border border-slate-200 bg-white"
                />
              </details>
            )}
          </div>
        ) : (
          /* Mode B: Live Structured Editorial Preview */
          <div className="mt-4 space-y-5">
            <div className="rounded-md bg-petrol-900 px-5 py-4 text-white">
              <div className="text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                GeoSOCIAL México · {activeDataSource.acronym} ·{' '}
                {isSurveySource
                  ? 'Estimación por encuesta (IC 90%)'
                  : isIdhSource
                    ? `Índice compuesto PNUD (${activeIdhYear} · sin suma de índices)`
                    : isProjectionsSource
                      ? projectionYear <= 2019
                        ? `Población reconstruida CONAPO (${projectionYear} · Conciliación 1950–2019)`
                        : `Proyección demográfica CONAPO (${projectionYear} · no es dato censal)`
                      : isMigracionSource
                        ? `Intensidad migratoria CONAPO (${migracionYear}) + INEGI Censo 2020 / EIC 2025`
                        : isDiversidadSource
                          ? 'Diversidad cultural INPI 2020 + INEGI Etnicidad / INALI · 4 criterios diferenciados'
                          : isVitalesSource
                            ? `Estadísticas vitales INEGI (${vitalesYear} · ${vitalesTimeBasis === 'ocurrencia' ? 'Año ocurrencia' : 'Año registro'}) + CONAPO`
                            : isInfraSource
                              ? 'Infraestructura, servicios y actividad económica (DENUE · CLUES · SEP · CE 2024)'
                              : isDistribucionSource
                                ? `Distribución espacial modelada (${activeDistribucionLayer?.provider ?? 'WorldPop / GHS-POP'} ${activeDistribucionLayer?.year ?? ''} · no censal)`
                                : 'Fuente estadística oficial'}
              </div>
              <h3 className="mt-1 font-display text-lg font-bold leading-snug">
                {reportOptions.title || `Reporte Técnico Territorial — ${activeDataSource.acronym}`}
              </h3>
              {reportOptions.subtitle && (
                <p className="mt-0.5 text-xs text-slate-200">{reportOptions.subtitle}</p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-300">
                <span>Nivel: {levelSpec.label}</span>
                <span aria-hidden="true">·</span>
                <span>Ámbito: {scopeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Indicador: {activeIndicator.label} ({activeIndicator.code})
                </span>
                {reportOptions.author && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Autor: {reportOptions.author}</span>
                  </>
                )}
              </div>
            </div>

            {!hasData || !statistics ? (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p className="text-xs font-medium text-slate-700">
                  En espera de los datos oficiales de {activeDataSource.acronym} para generar el reporte.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  No se muestran valores simulados. En cuanto el conjunto activo esté listo, el
                  mapa editorial, los estadísticos y las tablas se poblarán automáticamente.
                </p>
              </div>
            ) : (
              <>
                {reportOptions.includeMap && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                    <div className="font-semibold text-petrol-900">
                      1. Composición cartográfica editorial
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Se incluirá un mapa en alta resolución generado en lienzo independiente con
                      los polígonos oficiales ({cartographyEditionLabel}), simbología de{' '}
                      <strong>
                        {activeIndicator.isOfficialGrade
                          ? activeIndicator.format === 'categorical_idh'
                            ? '4 categorías oficiales PNUD (sin recálculo por cuantiles)'
                            : '5 grados oficiales (sin recálculo por cuantiles)'
                          : `${classBreaks.length} clases (${methodSpec?.label})`}
                      </strong>
                      , flecha norte, escala gráfica en km, mapa de localización nacional y leyenda
                      completa. Mapa base activo: <strong>{activeBasemap.label}</strong>.
                    </p>
                  </div>
                )}

                {reportOptions.includeDescriptiveStats && (
                  <div>
                    <h4 className="text-xs font-semibold text-petrol-900">
                      Estadísticas descriptivas del ámbito seleccionado
                    </h4>
                    <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[
                        [
                          'Unidades válidas',
                          `${statistics.validCount.toLocaleString('es-MX')} / ${statistics.totalUnits.toLocaleString('es-MX')}`,
                        ],
                        isSummableAbsolute
                          ? [
                              'Total acumulado',
                              formatIndicatorValue(statistics.sum, effectiveFormat),
                            ]
                          : [
                              isPercentage ? 'Porcentaje ponderado' : 'Valor ponderado',
                              scopeWeightedMetric !== null
                                ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                                : 'N/D',
                            ],
                        [
                          isPercentage ? 'Media simple' : 'Media aritmética',
                          formatIndicatorValue(
                            statistics.mean,
                            isPercentage ? 'percentage' : 'decimal',
                          ),
                        ],
                        [
                          'Mediana (P50)',
                          formatIndicatorValue(
                            statistics.median,
                            isPercentage ? 'percentage' : 'decimal',
                          ),
                        ],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className="rounded border border-slate-200 bg-slate-50 p-2.5"
                        >
                          <div className="text-[11px] text-slate-500">{label}</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {val}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                      <span>
                        Ceros reales (0):{' '}
                        <strong className="font-mono text-slate-900">{statistics.zeroCount}</strong>
                      </span>
                      <span>
                        {isSurveySource ? 'Muestra insuficiente (MI):' : 'Confidenciales (*):'}{' '}
                        <strong className="font-mono text-amber-800">
                          {isSurveySource
                            ? statistics.insufficientSampleCount
                            : statistics.confidentialCount}
                        </strong>
                      </span>
                      <span>
                        No disponibles ({isSurveySource ? 'NA' : 'N/D'}):{' '}
                        <strong className="font-mono text-slate-700">
                          {statistics.unavailableCount}
                        </strong>
                      </span>
                    </div>
                    {isSurveySource && scopePrecisionSummary && (
                      <div className="mt-2 rounded border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-950">
                        <span className="font-semibold">Precisión estadística EIC 2025 (IC 90%):</span>{' '}
                        Alta: <strong>{scopePrecisionSummary.altaCount}</strong> · Moderada:{' '}
                        <strong>{scopePrecisionSummary.moderadaCount}</strong> · Baja:{' '}
                        <strong>{scopePrecisionSummary.bajaCount}</strong> · Censados (*):{' '}
                        <strong>{scopePrecisionSummary.censadoCount}</strong> · MI:{' '}
                        <strong>{scopePrecisionSummary.insufficientSampleCount}</strong>
                      </div>
                    )}
                  </div>
                )}

                {reportOptions.includeCharts && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                    <div className="font-semibold text-petrol-900">Gráficos estadísticos</div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Se generarán automáticamente gráficos en alta resolución adaptados a la
                      selección: histograma de frecuencias, diagrama de caja y bigotes, Top 10
                      valores mayores, Top 10 valores menores (cuando aplique), comparación con
                      referencias estatal/nacional y distribución por clase cartográfica.
                    </p>
                  </div>
                )}

                {reportOptions.includeInterpretiveSummary && summaryDraft && (
                  <div className="rounded-md border border-petrol-800/20 bg-petrol-800/[0.03] p-3.5">
                    <div className="text-xs font-semibold text-petrol-900">
                      Vista previa del resumen interpretativo
                    </div>
                    <div className="mt-2 max-h-48 overflow-y-auto whitespace-pre-line text-[11px] leading-relaxed text-slate-700">
                      {summaryDraft}
                    </div>
                  </div>
                )}

                {reportOptions.includeRankingTable && (
                  <div>
                    <h4 className="text-xs font-semibold text-petrol-900">
                      Muestra de tabla territorial detallada (primeras 5 filas)
                    </h4>
                    <div className="mt-2 overflow-x-auto rounded border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-petrol-900 text-white">
                            <th className="px-3 py-2 font-semibold">CVEGEO</th>
                            <th className="px-3 py-2 font-semibold">Unidad territorial</th>
                            <th className="px-3 py-2 font-semibold text-right">
                              {activeIndicator.code}
                              {isPercentage ? ' (%)' : ''}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ranking.slice(0, 5).map((item) => (
                            <tr key={item.cvegeo}>
                              <td className="px-3 py-1.5 font-mono text-slate-700 tabular-nums">
                                {item.cvegeo}
                              </td>
                              <td className="px-3 py-1.5 text-slate-900">{item.name}</td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-900 tabular-nums">
                                {formatIndicatorValue(
                                  item.value,
                                  effectiveFormat,
                                  item.cellStatus,
                                  true,
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
