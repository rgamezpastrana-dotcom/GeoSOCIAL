import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CARTOGRAPHIC_LAYER_ORDER,
  CARTOGRAPHIC_LAYER_SPECS,
  CENSUS_DOMAINS,
  FEDERAL_ENTITIES,
  TERRITORIAL_LEVELS,
  TERRITORIAL_LEVEL_ORDER,
} from '../../config';
import { CHOROPLETH_COLOR_RAMPS } from '../../services/cartography';
import { CLASSIFICATION_METHODS } from '../../services/statistics';
import { BasemapSelectorCards } from '../map/BasemapSelectorCards';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type {
  CensusDomain,
  ClassificationMethod,
  QueryOperator,
} from '../../types';

interface TerritorialSidebarProps {
  state: GeoSocialState;
}

type LeftSectionKey =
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
    leftPanelCollapsed,
    setLeftPanelCollapsed,
    leftPanelWidth,
    setLeftPanelWidth,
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
    tabularDatasets,
    mapLayers,
    cartographyLayers,
    scopeRecords,
    filteredRecords,
    searchTerritories,
    selectTerritoryByCvegeo,
    selectedTerritoryMeta,
    linkageReport,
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
  const hasTabularForLevel = Boolean(tabularDatasets[filter.level]);
  const hasGeoForLevel = Boolean(cartographyLayers[filter.level]);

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
                  : 'Bajo demanda'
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
                      onClick={() => setLevel(lvl)}
                      aria-pressed={active}
                      className={`min-h-8 rounded px-1.5 py-1 text-xs font-medium transition-colors truncate cursor-pointer ${
                        active
                          ? 'bg-petrol-800 text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      {shortText}
                    </button>
                  );
                })}
              </div>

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
                  disabled={!filter.cveEnt || availableMunicipalities.length === 0}
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-petrol-800 focus:outline-none"
                >
                  <option value="">
                    {!filter.cveEnt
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
                  disabled={!filter.cveEnt || !filter.cveMun || availableLocalities.length === 0}
                  className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-petrol-800 focus:outline-none"
                >
                  <option value="">
                    {!filter.cveMun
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

              {activeLevelLinkage.warnings.length > 0 && (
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

        {/* 2. Módulos temáticos */}
        <section>
          {renderSectionHeader(
            'temas',
            'Módulos temáticos',
            CENSUS_DOMAINS.find((d) => d.id === activeDomain)?.label,
          )}
          {openSections.temas && (
            <div className="space-y-1.5 px-4 pb-4">
              {CENSUS_DOMAINS.map((domain) => {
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
                  placeholder="Buscar variable o clave ITER..."
                  aria-label="Buscar indicador censal"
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
            `${CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod)?.label ?? ''} · ${classCount} clases`,
          )}
          {openSections.cartografia && (
            <div className="space-y-3 px-4 pb-4">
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
                {activeRamp.colors.map((hex) => (
                  <span key={hex} className="flex-1" style={{ backgroundColor: hex }} />
                ))}
              </div>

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
