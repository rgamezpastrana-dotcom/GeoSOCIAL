import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownUp,
  ChevronRight,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  ImageDown,
  Loader2,
  Maximize2,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { TERRITORIAL_LEVELS } from '../../config';
import { extractFeatureKey } from '../../services/cartography';
import {
  IIM_OFFICIAL_GRADE_ORDER,
  INPI_AFRO_TYPOLOGY_ORDER,
  INPI_INDIGENA_TYPOLOGY_ORDER,
  computeOfficialGradeDistribution,
} from '../../services/data';
import { downloadGeneratedReport } from '../../services/reports';
import {
  CLASSIFICATION_METHODS,
  formatIndicatorValue,
  resolveIndicatorMetric,
} from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { ReportFormat, RightPanelTab } from '../../types';
import { PdfReportStudio } from '../reports/PdfReportStudio';
import { ThematicModuleCharts } from './ThematicModuleCharts';

interface RightAnalyticsPanelProps {
  state: GeoSocialState;
}

const RIGHT_TABS: Array<{ id: RightPanelTab; label: string }> = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'graficas', label: 'Gráficas' },
  { id: 'tablas', label: 'Tablas' },
  { id: 'comparar', label: 'Comparar' },
  { id: 'exportar', label: 'Exportar' },
  { id: 'reportes', label: 'Reportes' },
];

const MIN_RIGHT_WIDTH = 300;
const MAX_RIGHT_WIDTH = 540;

export function RightAnalyticsPanel({ state }: RightAnalyticsPanelProps) {
  const {
    rightDrawerOpen,
    setRightDrawerOpen,
    rightPanelCollapsed,
    setRightPanelCollapsed,
    rightPanelWidth,
    setRightPanelWidth,
    rightPanelTab,
    setRightPanelTab,
    activeModal,
    setActiveModal,
    filter,
    activeIndicator,
    availableIndicators,
    valueMode,
    setValueMode,
    canUsePercentageMode,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    metricContext,
    activeTabularDataset,
    activeCartographyLayer,
    classificationMethod,
    statistics,
    scopeWeightedMetric,
    classBreaks,
    ranking,
    rankingOrder,
    setRankingOrder,
    selectedRecord,
    selectedTerritoryMeta,
    setSelectedCvegeo,
    selectTerritoryByCvegeo,
    linkageReport,
    temporalDiagnostics,
    setCartographicEditionMode,
    scopeRecords,
    filteredRecords,
    nationalRecord,
    valueLookup,
    cellStatusLookup,
    scopeLabel,
    comparisonCvegeos,
    toggleComparisonCvegeo,
    comparisonRecords,
    activeBasemap,
    setBasemapId,
    lastExportCorsNotice,
    captureCurrentMapSnapshot,
    activeDataSource,
    isSurveySource,
    isMarginacionSource,
    activeMarginacionYear,
    isPobrezaSource,
    activePobrezaYear,
    isIdhSource,
    activeIdhYear,
    idhCategoryDistribution,
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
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
    isInfraSource,
    isDistribucionSource,
    activeDistribucionLayer,
    activePrecisionDetail,
    scopePrecisionSummary,
    reportOptions,
    areaKm2Lookup,
    densityAnalysis,
    isInitialBootLoading,
    progressiveLoadingLabel,
  } = state;

  useEffect(() => {
    if (!rightDrawerOpen || activeModal !== null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [rightDrawerOpen, activeModal, setRightDrawerOpen]);

  const [isResizing, setIsResizing] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [compareCandidate, setCompareCandidate] = useState('');

  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod);
  const hasData = Boolean(activeTabularDataset && filteredRecords.length > 0 && statistics);

  const handleResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = rightPanelWidth;
      setIsResizing(true);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const handleMove = (moveEvent: PointerEvent) => {
        const delta = startX - moveEvent.clientX;
        const nextWidth = Math.max(
          MIN_RIGHT_WIDTH,
          Math.min(MAX_RIGHT_WIDTH, startWidth + delta),
        );
        setRightPanelWidth(nextWidth);
      };

      const handleUp = () => {
        setIsResizing(false);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    },
    [rightPanelWidth, setRightPanelWidth],
  );

  const filteredTableRows = useMemo(() => {
    const query = tableSearch.trim().toLowerCase();
    if (!query) return ranking;
    return ranking.filter(
      (row) =>
        row.name.toLowerCase().includes(query) ||
        row.cvegeo.includes(query) ||
        (row.entityName?.toLowerCase().includes(query) ?? false),
    );
  }, [ranking, tableSearch]);

  const maxBreakCount = useMemo(
    () => Math.max(1, ...classBreaks.map((item) => item.count)),
    [classBreaks],
  );

  const isIdhOfficialCat = activeIndicator.format === 'categorical_idh';
  const isIimOfficialCat = activeIndicator.format === 'categorical_iim';
  const isInpiIndOfficialCat = activeIndicator.format === 'categorical_inpi_ind';
  const isInpiAfroOfficialCat = activeIndicator.format === 'categorical_inpi_afro';

  const officialGradeDist = useMemo(() => {
    if (!activeIndicator.isOfficialGrade) return [];
    if (isIdhOfficialCat) return idhCategoryDistribution;
    if (isIimOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat) {
      const palette = isIimOfficialCat
        ? IIM_OFFICIAL_GRADE_ORDER
        : isInpiIndOfficialCat
          ? INPI_INDIGENA_TYPOLOGY_ORDER
          : INPI_AFRO_TYPOLOGY_ORDER;
      const codeKey = activeIndicator.code;
      const bucketUnits = new Map<number, number>();
      const bucketPop = new Map<number, number>();
      for (const p of palette) {
        bucketUnits.set(p.code, 0);
        bucketPop.set(p.code, 0);
      }
      let totalUnits = 0;
      let totalPop = 0;
      for (const rec of filteredRecords) {
        const val = rec.values[codeKey];
        if (typeof val !== 'number' || !Number.isFinite(val)) continue;
        const k = Math.round(val);
        if (!bucketUnits.has(k)) continue;
        const pop =
          typeof rec.values.POBTOT === 'number' && Number.isFinite(rec.values.POBTOT)
            ? rec.values.POBTOT
            : 0;
        bucketUnits.set(k, (bucketUnits.get(k) ?? 0) + 1);
        bucketPop.set(k, (bucketPop.get(k) ?? 0) + pop);
        totalUnits += 1;
        totalPop += pop;
      }
      return palette.map((p) => {
        const units = bucketUnits.get(p.code) ?? 0;
        const population = bucketPop.get(p.code) ?? 0;
        return {
          code: p.code,
          label: p.label,
          color: p.color,
          units,
          unitsPct: totalUnits > 0 ? (units / totalUnits) * 100 : 0,
          population,
          populationPct: totalPop > 0 ? (population / totalPop) * 100 : 0,
        };
      });
    }
    const code = activeIndicator.code === 'CONEVAL_GRS' ? 'CONEVAL_GRS' : 'CONAPO_GM';
    return computeOfficialGradeDistribution(filteredRecords, code);
  }, [
    activeIndicator.isOfficialGrade,
    activeIndicator.code,
    isIdhOfficialCat,
    isIimOfficialCat,
    isInpiIndOfficialCat,
    isInpiAfroOfficialCat,
    idhCategoryDistribution,
    filteredRecords,
  ]);

  const predominantGradeRow = useMemo(() => {
    if (officialGradeDist.length === 0) return null;
    return officialGradeDist.reduce((best, cur) => (cur.units > best.units ? cur : best), officialGradeDist[0]);
  }, [officialGradeDist]);

  const topChartEntries = useMemo(
    () =>
      ranking
        .filter((item) => typeof item.value === 'number' && Number.isFinite(item.value))
        .slice(0, 8),
    [ranking],
  );

  const maxTopValue = useMemo(
    () =>
      Math.max(
        1,
        ...topChartEntries.map((item) => Math.abs(item.value ?? 0)),
      ),
    [topChartEntries],
  );

  const comparisonIndicatorList = useMemo(() => {
    if (!activeTabularDataset) return [];
    const detected = new Set(activeTabularDataset.detectedIndicatorCodes);
    return availableIndicators.filter((ind) => detected.has(ind.code)).slice(0, 12);
  }, [activeTabularDataset, availableIndicators]);

  const handleQuickReportExport = (format: ReportFormat) => {
    const snapshot = format === 'html' ? captureCurrentMapSnapshot() : null;
    downloadGeneratedReport(
      {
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
      },
      format,
    );
  };

  const handleExportMapPng = () => {
    const snapshot = captureCurrentMapSnapshot();
    if (!snapshot.ok || !snapshot.dataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = snapshot.dataUrl;
    anchor.download = `geosocial_mexico_mapa_${filter.level}_${activeIndicator.code.toLowerCase()}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleExportJoinedGeoJson = () => {
    if (!activeCartographyLayer) return;
    const features = activeCartographyLayer.geojson.features.map((feature) => {
      const { cvegeo } = extractFeatureKey(feature.properties, filter.level);
      const val = cvegeo ? (valueLookup[cvegeo] ?? null) : null;
      const status = cvegeo ? cellStatusLookup[cvegeo] : undefined;
      const prec = cvegeo && isSurveySource ? state.precisionLookup[cvegeo] : undefined;
      return {
        ...feature,
        properties: {
          ...feature.properties,
          CVEGEO: cvegeo || feature.properties?.CVEGEO,
          FUENTE_DATOS: activeDataSource.acronym,
          [activeIndicator.code]:
            val !== null
              ? val
              : status === 'confidential'
                ? '*'
                : status === 'insufficient_sample'
                  ? 'MI'
                  : null,
          ...(isSurveySource && prec
            ? {
                EE: prec.standardError,
                IC90_INF: prec.ciLower90,
                IC90_SUP: prec.ciUpper90,
                CV_PCT: prec.cvPercent,
                PRECISION_INEGI: prec.tierLabel,
              }
            : {}),
        },
      };
    });

    const blob = new Blob(
      [JSON.stringify({ type: 'FeatureCollection', features }, null, 2)],
      { type: 'application/geo+json;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `geosocial_mexico_${filter.level}_${activeIndicator.code.toLowerCase()}.geojson`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const renderEmptyNotice = (heading: string, detail: string) => {
    const activeSourceLabel = isInfraSource
      ? 'Infraestructura, servicios y economía (DENUE · CLUES · SEP · CE 2024)'
      : activeDataSource.id === 'inegi_iter_2020'
        ? 'Censo 2020 (ITER)'
        : activeDataSource.acronym;

    if (isInitialBootLoading || progressiveLoadingLabel) {
      return (
        <div className="rounded-md border border-petrol-800/20 bg-petrol-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-petrol-900">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-petrol-800" />
            <span>{progressiveLoadingLabel ?? `Cargando datos oficiales de ${activeSourceLabel}...`}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Recuperando automáticamente indicadores de {activeSourceLabel} y geometrías oficiales
            del INEGI para el ámbito seleccionado.
          </p>
        </div>
      );
    }

    const guidedDetail =
      filter.level === 'municipio' && !filter.cveEnt
        ? `Seleccione una entidad federativa en el panel izquierdo (o en el mapa) para cargar automáticamente sus municipios e indicadores de ${activeSourceLabel}.`
        : filter.level === 'localidad' && (!filter.cveEnt || !filter.cveMun)
          ? `Seleccione una entidad federativa y un municipio para cargar automáticamente sus localidades urbanas y rurales (${activeSourceLabel}).`
          : detail;

    return (
      <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4">
        <h3 className="text-xs font-semibold text-slate-900">{heading}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{guidedDetail}</p>
        <div className="mt-3 text-[11px] text-slate-500">
          Nivel activo: <span className="font-medium text-slate-800">{levelSpec.label}</span> ·
          Variable: <span className="font-mono text-petrol-900">{activeIndicator.code}</span>
        </div>
        <button
          type="button"
          onClick={() => setActiveModal('datos')}
          className="mt-3.5 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-petrol-800" />
          Ver fuentes y opciones avanzadas
        </button>
      </div>
    );
  };

  const panelBody = (
    <div className="flex h-full min-h-0 flex-col bg-white overflow-x-hidden">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-bold text-sci-green-800 truncate">
            Análisis y resultados
          </h2>
          <p className="text-[11px] text-slate-500 truncate">{scopeLabel}</p>
        </div>

        {/* Desktop collapse button */}
        <button
          type="button"
          onClick={() => setRightPanelCollapsed(true)}
          title="Plegar panel derecho"
          aria-label="Plegar panel derecho"
          className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={() => setRightDrawerOpen(false)}
          aria-label="Cerrar panel de análisis"
          className="inline-flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 2x3 Grid Navigation — zero overflow, zero clipped text */}
      <div
        role="tablist"
        aria-label="Secciones de análisis"
        className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50 p-2"
      >
        {RIGHT_TABS.map((tab) => {
          const active = rightPanelTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRightPanelTab(tab.id)}
              className={`min-h-8 rounded px-2 py-1.5 text-xs font-medium transition-colors truncate cursor-pointer ${
                active
                  ? 'bg-petrol-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-petrol-50 hover:text-petrol-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Independently scrollable analytical content */}
      <div className="panel-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4">
        {/* TAB 1: RESUMEN ESTADÍSTICO */}
        {rightPanelTab === 'resumen' && (
          <>
            <div className="border-b border-slate-200 pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-mono text-petrol-800 truncate">
                  {activeIndicator.code} · {effectiveUnit}
                </div>
                {canUsePercentageMode && (
                  <div className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setValueMode('absolute')}
                      className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        valueMode === 'absolute'
                          ? 'bg-petrol-800 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Abs.
                    </button>
                    <button
                      type="button"
                      onClick={() => setValueMode('percentage')}
                      className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        valueMode === 'percentage'
                          ? 'bg-sci-green-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      %
                    </button>
                  </div>
                )}
              </div>
              <h3 className="mt-0.5 text-sm font-bold text-slate-900 leading-snug">
                {activeIndicator.label}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span
                  className={`font-semibold ${
                    isSurveySource ? 'text-amber-800' : 'text-petrol-800'
                  }`}
                >
                  {activeDataSource.acronym}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-600">
                  {isSurveySource
                    ? `Estimación por encuesta probabilística (IC ${activeDataSource.confidenceLevelPercent ?? 90}%)`
                    : isMarginacionSource
                      ? `Índice institucional oficial · Edición ${activeMarginacionYear}`
                      : isPobrezaSource
                        ? `Pobreza multidimensional · ${activePobrezaYear >= 2022 ? 'INEGI (ENIGH)' : 'CONEVAL'} ${activePobrezaYear}`
                        : isIdhSource
                          ? `Desarrollo humano PNUD · Corte ${activeIdhYear}`
                          : isHistoricalSource
                            ? `Serie histórica INEGI · ${historicalYearFrom}–${historicalYearTo}`
                            : isProjectionsSource
                              ? `CONAPO ${projectionYear} · ${projectionYear <= 2019 ? 'Población reconstruida' : 'Proyección futura (no es dato censal)'}`
                              : isInfraSource
                                ? 'Registros administrativos y censales · DENUE, CLUES, SEP y CE 2024'
                                : isVitalesSource
                                  ? `Registros administrativos INEGI (${vitalesYear}) + CONAPO`
                                  : isDistribucionSource
                                    ? 'Estimación poblacional raster modelada (WorldPop / GHS-POP)'
                                    : activeDataSource.id === 'inegi_iter_2020'
                                      ? 'Conteo censal'
                                      : activeDataSource.acronym}
                </span>
              </div>
            </div>

            {nationalRecord && (() => {
              const natResolved = resolveIndicatorMetric(
                nationalRecord,
                activeIndicator,
                effectiveValueMode,
                metricContext,
              );
              return (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/70 px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] text-petrol-800">
                        {isSurveySource
                          ? 'Estimación nacional EIC 2025 · ENTIDAD 00'
                          : isMarginacionSource
                            ? `Referencia nacional ${activeDataSource.acronym} ${activeMarginacionYear} · ENTIDAD 00`
                            : isPobrezaSource
                              ? `Referencia nacional ${activePobrezaYear >= 2022 ? 'INEGI' : 'CONEVAL'} ${activePobrezaYear} · ENTIDAD 00`
                              : isIdhSource
                                ? `Referencia nacional PNUD IDH ${activeIdhYear} · ENTIDAD 00`
                                : isHistoricalSource
                                  ? `Variación nacional INEGI ${historicalYearFrom}–${historicalYearTo} · ENTIDAD 00`
                                  : isProjectionsSource
                                    ? `CONAPO ${projectionYear} (${projectionYear <= 2019 ? 'Reconstruida' : 'Proyectada'}) · ENTIDAD 00`
                                    : isInfraSource
                                      ? 'Referencia nacional DENUE · CLUES · SEP · CE 2024 · ENTIDAD 00'
                                      : isVitalesSource
                                        ? `Referencia nacional INEGI Vitales ${vitalesYear} · ENTIDAD 00`
                                        : activeDataSource.id === 'inegi_iter_2020'
                                          ? 'Referencia nacional ITER · ENTIDAD 00'
                                          : `Referencia nacional ${activeDataSource.acronym} · ENTIDAD 00`}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {nationalRecord.name}
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-petrol-900 tabular-nums shrink-0">
                      {formatIndicatorValue(
                        natResolved.value,
                        effectiveFormat,
                        natResolved.status,
                        true,
                      )}
                    </span>
                  </div>
                </div>
              );
            })()}

            {isHistoricalSource && historicalComparisonBundle && (
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-700 space-y-1.5">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span>
                    <strong className="text-sci-green-800">
                      {historicalComparisonBundle.compatibleCount.toLocaleString('es-MX')}
                    </strong>{' '}
                    compatibles ·{' '}
                    <strong className="text-amber-800">
                      {historicalComparisonBundle.incompatibleRecords.length.toLocaleString('es-MX')}
                    </strong>{' '}
                    excluidos
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveModal('mapa-comparativo-historico')}
                    className="font-semibold text-petrol-800 hover:underline cursor-pointer shrink-0"
                  >
                    Comparar 2 mapas
                  </button>
                </div>
                {historicalComparisonBundle.indicatorComparability.status !== 'comparable' && (
                  <p className="text-[10px] leading-snug text-amber-900">
                    {historicalComparisonBundle.indicatorComparability.reason}
                  </p>
                )}
              </div>
            )}

            {isProjectionsSource && (
              <div
                className={`rounded-md border px-3 py-2 text-[11px] space-y-1 ${
                  projectionYear > 2019
                    ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                    : 'border-petrol-800/25 bg-petrol-50/60 text-petrol-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">
                    {projectionYear <= 2019
                      ? `Reconstrucción demográfica (${projectionYear})`
                      : `Proyección futura (${projectionYear}) · No es dato censal`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRightPanelTab('graficas')}
                      className="font-semibold text-petrol-800 hover:underline cursor-pointer"
                    >
                      Pirámide y series
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setActiveModal('comparador-proyecciones')}
                      className="font-semibold text-petrol-800 hover:underline cursor-pointer"
                    >
                      Comparar
                    </button>
                  </div>
                </div>
                <p className="text-[10px] leading-snug opacity-90">
                  CONAPO (SGCONAPO 2024) a mitad de año (1 de julio) · Crecimiento calculado sobre{' '}
                  {projectionGrowthFromYear}–{projectionGrowthToYear}.
                </p>
              </div>
            )}

            {/* Official Statistical Precision Card for Probabilistic Surveys (EIC 2025) */}
            {isSurveySource && (activePrecisionDetail || scopePrecisionSummary) && (
              <div className="rounded-md border border-amber-300/80 bg-amber-50/55 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Precisión estadística (EIC 2025 · IC{' '}
                    {activeDataSource.confidenceLevelPercent ?? 90}%)
                  </h4>
                  {activePrecisionDetail && (
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        activePrecisionDetail.tier === 'alta' ||
                        activePrecisionDetail.tier === 'censado'
                          ? 'text-emerald-800'
                          : activePrecisionDetail.tier === 'moderada'
                            ? 'text-amber-800'
                            : 'text-rose-800'
                      }`}
                    >
                      {activePrecisionDetail.tierLabel}
                    </span>
                  )}
                </div>

                {activePrecisionDetail && (
                  <dl className="divide-y divide-amber-200/60 text-[11px]">
                    {activePrecisionDetail.standardError !== null && (
                      <div className="flex items-center justify-between py-1 gap-2">
                        <dt className="text-slate-600">Error estándar (EE)</dt>
                        <dd className="font-mono font-medium text-slate-900 tabular-nums">
                          ±{formatIndicatorValue(activePrecisionDetail.standardError, effectiveFormat)}
                        </dd>
                      </div>
                    )}
                    {activePrecisionDetail.ciLower90 !== null &&
                      activePrecisionDetail.ciUpper90 !== null && (
                        <div className="flex items-center justify-between py-1 gap-2">
                          <dt className="text-slate-600">
                            Intervalo de confianza ({activePrecisionDetail.confidenceLevelPercent}%)
                          </dt>
                          <dd className="font-mono font-medium text-slate-900 tabular-nums">
                            [
                            {formatIndicatorValue(activePrecisionDetail.ciLower90, effectiveFormat)}{' '}
                            –{' '}
                            {formatIndicatorValue(activePrecisionDetail.ciUpper90, effectiveFormat)}
                            ]
                          </dd>
                        </div>
                      )}
                    {activePrecisionDetail.cvPercent !== null && (
                      <div className="flex items-center justify-between py-1 gap-2">
                        <dt className="text-slate-600">Coeficiente de variación (CV)</dt>
                        <dd className="font-mono font-medium text-slate-900 tabular-nums">
                          {activePrecisionDetail.cvPercent.toFixed(2)}%
                        </dd>
                      </div>
                    )}
                    <div className="pt-1 text-[10px] leading-snug text-slate-600">
                      {activePrecisionDetail.tierDescription}
                    </div>
                  </dl>
                )}

                {scopePrecisionSummary && (
                  <div className="border-t border-amber-200/80 pt-2">
                    <div className="text-[10px] font-semibold text-slate-700 mb-1">
                      Distribución de precisión en el ámbito ({scopePrecisionSummary.totalUnits}{' '}
                      unidades)
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[10px] font-mono tabular-nums">
                      <div className="rounded bg-white/90 px-1.5 py-1 border border-emerald-200/80 text-emerald-900">
                        Alta: {scopePrecisionSummary.altaCount}
                      </div>
                      <div className="rounded bg-white/90 px-1.5 py-1 border border-amber-200/80 text-amber-900">
                        Mod.: {scopePrecisionSummary.moderadaCount}
                      </div>
                      <div className="rounded bg-white/90 px-1.5 py-1 border border-rose-200/80 text-rose-900">
                        Baja: {scopePrecisionSummary.bajaCount}
                      </div>
                    </div>
                    {(scopePrecisionSummary.censadoCount > 0 ||
                      scopePrecisionSummary.insufficientSampleCount > 0) && (
                      <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-600 font-mono tabular-nums">
                        {scopePrecisionSummary.censadoCount > 0 && (
                          <span>Censados (*): {scopePrecisionSummary.censadoCount}</span>
                        )}
                        {scopePrecisionSummary.insufficientSampleCount > 0 && (
                          <span className="text-amber-800">
                            Muestra insuf. (MI): {scopePrecisionSummary.insufficientSampleCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedTerritoryMeta && (() => {
              const selResolved = selectedRecord
                ? resolveIndicatorMetric(
                    selectedRecord,
                    activeIndicator,
                    effectiveValueMode,
                    metricContext,
                  )
                : null;
              return (
              <div
                className={`rounded-md border p-3 ${
                  selectedTerritoryMeta.linkageWarning
                    ? 'border-amber-300/80 bg-amber-50/70'
                    : 'border-sci-green-700/30 bg-sci-green-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-petrol-900 tabular-nums">
                      Clave geoestadística · {selectedTerritoryMeta.cvegeo}
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-slate-900 break-words">
                      {selectedTerritoryMeta.name}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                      ENTIDAD {selectedTerritoryMeta.cveEnt}
                      {selectedTerritoryMeta.cveMun ? ` · MUN ${selectedTerritoryMeta.cveMun}` : ''}
                      {selectedTerritoryMeta.cveLoc ? ` · LOC ${selectedTerritoryMeta.cveLoc}` : ''}
                    </div>
                    {selectedRecord?.entityName && selectedTerritoryMeta.level !== 'entidad' && (
                      <div className="text-[11px] text-slate-600">
                        {selectedRecord.municipalityName && selectedTerritoryMeta.level === 'localidad'
                          ? `${selectedRecord.municipalityName}, ${selectedRecord.entityName}`
                          : selectedRecord.entityName}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCvegeo(null)}
                    aria-label="Limpiar selección territorial"
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 flex items-baseline justify-between border-t border-slate-300/50 pt-2">
                  <span className="text-[11px] text-slate-600">{activeIndicator.shortLabel}</span>
                  <span className="font-mono text-sm font-bold text-sci-green-800 tabular-nums">
                    {selResolved
                      ? formatIndicatorValue(
                          selResolved.value,
                          effectiveFormat,
                          selResolved.status,
                          true,
                        )
                      : isInfraSource
                        ? 'Sin registro en Infraestructura'
                        : activeDataSource.id === 'inegi_iter_2020'
                          ? 'Sin registro censal'
                          : `Sin registro en ${activeDataSource.acronym}`}
                  </span>
                </div>

                <div className="mt-1.5 text-[10px] text-slate-600">
                  Vinculación:{' '}
                  {isMarginacionSource
                    ? `${activeDataSource.acronym} ${activeMarginacionYear}`
                    : isPobrezaSource
                      ? `${activePobrezaYear >= 2022 ? 'INEGI' : 'CONEVAL'} ${activePobrezaYear}`
                      : isIdhSource
                        ? `PNUD IDH ${activeIdhYear}`
                        : isMigracionSource
                          ? `CONAPO IIM ${migracionYear}`
                          : isDiversidadSource
                            ? 'INPI / INEGI 2020'
                            : isVitalesSource
                              ? `INEGI Vitales ${vitalesYear} + CONAPO`
                              : isInfraSource
                                ? 'DENUE · CLUES · SEP · CE 2024'
                                : isDistribucionSource
                                  ? `${activeDistribucionLayer?.provider ?? 'WorldPop / GHS-POP'} ${activeDistribucionLayer?.year ?? ''} (Estimación modelada)`
                                  : isSurveySource
                                    ? 'EIC 2025'
                                    : 'Censo 2020'}{' '}
                  <strong className="font-semibold text-slate-800">
                    {selectedTerritoryMeta.hasCensus ? 'coincidente' : 'sin dato'}
                  </strong>{' '}
                  · Geometría MG{' '}
                  <strong className="font-semibold text-slate-800">
                    {selectedTerritoryMeta.hasGeometry ? 'coincidente' : 'no cargada'}
                  </strong>
                </div>

                {selectedTerritoryMeta.linkageWarning && (
                  <div className="mt-2 flex items-start gap-1.5 border-t border-amber-300/60 pt-2 text-[11px] text-amber-950">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span className="leading-snug">{selectedTerritoryMeta.linkageWarning}</span>
                  </div>
                )}
              </div>
              );
            })()}

            {!temporalDiagnostics.isTemporallyAligned &&
              temporalDiagnostics.scopedIssues.length > 0 && (
                <div className="rounded-md border border-amber-300/80 bg-amber-50/75 p-3 text-[11px] text-amber-950 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>Compatibilidad temporal ({temporalDiagnostics.activeEditionShortLabel} vs. {temporalDiagnostics.statisticalSourceYear})</span>
                    </span>
                  </div>
                  <p className="leading-snug text-amber-900">
                    {temporalDiagnostics.summaryNotice ??
                      `Se detectaron ${temporalDiagnostics.scopedIssues.length} municipio(s) con cambios administrativos o de delimitación entre ediciones. No son errores topológicos de las geometrías.`}
                  </p>
                  {temporalDiagnostics.partialCoverage.isPartial && (
                    <p className="text-[10.5px] font-medium text-amber-950">
                      Cobertura territorial parcial en cálculos municipales: los municipios nuevos o con límite modificado se excluyen de cálculos exactos de densidad.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setCartographicEditionMode('source_matched')}
                      className="rounded border border-amber-700/35 bg-white px-2 py-1 text-[10.5px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      Usar cartografía {temporalDiagnostics.statisticalSourceYear} (1:1)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal('datos')}
                      className="text-[10.5px] font-semibold text-petrol-900 underline underline-offset-2 hover:text-petrol-800 cursor-pointer"
                    >
                      Ver diagnóstico detallado
                    </button>
                  </div>
                </div>
              )}

            {temporalDiagnostics.isTemporallyAligned &&
              linkageReport.levels[filter.level].warnings.length > 0 && (
                <div className="rounded-md border border-amber-300/70 bg-amber-50/75 p-3 text-[11px] text-amber-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span>Correspondencia estadística ({levelSpec.label})</span>
                  </div>
                  {linkageReport.levels[filter.level].warnings.map((warn, idx) => (
                    <p key={idx} className="leading-snug text-amber-900">
                      {warn}
                    </p>
                  ))}
                </div>
              )}

            {!hasData || !statistics ? (
              renderEmptyNotice(
                'Resumen estadístico en espera de datos',
                isInfraSource
                  ? 'Esperando la carga de las bases oficiales de Infraestructura, servicios y economía (DENUE · CLUES · SEP · CE 2024) para calcular suma, media, mediana, cuartiles y dispersión territorial de esta variable.'
                  : activeDataSource.id === 'inegi_iter_2020'
                    ? 'Cargue un archivo tabular oficial del Censo 2020 (ITER CSV o JSON) para calcular suma, media, mediana, cuartiles y dispersión territorial de esta variable.'
                    : `No hay registros tabulares activos en ${activeDataSource.acronym} para el ámbito y nivel seleccionados.`,
              )
            ) : activeIndicator.isOfficialGrade ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-md border border-slate-200 bg-slate-50/50 p-3 min-w-0">
                    <div className="text-[11px] text-slate-500 truncate">Unidades evaluadas</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums truncate">
                      {statistics.validCount.toLocaleString('es-MX')}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 truncate">
                      {isIdhOfficialCat
                        ? `PNUD México · Corte ${activeIdhYear}`
                        : isIimOfficialCat
                          ? `CONAPO IIM · Corte ${migracionYear}`
                          : isInpiIndOfficialCat || isInpiAfroOfficialCat
                            ? 'INPI México · Tipología 2020'
                            : `Edición oficial ${activeMarginacionYear}`}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50/50 p-3 min-w-0">
                    <div className="text-[11px] text-slate-500 truncate">
                      {isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                        ? 'Categoría predominante'
                        : 'Grado predominante'}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 truncate">
                      {predominantGradeRow && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: predominantGradeRow.color }}
                        />
                      )}
                      <span className="truncate">{predominantGradeRow?.label ?? 'N/D'}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 tabular-nums truncate">
                      {predominantGradeRow
                        ? `${predominantGradeRow.units.toLocaleString('es-MX')} u. (${predominantGradeRow.unitsPct.toFixed(1)}%)`
                        : '—'}
                    </div>
                  </div>
                  <div
                    className={`rounded-md border p-3 min-w-0 ${
                      isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                        ? 'border-emerald-200/80 bg-emerald-50/40'
                        : 'border-rose-200/80 bg-rose-50/40'
                    }`}
                  >
                    <div
                      className={`text-[11px] truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-900'
                          : 'text-rose-900'
                      }`}
                    >
                      {isInpiIndOfficialCat
                        ? 'Municipios indígenas (≥40%)'
                        : isInpiAfroOfficialCat
                          ? 'Presencia afro ≥5%'
                          : 'Unidades Alto + Muy alto'}
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-950'
                          : 'text-rose-950'
                      }`}
                    >
                      {officialGradeDist
                        .filter((r) =>
                          isIdhOfficialCat || isInpiIndOfficialCat
                            ? r.code >= 3
                            : isInpiAfroOfficialCat
                              ? r.code >= 3
                              : r.code >= 4,
                        )
                        .reduce((s, r) => s + r.units, 0)
                        .toLocaleString('es-MX')}
                    </div>
                    <div
                      className={`mt-0.5 text-[10px] tabular-nums truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-800'
                          : 'text-rose-800'
                      }`}
                    >
                      {officialGradeDist
                        .filter((r) =>
                          isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                            ? r.code >= 3
                            : r.code >= 4,
                        )
                        .reduce((s, r) => s + r.unitsPct, 0)
                        .toFixed(1)}
                      % del ámbito
                    </div>
                  </div>
                  <div
                    className={`rounded-md border p-3 min-w-0 ${
                      isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                        ? 'border-emerald-200/80 bg-emerald-50/40'
                        : 'border-rose-200/80 bg-rose-50/40'
                    }`}
                  >
                    <div
                      className={`text-[11px] truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-900'
                          : 'text-rose-900'
                      }`}
                    >
                      {isInpiIndOfficialCat
                        ? 'Pob. en mun. indígenas'
                        : isInpiAfroOfficialCat
                          ? 'Pob. en pres. afro ≥5%'
                          : 'Pob. en Alto + Muy alto'}
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-950'
                          : 'text-rose-950'
                      }`}
                    >
                      {officialGradeDist
                        .filter((r) =>
                          isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                            ? r.code >= 3
                            : r.code >= 4,
                        )
                        .reduce((s, r) => s + r.populationPct, 0)
                        .toFixed(1)}
                      %
                    </div>
                    <div
                      className={`mt-0.5 text-[10px] tabular-nums truncate ${
                        isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                          ? 'text-emerald-800'
                          : 'text-rose-800'
                      }`}
                    >
                      {officialGradeDist
                        .filter((r) =>
                          isIdhOfficialCat || isInpiIndOfficialCat || isInpiAfroOfficialCat
                            ? r.code >= 3
                            : r.code >= 4,
                        )
                        .reduce((s, r) => s + r.population, 0)
                        .toLocaleString('es-MX')}{' '}
                      hab.
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3.5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">
                      {isIdhOfficialCat
                        ? 'Distribución por categoría oficial PNUD (4 niveles)'
                        : isIimOfficialCat
                          ? 'Distribución por grado oficial CONAPO IIM (6 niveles)'
                          : isInpiIndOfficialCat
                            ? 'Tipología oficial INPI indígena (4 categorías)'
                            : isInpiAfroOfficialCat
                              ? 'Tipología oficial INPI afromexicana (5 categorías)'
                              : 'Distribución por grado oficial (5 categorías)'}
                    </h4>
                    <span className="text-[10px] text-slate-500">Sin cuantiles</span>
                  </div>
                  <div className="space-y-1.5">
                    {officialGradeDist.map((row) => (
                      <div key={row.code} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                            <span
                              className="h-2.5 w-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            {row.label}
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-700 tabular-nums">
                            {row.units.toLocaleString('es-MX')} u. ({row.unitsPct.toFixed(1)}%) ·{' '}
                            {row.populationPct.toFixed(1)}% pob.
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-xs bg-slate-100">
                          <div
                            className="h-full"
                            style={{
                              width: `${Math.max(row.units > 0 ? 2 : 0, row.unitsPct)}%`,
                              backgroundColor: row.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Metadatos oficiales · {activeDataSource.acronym} (
                    {isIdhOfficialCat ? activeIdhYear : activeMarginacionYear})
                  </h4>
                  <dl className="mt-2 divide-y divide-slate-200/70 text-[11px]">
                    <div className="py-1.5">
                      <dt className="text-slate-500">Clasificación cartográfica</dt>
                      <dd className="mt-0.5 text-slate-800 leading-snug">
                        {isIdhOfficialCat
                          ? 'Categorías oficiales publicadas por el PNUD (4 niveles: Bajo <0.550, Medio 0.550–0.699, Alto 0.700–0.799, Muy alto ≥0.800). No se recalculan por cuantiles.'
                          : `Categorías oficiales publicadas por ${activeDataSource.institution} (5 grados: Muy bajo a Muy alto). No se recalculan por cuantiles.`}
                      </dd>
                    </div>
                    <div className="py-1.5">
                      <dt className="text-slate-500">Universo de referencia</dt>
                      <dd className="mt-0.5 text-slate-800 leading-snug">
                        {activeIndicator.referenceUniverse}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setRightPanelTab('graficas')}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-petrol-700 cursor-pointer"
                  >
                    {isIdhOfficialCat
                      ? 'Ver perfil municipal, dimensiones y evolución 2010–2020'
                      : 'Ver perfiles, carencias y matrices 5×5'}
                  </button>
                  {!isIdhOfficialCat && (
                    <button
                      type="button"
                      onClick={() => setActiveModal('mapa-comparativo-marginacion')}
                      className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-petrol-800/35 bg-petrol-50/60 px-3 py-1.5 text-xs font-semibold text-petrol-900 hover:bg-petrol-100/70 cursor-pointer"
                    >
                      Abrir mapa comparativo (CONAPO / CONEVAL)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveModal('estadistica-ampliada')}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Abrir tablero estadístico ampliado
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    [
                      'Unidades válidas',
                      statistics.validCount.toLocaleString('es-MX'),
                      `de ${statistics.totalUnits.toLocaleString('es-MX')} (${statistics.zeroCount} cero)`,
                    ],
                    effectiveFormat === 'integer'
                      ? [
                          'Suma acumulada',
                          formatIndicatorValue(statistics.sum, effectiveFormat),
                          effectiveUnit,
                        ]
                      : activeIndicator.code === 'CALC_SUP_KM2' ||
                          activeIndicator.code === 'CALC_SUP_HA'
                        ? [
                            'Superficie total',
                            scopeWeightedMetric !== null
                              ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                              : formatIndicatorValue(statistics.sum, effectiveFormat),
                            `Σ Superficie (${effectiveUnit})`,
                          ]
                        : activeIndicator.code === 'CALC_DENS_POB' ||
                            activeIndicator.code === 'CALC_DENS_POB_HA'
                          ? [
                              'Densidad regional',
                              scopeWeightedMetric !== null
                                ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                                : 'N/D',
                              densityAnalysis.isPartialTerritorialCoverage
                                ? 'Σ POBTOT / Σ Sup. · cobertura parcial'
                                : 'Σ POBTOT / Σ Superficie',
                            ]
                          : activeIndicator.code === 'CALC_DENS_CAMBIO_ABS' ||
                              activeIndicator.code === 'CALC_DENS_CAMBIO_PCT'
                            ? [
                                'Cambio regional',
                                scopeWeightedMetric !== null
                                  ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                                  : 'N/D',
                                densityAnalysis.isPartialTerritorialCoverage
                                  ? 'Σ Pob / Σ Sup · cobertura parcial'
                                  : 'Σ Pob / Σ Sup (regional)',
                              ]
                            : [
                                'Valor ponderado',
                                scopeWeightedMetric !== null
                                  ? formatIndicatorValue(scopeWeightedMetric, effectiveFormat)
                                  : formatIndicatorValue(statistics.mean, effectiveFormat),
                                effectiveUnit,
                              ],
                    [
                      'Media territorial',
                      formatIndicatorValue(
                        statistics.mean,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      ),
                      activeIndicator.code === 'CALC_DENS_POB' ||
                      activeIndicator.code === 'CALC_DENS_POB_HA'
                        ? 'Promedio simple (no regional)'
                        : 'Promedio simple',
                    ],
                    [
                      'Mediana (P50)',
                      formatIndicatorValue(
                        statistics.median,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      ),
                      'Valor central',
                    ],
                    [
                      'Mínimo',
                      formatIndicatorValue(statistics.min, effectiveFormat),
                      'Límite inferior',
                    ],
                    [
                      'Máximo',
                      formatIndicatorValue(statistics.max, effectiveFormat),
                      'Límite superior',
                    ],
                    [
                      'Desv. estándar',
                      formatIndicatorValue(
                        statistics.standardDeviation,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      ),
                      'Dispersión absoluta',
                    ],
                    [
                      'Coef. variación',
                      statistics.coefficientOfVariation !== null
                        ? `${statistics.coefficientOfVariation.toFixed(1)}%`
                        : 'N/D',
                      'Dispersión relativa',
                    ],
                  ].map(([label, val, sub]) => (
                    <div
                      key={label}
                      className="rounded-md border border-slate-200 bg-slate-50/50 p-3 min-w-0"
                    >
                      <div className="text-[11px] text-slate-500 truncate">{label}</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums truncate">
                        {val}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 truncate">{sub}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Percentiles territoriales
                  </h4>
                  <dl className="mt-2 divide-y divide-slate-100 text-xs">
                    {[
                      ['Percentil 10 (P10)', formatIndicatorValue(statistics.p10, 'decimal')],
                      ['Cuartil 1 (P25)', formatIndicatorValue(statistics.p25, 'decimal')],
                      ['Cuartil 3 (P75)', formatIndicatorValue(statistics.p75, 'decimal')],
                      ['Percentil 90 (P90)', formatIndicatorValue(statistics.p90, 'decimal')],
                      ['Rango intercuartílico (RIC)', formatIndicatorValue(statistics.iqr, 'decimal')],
                    ].map(([label, val]) => (
                      <div key={label} className="flex items-center justify-between py-1.5 gap-2">
                        <dt className="text-slate-600 truncate">{label}</dt>
                        <dd className="font-mono font-medium text-slate-900 tabular-nums shrink-0">
                          {val}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    {isSurveySource
                      ? `Integridad estadística y metadatos ${activeDataSource.acronym}`
                      : isMarginacionSource
                        ? `Integridad y metadatos ${activeDataSource.acronym} (${activeMarginacionYear})`
                        : isPobrezaSource
                          ? `Integridad y metadatos ${activePobrezaYear >= 2022 ? 'INEGI' : 'CONEVAL'} (${activePobrezaYear})`
                          : isIdhSource
                            ? `Integridad y metadatos PNUD México (IDH ${activeIdhYear})`
                            : isInfraSource
                              ? 'Integridad y metadatos · DENUE / CLUES / SEP / CE 2024'
                              : isVitalesSource
                                ? `Integridad y metadatos · INEGI Estadísticas Vitales (${vitalesYear})`
                                : isDistribucionSource
                                  ? 'Integridad y metadatos · Distribución espacial (WorldPop / GHS-POP)'
                                  : activeDataSource.id === 'inegi_iter_2020'
                                    ? 'Integridad censal y metadatos ITER 2020'
                                    : `Integridad estadística y metadatos · ${activeDataSource.acronym}`}
                  </h4>
                  <dl className="mt-2 divide-y divide-slate-200/70 text-[11px]">
                    <div className="flex items-center justify-between py-1.5 gap-2">
                      <dt className="text-slate-600">Valores cero reales (0)</dt>
                      <dd className="font-mono font-medium text-slate-900 tabular-nums">
                        {statistics.zeroCount.toLocaleString('es-MX')}
                      </dd>
                    </div>
                    {isSurveySource ? (
                      <div className="flex items-center justify-between py-1.5 gap-2">
                        <dt className="text-slate-600">Muestra insuficiente (MI)</dt>
                        <dd className="font-mono font-medium text-amber-800 tabular-nums">
                          {(statistics.insufficientSampleCount ?? 0).toLocaleString('es-MX')}
                        </dd>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between py-1.5 gap-2">
                        <dt className="text-slate-600">Confidenciales INEGI (*)</dt>
                        <dd className="font-mono font-medium text-amber-800 tabular-nums">
                          {statistics.confidentialCount.toLocaleString('es-MX')}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between py-1.5 gap-2">
                      <dt className="text-slate-600">No disponibles (N/D / NA)</dt>
                      <dd className="font-mono font-medium text-slate-500 tabular-nums">
                        {statistics.unavailableCount.toLocaleString('es-MX')}
                      </dd>
                    </div>
                    <div className="py-1.5">
                      <dt className="text-slate-500">Universo de referencia</dt>
                      <dd className="mt-0.5 text-slate-800 leading-snug">
                        {activeIndicator.referenceUniverse}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-1.5 gap-2">
                      <dt className="text-slate-600">Denominador (%)</dt>
                      <dd className="font-mono font-medium text-petrol-900">
                        {activeIndicator.denominatorCode ?? 'No aplica'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setRightPanelTab('graficas')}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-petrol-700 cursor-pointer"
                  >
                    Ver gráficas demográficas y sociales
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModal('estadistica-ampliada')}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Abrir tablero estadístico ampliado
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {/* TAB 2: GRÁFICAS */}
        {rightPanelTab === 'graficas' && (
          <>
            <ThematicModuleCharts state={state} />

            {!hasData || !statistics ? (
              renderEmptyNotice(
                'Distribución territorial en espera de datos',
                'Seleccione una entidad o municipio para desplegar las gráficas de distribución coroplética del ámbito activo.',
              )
            ) : (
              <>
                {/* Chart 1: Choropleth class histogram */}
                <section className="rounded-md border border-slate-200 bg-white p-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      {activeIndicator.isOfficialGrade
                        ? isIdhOfficialCat
                          ? 'Frecuencia por categoría oficial PNUD (4 niveles)'
                          : 'Frecuencia por grado oficial (5 categorías)'
                        : `Frecuencia por clase (${methodSpec?.label})`}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                      {classBreaks.length}{' '}
                      {activeIndicator.isOfficialGrade
                        ? isIdhOfficialCat
                          ? 'categorías'
                          : 'grados'
                        : 'clases'}
                    </span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {classBreaks.map((brk) => {
                      const pct = (brk.count / maxBreakCount) * 100;
                      return (
                        <div key={brk.index} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-slate-700 tabular-nums truncate">
                              {brk.label}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums shrink-0">
                              {brk.count} u.
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-xs bg-slate-100">
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.max(brk.count > 0 ? 3 : 0, pct)}%`,
                                backgroundColor: brk.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Chart 2: Quartile Boxplot SVG (only for continuous numeric indicators) */}
                {!activeIndicator.isOfficialGrade && (
                <section className="rounded-md border border-slate-200 bg-white p-3.5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Dispersión territorial (diagrama de caja)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Mínimo, P25, Mediana (P50), Media, P75 y Máximo
                  </p>
                  {(() => {
                    const span = Math.max(1e-9, statistics.max - statistics.min);
                    const toX = (v: number) => 12 + ((v - statistics.min) / span) * 236;
                    const xMin = toX(statistics.min);
                    const xP25 = toX(statistics.p25);
                    const xMed = toX(statistics.median);
                    const xMean = toX(statistics.mean);
                    const xP75 = toX(statistics.p75);
                    const xMax = toX(statistics.max);

                    return (
                      <div className="mt-3">
                        <svg
                          viewBox="0 0 260 66"
                          className="w-full h-16"
                          role="img"
                          aria-label={`Diagrama de caja de ${activeIndicator.label}`}
                        >
                          {/* Whisker baseline */}
                          <line
                            x1={xMin}
                            y1={30}
                            x2={xMax}
                            y2={30}
                            stroke="#64748b"
                            strokeWidth={1.5}
                          />
                          <line x1={xMin} y1={22} x2={xMin} y2={38} stroke="#475569" strokeWidth={1.5} />
                          <line x1={xMax} y1={22} x2={xMax} y2={38} stroke="#475569" strokeWidth={1.5} />
                          {/* IQR Box */}
                          <rect
                            x={xP25}
                            y={18}
                            width={Math.max(4, xP75 - xP25)}
                            height={24}
                            rx={2}
                            fill="#e5f1f5"
                            stroke="#0e4d64"
                            strokeWidth={1.5}
                          />
                          {/* Median line */}
                          <line x1={xMed} y1={18} x2={xMed} y2={42} stroke="#0e4d64" strokeWidth={2.5} />
                          {/* Mean diamond */}
                          <circle cx={xMean} cy={30} r={3.5} fill="#1b7a56" />
                          <text x={12} y={58} fontSize={9} fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                            {formatIndicatorValue(statistics.min, effectiveFormat)}
                          </text>
                          <text
                            x={248}
                            y={58}
                            fontSize={9}
                            fill="#64748b"
                            textAnchor="end"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {formatIndicatorValue(statistics.max, effectiveFormat)}
                          </text>
                        </svg>
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Línea azul: Mediana</span>
                          <span>Punto verde: Media</span>
                        </div>
                      </div>
                    );
                  })()}
                </section>
                )}

                {/* Chart 3: Top territorial units */}
                <section className="rounded-md border border-slate-200 bg-white p-3.5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Principales unidades ({rankingOrder === 'desc' ? 'mayores' : 'menores'})
                  </h3>
                  <div className="mt-3 space-y-2.5">
                    {topChartEntries.map((item) => {
                      const pct = ((item.value ?? 0) / maxTopValue) * 100;
                      return (
                        <button
                          key={item.cvegeo}
                          type="button"
                          onClick={() => selectTerritoryByCvegeo(item.cvegeo)}
                          className="block w-full text-left group cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium text-slate-800 group-hover:text-petrol-800">
                              {item.name}
                            </span>
                            <span className="font-mono text-slate-700 tabular-nums shrink-0">
                              {formatIndicatorValue(item.value, effectiveFormat)}
                            </span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-xs bg-slate-100">
                            <div
                              className="h-full bg-sci-green-700 group-hover:bg-petrol-800 transition-colors"
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            )}
          </>
        )}

        {/* TAB 3: TABLAS */}
        {rightPanelTab === 'tablas' && (
          <>
            {!hasData ? (
              renderEmptyNotice(
                'Tabla territorial sin registros',
                'Cargue un tabulado oficial INEGI para explorar, ordenar y buscar unidades territoriales por clave CVEGEO o nombre.',
              )
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Buscar unidad o CVEGEO..."
                      className="w-full min-h-9 rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRankingOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
                    }
                    title="Cambiar orden ascendente/descendente"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5" />
                    <span>{rankingOrder === 'desc' ? 'Desc' : 'Asc'}</span>
                  </button>
                </div>

                <div className="rounded-md border border-slate-200 overflow-hidden">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="w-16 px-2.5 py-2 font-semibold">Clave</th>
                        <th className="px-2 py-2 font-semibold">Unidad</th>
                        <th className="w-24 px-2.5 py-2 font-semibold text-right">
                          {activeIndicator.code}
                        </th>
                        <th className="w-9 px-1.5 py-2 font-semibold text-center" title="Agregar a comparación">
                          Cmp
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTableRows.slice(0, 120).map((row) => {
                        const isCompared = comparisonCvegeos.includes(row.cvegeo);
                        return (
                          <tr
                            key={row.cvegeo}
                            className="hover:bg-petrol-50/50 transition-colors"
                          >
                            <td className="px-2.5 py-2 font-mono text-[11px] text-slate-600 tabular-nums truncate">
                              {row.cvegeo}
                            </td>
                            <td className="px-2 py-2">
                              <button
                                type="button"
                                onClick={() => selectTerritoryByCvegeo(row.cvegeo)}
                                className="block w-full truncate text-left font-medium text-slate-900 hover:text-petrol-800 cursor-pointer"
                                title={row.name}
                              >
                                {row.name}
                              </button>
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right font-mono text-[11px] font-medium tabular-nums truncate ${
                                row.cellStatus === 'confidential' ||
                                row.cellStatus === 'insufficient_sample'
                                  ? 'text-amber-700'
                                  : row.cellStatus === 'unavailable'
                                    ? 'text-slate-400'
                                    : 'text-slate-900'
                              }`}
                              title={
                                row.cellStatus === 'confidential'
                                  ? 'Reservado por confidencialidad estadística INEGI (*)'
                                  : row.cellStatus === 'insufficient_sample'
                                    ? 'Suprimido por muestra insuficiente INEGI EIC 2025 (MI)'
                                    : row.cellStatus === 'unavailable'
                                      ? 'Dato no disponible (N/D / NA)'
                                      : row.precision?.cvPercent !== null &&
                                          row.precision?.cvPercent !== undefined
                                        ? `CV: ${row.precision.cvPercent.toFixed(2)}% (${row.precision.tierLabel})`
                                        : row.cellStatus === 'zero'
                                          ? 'Cero real (0)'
                                          : undefined
                              }
                            >
                              {formatIndicatorValue(
                                row.value,
                                effectiveFormat,
                                row.cellStatus,
                              )}
                            </td>
                            <td className="px-1.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => toggleComparisonCvegeo(row.cvegeo)}
                                aria-pressed={isCompared}
                                title={isCompared ? 'Quitar de comparación' : 'Comparar unidad'}
                                className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-bold cursor-pointer ${
                                  isCompared
                                    ? 'bg-sci-green-700 text-white'
                                    : 'border border-slate-300 bg-white text-slate-600 hover:border-petrol-800 hover:text-petrol-800'
                                }`}
                              >
                                {isCompared ? '✓' : '+'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="tabular-nums">
                    Mostrando {Math.min(120, filteredTableRows.length)} de{' '}
                    {filteredTableRows.length.toLocaleString('es-MX')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveModal('estadistica-ampliada')}
                    className="font-semibold text-petrol-800 hover:underline cursor-pointer"
                  >
                    Vista ampliada
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 4: COMPARACIONES TERRITORIALES */}
        {rightPanelTab === 'comparar' && (
          <>
            {!activeTabularDataset || scopeRecords.length === 0 ? (
              renderEmptyNotice(
                'Comparador territorial sin datos cargados',
                'Cargue un archivo tabular INEGI para contrastar de 2 a 4 entidades, municipios o localidades lado a lado en múltiples indicadores censales.',
              )
            ) : (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="compare-unit-select"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Agregar unidad territorial (máx. 4)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <select
                      id="compare-unit-select"
                      value={compareCandidate}
                      onChange={(e) => setCompareCandidate(e.target.value)}
                      className="min-w-0 flex-1 min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                    >
                      <option value="">Seleccione una unidad...</option>
                      {scopeRecords.slice(0, 500).map((rec) => (
                        <option key={rec.cvegeo} value={rec.cvegeo}>
                          {rec.cvegeo} — {rec.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!compareCandidate}
                      onClick={() => {
                        if (compareCandidate) {
                          toggleComparisonCvegeo(compareCandidate);
                          setCompareCandidate('');
                        }
                      }}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-petrol-700 disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Añadir
                    </button>
                  </div>
                </div>

                {comparisonRecords.length === 0 ? (
                  <p className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
                    Seleccione dos o más unidades territoriales arriba (o mediante el botón{' '}
                    <span className="font-mono font-semibold">+</span> en la pestaña Tablas) para
                    visualizar su contraste estadístico.
                  </p>
                ) : (
                  <>
                    {/* Selected list */}
                    <div className="space-y-1.5">
                      {comparisonRecords.map((rec, idx) => (
                        <div
                          key={rec.cvegeo}
                          className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-[11px] text-petrol-800 mr-1.5">
                              {idx + 1}. {rec.cvegeo}
                            </span>
                            <span className="font-semibold text-slate-900 truncate">
                              {rec.name}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleComparisonCvegeo(rec.cvegeo)}
                            aria-label={`Quitar ${rec.name} de la comparación`}
                            className="text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Active indicator bar comparison */}
                    <div className="rounded-md border border-slate-200 bg-white p-3.5">
                      <h4 className="text-xs font-semibold text-slate-900">
                        Contraste en {activeIndicator.shortLabel} ({activeIndicator.code}
                        {effectiveValueMode === 'percentage' ? ' · %' : ''})
                      </h4>
                      {(() => {
                        const resolvedEntries = comparisonRecords.map((rec) => ({
                          rec,
                          resolved: resolveIndicatorMetric(
                            rec,
                            activeIndicator,
                            effectiveValueMode,
                            metricContext,
                          ),
                        }));
                        const maxVal = Math.max(
                          1,
                          ...resolvedEntries.map((e) => Math.abs(e.resolved.value ?? 0)),
                        );
                        return (
                          <div className="mt-3 space-y-2.5">
                            {resolvedEntries.map(({ rec, resolved }, idx) => {
                              const val = resolved.value;
                              const cellStatus = resolved.status;
                              const pct = val !== null ? (Math.abs(val) / maxVal) * 100 : 0;
                              const barColor = idx % 2 === 0 ? '#0e4d64' : '#1b7a56';
                              return (
                                <div key={rec.cvegeo} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="truncate font-medium text-slate-800">
                                      {rec.name}
                                    </span>
                                    <span
                                      className={`font-mono tabular-nums shrink-0 ${
                                        cellStatus === 'confidential'
                                          ? 'text-amber-700 font-semibold'
                                          : cellStatus === 'unavailable'
                                            ? 'text-slate-400'
                                            : 'text-slate-900'
                                      }`}
                                    >
                                      {formatIndicatorValue(
                                        val,
                                        effectiveFormat,
                                        cellStatus,
                                        true,
                                      )}
                                    </span>
                                  </div>
                                  <div className="h-2.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                                    <div
                                      className="h-full"
                                      style={{
                                        width: `${val !== null ? Math.max(3, pct) : 0}%`,
                                        backgroundColor: barColor,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Multi-variable comparison matrix */}
                    {comparisonIndicatorList.length > 0 && (
                      <div className="rounded-md border border-slate-200 overflow-hidden">
                        <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">
                          Matriz comparativa de variables cargadas
                        </div>
                        <div className="divide-y divide-slate-100 text-[11px]">
                          {comparisonIndicatorList.map((ind) => (
                            <div key={ind.code} className="p-2.5">
                              <div className="font-mono font-semibold text-petrol-900">
                                {ind.code}{' '}
                                <span className="font-sans font-normal text-slate-600">
                                  — {ind.shortLabel}
                                </span>
                              </div>
                              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                                {comparisonRecords.map((rec) => {
                                  const res = resolveIndicatorMetric(
                                    rec,
                                    ind,
                                    'absolute',
                                    metricContext,
                                  );
                                  const cellStatus = res.status;
                                  return (
                                    <div
                                      key={rec.cvegeo}
                                      className="flex items-center justify-between gap-1 rounded bg-slate-50 px-2 py-1"
                                    >
                                      <span className="truncate text-slate-600">{rec.name}</span>
                                      <span
                                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                                          cellStatus === 'confidential'
                                            ? 'text-amber-700'
                                            : cellStatus === 'unavailable'
                                              ? 'text-slate-400'
                                              : 'text-slate-900'
                                        }`}
                                      >
                                        {formatIndicatorValue(
                                          res.value,
                                          ind.format,
                                          cellStatus,
                                        )}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* TAB 5: EXPORTACIÓN */}
        {rightPanelTab === 'exportar' && (
          <div className="space-y-3.5">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Exportación de datos</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Descarga directa en el navegador respetando el ámbito territorial y los filtros
                activos.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-md border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-sci-green-700 shrink-0" />
                  <span>Tabla filtrada en CSV (UTF-8)</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  Compatible con hojas de cálculo (Excel/LibreOffice) con clave CVEGEO, unidad,
                  valor y participación porcentual.
                </p>
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={() => handleQuickReportExport('csv')}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-petrol-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar CSV
                </button>
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <FileCode2 className="h-4 w-4 text-petrol-800 shrink-0" />
                  <span>Paquete analítico en JSON</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  Incluye metadatos de consulta, estadísticos descriptivos y registros filtrados
                  para integración técnica.
                </p>
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={() => handleQuickReportExport('json')}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar JSON
                </button>
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <ImageDown className="h-4 w-4 text-petrol-800 shrink-0" />
                  <span>Imagen del mapa actual en PNG</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  Captura la extensión activa con el mapa base{' '}
                  <span className="font-semibold text-slate-800">{activeBasemap.label}</span>, las
                  capas temáticas y las atribuciones correspondientes.
                </p>
                <button
                  type="button"
                  onClick={handleExportMapPng}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md bg-sci-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sci-green-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar mapa PNG
                </button>
              </div>

              {lastExportCorsNotice && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950 space-y-2">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span className="leading-snug">{lastExportCorsNotice}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'hypsometric', label: 'Mapa hipsométrico' },
                      { id: 'hillshade', label: 'Relieve sombreado' },
                      { id: 'openfreemap-positron', label: 'OpenFreeMap Positron' },
                      { id: 'none', label: 'Sin mapa base' },
                    ].map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => setBasemapId(alt.id)}
                        className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                      >
                        Usar {alt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-md border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <FileJson className="h-4 w-4 text-petrol-800 shrink-0" />
                  <span>Cartografía unida en GeoJSON</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  Exporta la capa vectorial cargada enriquecida con la columna del indicador{' '}
                  <span className="font-mono text-slate-800">{activeIndicator.code}</span>.
                </p>
                <button
                  type="button"
                  disabled={!activeCartographyLayer}
                  onClick={handleExportJoinedGeoJson}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar GeoJSON
                </button>
              </div>
            </div>

            {!hasData && (
              <p className="text-[11px] text-slate-500">
                Para habilitar las descargas de datos censales, cargue primero un archivo en{' '}
                <button
                  type="button"
                  onClick={() => setActiveModal('datos')}
                  className="font-semibold text-petrol-800 underline underline-offset-2 cursor-pointer"
                >
                  Gestión de datos
                </button>
                .
              </p>
            )}
          </div>
        )}

        {/* TAB 6: GENERACIÓN DE REPORTES (PDF + HTML/CSV/JSON) */}
        {rightPanelTab === 'reportes' && (
          <PdfReportStudio state={state} variant="sidebar" />
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible + resizable right sidebar */}
      {!rightPanelCollapsed && (
        <aside
          aria-label="Panel lateral derecho de análisis"
          style={{ width: `${rightPanelWidth}px` }}
          className="relative hidden lg:flex h-full shrink-0 flex-col border-l border-slate-200 bg-white"
        >
          {/* Left-edge resize handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar panel derecho"
            onPointerDown={handleResizeStart}
            className={`absolute top-0 left-0 z-20 h-full w-1.5 -translate-x-1/2 cursor-col-resize transition-colors ${
              isResizing ? 'bg-sci-green-700' : 'bg-transparent hover:bg-sci-green-700/40'
            }`}
          />
          {panelBody}
        </aside>
      )}

      {/* Mobile / tablet slide-over drawer rendered via Portal above Leaflet */}
      {rightDrawerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[20000] flex justify-end lg:hidden"
            role="presentation"
          >
            <div
              className="fixed inset-0 z-[20000] bg-slate-900/50 backdrop-blur-[1px]"
              aria-hidden="true"
              onClick={() => setRightDrawerOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Panel lateral de análisis"
              onClick={(event) => event.stopPropagation()}
              className="relative z-[20001] flex h-full w-88 max-w-[92vw] flex-col border-l border-slate-200 bg-white shadow-2xl"
            >
              {panelBody}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
