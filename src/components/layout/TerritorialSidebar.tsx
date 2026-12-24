import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CARTOGRAPHIC_LAYER_ORDER,
  CARTOGRAPHIC_LAYER_SPECS,
  FEDERAL_ENTITIES,
  TERRITORIAL_LEVELS,
  TERRITORIAL_LEVEL_ORDER,
} from '../../config';
import { CHOROPLETH_COLOR_RAMPS } from '../../services/cartography';
import {
  MIGRACION_IIM_YEARS,
  OFFICIAL_GRADE_CATEGORIES,
  PROJECTIONS_MAX_YEAR,
  PROJECTIONS_MIN_YEAR,
  PROJECTIONS_RECONSTRUCTED_CUTOFF,
  getProjectionPhase,
  isMigrationDivergentIndicator,
  isMigrationDp2InvertedIndicator,
  isProjectionGrowthIndicator,
  type HistoricalChangeMetric,
  type HistoricalEditionYear,
  VITALES_AGE_LABELS,
  VITALES_GEO_BASIS_LABELS,
  VITALES_SEX_LABELS,
  VITALES_TIME_BASIS_LABELS,
  VITALES_YEARS,
  type VitalesAgeFilter,
  type VitalesGeoBasis,
  type VitalesSexFilter,
  type VitalesTimeBasis,
  type VitalesYear,
  INFRA_BUFFER_RADIUS_OPTIONS_KM,
  INFRA_CATEGORIES,
} from '../../services/data';
import { CLASSIFICATION_METHODS, isDensityChangeIndicator } from '../../services/statistics';
import { BasemapSelectorCards } from '../map/BasemapSelectorCards';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type {
  CensusDomain,
  ClassificationMethod,
  ExternalInstitutionalSourceId,
  InstitutionalSourceId,
  QueryOperator,
} from '../../types';

interface TerritorialSidebarProps {
  state: GeoSocialState;
}

type LeftSectionKey =
  | 'fuente'
  | 'territorio'
  | 'temas'
  | 'indicadores'
  | 'filtros'
  | 'consultas'
  | 'cartografia';

const QUERY_OPERATORS: Array<{ value: QueryOperator; label: string }> = [
  { value: '>=', label: '≥ Mayor o igual' },
  { value: '>', label: '> Mayor que' },
  { value: '<=', label: '≤ Menor o igual' },
  { value: '<', label: '< Menor que' },
  { value: '=', label: '= Igual a' },
];

const MIN_LEFT_WIDTH = 264;
const MAX_LEFT_WIDTH = 460;

export function TerritorialSidebar({ state }: TerritorialSidebarProps) {
  const {
    sidebarOpen,
    setSidebarOpen,
    activeModal,
    setActiveModal,
    leftPanelCollapsed,
    setLeftPanelCollapsed,
    leftPanelWidth,
    setLeftPanelWidth,
    activeSourceId,
    setActiveSourceId,
    activeDataSource,
    dataSourcesCatalog,
    allowedTerritorialLevels,
    activeSourceDomains,
    sourceLoadState,
    isMarginacionSource,
    activeMarginacionYear,
    setMarginacionYear,
    availableMarginacionYears,
    activeMarginacionEdition,
    isPobrezaSource,
    activePobrezaYear,
    setPobrezaYear,
    availablePobrezaYears,
    activePobrezaEdition,
    isIdhSource,
    activeIdhYear,
    setIdhYear,
    availableIdhYears,
    isHistoricalSource,
    historicalManifest,
    historicalYearFrom,
    setHistoricalYearFrom,
    historicalYearTo,
    setHistoricalYearTo,
    historicalChangeMetric,
    setHistoricalChangeMetric,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionsManifest,
    projectionYear,
    setProjectionYear,
    projectionGrowthFromYear,
    setProjectionGrowthFromYear,
    projectionGrowthToYear,
    setProjectionGrowthToYear,
    isMigracionSource,
    migracionYear,
    setMigracionYear,
    migracionManifest,
    isDiversidadSource,
    diversidadManifest,
    isVitalesSource,
    vitalesYear,
    setVitalesYear,
    vitalesGeoBasis,
    setVitalesGeoBasis,
    vitalesTimeBasis,
    setVitalesTimeBasis,
    vitalesSex,
    setVitalesSex,
    vitalesAgeGroup,
    setVitalesAgeGroup,
    vitalesManifest,
    isInfraSource,
    infraManifest,
    infraShowPointsOnMap,
    setInfraShowPointsOnMap,
    infraCategoriesEnabled,
    toggleInfraCategory,
    infraMeasureMode,
    setInfraMeasureMode,
    infraBufferRadiusKm,
    setInfraBufferRadiusKm,
    isDistribucionSource,
    activeDistribucionLayer,
    distribucionShowRasterOnMap,
    setDistribucionShowRasterOnMap,
    distribucionAoiMode,
    setDistribucionAoiMode,
    externalDatasetsByLevel,
    activeSourceTabularDatasets,
    filter,
    setLevel,
    setCveEnt,
    setCveMun,
    setCveLoc,
    activeDomain,
    handleDomainChange,
    indicatorCode,
    setIndicatorCode,
    valueMode,
    setValueMode,
    canUsePercentageMode,
    effectiveValueMode,
    effectiveUnit,
    availableIndicators,
    activeIndicator,
    availableDensityYears,
    densityCompareFromYear,
    setDensityCompareFromYear,
    densityCompareToYear,
    setDensityCompareToYear,
    valueFilters,
    setValueFilters,
    advancedRules,
    addAdvancedRule,
    updateAdvancedRule,
    removeAdvancedRule,
    queryCombinator,
    setQueryCombinator,
    activeFilterCount,
    resetAllFilters,
    classificationMethod,
    setClassificationMethod,
    classCount,
    setClassCount,
    colorRampId,
    setColorRampId,
    layerOpacity,
    setLayerOpacity,
    layerSettings,
    toggleLayerVisibility,
    setLayerOpacityFor,
    progressiveLoadingEnabled,
    setProgressiveLoadingEnabled,
    basemapId,
    setBasemapId,
    basemapOpacity,
    setBasemapOpacity,
    hypsometricHillshadeEnabled,
    setHypsometricHillshadeEnabled,
    hillshadeConfig,
    updateHillshadeConfig,
    resetHillshadeConfig,
    availableMunicipalities,
    availableLocalities,
    mapLayers,
    cartographyLayers,
    scopeRecords,
    filteredRecords,
    searchTerritories,
    selectTerritoryByCvegeo,
    selectedTerritoryMeta,
    linkageReport,
    temporalDiagnostics,
    cartographicEditionMode,
    setCartographicEditionMode,
    progressiveLoadingLabel,
    isInitialBootLoading,
  } = state;

  useEffect(() => {
    if (!sidebarOpen || activeModal !== null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [sidebarOpen, activeModal, setSidebarOpen]);

  const [openSections, setOpenSections] = useState<Record<LeftSectionKey, boolean>>({
    fuente: true,
    territorio: true,
    temas: true,
    indicadores: true,
    filtros: false,
    consultas: false,
    cartografia: true,
  });

  const [territorySearch, setTerritorySearch] = useState('');
  const [indicatorSearch, setIndicatorSearch] = useState('');
  const [isResizing, setIsResizing] = useState(false);

  const territorySearchResults = useMemo(
    () => searchTerritories(territorySearch, 10),
    [searchTerritories, territorySearch],
  );

  const activeLevelLinkage = linkageReport.levels[filter.level];

  const toggleSection = (key: LeftSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = leftPanelWidth;
      setIsResizing(true);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const handleMove = (moveEvent: PointerEvent) => {
        const delta = moveEvent.clientX - startX;
        const nextWidth = Math.max(
          MIN_LEFT_WIDTH,
          Math.min(MAX_LEFT_WIDTH, startWidth + delta),
        );
        setLeftPanelWidth(nextWidth);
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
    [leftPanelWidth, setLeftPanelWidth],
  );

  const currentLevelSpec = TERRITORIAL_LEVELS[filter.level];
  const hasTabularForLevel = Boolean(activeSourceTabularDatasets[filter.level]);
  const hasGeoForLevel = Boolean(cartographyLayers[filter.level]);
  const unavailableLevels = useMemo(
    () => TERRITORIAL_LEVEL_ORDER.filter((lvl) => !allowedTerritorialLevels.includes(lvl)),
    [allowedTerritorialLevels],
  );

  const filteredDomainIndicators = useMemo(() => {
    const query = indicatorSearch.trim().toLowerCase();
    return availableIndicators.filter((ind) => {
      if (query) {
        return (
          ind.code.toLowerCase().includes(query) ||
          ind.label.toLowerCase().includes(query) ||
          ind.description.toLowerCase().includes(query) ||
          (ind.subgroup?.toLowerCase().includes(query) ?? false)
        );
      }
      return ind.domain === activeDomain;
    });
  }, [availableIndicators, activeDomain, indicatorSearch]);

  const groupedDomainIndicators = useMemo(() => {
    const groups = new Map<string, typeof filteredDomainIndicators>();
    for (const ind of filteredDomainIndicators) {
      const groupName = ind.subgroup ?? 'Indicadores generales';
      const existing = groups.get(groupName);
      if (existing) existing.push(ind);
      else groups.set(groupName, [ind]);
    }
    return Array.from(groups.entries());
  }, [filteredDomainIndicators]);

  const activeRamp =
    CHOROPLETH_COLOR_RAMPS.find((r) => r.id === colorRampId) ?? CHOROPLETH_COLOR_RAMPS[0];

  const renderSectionHeader = (
    key: LeftSectionKey,
    title: string,
    summary?: string,
  ) => {
    const isOpen = openSections[key];
    return (
      <button
        type="button"
        onClick={() => toggleSection(key)}
        aria-expanded={isOpen}
        className="flex w-full min-w-0 items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 leading-snug">
            {title}
          </div>
          {summary && (
            <div className="mt-0.5 truncate text-[11px] text-slate-500">
              {summary}
            </div>
          )}
        </div>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        )}
      </button>
    );
  };

  const panelBody = (
    <div className="flex h-full min-h-0 flex-col bg-white overflow-x-hidden">
      {/* Panel header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-bold text-petrol-900 truncate">
            Exploración y configuración
          </h2>
          <p className="text-[11px] text-slate-500 truncate">
            {currentLevelSpec.label} · {activeIndicator.code}
          </p>
        </div>

        {/* Desktop collapse button */}
        <button
          type="button"
          onClick={() => setLeftPanelCollapsed(true)}
          title="Plegar panel izquierdo"
          aria-label="Plegar panel izquierdo"
          className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Cerrar panel izquierdo"
          className="inline-flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Independently scrollable content */}
      <div className="panel-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden divide-y divide-slate-200">
        {/* 0. Fuente de información sociodemográfica */}
        <section>
          {renderSectionHeader(
            'fuente',
            'Fuente de información',
            isMarginacionSource
              ? `${activeDataSource.acronym} · ${activeMarginacionYear}`
              : `${activeDataSource.acronym} · ${activeDataSource.referenceYearLabel}`,
          )}
          {openSections.fuente && (
            <div className="space-y-2.5 px-4 pb-4">
              <div>
                <label
                  htmlFor="select-data-source"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <Database className="h-3.5 w-3.5 text-petrol-800 shrink-0" aria-hidden="true" />
                  <span>Fuente de información</span>
                </label>
                <select
                  id="select-data-source"
                  value={activeSourceId}
                  onChange={(e) => {
                    setIndicatorSearch('');
                    setActiveSourceId(e.target.value as InstitutionalSourceId);
                  }}
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                >
                  {dataSourcesCatalog.map((src) => {
                    const isDefault = src.id === 'inegi_iter_2020';
                    const isAvailable = src.availabilityStatus === 'available';
                    const loadedCount = isDefault
                      ? 1
                      : Object.keys(
                          externalDatasetsByLevel[src.id as ExternalInstitutionalSourceId] ?? {},
                        ).length;
                    const suffix = isDefault
                      ? ' (Predeterminada · Censo)'
                      : isAvailable
                        ? src.statisticalNature === 'encuesta_probabilistica'
                          ? ' [Disponible · Encuesta]'
                          : ' [Disponible]'
                        : loadedCount > 0
                          ? ' [Cargada]'
                          : ' [Pendiente de integración]';
                    return (
                      <option key={src.id} value={src.id}>
                        {src.acronym} ({src.referenceYearLabel}){suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Selector de institución y año para Marginación y rezago social (CONAPO / CONEVAL) */}
              {isMarginacionSource && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/50 p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Marginación y rezago social
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-petrol-800">
                      Edición {activeMarginacionYear}
                    </span>
                  </div>

                  {/* Conmutador institucional CONAPO / CONEVAL */}
                  <div
                    role="group"
                    aria-label="Institución de marginación o rezago social"
                    className="grid grid-cols-2 gap-1 rounded-md bg-white/90 p-0.5 border border-slate-200"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('conapo');
                      }}
                      aria-pressed={activeSourceId === 'conapo'}
                      className={`min-h-7 rounded px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        activeSourceId === 'conapo'
                          ? 'bg-petrol-800 text-white shadow-2xs'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      CONAPO · IM
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('coneval');
                      }}
                      aria-pressed={activeSourceId === 'coneval'}
                      className={`min-h-7 rounded px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        activeSourceId === 'coneval'
                          ? 'bg-petrol-800 text-white shadow-2xs'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      CONEVAL · IRS
                    </button>
                  </div>

                  {/* Selector de año oficial */}
                  <div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-slate-700">Año de edición oficial</span>
                      <span className="text-slate-500">
                        {allowedTerritorialLevels
                          .map((lvl) => TERRITORIAL_LEVELS[lvl].label)
                          .join(' · ')}
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="Año de edición de marginación o rezago social"
                      className="mt-1 grid grid-cols-4 gap-1 sm:grid-cols-5"
                    >
                      {availableMarginacionYears.map((yr) => {
                        const selected = yr === activeMarginacionYear;
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setMarginacionYear(yr)}
                            aria-pressed={selected}
                            className={`min-h-7 rounded border px-1.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                              selected
                                ? 'border-petrol-800 bg-petrol-800 text-white shadow-2xs'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-petrol-700 hover:text-petrol-900'
                            }`}
                          >
                            {yr}
                          </button>
                        );
                      })}
                    </div>
                    {activeMarginacionEdition?.meta && (
                      <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
                        Base: {activeMarginacionEdition.meta.statisticalBase} · Estratificación:{' '}
                        {activeMarginacionEdition.meta.stratificationMethod}.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveModal('mapa-comparativo-marginacion')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-md border border-petrol-800/35 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-petrol-900 hover:bg-petrol-100/60 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0 text-petrol-800" aria-hidden="true" />
                    <span>Abrir mapa comparativo (CONAPO / CONEVAL)</span>
                  </button>
                </div>
              )}

              {/* Selector de año e institución para Pobreza y carencias sociales (CONEVAL 2010–2020 · INEGI 2022–2024) */}
              {isPobrezaSource && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/50 p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Pobreza y carencias sociales
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-petrol-800">
                      {activePobrezaYear >= 2022 ? 'INEGI' : 'CONEVAL'} · {activePobrezaYear}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-slate-700">Medición oficial por año</span>
                      <span className="text-slate-500">
                        {allowedTerritorialLevels
                          .map((lvl) => TERRITORIAL_LEVELS[lvl].label)
                          .join(' · ')}
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="Año de medición oficial de pobreza"
                      className="mt-1 grid grid-cols-5 gap-1"
                    >
                      {availablePobrezaYears.map((yr) => {
                        const selected = yr === activePobrezaYear;
                        const isInegi = yr >= 2022;
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setPobrezaYear(yr)}
                            aria-pressed={selected}
                            title={
                              isInegi
                                ? `INEGI ${yr} (ENIGH · Nacional y Entidad únicamente)`
                                : `CONEVAL ${yr} (Entidad y Municipio)`
                            }
                            className={`flex flex-col items-center justify-center rounded border px-1 py-1 transition-colors cursor-pointer ${
                              selected
                                ? 'border-petrol-800 bg-petrol-800 text-white shadow-2xs'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-petrol-700 hover:text-petrol-900'
                            }`}
                          >
                            <span className="font-mono text-[11px] font-semibold tabular-nums leading-tight">
                              {yr}
                            </span>
                            <span
                              className={`text-[8.5px] font-medium leading-tight ${
                                selected ? 'text-petrol-100' : 'text-slate-500'
                              }`}
                            >
                              {isInegi ? 'INEGI' : 'CONEVAL'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
                      {activePobrezaEdition?.meta.availabilityNote ??
                        (activePobrezaYear >= 2022
                          ? `Medición oficial INEGI ${activePobrezaYear} (ENIGH) publicada únicamente a nivel nacional y estatal.`
                          : `Medición oficial CONEVAL ${activePobrezaYear} disponible por entidad federativa y municipio.`)}
                    </p>
                  </div>

                  <div className="rounded border border-slate-200/90 bg-white/90 px-2 py-1.5 text-[10px] leading-snug text-slate-600">
                    <strong className="text-slate-800">Agregación rigurosa:</strong> los porcentajes
                    regionales se calculan como{' '}
                    <span className="font-mono text-petrol-900">Σ personas / Σ pob. ref. × 100</span>
                    ; nunca se suman porcentajes municipales.
                  </div>
                </div>
              )}

              {/* Selector de año para Desarrollo humano y desigualdad (PNUD 2010–2020) */}
              {isIdhSource && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/50 p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Desarrollo humano y desigualdad
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-petrol-800">
                      PNUD · {activeIdhYear}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-slate-700">Corte metodológico homologado</span>
                      <span className="text-slate-500">Entidad · Municipio</span>
                    </div>
                    <div
                      role="group"
                      aria-label="Año de corte PNUD IDH Municipal"
                      className="mt-1 grid grid-cols-3 gap-1"
                    >
                      {availableIdhYears.map((yr) => {
                        const selected = yr === activeIdhYear;
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setIdhYear(yr)}
                            aria-pressed={selected}
                            title={
                              yr === 2020
                                ? 'PNUD 2020: IDH, Salud, Educación, Ingreso, IDG municipal e ICFM'
                                : `PNUD ${yr}: IDH y subíndices (serie comparable 2010–2020)`
                            }
                            className={`flex flex-col items-center justify-center rounded border px-1.5 py-1 transition-colors cursor-pointer ${
                              selected
                                ? 'border-petrol-800 bg-petrol-800 text-white shadow-2xs'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-petrol-700 hover:text-petrol-900'
                            }`}
                          >
                            <span className="font-mono text-[11px] font-semibold tabular-nums leading-tight">
                              {yr}
                            </span>
                            <span
                              className={`text-[8.5px] font-medium leading-tight ${
                                selected ? 'text-petrol-100' : 'text-slate-500'
                              }`}
                            >
                              {yr === 2020 ? 'IDH + IDG' : 'IDH'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
                      {activeIdhYear === 2020
                        ? 'Incluye IDH, subíndices (salud, educación, ingreso), IDG municipal 2020, brechas por sexo e ICFM.'
                        : `Corte homologado ${activeIdhYear}: IDH, categoría oficial PNUD, subíndices e indicadores complementarios (el IDG municipal solo fue publicado en 2020).`}
                    </p>
                  </div>

                  <div className="rounded border border-slate-200/90 bg-white/90 px-2 py-1.5 text-[10px] leading-snug text-slate-600">
                    <strong className="text-slate-800">Sin suma de índices:</strong> los valores
                    estatales y regionales se obtienen como promedio ponderado por población (
                    <span className="font-mono text-petrol-900">Σ IDH·Pob / Σ Pob</span>) y nunca
                    sumando índices municipales.
                  </div>
                </div>
              )}

              {/* Selectores duales de año para Análisis histórico y temporal (INEGI 1990–2025) */}
              {isHistoricalSource && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/50 p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Comparación temporal INEGI
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-petrol-800 tabular-nums">
                      {historicalYearFrom} → {historicalYearTo}
                      {historicalComparisonBundle
                        ? ` (${historicalComparisonBundle.elapsedYears.toFixed(1)} a.)`
                        : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="hist-year-from"
                        className="block text-[10px] font-medium text-slate-700"
                      >
                        Año inicial (A)
                      </label>
                      <select
                        id="hist-year-from"
                        value={historicalYearFrom}
                        onChange={(e) =>
                          setHistoricalYearFrom(Number(e.target.value) as HistoricalEditionYear)
                        }
                        className="mt-0.5 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                      >
                        {(
                          historicalManifest?.editions ?? [
                            { year: 1990, type: 'censo' },
                            { year: 1995, type: 'conteo' },
                            { year: 2000, type: 'censo' },
                            { year: 2005, type: 'conteo' },
                            { year: 2010, type: 'censo' },
                            { year: 2015, type: 'encuesta' },
                            { year: 2020, type: 'censo' },
                            { year: 2025, type: 'encuesta' },
                          ]
                        )
                          .slice(0, -1)
                          .map((ed) => (
                            <option key={ed.year} value={ed.year}>
                              {ed.year} ({ed.type === 'encuesta' ? 'Enc.' : ed.type === 'conteo' ? 'Cont.' : 'Censo'})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="hist-year-to"
                        className="block text-[10px] font-medium text-slate-700"
                      >
                        Año final (B)
                      </label>
                      <select
                        id="hist-year-to"
                        value={historicalYearTo}
                        onChange={(e) =>
                          setHistoricalYearTo(Number(e.target.value) as HistoricalEditionYear)
                        }
                        className="mt-0.5 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                      >
                        {(
                          historicalManifest?.editions ?? [
                            { year: 1990, type: 'censo' },
                            { year: 1995, type: 'conteo' },
                            { year: 2000, type: 'censo' },
                            { year: 2005, type: 'conteo' },
                            { year: 2010, type: 'censo' },
                            { year: 2015, type: 'encuesta' },
                            { year: 2020, type: 'censo' },
                            { year: 2025, type: 'encuesta' },
                          ]
                        )
                          .slice(1)
                          .map((ed) => (
                            <option key={ed.year} value={ed.year}>
                              {ed.year} ({ed.type === 'encuesta' ? 'Enc.' : ed.type === 'conteo' ? 'Cont.' : 'Censo'})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="hist-change-metric"
                      className="block text-[10px] font-medium text-slate-700"
                    >
                      Métrica cartográfica
                    </label>
                    <select
                      id="hist-change-metric"
                      value={historicalChangeMetric}
                      onChange={(e) =>
                        setHistoricalChangeMetric(e.target.value as HistoricalChangeMetric)
                      }
                      className="mt-0.5 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-petrol-800 focus:outline-none"
                    >
                      {(
                        [
                          { id: 'tmac', label: 'TMAC — Tasa media anual de crecimiento (%)' },
                          { id: 'pct', label: 'Cambio porcentual (%)' },
                          { id: 'abs', label: 'Cambio absoluto (personas / pp)' },
                          { id: 'density_abs', label: 'Cambio en densidad (hab./km²)' },
                          { id: 'density_pct', label: 'Cambio porcentual de densidad (%)' },
                          { id: 'level_to', label: `Valor del año final (${historicalYearTo})` },
                        ] as Array<{ id: HistoricalChangeMetric; label: string }>
                      ).map((m) => {
                        const allowed =
                          !historicalComparisonBundle ||
                          historicalComparisonBundle.indicatorComparability.allowedMetrics.includes(
                            m.id,
                          );
                        return (
                          <option key={m.id} value={m.id} disabled={!allowed}>
                            {m.label}
                            {!allowed ? ' (no aplica)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {historicalComparisonBundle && (
                    <div className="space-y-1.5">
                      {historicalComparisonBundle.indicatorComparability.status ===
                        'no_comparable' && (
                        <div className="rounded border border-rose-300 bg-rose-50 px-2 py-1.5 text-[10px] leading-snug text-rose-900">
                          <strong>Comparación bloqueada:</strong>{' '}
                          {historicalComparisonBundle.indicatorComparability.reason}
                        </div>
                      )}
                      {historicalComparisonBundle.indicatorComparability.status ===
                        'comparable_con_nota' && (
                        <div className="rounded border border-amber-300/90 bg-amber-50/90 px-2 py-1.5 text-[10px] leading-snug text-amber-950">
                          <strong>Nota metodológica:</strong>{' '}
                          {historicalComparisonBundle.indicatorComparability.reason}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 rounded border border-slate-200/90 bg-white px-2 py-1.5 text-[10px] text-slate-700 tabular-nums">
                        <span>
                          <strong className="text-sci-green-800">
                            {historicalComparisonBundle.compatibleCount.toLocaleString('es-MX')}
                          </strong>{' '}
                          compatibles
                        </span>
                        <span className="text-slate-300">|</span>
                        <span>
                          <strong
                            className={
                              historicalComparisonBundle.incompatibleRecords.length > 0
                                ? 'text-amber-800'
                                : 'text-slate-600'
                            }
                          >
                            {historicalComparisonBundle.incompatibleRecords.length.toLocaleString(
                              'es-MX',
                            )}
                          </strong>{' '}
                          excluidos
                        </span>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveModal('mapa-comparativo-historico')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparar dos mapas y tabla histórica</span>
                  </button>
                </div>
              )}

              {/* Controles de Proyecciones demográficas CONAPO (1990–2040) */}
              {isProjectionsSource && (
                <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-900">
                      Deslizador temporal 1990–2040
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        getProjectionPhase(projectionYear) === 'proyectada'
                          ? 'text-amber-800'
                          : 'text-petrol-900'
                      }`}
                    >
                      {projectionYear}
                    </span>
                  </div>

                  {/* Diferenciación explícita Reconstruida vs Proyectada */}
                  <div
                    className={`rounded border px-2 py-1.5 text-[10.5px] leading-snug ${
                      getProjectionPhase(projectionYear) === 'proyectada'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-petrol-800/30 bg-petrol-50/70 text-petrol-950'
                    }`}
                  >
                    <div className="font-semibold">
                      {getProjectionPhase(projectionYear) === 'proyectada'
                        ? `Proyección futura (${projectionYear}) · Escenario prospectivo 2020–2070`
                        : `Población reconstruida (${projectionYear}) · Conciliación 1950–2019`}
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-90">
                      {getProjectionPhase(projectionYear) === 'proyectada'
                        ? 'Estimación prospectiva publicada por CONAPO (2024). No corresponde a un conteo censal observado del INEGI.'
                        : 'Serie reconstruida a mitad de año por CONAPO (1 de julio). Difiere metodológicamente de los conteos censales directos.'}
                    </div>
                  </div>

                  {/* Barra de dos fases (1990–2019 reconstruida | 2020–2040 proyectada) + slider */}
                  <div className="space-y-1">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-xs bg-slate-100">
                      <div
                        className="h-full bg-petrol-800"
                        style={{
                          width: `${((PROJECTIONS_RECONSTRUCTED_CUTOFF - PROJECTIONS_MIN_YEAR + 1) / (PROJECTIONS_MAX_YEAR - PROJECTIONS_MIN_YEAR + 1)) * 100}%`,
                        }}
                        title="1990–2019: Población reconstruida"
                      />
                      <div
                        className="h-full bg-amber-600"
                        style={{
                          width: `${((PROJECTIONS_MAX_YEAR - PROJECTIONS_RECONSTRUCTED_CUTOFF) / (PROJECTIONS_MAX_YEAR - PROJECTIONS_MIN_YEAR + 1)) * 100}%`,
                        }}
                        title="2020–2040: Proyección futura"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Seleccionar año entre 1990 y 2040 (CONAPO)"
                      min={PROJECTIONS_MIN_YEAR}
                      max={PROJECTIONS_MAX_YEAR}
                      step={1}
                      value={projectionYear}
                      onChange={(e) => setProjectionYear(Number(e.target.value))}
                      className="w-full cursor-pointer accent-petrol-800"
                    />
                    <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-500 tabular-nums">
                      <span>1990 · Reconstruida</span>
                      <span className="text-slate-700 font-semibold">2019 | 2020</span>
                      <span className="text-amber-800">Proyectada · 2040</span>
                    </div>
                  </div>

                  {/* Accesos rápidos a años clave */}
                  <div className="grid grid-cols-4 gap-1">
                    {[1990, 2000, 2010, 2019, 2020, 2025, 2030, 2040].map((yr) => {
                      const active = projectionYear === yr;
                      const isProj = yr > PROJECTIONS_RECONSTRUCTED_CUTOFF;
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => setProjectionYear(yr)}
                          className={`rounded border py-1 font-mono text-[10px] font-medium tabular-nums transition-colors cursor-pointer ${
                            active
                              ? isProj
                                ? 'border-amber-700 bg-amber-700 text-white'
                                : 'border-petrol-800 bg-petrol-800 text-white'
                              : isProj
                                ? 'border-amber-200 bg-amber-50/60 text-amber-900 hover:bg-amber-100/70'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                          }`}
                        >
                          {yr}
                        </button>
                      );
                    })}
                  </div>

                  {/* Periodo para mapas de crecimiento proyectado */}
                  <div className="border-t border-slate-100 pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-semibold text-slate-800">
                        Periodo de crecimiento proyectado
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {projectionGrowthFromYear} → {projectionGrowthToYear}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Año inicial de crecimiento proyectado"
                        value={projectionGrowthFromYear}
                        onChange={(e) => setProjectionGrowthFromYear(Number(e.target.value))}
                        className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-slate-800 tabular-nums"
                      >
                        {[1990, 1995, 2000, 2005, 2010, 2015, 2019, 2020, 2025, 2030, 2035].map(
                          (y) => (
                            <option key={y} value={y}>
                              Desde {y}
                            </option>
                          ),
                        )}
                      </select>
                      <select
                        aria-label="Año final de crecimiento proyectado"
                        value={projectionGrowthToYear}
                        onChange={(e) => setProjectionGrowthToYear(Number(e.target.value))}
                        className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-slate-800 tabular-nums"
                      >
                        {[2000, 2010, 2015, 2019, 2020, 2025, 2030, 2035, 2040].map((y) => (
                          <option key={y} value={y}>
                            Hasta {y}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setIndicatorCode('CREC_PCT_PERIODO')}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          indicatorCode === 'CREC_PCT_PERIODO'
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        Mapa crecimiento (%)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIndicatorCode('CREC_TMAC_PERIODO')}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          indicatorCode === 'CREC_TMAC_PERIODO'
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        Mapa TMAC (% anual)
                      </button>
                    </div>
                  </div>

                  {projectionsManifest && (
                    <div className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 leading-snug">
                      {projectionsManifest.edition} · {projectionsManifest.municipalityCount.toLocaleString('es-MX')} municipios (vigentes hasta 2022) · {projectionsManifest.referenceDateNote}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-proyecciones')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparador municipal, pirámides y censos</span>
                  </button>
                </div>
              )}

              {isMigracionSource && (
                <div className="rounded-md border border-petrol-800/30 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Corte IIM México–EUA (CONAPO)
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">DP2 · 6 grados</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {MIGRACION_IIM_YEARS.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setMigracionYear(yr)}
                        className={`min-h-7 rounded border font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                          migracionYear === yr
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { code: 'IIM_GIM', label: 'Grado IIM' },
                      { code: 'VIV_REM', label: 'Remesas (%)' },
                      { code: 'VIV_RET', label: 'Retorno (%)' },
                      { code: 'PCT_PNACOE', label: 'Nac. otra ent.' },
                    ].map((btn) => (
                      <button
                        key={btn.code}
                        type="button"
                        onClick={() => setIndicatorCode(btn.code)}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          indicatorCode === btn.code
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                  {migracionManifest && (
                    <div className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 leading-snug">
                      CONAPO IIM 2000–2020 ({migracionManifest.municipalityCount.toLocaleString('es-MX')} mun.) + INEGI Censo 2020 + EIC 2025 (IC 90%).
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-migracion')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparador migratorio y matriz 2000–2020</span>
                  </button>
                </div>
              )}

              {isDiversidadSource && (
                <div className="rounded-md border border-petrol-800/30 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Criterios oficiales INPI / INEGI
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">No equivalentes</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      {
                        code: filter.level === 'municipio' ? 'INPI_TIPOMUN_IND' : 'INPI_PCT_PHOG_IND',
                        label: filter.level === 'municipio' ? 'Tipología INPI' : 'Hog. indígenas %',
                      },
                      { code: 'INPI_PCT_HLI', label: 'Hablantes 3+ %' },
                      { code: 'INPI_PCT_AUTO_IND', label: 'Autoadsc. IC 90%' },
                      { code: 'INPI_PCT_POB_AFRO', label: 'Afromexicana %' },
                    ].map((btn) => (
                      <button
                        key={btn.code}
                        type="button"
                        onClick={() => setIndicatorCode(btn.code)}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          indicatorCode === btn.code
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                  {diversidadManifest && (
                    <div className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 leading-snug">
                      Se distinguen criterio lingüístico (3+), hogar indígena (INPI), autoadscripción (Muestra IC 90% · 3 mun. MI) y población afromexicana · {diversidadManifest.pueblosCount} pueblos INALI.
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-diversidad')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Explorador de 72 pueblos INALI y brechas</span>
                  </button>
                </div>
              )}

              {isVitalesSource && (
                <div className="rounded-md border border-petrol-800/30 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-950">
                      Estadísticas vitales · INEGI + CONAPO
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">2019–2025</span>
                  </div>

                  {/* Year selector 2019–2025 */}
                  <div className="grid grid-cols-7 gap-1">
                    {VITALES_YEARS.map((yr: VitalesYear) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setVitalesYear(yr)}
                        className={`rounded border py-1 text-[10px] font-semibold tabular-nums cursor-pointer ${
                          vitalesYear === yr
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        {String(yr).slice(2)}
                      </button>
                    ))}
                  </div>

                  {/* Quick indicators */}
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { code: 'VIT_TCN', label: 'Crec. natural (‰)' },
                      { code: 'VIT_TBN', label: 'Natalidad (‰)' },
                      { code: 'VIT_TBM', label: 'Mortalidad (‰)' },
                      { code: 'VIT_TMI', label: 'Mort. infantil' },
                    ].map((btn) => (
                      <button
                        key={btn.code}
                        type="button"
                        onClick={() => setIndicatorCode(btn.code)}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          indicatorCode === btn.code
                            ? 'border-petrol-800 bg-petrol-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>

                  {/* Territorial, temporal, sex, age selectors */}
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <select
                      aria-label="Criterio territorial vitales"
                      value={vitalesGeoBasis}
                      onChange={(e) => setVitalesGeoBasis(e.target.value as VitalesGeoBasis)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-800"
                    >
                      {(Object.keys(VITALES_GEO_BASIS_LABELS) as VitalesGeoBasis[]).map((k) => (
                        <option key={k} value={k}>
                          {VITALES_GEO_BASIS_LABELS[k].shortLabel}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Criterio temporal vitales"
                      value={vitalesTimeBasis}
                      onChange={(e) => setVitalesTimeBasis(e.target.value as VitalesTimeBasis)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-800"
                    >
                      {(Object.keys(VITALES_TIME_BASIS_LABELS) as VitalesTimeBasis[]).map((k) => (
                        <option key={k} value={k}>
                          {VITALES_TIME_BASIS_LABELS[k].shortLabel}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Sexo vitales"
                      value={vitalesSex}
                      onChange={(e) => setVitalesSex(e.target.value as VitalesSexFilter)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-800"
                    >
                      {(Object.keys(VITALES_SEX_LABELS) as VitalesSexFilter[]).map((k) => (
                        <option key={k} value={k}>
                          {VITALES_SEX_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Grupo de edad vitales"
                      value={vitalesAgeGroup}
                      onChange={(e) => setVitalesAgeGroup(e.target.value as VitalesAgeFilter)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-800"
                    >
                      {(Object.keys(VITALES_AGE_LABELS) as VitalesAgeFilter[]).map((k) => (
                        <option key={k} value={k}>
                          {VITALES_AGE_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {vitalesManifest && (
                    <div className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 leading-snug">
                      Tasas calculadas por residencia habitual sobre pob. media CONAPO (‰ y /100 mil hab.). Se alerta inestabilidad estadística (RSE Poisson) en municipios pequeños.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-vitales')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparador territorial y tabla municipal</span>
                  </button>
                </div>
              )}

              {isInfraSource && (
                <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-900">
                      Capas puntuales y cobertura espacial
                    </span>
                    <button
                      type="button"
                      onClick={() => setInfraShowPointsOnMap(!infraShowPointsOnMap)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      {infraShowPointsOnMap ? 'Ocultar puntos' : 'Mostrar puntos'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1">
                    {INFRA_CATEGORIES.map((cat) => {
                      const on = infraCategoriesEnabled[cat.id];
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleInfraCategory(cat.id)}
                          className={`flex items-center gap-1.5 rounded border px-2 py-1 text-left text-[10.5px] cursor-pointer ${
                            on
                              ? 'border-slate-300 bg-slate-50 text-slate-900 font-medium'
                              : 'border-slate-200 bg-white text-slate-400'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: on ? cat.color : '#cbd5e1' }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{cat.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-100 pt-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-medium text-slate-700">
                        Área de influencia (línea recta)
                      </span>
                      <button
                        type="button"
                        onClick={() => setInfraMeasureMode(!infraMeasureMode)}
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                          infraMeasureMode
                            ? 'border-amber-700 bg-amber-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {infraMeasureMode ? 'Clic activo' : 'Medir en mapa'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {INFRA_BUFFER_RADIUS_OPTIONS_KM.map((km) => (
                        <button
                          key={km}
                          type="button"
                          onClick={() => setInfraBufferRadiusKm(km)}
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums cursor-pointer ${
                            infraBufferRadiusKm === km
                              ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {km} km
                        </button>
                      ))}
                    </div>
                  </div>

                  {infraManifest && (
                    <div className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 leading-snug">
                      Carga dinámica en {infraManifest.tileCount} teselas espaciales (sin API Key). Las distancias en línea recta no representan tiempos ni rutas por carretera.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-infraestructura')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparador territorial y tabla municipal</span>
                  </button>
                </div>
              )}

              {isDistribucionSource && activeDistribucionLayer && (
                <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-petrol-900">
                      Capa raster COG y AOI
                    </span>
                    <button
                      type="button"
                      onClick={() => setDistribucionShowRasterOnMap(!distribucionShowRasterOnMap)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      {distribucionShowRasterOnMap ? 'Ocultar raster' : 'Mostrar raster'}
                    </button>
                  </div>

                  <div className="text-[10.5px] leading-snug text-slate-700">
                    <div className="font-semibold text-slate-900">
                      {activeDistribucionLayer.provider} · {activeDistribucionLayer.year}
                    </div>
                    <div className="font-mono text-[10px] text-slate-600">
                      {activeDistribucionLayer.resolutionLabel} · [{activeDistribucionLayer.unitLabel}]
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'entidad', label: 'Entidad' },
                        { id: 'municipio', label: 'Municipio' },
                        { id: 'cuenca', label: 'Cuencas' },
                        { id: 'subcuenca', label: 'Subcuencas' },
                        { id: 'anp', label: 'ANP' },
                        { id: 'poligono_dibujado', label: 'Dibujar' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDistribucionAoiMode(m.id)}
                        className={`rounded border px-1.5 py-1 text-[10px] font-medium cursor-pointer ${
                          distribucionAoiMode === m.id
                            ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="border-t border-slate-100 pt-1.5 text-[10px] text-amber-900 leading-snug">
                    Estimaciones poblacionales modeladas (WorldPop / GHS-POP); no equivalen a conteos censales del INEGI.
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveModal('comparador-distribucion')}
                    className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Comparador estatal y entre fuentes</span>
                  </button>
                </div>
              )}

              {/* Resumen de metadatos del catálogo centralizado */}
              <div className="rounded-md border border-slate-200 bg-slate-50/80 p-2.5 text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-petrol-900 truncate">
                    {activeDataSource.institution}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {activeDataSource.referenceYearLabel}
                  </span>
                </div>
                <div className="text-[10.5px] leading-snug text-slate-700">
                  {activeDataSource.fullName}
                </div>
                <div className="border-t border-slate-200/80 pt-1.5 space-y-0.5 text-[10px]">
                  <div>
                    <span className="font-semibold text-slate-700">Naturaleza estadística:</span>{' '}
                    <span
                      className={
                        activeDataSource.statisticalNature === 'encuesta_probabilistica'
                          ? 'font-semibold text-amber-800'
                          : 'font-semibold text-petrol-900'
                      }
                    >
                      {activeDataSource.statisticalNature === 'encuesta_probabilistica'
                        ? `Estimación por encuesta probabilística (IC ${activeDataSource.confidenceLevelPercent ?? 90}%)`
                        : activeDataSource.statisticalNature === 'censo'
                          ? 'Conteo censal exhaustivo'
                          : activeDataSource.statisticalNature === 'censo_economico'
                            ? 'Censo económico por establecimiento'
                            : 'Estimación estadística institucional'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Cobertura:</span>{' '}
                    {activeDataSource.geographicCoverage}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Desagregación:</span>{' '}
                    {activeDataSource.interactiveTerritorialLevels
                      .map((l) => TERRITORIAL_LEVELS[l].label)
                      .join(' · ')}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Formatos abiertos:</span>{' '}
                    <span className="font-mono text-sci-green-800">
                      {activeDataSource.openFormats.join(' / ')}
                    </span>{' '}
                    · Sin API Key · Act. {activeDataSource.updatedAt}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-1.5">
                  <a
                    href={activeDataSource.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10.5px] font-medium text-petrol-800 hover:underline"
                  >
                    <span>Fuente oficial</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveModal('datos')}
                    className="text-[10.5px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                  >
                    Ver catálogo / CSV-JSON
                  </button>
                </div>
              </div>

              {activeSourceId !== 'inegi_iter_2020' && sourceLoadState.status === 'loading' && (
                <div className="flex items-center gap-2 rounded-md border border-petrol-800/20 bg-petrol-50/70 px-2.5 py-2 text-[11px] text-petrol-900">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-petrol-800" />
                  <span className="leading-snug">{sourceLoadState.message}</span>
                </div>
              )}

              {activeSourceId !== 'inegi_iter_2020' && sourceLoadState.status === 'pending' && (
                <div className="rounded-md border border-amber-300/80 bg-amber-50/85 p-2.5 text-[11px] text-amber-950 space-y-2">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <div className="leading-snug">
                      <strong>Pendiente de integración.</strong> Esta fuente aún no incluye archivos
                      preempaquetados; no se generan datos simulados. Puedes cargar un archivo
                      oficial CSV o JSON con clave <span className="font-mono">CVEGEO</span>.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveModal('datos')}
                      className="rounded border border-amber-800/30 bg-white px-2 py-1 text-[10.5px] font-semibold text-amber-950 hover:bg-amber-100/60 cursor-pointer"
                    >
                      Cargar CSV / JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSourceId('inegi_iter_2020')}
                      className="text-[10.5px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                    >
                      Volver a Censo 2020
                    </button>
                  </div>
                </div>
              )}

              {activeSourceId !== 'inegi_iter_2020' &&
                (sourceLoadState.status === 'loaded_manual' ||
                  sourceLoadState.status === 'ready') && (
                  <div className="rounded-md border border-sci-green-700/30 bg-sci-green-50/80 px-2.5 py-2 text-[11px] text-sci-green-900 space-y-1.5">
                    <div className="leading-snug">{sourceLoadState.message}</div>
                    <button
                      type="button"
                      onClick={() => setActiveSourceId('inegi_iter_2020')}
                      className="text-[10.5px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                    >
                      Volver a Censo 2020 (predeterminado)
                    </button>
                  </div>
                )}
            </div>
          )}
        </section>

        {/* 1. Selección territorial */}
        <section>
          {renderSectionHeader(
            'territorio',
            'Selección territorial',
            `${currentLevelSpec.label} · ${
              isInitialBootLoading
                ? 'Cargando...'
                : hasTabularForLevel
                  ? 'Datos listos'
                  : activeSourceId === 'inegi_iter_2020'
                    ? 'Bajo demanda'
                    : 'Pendiente'
            }`,
          )}
          {openSections.territorio && (
            <div className="space-y-3 px-4 pb-4">
              <div
                role="group"
                aria-label="Nivel territorial"
                className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1"
              >
                {TERRITORIAL_LEVEL_ORDER.map((lvl) => {
                  const active = filter.level === lvl;
                  const levelAllowed = allowedTerritorialLevels.includes(lvl);
                  const shortText =
                    lvl === 'entidad'
                      ? 'Entidad'
                      : lvl === 'municipio'
                        ? 'Municipio'
                        : 'Localidad';
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={!levelAllowed}
                      aria-disabled={!levelAllowed}
                      title={
                        levelAllowed
                          ? `Nivel ${TERRITORIAL_LEVELS[lvl].label}`
                          : `${TERRITORIAL_LEVELS[lvl].label}: no disponible en ${activeDataSource.acronym}`
                      }
                      onClick={() => setLevel(lvl)}
                      aria-pressed={active}
                      className={`min-h-8 rounded px-1.5 py-1 text-xs font-medium transition-colors truncate ${
                        !levelAllowed
                          ? 'cursor-not-allowed text-slate-400 line-through decoration-slate-300'
                          : active
                            ? 'bg-petrol-800 text-white shadow-xs cursor-pointer'
                            : 'text-slate-700 hover:bg-white hover:text-slate-900 cursor-pointer'
                      }`}
                    >
                      {shortText}
                    </button>
                  );
                })}
              </div>

              {unavailableLevels.length > 0 && (
                <p className="text-[10.5px] leading-snug text-slate-500">
                  Desagregación no disponible en {activeDataSource.acronym}:{' '}
                  {unavailableLevels.map((lvl) => TERRITORIAL_LEVELS[lvl].label).join(', ')}.
                </p>
              )}

              {activeDataSource.localityCoverageDisclaimer && filter.level === 'localidad' && (
                <div className="rounded-md border border-amber-300/80 bg-amber-50/85 px-2.5 py-2 text-[10.5px] leading-snug text-amber-950">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span>{activeDataSource.localityCoverageDisclaimer}</span>
                  </div>
                </div>
              )}

              {/* Búsqueda territorial por nombre o clave geoestadística (CVEGEO) */}
              <div className="relative">
                <label
                  htmlFor="territory-quick-search"
                  className="block text-xs font-medium text-slate-700"
                >
                  Buscar por nombre o clave CVEGEO
                </label>
                <div className="relative mt-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="territory-quick-search"
                    type="search"
                    value={territorySearch}
                    onChange={(e) => setTerritorySearch(e.target.value)}
                    placeholder="Ej. Veracruz, Orizaba, 30087, 30118..."
                    className="w-full min-h-9 rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
                  />
                </div>
                {territorySearch.trim().length > 0 && (
                  <div className="mt-1 max-h-48 overflow-y-auto panel-scroll rounded-md border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
                    {territorySearchResults.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-slate-500">
                        Sin coincidencias por nombre o clave geoestadística.
                      </div>
                    ) : (
                      territorySearchResults.map((item) => (
                        <button
                          key={`${item.level}-${item.cvegeo}`}
                          type="button"
                          onClick={() => {
                            selectTerritoryByCvegeo(item.cvegeo);
                            setTerritorySearch('');
                          }}
                          className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-petrol-50 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">{item.name}</div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {item.contextLabel}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-petrol-900 tabular-nums shrink-0">
                            {item.cvegeo}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                <span>
                  Clave:{' '}
                  <span className="font-mono text-slate-700">
                    {currentLevelSpec.keyField} ({currentLevelSpec.keyLength}d)
                  </span>
                </span>
                <span>
                  {hasGeoForLevel ? 'Cartografía activa' : 'Carga bajo demanda'}
                </span>
              </div>

              {/* Selectores dependientes: Entidad (2d) -> Municipio (5d) -> Localidad (9d) */}
              <div>
                <label
                  htmlFor="select-entidad"
                  className="block text-xs font-medium text-slate-700"
                >
                  Entidad federativa (2 dígitos)
                </label>
                <select
                  id="select-entidad"
                  value={filter.cveEnt}
                  onChange={(e) => setCveEnt(e.target.value)}
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                >
                  <option value="">República Mexicana (32 entidades)</option>
                  {FEDERAL_ENTITIES.map((ent) => (
                    <option key={ent.cveEnt} value={ent.cveEnt}>
                      {ent.cveEnt} — {ent.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-municipio"
                  className="block text-xs font-medium text-slate-700"
                >
                  Municipio o demarcación (ENTIDAD+MUN · 5d)
                </label>
                <select
                  id="select-municipio"
                  value={filter.cveMun}
                  onChange={(e) => setCveMun(e.target.value)}
                  disabled={
                    !allowedTerritorialLevels.includes('municipio') ||
                    !filter.cveEnt ||
                    availableMunicipalities.length === 0
                  }
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-petrol-800 focus:outline-none"
                >
                  <option value="">
                    {!allowedTerritorialLevels.includes('municipio')
                      ? `No disponible en ${activeDataSource.acronym}`
                      : !filter.cveEnt
                        ? 'Seleccione primero una entidad federativa'
                        : availableMunicipalities.length > 0
                          ? `Todos los municipios (${availableMunicipalities.length})`
                          : progressiveLoadingLabel
                            ? 'Cargando municipios oficiales...'
                            : 'Sin municipios disponibles'}
                  </option>
                  {availableMunicipalities.map((mun) => (
                    <option key={mun.cvegeo} value={mun.cveMun}>
                      {mun.cvegeo} — {mun.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-localidad"
                  className="block text-xs font-medium text-slate-700"
                >
                  Localidad (ENTIDAD+MUN+LOC · 9d)
                </label>
                <select
                  id="select-localidad"
                  value={filter.cveLoc}
                  onChange={(e) => setCveLoc(e.target.value)}
                  disabled={
                    !allowedTerritorialLevels.includes('localidad') ||
                    !filter.cveEnt ||
                    !filter.cveMun ||
                    availableLocalities.length === 0
                  }
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-petrol-800 focus:outline-none"
                >
                  <option value="">
                    {!allowedTerritorialLevels.includes('localidad')
                      ? `No disponible en ${activeDataSource.acronym}`
                      : !filter.cveMun
                        ? 'Seleccione primero un municipio'
                        : availableLocalities.length > 0
                          ? `Todas las localidades (${availableLocalities.length})`
                          : progressiveLoadingLabel
                            ? 'Cargando localidades oficiales...'
                            : 'Sin localidades disponibles'}
                  </option>
                  {availableLocalities.map((loc) => (
                    <option key={loc.cvegeo} value={loc.cveLoc}>
                      {loc.cvegeo} — {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              {progressiveLoadingLabel && (
                <div className="flex items-center gap-2 rounded-md border border-petrol-800/20 bg-petrol-50/70 px-2.5 py-1.5 text-[11px] text-petrol-900">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-petrol-800" />
                  <span className="truncate">{progressiveLoadingLabel}</span>
                </div>
              )}

              {selectedTerritoryMeta && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/70 px-2.5 py-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-petrol-900 truncate">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{selectedTerritoryMeta.name}</span>
                    </span>
                    <span className="font-mono font-bold text-petrol-900 tabular-nums shrink-0">
                      {selectedTerritoryMeta.cvegeo}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-600">
                    Censo: {selectedTerritoryMeta.hasCensus ? 'Vinculado' : 'Sin dato'} · Geometría:{' '}
                    {selectedTerritoryMeta.hasGeometry ? 'Activa' : 'Sin geometría'}
                  </div>
                </div>
              )}

              {!temporalDiagnostics.isTemporallyAligned &&
                temporalDiagnostics.scopedIssues.length > 0 && (
                  <div className="rounded-md border border-amber-300/80 bg-amber-50/85 px-2.5 py-2 text-[11px] text-amber-950 space-y-1">
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span className="leading-snug">
                        <strong>Compatibilidad temporal:</strong>{' '}
                        {temporalDiagnostics.scopedIssues.length} municipio(s) en este ámbito
                        presentan diferencias entre {temporalDiagnostics.activeEditionShortLabel} y
                        la fuente {temporalDiagnostics.statisticalSourceYear}.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCartographicEditionMode('source_matched')}
                      className="text-[10.5px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                    >
                      Usar cartografía {temporalDiagnostics.statisticalSourceYear} (correspondencia 1:1)
                    </button>
                  </div>
                )}

              {temporalDiagnostics.isTemporallyAligned && activeLevelLinkage.warnings.length > 0 && (
                <div className="rounded-md border border-amber-300/70 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span className="leading-snug">{activeLevelLinkage.warnings[0]}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. Módulos temáticos (dinámicos según fuente de información) */}
        <section>
          {renderSectionHeader(
            'temas',
            'Módulos temáticos',
            activeSourceDomains.find((d) => d.id === activeDomain)?.label ??
              activeSourceDomains[0]?.label,
          )}
          {openSections.temas && (
            <div className="space-y-1.5 px-4 pb-4">
              {activeSourceDomains.map((domain) => {
                const isSelected = activeDomain === domain.id;
                const count = availableIndicators.filter((i) => i.domain === domain.id).length;
                return (
                  <button
                    key={domain.id}
                    type="button"
                    onClick={() => {
                      setIndicatorSearch('');
                      handleDomainChange(domain.id as CensusDomain);
                    }}
                    aria-pressed={isSelected}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-petrol-800/35 bg-petrol-50 text-petrol-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{domain.label}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                      {count} var.
                    </span>
                  </button>
                );
              })}

              {(!isMarginacionSource ||
                !isPobrezaSource ||
                !isIdhSource ||
                !isHistoricalSource ||
                !isProjectionsSource ||
                !isMigracionSource ||
                !isDiversidadSource ||
                !isVitalesSource ||
                !isInfraSource ||
                !isDistribucionSource) && (
                <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
                  {!isMarginacionSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('conapo');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Marginación y rezago social
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          CONAPO (2010–2025) · CONEVAL (2000–2020)
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isPobrezaSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('pobreza_coneval_inegi');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Pobreza y carencias sociales
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          CONEVAL (2010–2020) · INEGI (2022–2024)
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isIdhSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('pnud_idh_2010_2020');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Desarrollo humano y desigualdad
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          PNUD México · IDH 2010–2020 e IDG 2020
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isHistoricalSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('inegi_historico_1990_2025');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Análisis histórico y temporal
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          INEGI 1990–2025 · TMAC, cambio y series
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isProjectionsSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('conapo_proyecciones_1990_2040');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-amber-700/30 bg-amber-50/50 px-3 py-2 text-left transition-colors hover:bg-amber-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          Proyecciones demográficas
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          CONAPO 1990–2040 · Pirámides y escenarios
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-amber-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isMigracionSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('conapo_migracion_2000_2020');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Migración e intensidad migratoria
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          CONAPO IIM 2000–2020 · Remesas, retorno e INEGI
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isDiversidadSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('inpi_diversidad_2020');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Diversidad cultural (INPI · INEGI)
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          Pueblos indígenas, afromexicana, HLI y autoadscripción
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isVitalesSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('inegi_vitales_2019_2025');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Estadísticas vitales y dinámica
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          INEGI 2019–2025 · Natalidad, mortalidad, causas y nupcialidad
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isInfraSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('infraestructura_servicios_economia');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Infraestructura, servicios y economía
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          DENUE · CLUES · SEP · CE 2024 · Capas, distancias y áreas de influencia
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}

                  {!isDistribucionSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndicatorSearch('');
                        setActiveSourceId('distribucion_espacial_poblacion');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-petrol-800/30 bg-petrol-50/45 px-3 py-2 text-left transition-colors hover:bg-petrol-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-petrol-950 truncate">
                          Distribución espacial de la población
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          WorldPop · GHS-POP (COG) · Cuencas, ANP, dibujo y zonal
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-petrol-800 shrink-0">
                        Abrir
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. Selección de indicadores */}
        <section>
          {renderSectionHeader(
            'indicadores',
            'Selección de indicadores',
            `${activeIndicator.code} · ${activeIndicator.shortLabel}`,
          )}
          {openSections.indicadores && (
            <div className="space-y-2.5 px-4 pb-4">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={indicatorSearch}
                  onChange={(e) => setIndicatorSearch(e.target.value)}
                  placeholder={`Buscar variable o clave (${activeDataSource.acronym})...`}
                  aria-label="Buscar indicador"
                  className="w-full min-h-9 rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="select-indicator"
                  className="block text-xs font-medium text-slate-700"
                >
                  Indicador activo ({filteredDomainIndicators.length})
                </label>
                <select
                  id="select-indicator"
                  value={indicatorCode}
                  onChange={(e) => setIndicatorCode(e.target.value)}
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                >
                  {groupedDomainIndicators.length > 1
                    ? groupedDomainIndicators.map(([groupLabel, items]) => (
                        <optgroup key={groupLabel} label={groupLabel}>
                          {items.map((ind) => (
                            <option key={ind.code} value={ind.code}>
                              {ind.code} — {ind.shortLabel}
                            </option>
                          ))}
                        </optgroup>
                      ))
                    : filteredDomainIndicators.map((ind) => (
                        <option key={ind.code} value={ind.code}>
                          {ind.code} — {ind.shortLabel}
                        </option>
                      ))}
                </select>
              </div>

              {isDensityChangeIndicator(activeIndicator.code) && (
                <div className="rounded-md border border-petrol-800/25 bg-petrol-50/50 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-petrol-900">
                    Período censal comparable (INEGI)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="sidebar-density-from"
                        className="block text-[10px] text-slate-600"
                      >
                        Año base
                      </label>
                      <select
                        id="sidebar-density-from"
                        value={densityCompareFromYear}
                        onChange={(e) => {
                          const nextFrom = Number(e.target.value);
                          setDensityCompareFromYear(nextFrom);
                          if (nextFrom >= densityCompareToYear) {
                            const higher = availableDensityYears.find((y) => y > nextFrom);
                            if (higher) setDensityCompareToYear(higher);
                          }
                        }}
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                      >
                        {availableDensityYears.slice(0, -1).map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="sidebar-density-to"
                        className="block text-[10px] text-slate-600"
                      >
                        Año final
                      </label>
                      <select
                        id="sidebar-density-to"
                        value={densityCompareToYear}
                        onChange={(e) => {
                          const nextTo = Number(e.target.value);
                          setDensityCompareToYear(nextTo);
                          if (nextTo <= densityCompareFromYear) {
                            const lower = [...availableDensityYears]
                              .reverse()
                              .find((y) => y < nextTo);
                            if (lower) setDensityCompareFromYear(lower);
                          }
                        }}
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                      >
                        {availableDensityYears.slice(1).map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Expresión de valores: Absoluto / Porcentaje (solo cuando es metodológicamente válido) */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Expresión del indicador</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {effectiveValueMode === 'percentage' ? '% relativo' : 'Valor directo'}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Modo de expresión del indicador"
                  className="mt-1 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    onClick={() => setValueMode('absolute')}
                    aria-pressed={effectiveValueMode === 'absolute'}
                    className={`min-h-7 rounded px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      effectiveValueMode === 'absolute'
                        ? 'bg-petrol-800 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Absolutos
                  </button>
                  <button
                    type="button"
                    disabled={!canUsePercentageMode}
                    onClick={() => setValueMode('percentage')}
                    aria-pressed={effectiveValueMode === 'percentage'}
                    title={
                      canUsePercentageMode
                        ? `Expresar como porcentaje sobre ${activeIndicator.denominatorCode}`
                        : 'No aplica porcentaje para totales globales, promedios, relaciones o índices derivados'
                    }
                    className={`min-h-7 rounded px-2 py-1 text-xs font-medium transition-colors ${
                      !canUsePercentageMode
                        ? 'cursor-not-allowed text-slate-400'
                        : effectiveValueMode === 'percentage'
                          ? 'bg-sci-green-700 text-white shadow-xs cursor-pointer'
                          : 'text-slate-700 hover:bg-white cursor-pointer'
                    }`}
                  >
                    Porcentaje (%)
                  </button>
                </div>
                {!canUsePercentageMode && valueMode === 'percentage' && (
                  <p className="mt-1 text-[10px] leading-snug text-slate-500">
                    Esta variable es un total, promedio o índice; se representa en su unidad oficial.
                  </p>
                )}
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600 space-y-1">
                <div className="flex items-center justify-between gap-2 font-medium text-slate-800">
                  <span className="font-mono text-petrol-900">{activeIndicator.code}</span>
                  <span className="truncate">{effectiveUnit}</span>
                </div>
                <p>{activeIndicator.description}</p>
                <div className="border-t border-slate-200/80 pt-1.5 space-y-0.5 text-[10px]">
                  {activeIndicator.derivedFormula && (
                    <div>
                      <span className="font-semibold text-slate-700">Fórmula:</span>{' '}
                      <span className="font-mono text-petrol-900">
                        {activeIndicator.derivedFormula}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="font-semibold text-slate-700">Universo:</span>{' '}
                    {activeIndicator.referenceUniverse}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Denominador (%):</span>{' '}
                    <span className="font-mono text-sci-green-800">
                      {activeIndicator.denominatorCode ?? 'No aplica'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Niveles:</span>{' '}
                    {activeIndicator.territorialLevels.join(' · ')}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4. Filtros */}
        <section>
          {renderSectionHeader(
            'filtros',
            'Filtros',
            activeFilterCount > 0 ? `${activeFilterCount} activos` : 'Sin filtros aplicados',
          )}
          {openSections.filtros && (
            <div className="space-y-3 px-4 pb-4">
              <div>
                <label
                  htmlFor="filter-search-unit"
                  className="block text-xs font-medium text-slate-700"
                >
                  Nombre o clave CVEGEO
                </label>
                <input
                  id="filter-search-unit"
                  type="text"
                  value={valueFilters.searchText}
                  onChange={(e) =>
                    setValueFilters((prev) => ({ ...prev, searchText: e.target.value }))
                  }
                  placeholder="Ej. Monterrey o 19039"
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="filter-min-val"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Valor mínimo
                  </label>
                  <input
                    id="filter-min-val"
                    type="number"
                    value={valueFilters.minValue}
                    onChange={(e) =>
                      setValueFilters((prev) => ({ ...prev, minValue: e.target.value }))
                    }
                    placeholder="Mín."
                    className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="filter-max-val"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Valor máximo
                  </label>
                  <input
                    id="filter-max-val"
                    type="number"
                    value={valueFilters.maxValue}
                    onChange={(e) =>
                      setValueFilters((prev) => ({ ...prev, maxValue: e.target.value }))
                    }
                    placeholder="Máx."
                    className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={valueFilters.excludeMissing}
                  onChange={(e) =>
                    setValueFilters((prev) => ({ ...prev, excludeMissing: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-petrol-800"
                />
                <span>Excluir unidades sin dato o confidenciales (*)</span>
              </label>

              {activeFilterCount > 0 && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                  <span className="text-slate-600 tabular-nums">
                    {scopeRecords.length > 0
                      ? `${filteredRecords.length} de ${scopeRecords.length} unidades`
                      : 'Filtros listos al cargar datos'}
                  </span>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="font-semibold text-petrol-800 hover:underline cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 5. Consultas avanzadas */}
        <section>
          {renderSectionHeader(
            'consultas',
            'Consultas avanzadas',
            advancedRules.length > 0
              ? `${advancedRules.length} condición(es) · ${queryCombinator === 'AND' ? 'Todas (Y)' : 'Alguna (O)'}`
              : 'Constructor multicondición',
          )}
          {openSections.consultas && (
            <div className="space-y-3 px-4 pb-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">Operador lógico</span>
                <div className="inline-flex rounded-md bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setQueryCombinator('AND')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      queryCombinator === 'AND'
                        ? 'bg-white text-petrol-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Y (Todas)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQueryCombinator('OR')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      queryCombinator === 'OR'
                        ? 'bg-white text-petrol-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    O (Alguna)
                  </button>
                </div>
              </div>

              {advancedRules.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-500">
                  Combine criterios sobre una o varias variables censales (por ejemplo,{' '}
                  <span className="font-mono text-slate-700">POBTOT ≥ 10000</span> y{' '}
                  <span className="font-mono text-slate-700">GRAPROES ≥ 9</span>).
                </p>
              ) : (
                <div className="space-y-2.5">
                  {advancedRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="space-y-2 rounded-md border border-slate-200 bg-slate-50/70 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <select
                          aria-label="Variable de la condición"
                          value={rule.indicatorCode}
                          onChange={(e) =>
                            updateAdvancedRule(rule.id, { indicatorCode: e.target.value })
                          }
                          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                        >
                          {availableIndicators.map((ind) => (
                            <option key={ind.code} value={ind.code}>
                              {ind.code} — {ind.shortLabel}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeAdvancedRule(rule.id)}
                          aria-label="Eliminar condición"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="Operador de comparación"
                          value={rule.operator}
                          onChange={(e) =>
                            updateAdvancedRule(rule.id, {
                              operator: e.target.value as QueryOperator,
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                        >
                          {QUERY_OPERATORS.map((op) => (
                            <option key={op.value} value={op.value}>
                              {op.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          aria-label="Valor umbral"
                          value={rule.value}
                          onChange={(e) =>
                            updateAdvancedRule(rule.id, { value: e.target.value })
                          }
                          placeholder="Valor"
                          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={addAdvancedRule}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-petrol-800/40 bg-petrol-50/50 px-3 py-1.5 text-xs font-semibold text-petrol-900 hover:bg-petrol-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar condición
              </button>
            </div>
          )}
        </section>

        {/* 6. Configuración cartográfica */}
        <section>
          {renderSectionHeader(
            'cartografia',
            'Configuración cartográfica',
            activeIndicator.isOfficialGrade
              ? 'Grados oficiales · 5 categorías'
              : `${CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod)?.label ?? ''} · ${classCount} clases`,
          )}
          {openSections.cartografia && (
            <div className="space-y-3 px-4 pb-4">
              {/* Selector de edición del Marco Geoestadístico (2 modos oficiales) */}
              <div className="rounded-md border border-slate-200 bg-slate-50/75 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Edición del Marco Geoestadístico
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      temporalDiagnostics.isTemporallyAligned
                        ? 'bg-sci-green-100 text-sci-green-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {temporalDiagnostics.activeEditionId === 'mg_2020' ? 'MG 2020' : 'MG dic. 2025'}
                  </span>
                </div>

                <div role="radiogroup" aria-label="Modo de edición cartográfica" className="space-y-1.5">
                  <label
                    className={`flex items-start gap-2 rounded border p-2 text-[11px] transition-colors cursor-pointer ${
                      cartographicEditionMode === 'source_matched'
                        ? 'border-petrol-800 bg-white shadow-2xs'
                        : 'border-slate-200 bg-white/60 hover:bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cartographic-edition-mode"
                      checked={cartographicEditionMode === 'source_matched'}
                      onChange={() => setCartographicEditionMode('source_matched')}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-petrol-800"
                    />
                    <div className="min-w-0 leading-snug">
                      <div className="font-semibold text-slate-900">
                        Cartografía del año de la fuente estadística
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-600">
                        Predeterminada · MG 2020 para ITER 2020 (2,469 municipios, vínculo 1:1 exacto)
                        y MG 2025 para Intercensal 2025.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2 rounded border p-2 text-[11px] transition-colors cursor-pointer ${
                      cartographicEditionMode === 'latest'
                        ? 'border-amber-600 bg-amber-50/40 shadow-2xs'
                        : 'border-slate-200 bg-white/60 hover:bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cartographic-edition-mode"
                      checked={cartographicEditionMode === 'latest'}
                      onChange={() => setCartographicEditionMode('latest')}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-700"
                    />
                    <div className="min-w-0 leading-snug">
                      <div className="font-semibold text-slate-900">
                        Cartografía más reciente disponible
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-600">
                        MG diciembre 2025 (2,478 municipios). Marca en tramado diagonal gris los
                        municipios sin correspondencia temporal y protege densidad.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {activeIndicator.isOfficialGrade ? (
                <div className="rounded-md border border-petrol-800/30 bg-petrol-50/50 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-petrol-950">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-petrol-800" aria-hidden="true" />
                    <span>Clasificación oficial institucional (5 grados)</span>
                  </div>
                  <p className="text-[10.5px] leading-snug text-slate-600">
                    Se conservan íntegras las categorías publicadas por{' '}
                    <strong>{activeDataSource.institution}</strong> ({activeMarginacionYear}). No
                    se recalculan mediante cuantiles, Jenks ni intervalos iguales.
                  </p>
                  <div className="grid grid-cols-1 gap-1 pt-0.5">
                    {OFFICIAL_GRADE_CATEGORIES.map((cat) => (
                      <div
                        key={cat.value}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-white px-2 py-1 text-[11px]"
                      >
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          <span
                            className="h-3 w-3 shrink-0 rounded-xs border border-slate-300/80"
                            style={{ backgroundColor: cat.color }}
                            aria-hidden="true"
                          />
                          <span>{cat.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Grado {cat.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="select-method"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Método de clasificación
                    </label>
                    <select
                      id="select-method"
                      value={classificationMethod}
                      onChange={(e) =>
                        setClassificationMethod(e.target.value as ClassificationMethod)
                      }
                      className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                    >
                      {CLASSIFICATION_METHODS.map((method) => (
                        <option key={method.id} value={method.id}>
                          {method.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="select-classes"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Clases
                      </label>
                      <select
                        id="select-classes"
                        value={classCount}
                        onChange={(e) => setClassCount(Number(e.target.value))}
                        className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-petrol-800 focus:outline-none"
                      >
                        {[3, 4, 5, 6, 7].map((n) => (
                          <option key={n} value={n}>
                            {n} intervalos
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="select-ramp"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Rampa cromática
                      </label>
                      <select
                        id="select-ramp"
                        value={colorRampId}
                        onChange={(e) => setColorRampId(e.target.value)}
                        className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                      >
                        {CHOROPLETH_COLOR_RAMPS.map((ramp) => (
                          <option key={ramp.id} value={ramp.id}>
                            {ramp.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Swatch preview of selected ramp */}
                  <div
                    className="flex h-2 w-full overflow-hidden rounded-xs border border-slate-200"
                    aria-hidden="true"
                  >
                    {(activeIndicator.higherIsBetter
                      ? [...activeRamp.colors].reverse()
                      : activeRamp.colors
                    ).map((hex) => (
                      <span key={hex} className="flex-1" style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  {activeIndicator.higherIsBetter && (
                    <p className="text-[10px] leading-snug text-slate-500">
                      {isMigracionSource && isMigrationDp2InvertedIndicator(activeIndicator.code)
                        ? 'Polaridad DP2 (CONAPO): valores numéricos menores indican mayor intensidad migratoria; los tonos oscuros resaltan mayor intensidad.'
                        : 'Polaridad DP2 (CONAPO): valores más altos indican menor marginación; los tonos oscuros resaltan mayor marginación.'}
                    </p>
                  )}
                  {((isHistoricalSource && historicalChangeMetric !== 'level_to') ||
                    (isProjectionsSource && isProjectionGrowthIndicator(activeIndicator.code)) ||
                    (isMigracionSource && isMigrationDivergentIndicator(activeIndicator.code))) && (
                    <p className="text-[10px] leading-snug text-petrol-900">
                      <strong>Rampa divergente centrada en 0 (7 clases):</strong> tonos carmesí
                      representan {isMigracionSource ? 'expulsión neta (< 0)' : 'disminuciones (< 0)'},
                      neutro equilibrio (≈ 0) y petróleo/turquesa{' '}
                      {isMigracionSource ? 'atracción neta (> 0)' : 'incrementos (> 0)'}.
                    </p>
                  )}
                </>
              )}

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="opacity-range" className="font-medium text-slate-700">
                    Opacidad de capa
                  </label>
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    {Math.round(layerOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="opacity-range"
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={Math.round(layerOpacity * 100)}
                  onChange={(e) => setLayerOpacity(Number(e.target.value) / 100)}
                  className="mt-1.5 w-full accent-petrol-800 cursor-pointer"
                />
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">Mapa base</span>
                  <span className="text-[10px] text-slate-500">Sin API Key</span>
                </div>
                <BasemapSelectorCards
                  basemapId={basemapId}
                  onSelectBasemap={setBasemapId}
                  basemapOpacity={basemapOpacity}
                  onChangeBasemapOpacity={setBasemapOpacity}
                  hypsometricHillshadeEnabled={hypsometricHillshadeEnabled}
                  onToggleHypsometricHillshade={setHypsometricHillshadeEnabled}
                  hillshadeConfig={hillshadeConfig}
                  onUpdateHillshadeConfig={updateHillshadeConfig}
                  onResetHillshadeConfig={resetHillshadeConfig}
                  compact
                />
              </div>

              {/* Visibilidad y transparencia de las 5 capas oficiales */}
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Capas cartográficas
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {Object.keys(mapLayers).length}/4 GeoJSON
                  </span>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={progressiveLoadingEnabled}
                    onChange={(e) => setProgressiveLoadingEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-petrol-800"
                  />
                  <span>Carga progresiva por zoom y región</span>
                </label>

                <div className="space-y-1.5 pt-1">
                  {CARTOGRAPHIC_LAYER_ORDER.map((layerId) => {
                    const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
                    const visual = layerSettings[layerId];
                    const loaded =
                      layerId === 'etiquetas' ? true : Boolean(mapLayers[layerId]);
                    return (
                      <div
                        key={layerId}
                        className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={visual.visible}
                              onChange={() => toggleLayerVisibility(layerId)}
                              className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-petrol-800"
                            />
                            <span className="truncate">{spec.shortLabel}</span>
                          </label>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                            {loaded ? `${Math.round(visual.opacity * 100)}%` : 'Bajo demanda'}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={`Opacidad de ${spec.label}`}
                          min={10}
                          max={100}
                          step={5}
                          value={Math.round(visual.opacity * 100)}
                          onChange={(e) =>
                            setLayerOpacityFor(layerId, Number(e.target.value) / 100)
                          }
                          className="mt-1 w-full accent-petrol-800 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible + resizable left sidebar */}
      {!leftPanelCollapsed && (
        <aside
          aria-label="Panel lateral izquierdo de controles"
          style={{ width: `${leftPanelWidth}px` }}
          className="relative hidden lg:flex h-full shrink-0 flex-col border-r border-slate-200 bg-white"
        >
          {panelBody}

          {/* Right-edge resize handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar panel izquierdo"
            onPointerDown={handleResizeStart}
            className={`absolute top-0 right-0 z-20 h-full w-1.5 translate-x-1/2 cursor-col-resize transition-colors ${
              isResizing ? 'bg-petrol-700' : 'bg-transparent hover:bg-petrol-700/40'
            }`}
          />
        </aside>
      )}

      {/* Mobile / tablet slide-over drawer rendered via Portal above Leaflet */}
      {sidebarOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[20000] flex lg:hidden"
            role="presentation"
          >
            <div
              className="fixed inset-0 z-[20000] bg-slate-900/50 backdrop-blur-[1px]"
              aria-hidden="true"
              onClick={() => setSidebarOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Panel lateral de controles"
              onClick={(event) => event.stopPropagation()}
              className="relative z-[20001] flex h-full w-80 max-w-[90vw] flex-col border-r border-slate-200 bg-white shadow-2xl"
            >
              {panelBody}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
