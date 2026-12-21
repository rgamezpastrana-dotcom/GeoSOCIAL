import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BASEMAPS_BY_ID,
  BASEMAP_OPTIONS,
  CARTOGRAPHIC_LAYER_SPECS,
  DEFAULT_BASEMAP_ID,
  DEFAULT_DATA_SOURCE_ID,
  DEFAULT_HILLSHADE_CONFIG,
  FEDERAL_ENTITIES_BY_CODE,
  type HillshadeConfig,
  INDICATORS_BY_CODE,
  INSTITUTIONAL_DATA_SOURCES,
  INSTITUTIONAL_SOURCES_BY_ID,
} from '../config';
import {
  DEFAULT_COLOR_RAMP_ID,
  type GeoEditionMetadata,
  type MapSnapshotResult,
  type OfficialAreasCatalog,
  VERACRUZ_VALIDATION_TARGETS,
  buildLocalidadKey,
  buildMunicipioKey,
  buildOfficialAmbitoLookup,
  buildOfficialAreaKm2Lookup,
  evaluateCensusGeometryLinkage,
  evaluateTemporalCompatibility,
  fetchGeoManifest,
  fetchTemporalCompatibilityCatalog,
  fetchTopologyDiagnostics,
  getEditionDisplayMetadata,
  INCOMPATIBLE_TERRITORIAL_LABEL,
  ingestOfficialCartographicAsset,
  loadOfficialAreasCatalog,
  loadOfficialLocalitiesForMunicipality,
  loadOfficialMunicipalitiesForEntity,
  loadOfficialStatesCartography,
  mergeCartographicAssets,
  normalizeSearchText,
  parseCvegeoHierarchy,
  resolveActiveCartographicEdition,
  verifyStateMunicipalCoincidence,
} from '../services/cartography';
import {
  EXTERNAL_SOURCE_ADAPTERS,
  type Eic2025Manifest,
  type HistoricalPopulationSummary,
  type StateMunicipalHistoricalFile,
  attemptHostedIterAutoLoad,
  buildHistoricalPopulationLookup,
  buildIndicatorsForDataSource,
  buildTabularMapFromExternalDatasets,
  computeScopePrecisionSummary,
  ingestOfficialIterBundle,
  ingestTabularCensusFile,
  isTerritorialLevelAllowedForSource,
  loadEic2025Dictionary,
  loadEic2025Localities50k,
  loadEic2025Localities50kGeo,
  loadEic2025Manifest,
  loadEic2025MunicipalitiesForEntity,
  loadEic2025NationalAndStates,
  loadExternalSourceOnDemand,
  loadHistoricalPopulationSummary,
  loadHostedLocalityIterForMunicipality,
  loadHostedMunicipalIterForEntity,
  loadStateMunicipalHistoricalPopulation,
  mergeEic2025Datasets,
  mergeTabularDatasets,
  resolveFallbackLevelForSource,
  resolveRecordPrecision,
} from '../services/data';
import {
  applyResolvedAnalyticalFilters,
  buildDemographyProfile,
  buildDensityAnalysisBundle,
  buildDisabilityProfile,
  buildEconomyEmploymentProfile,
  buildEducationProfile,
  buildHealthProfile,
  buildIndigenousAfroProfile,
  buildMigrationProfile,
  buildResolvedCellStatusLookup,
  buildResolvedValueLookup,
  computeClassBreaks,
  computeResolvedDescriptiveStatistics,
  computeResolvedTerritorialRanking,
  computeScopeWeightedMetric,
  computeUrbanRuralDistribution,
  filterCensusRecords,
  getEffectiveIndicatorFormat,
  getEffectiveIndicatorUnit,
  getEffectiveValueMode,
  isPercentageModeValid,
  resolveIndicatorMetric,
} from '../services/statistics';
import type {
  AdvancedQueryRule,
  CartographicDetailScale,
  CartographicEditionId,
  CartographicEditionMode,
  CartographicLayerId,
  CensusDomain,
  CensusTerritorialScope,
  ClassificationMethod,
  DataImportValidation,
  ExternalInstitutionalSourceId,
  GeometricLayerId,
  HostedIterAutoLoadState,
  IndexedGeoFeature,
  IndicatorDefinition,
  IndicatorValueMode,
  InstitutionalSourceId,
  LayerVisualSettings,
  LoadedCartographicAsset,
  LoadedCartographyLayer,
  LoadedExternalDataset,
  LoadedTabularDataset,
  MapExtentSnapshot,
  ReportOptions,
  RightPanelTab,
  ScopePrecisionSummary,
  SourceLoadState,
  StatisticalPrecisionDetail,
  StatisticalSourceReferenceYear,
  TemporalCompatibilityCatalog,
  TerritorialFilter,
  TerritorialLevel,
  TerritorialSearchItem,
  TopologyDiagnosticsReport,
  ValueFilterOptions,
  WorkspaceView,
} from '../types';
import { DEFAULT_REPORT_OPTIONS } from '../types';

export interface ImportFeedback {
  kind: 'tabular' | 'cartography';
  level: CensusTerritorialScope;
  layerId?: GeometricLayerId;
  levelsLoaded?: CensusTerritorialScope[];
  fileName: string;
  validation: DataImportValidation;
}

export type ActiveModalType =
  | null
  | 'help'
  | 'datos'
  | 'estadistica-ampliada'
  | 'reportes-ampliado';

const DEFAULT_VALUE_FILTERS: ValueFilterOptions = {
  searchText: '',
  minValue: '',
  maxValue: '',
  excludeMissing: false,
};

function createInitialLayerSettings(): Record<CartographicLayerId, LayerVisualSettings> {
  return {
    entidades: {
      visible: CARTOGRAPHIC_LAYER_SPECS.entidades.defaultVisible,
      opacity: CARTOGRAPHIC_LAYER_SPECS.entidades.defaultOpacity,
    },
    municipios: {
      visible: CARTOGRAPHIC_LAYER_SPECS.municipios.defaultVisible,
      opacity: CARTOGRAPHIC_LAYER_SPECS.municipios.defaultOpacity,
    },
    localidades_urbanas: {
      visible: CARTOGRAPHIC_LAYER_SPECS.localidades_urbanas.defaultVisible,
      opacity: CARTOGRAPHIC_LAYER_SPECS.localidades_urbanas.defaultOpacity,
    },
    localidades_rurales: {
      visible: CARTOGRAPHIC_LAYER_SPECS.localidades_rurales.defaultVisible,
      opacity: CARTOGRAPHIC_LAYER_SPECS.localidades_rurales.defaultOpacity,
    },
    etiquetas: {
      visible: CARTOGRAPHIC_LAYER_SPECS.etiquetas.defaultVisible,
      opacity: CARTOGRAPHIC_LAYER_SPECS.etiquetas.defaultOpacity,
    },
  };
}

function assetToLegacyLayer(
  asset: LoadedCartographicAsset | undefined,
  level: TerritorialLevel,
): LoadedCartographyLayer | undefined {
  if (!asset) return undefined;
  return {
    id: asset.id,
    level,
    fileName: asset.fileName,
    fileSizeBytes: asset.fileSizeBytes,
    loadedAtIso: asset.loadedAtIso,
    featureCount: asset.featureCount,
    matchedKeyField: asset.matchedKeyField,
    geojson: asset.geojson,
  };
}

export function useGeoSocialState() {
  const [activeView, setActiveView] = useState<WorkspaceView>('mapa');
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState<boolean>(false);
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState<boolean>(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState<boolean>(false);
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(320);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(372);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('resumen');

  const [filter, setFilter] = useState<TerritorialFilter>({
    level: 'entidad',
    cveEnt: '',
    cveMun: '',
    cveLoc: '',
  });

  const [activeDomain, setActiveDomain] = useState<CensusDomain>('demografia');
  const [indicatorCode, setIndicatorCode] = useState<string>('POBTOT');
  const [valueMode, setValueMode] = useState<IndicatorValueMode>('absolute');
  const [classificationMethod, setClassificationMethod] =
    useState<ClassificationMethod>('quantiles');
  const [classCount, setClassCount] = useState<number>(5);
  const [colorRampId, setColorRampId] = useState<string>(DEFAULT_COLOR_RAMP_ID);
  const [layerOpacity, setLayerOpacity] = useState<number>(0.78);
  const [basemapId, setBasemapIdState] = useState<string>(DEFAULT_BASEMAP_ID);
  const [basemapOpacity, setBasemapOpacity] = useState<number>(1);
  const [hypsometricHillshadeEnabled, setHypsometricHillshadeEnabled] = useState<boolean>(true);
  const [hillshadeConfig, setHillshadeConfig] = useState<HillshadeConfig>(DEFAULT_HILLSHADE_CONFIG);
  const [basemapLoadError, setBasemapLoadError] = useState<string | null>(null);
  const [lastExportCorsNotice, setLastExportCorsNotice] = useState<string | null>(null);
  const [rankingOrder, setRankingOrder] = useState<'desc' | 'asc'>('desc');
  const mapSnapshotProviderRef = useRef<(() => MapSnapshotResult) | null>(null);
  const mapExtentProviderRef = useRef<(() => MapExtentSnapshot | null) | null>(null);
  const [reportOptions, setReportOptions] = useState<ReportOptions>(DEFAULT_REPORT_OPTIONS);

  const activeBasemap = useMemo(
    () => BASEMAPS_BY_ID[basemapId] ?? BASEMAP_OPTIONS[0],
    [basemapId],
  );

  const setBasemapId = useCallback((nextId: string) => {
    setBasemapIdState(nextId);
    setBasemapLoadError(null);
    setLastExportCorsNotice(null);
  }, []);

  const updateHillshadeConfig = useCallback((patch: Partial<HillshadeConfig>) => {
    setHillshadeConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetHillshadeConfig = useCallback(() => {
    setHillshadeConfig({ ...DEFAULT_HILLSHADE_CONFIG });
    setBasemapOpacity(1);
  }, []);

  const registerMapSnapshotProvider = useCallback(
    (provider: (() => MapSnapshotResult) | null) => {
      mapSnapshotProviderRef.current = provider;
    },
    [],
  );

  const registerMapExtentProvider = useCallback(
    (provider: (() => MapExtentSnapshot | null) | null) => {
      mapExtentProviderRef.current = provider;
    },
    [],
  );

  const getCurrentMapExtent = useCallback((): MapExtentSnapshot | null => {
    return mapExtentProviderRef.current ? mapExtentProviderRef.current() : null;
  }, []);

  const captureCurrentMapSnapshot = useCallback((): MapSnapshotResult => {
    if (!mapSnapshotProviderRef.current) {
      return {
        ok: false,
        dataUrl: null,
        corsBlocked: false,
        warningMessage: 'El visor cartográfico no está activo en este momento.',
        basemapLabel: activeBasemap.label,
        attributionPlain: activeBasemap.attributionPlain,
        width: 0,
        height: 0,
      };
    }
    const result = mapSnapshotProviderRef.current();
    if (result.corsBlocked && result.warningMessage) {
      setLastExportCorsNotice(result.warningMessage);
    } else if (!result.corsBlocked) {
      setLastExportCorsNotice(null);
    }
    return result;
  }, [activeBasemap]);
  const [selectedCvegeo, setSelectedCvegeo] = useState<string | null>(null);
  const [selectionZoomNonce, setSelectionZoomNonce] = useState<number>(0);

  const [layerSettings, setLayerSettings] = useState<
    Record<CartographicLayerId, LayerVisualSettings>
  >(createInitialLayerSettings);
  const [progressiveLoadingEnabled, setProgressiveLoadingEnabled] = useState<boolean>(true);

  const [valueFilters, setValueFilters] = useState<ValueFilterOptions>(DEFAULT_VALUE_FILTERS);
  const [advancedRules, setAdvancedRules] = useState<AdvancedQueryRule[]>([]);
  const [queryCombinator, setQueryCombinator] = useState<'AND' | 'OR'>('AND');
  const [comparisonCvegeos, setComparisonCvegeos] = useState<string[]>([]);

  // Active sociodemographic data source (defaults to Censo de Población y Vivienda 2020 · ITER)
  const [activeSourceId, setActiveSourceIdState] =
    useState<InstitutionalSourceId>(DEFAULT_DATA_SOURCE_ID);
  const sourceLoadRequestRef = useRef<number>(0);
  const activeDataSource = useMemo(
    () => INSTITUTIONAL_SOURCES_BY_ID[activeSourceId],
    [activeSourceId],
  );
  const allowedTerritorialLevels = activeDataSource.interactiveTerritorialLevels;
  const activeSourceDomains = activeDataSource.thematicModules;

  // Loaded official datasets across all 4 ITER levels (nacional, entidad, municipio, localidad)
  const [tabularDatasets, setTabularDatasets] = useState<
    Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>
  >({});
  // Isolated on-demand store for INEGI Encuesta Intercensal 2025 (never loaded at initial boot)
  const [eic2025Datasets, setEic2025Datasets] = useState<
    Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>
  >({});
  const [eic2025Indicators, setEic2025Indicators] = useState<IndicatorDefinition[]>([]);
  const [eic2025Manifest, setEic2025Manifest] = useState<Eic2025Manifest | null>(null);
  const [eic2025LocalityAsset, setEic2025LocalityAsset] =
    useState<LoadedCartographicAsset | null>(null);
  const loadedEic2025MunEntitiesRef = useRef<Set<string>>(new Set());
  const loadedEic2025LocalitiesRef = useRef<boolean>(false);

  // Strictly isolated multi-level store for additional institutional sources (CSV/JSON on demand)
  const [externalDatasetsByLevel, setExternalDatasetsByLevel] = useState<
    Partial<Record<ExternalInstitutionalSourceId, Partial<Record<TerritorialLevel, LoadedExternalDataset>>>>
  >({});
  const [sourceLoadState, setSourceLoadState] = useState<SourceLoadState>({
    sourceId: DEFAULT_DATA_SOURCE_ID,
    status: 'ready',
    message: 'Fuente predeterminada activa: Censo de Población y Vivienda 2020 (INEGI · ITER).',
    loadedLevels: [],
  });
  const [mapLayers, setMapLayers] = useState<
    Partial<Record<GeometricLayerId, LoadedCartographicAsset>>
  >({});
  const [lastImportFeedback, setLastImportFeedback] = useState<ImportFeedback | null>(null);

  const [autoLoadState, setAutoLoadState] = useState<HostedIterAutoLoadState>({
    status: 'checking',
    message: 'Cargando automáticamente cartografía y Censo de Población y Vivienda 2020 (INEGI)...',
    checkedManifestPath: './data/iter2020/manifest.json',
    loadedFiles: [],
  });
  const [geoEditionMeta, setGeoEditionMeta] = useState<GeoEditionMetadata | null>(null);
  const [topologyDiagnostics, setTopologyDiagnostics] =
    useState<TopologyDiagnosticsReport | null>(null);
  const [temporalCompatibilityCatalog, setTemporalCompatibilityCatalog] =
    useState<TemporalCompatibilityCatalog | null>(null);
  // Default mode: match cartography to the statistical source reference year (MG 2020 for ITER 2020)
  const [cartographicEditionMode, setCartographicEditionMode] =
    useState<CartographicEditionMode>('source_matched');
  const [statisticalSourceYear, setStatisticalSourceYear] =
    useState<StatisticalSourceReferenceYear>(2020);
  const activeCartographicEdition = useMemo<CartographicEditionId>(
    () => resolveActiveCartographicEdition(cartographicEditionMode, statisticalSourceYear),
    [cartographicEditionMode, statisticalSourceYear],
  );
  const [cartographyEditionLabel, setCartographyEditionLabel] = useState<string>(
    'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
  );
  const [cartographySourceOrigin, setCartographySourceOrigin] = useState<
    'hosted' | 'live_inegi' | 'manual'
  >('hosted');
  const [officialAreasCatalog, setOfficialAreasCatalog] = useState<OfficialAreasCatalog | null>(
    null,
  );
  const [historicalPopSummary, setHistoricalPopSummary] =
    useState<HistoricalPopulationSummary | null>(null);
  const [historicalMunFiles, setHistoricalMunFiles] = useState<
    Record<string, StateMunicipalHistoricalFile>
  >({});
  const [densityCompareFromYear, setDensityCompareFromYear] = useState<number>(2010);
  const [densityCompareToYear, setDensityCompareToYear] = useState<number>(2020);
  const [isInitialBootLoading, setIsInitialBootLoading] = useState<boolean>(true);
  const [progressiveLoadingLabel, setProgressiveLoadingLabel] = useState<string | null>(null);
  const [mapZoomLevel, setMapZoomLevel] = useState<number>(5);

  const activeGeoScale = useMemo<CartographicDetailScale>(() => {
    if (filter.cveMun || filter.level === 'localidad' || mapZoomLevel >= 10) {
      return 'municipal';
    }
    if (filter.cveEnt || filter.level === 'municipio' || mapZoomLevel >= 7) {
      return 'estatal';
    }
    return 'nacional';
  }, [filter.cveEnt, filter.cveMun, filter.level, mapZoomLevel]);

  const post2020MunicipalitySet = useMemo(() => {
    const codes =
      temporalCompatibilityCatalog?.newlyCreatedPost2020.map((m) => m.cvegeo) ??
      geoEditionMeta?.census2020Correspondence?.post2020MunicipalitiesWithout2020Census ??
      topologyDiagnostics?.post2020Municipalities.map((m) => m.cvegeo) ??
      [];
    return new Set(codes);
  }, [temporalCompatibilityCatalog, geoEditionMeta, topologyDiagnostics]);

  const loadedMunIterEntitiesRef = useRef<Set<string>>(new Set());
  const loadedMunGeoScaleByEntityRef = useRef<Map<string, 'estatal' | 'municipal'>>(new Map());
  const loadedStatesScaleRef = useRef<'nacional' | 'estatal' | null>(null);
  const loadedCartographicEditionRef = useRef<CartographicEditionId | null>(null);
  const loadedLocMunicipalitiesRef = useRef<Set<string>>(new Set());

  const runHostedAutoLoad = useCallback(async () => {
    setIsInitialBootLoading(true);
    const bootEdition: CartographicEditionId = 'mg_2020';
    setAutoLoadState((prev) => ({
      ...prev,
      status: 'checking',
      message:
        'Cargando automáticamente Marco Geoestadístico 2020 (TopoJSON) y datos ITER 2020 oficiales del INEGI...',
    }));

    const [
      manifest,
      diagnostics,
      temporalCatalog,
      statesGeoResult,
      iterResult,
      areasCatalog,
      histSummary,
    ] = await Promise.all([
      fetchGeoManifest(),
      fetchTopologyDiagnostics(),
      fetchTemporalCompatibilityCatalog(),
      loadOfficialStatesCartography('nacional', bootEdition),
      attemptHostedIterAutoLoad(),
      loadOfficialAreasCatalog(bootEdition),
      loadHistoricalPopulationSummary(),
    ]);

    if (manifest) {
      setGeoEditionMeta(manifest);
    }
    if (diagnostics) {
      setTopologyDiagnostics(diagnostics);
    }
    if (temporalCatalog) {
      setTemporalCompatibilityCatalog(temporalCatalog);
    }
    if (areasCatalog) {
      setOfficialAreasCatalog(areasCatalog);
    }
    if (histSummary) {
      setHistoricalPopSummary(histSummary);
      setDensityCompareFromYear(histSummary.defaultFromYear ?? 2010);
      setDensityCompareToYear(histSummary.defaultToYear ?? 2020);
    }

    if (statesGeoResult.asset) {
      loadedStatesScaleRef.current = 'nacional';
      loadedCartographicEditionRef.current = bootEdition;
      setMapLayers((prev) => ({
        ...prev,
        entidades: statesGeoResult.asset!,
      }));
      setCartographyEditionLabel(
        statesGeoResult.editionLabel || getEditionDisplayMetadata(bootEdition).label,
      );
      setCartographySourceOrigin(statesGeoResult.sourceOrigin);
    }

    setAutoLoadState(iterResult.autoLoadState);
    if (Object.keys(iterResult.datasets).length > 0) {
      setTabularDatasets((prev) => {
        const next = { ...prev };
        for (const [scopeKey, ds] of Object.entries(iterResult.datasets)) {
          const scope = scopeKey as CensusTerritorialScope;
          if (ds) {
            next[scope] = mergeTabularDatasets(prev[scope], ds);
          }
        }
        return next;
      });
    }

    setIsInitialBootLoading(false);
  }, []);

  // Automatically load official 32-state MG 2020 TopoJSON + ITER 2020 on application startup
  useEffect(() => {
    void runHostedAutoLoad();
  }, [runHostedAutoLoad]);

  // Reload cartographic edition + matching geodesic surfaces cleanly when user switches between MG 2020 and MG dic. 2025
  useEffect(() => {
    if (!loadedCartographicEditionRef.current) return;
    if (loadedCartographicEditionRef.current === activeCartographicEdition) return;
    if (cartographySourceOrigin === 'manual') return;

    let cancelled = false;
    const editionMeta = getEditionDisplayMetadata(activeCartographicEdition);
    const desiredStateLod: 'nacional' | 'estatal' =
      activeGeoScale === 'nacional' ? 'nacional' : 'estatal';
    const desiredMunLod: 'estatal' | 'municipal' =
      activeGeoScale === 'municipal' ? 'municipal' : 'estatal';
    const activeEnt = filter.cveEnt;

    setProgressiveLoadingLabel(`Cambiando edición cartográfica a ${editionMeta.shortLabel}...`);
    loadedMunGeoScaleByEntityRef.current.clear();

    // If switching back to MG 2020 while a post-2020 municipality (e.g. 04013 Dzitbalché) is selected, step up to its state
    if (
      activeCartographicEdition === 'mg_2020' &&
      selectedCvegeo &&
      post2020MunicipalitySet.has(selectedCvegeo)
    ) {
      setSelectedCvegeo(activeEnt || null);
      setFilter((prev) => ({
        ...prev,
        cveMun: '',
        cveLoc: '',
      }));
    }

    void (async () => {
      try {
        const [newAreas, statesRes, munRes] = await Promise.all([
          loadOfficialAreasCatalog(activeCartographicEdition),
          loadOfficialStatesCartography(desiredStateLod, activeCartographicEdition),
          activeEnt
            ? loadOfficialMunicipalitiesForEntity(
                activeEnt,
                desiredMunLod,
                activeCartographicEdition,
              )
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        loadedCartographicEditionRef.current = activeCartographicEdition;
        if (newAreas) {
          setOfficialAreasCatalog(newAreas);
        }
        setCartographyEditionLabel(statesRes.editionLabel || editionMeta.label);
        setMapLayers((prev) => {
          const next: Partial<Record<GeometricLayerId, LoadedCartographicAsset>> = {
            ...prev,
          };
          if (statesRes.asset) {
            loadedStatesScaleRef.current = desiredStateLod;
            next.entidades = statesRes.asset;
          }
          if (activeEnt && munRes?.asset) {
            loadedMunGeoScaleByEntityRef.current.set(activeEnt, desiredMunLod);
            next.municipios = munRes.asset;
          } else {
            // Clear stale municipal geometries from the prior edition so editions NEVER mix
            delete next.municipios;
          }
          return next;
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeCartographicEdition,
    activeGeoScale,
    cartographySourceOrigin,
    filter.cveEnt,
    selectedCvegeo,
    post2020MunicipalitySet,
  ]);

  // Multi-scale LOD upgrade for federal entity outlines (nacional -> estatal TopoJSON when zoomed in)
  useEffect(() => {
    const desiredStateLod: 'nacional' | 'estatal' =
      activeGeoScale === 'nacional' ? 'nacional' : 'estatal';
    if (!loadedStatesScaleRef.current || loadedStatesScaleRef.current === desiredStateLod) return;
    if (loadedCartographicEditionRef.current !== activeCartographicEdition) return;
    // Do not overwrite manually imported custom state layers
    if (cartographySourceOrigin === 'manual') return;

    let cancelled = false;
    void (async () => {
      const res = await loadOfficialStatesCartography(desiredStateLod, activeCartographicEdition);
      if (cancelled || !res.asset) return;
      loadedStatesScaleRef.current = desiredStateLod;
      setMapLayers((prev) => ({
        ...prev,
        entidades: res.asset!,
      }));
    })();

    return () => {
      cancelled = true;
    };
  }, [activeGeoScale, cartographySourceOrigin, activeCartographicEdition]);

  // Automatically load municipal TopoJSON (multi-scale: estatal -> municipal full resolution) + ITER 2020
  useEffect(() => {
    const cveEnt = filter.cveEnt;
    if (!cveEnt) return;
    if (
      loadedCartographicEditionRef.current &&
      loadedCartographicEditionRef.current !== activeCartographicEdition
    ) {
      return;
    }

    const desiredMunLod: 'estatal' | 'municipal' =
      activeGeoScale === 'municipal' ? 'municipal' : 'estatal';
    const currentEntityLod = loadedMunGeoScaleByEntityRef.current.get(cveEnt);
    const needsIter = !loadedMunIterEntitiesRef.current.has(cveEnt);
    const needsGeo =
      !currentEntityLod || (currentEntityLod === 'estatal' && desiredMunLod === 'municipal');

    if (!needsIter && !needsGeo) return;

    let cancelled = false;
    const entName = FEDERAL_ENTITIES_BY_CODE[cveEnt]?.shortName ?? `Entidad ${cveEnt}`;
    setProgressiveLoadingLabel(
      desiredMunLod === 'municipal' && currentEntityLod === 'estatal'
        ? `Refinando geometría municipal de ${entName} (resolución máxima)...`
        : `Cargando municipios de ${entName}...`,
    );

    void (async () => {
      try {
        const [munGeoRes, munIterDs] = await Promise.all([
          needsGeo
            ? loadOfficialMunicipalitiesForEntity(cveEnt, desiredMunLod, activeCartographicEdition)
            : Promise.resolve(null),
          needsIter ? loadHostedMunicipalIterForEntity(cveEnt) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        if (munGeoRes?.asset) {
          loadedMunGeoScaleByEntityRef.current.set(cveEnt, desiredMunLod);
          setMapLayers((prev) => ({
            ...prev,
            municipios: mergeCartographicAssets(prev.municipios, munGeoRes.asset!),
          }));
          if (munGeoRes.editionLabel) {
            setCartographyEditionLabel(munGeoRes.editionLabel);
          }
        }
        if (munIterDs) {
          loadedMunIterEntitiesRef.current.add(cveEnt);
          setTabularDatasets((prev) => ({
            ...prev,
            municipio: mergeTabularDatasets(prev.municipio, munIterDs),
          }));
        }
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [filter.cveEnt, activeGeoScale, activeCartographicEdition]);

  // Automatically load official municipal historical population series (2000-2020) for selected entity
  useEffect(() => {
    const cveEnt = filter.cveEnt;
    if (!cveEnt || historicalMunFiles[cveEnt]) return;
    let cancelled = false;
    void loadStateMunicipalHistoricalPopulation(cveEnt).then((data) => {
      if (!cancelled && data) {
        setHistoricalMunFiles((prev) => ({ ...prev, [cveEnt]: data }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filter.cveEnt, historicalMunFiles]);

  // Automatically load urban & rural localities (cartography + census 2020) when a municipality is selected in ITER 2020
  useEffect(() => {
    const { cveEnt, cveMun } = filter;
    if (!cveEnt || !cveMun) return;
    if (activeSourceId !== 'inegi_iter_2020') return;
    if (!allowedTerritorialLevels.includes('localidad')) return;
    const munKey = buildMunicipioKey(cveEnt, cveMun);
    if (!munKey || loadedLocMunicipalitiesRef.current.has(munKey)) return;
    loadedLocMunicipalitiesRef.current.add(munKey);

    let cancelled = false;
    setProgressiveLoadingLabel(`Cargando localidades de ${munKey}...`);

    void (async () => {
      try {
        const [locGeoBundle, hostedLocIter] = await Promise.all([
          loadOfficialLocalitiesForMunicipality(cveEnt, cveMun),
          loadHostedLocalityIterForMunicipality(cveEnt, cveMun),
        ]);
        if (cancelled) return;

        if (locGeoBundle.urbanAsset || locGeoBundle.ruralAsset) {
          setMapLayers((prev) => ({
            ...prev,
            ...(locGeoBundle.urbanAsset
              ? {
                  localidades_urbanas: mergeCartographicAssets(
                    prev.localidades_urbanas,
                    locGeoBundle.urbanAsset,
                  ),
                }
              : {}),
            ...(locGeoBundle.ruralAsset
              ? {
                  localidades_rurales: mergeCartographicAssets(
                    prev.localidades_rurales,
                    locGeoBundle.ruralAsset,
                  ),
                }
              : {}),
          }));
        }

        const chosenLocCensus = hostedLocIter ?? locGeoBundle.wscatgeoCensusDataset;
        if (chosenLocCensus) {
          setTabularDatasets((prev) => ({
            ...prev,
            localidad: mergeTabularDatasets(prev.localidad, chosenLocCensus),
          }));
        }
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [filter.cveEnt, filter.cveMun, activeSourceId, allowedTerritorialLevels]);

  // On-demand per-entity municipal loader for INEGI Encuesta Intercensal 2025 (with SE, IC 90%, CV)
  useEffect(() => {
    if (activeSourceId !== 'inegi_intercensal_2025') return;
    const cveEnt = filter.cveEnt;
    if (!cveEnt || loadedEic2025MunEntitiesRef.current.has(cveEnt)) return;
    loadedEic2025MunEntitiesRef.current.add(cveEnt);

    let cancelled = false;
    const entName = FEDERAL_ENTITIES_BY_CODE[cveEnt]?.shortName ?? `Entidad ${cveEnt}`;
    setProgressiveLoadingLabel(`Cargando estimaciones municipales EIC 2025 de ${entName}...`);

    void (async () => {
      try {
        const munDs = await loadEic2025MunicipalitiesForEntity(cveEnt);
        if (cancelled) return;
        setEic2025Datasets((prev) => ({
          ...prev,
          municipio: mergeEic2025Datasets(prev.municipio, munDs),
        }));
      } catch {
        loadedEic2025MunEntitiesRef.current.delete(cveEnt);
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSourceId, filter.cveEnt]);

  // On-demand loader for all 233 published 50,000+ localities (values + official INEGI coordinates) in EIC 2025
  useEffect(() => {
    if (activeSourceId !== 'inegi_intercensal_2025') return;
    if (filter.level !== 'localidad') return;
    if (loadedEic2025LocalitiesRef.current) return;
    loadedEic2025LocalitiesRef.current = true;

    let cancelled = false;
    setProgressiveLoadingLabel(
      'Cargando 233 localidades de 50,000+ hab. (EIC 2025 · INEGI)...',
    );

    void (async () => {
      try {
        const [locDs, locGeo] = await Promise.all([
          loadEic2025Localities50k(),
          loadEic2025Localities50kGeo(),
        ]);
        if (cancelled) return;
        setEic2025Datasets((prev) => ({
          ...prev,
          localidad: locDs,
        }));
        if (locGeo) {
          setEic2025LocalityAsset(locGeo);
        }
      } catch {
        loadedEic2025LocalitiesRef.current = false;
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSourceId, filter.level]);

  // Route locality geometry cleanly so EIC 2025 displays its 233 50k+ localities without affecting ITER 2020 layers
  const effectiveMapLayers = useMemo<Partial<Record<GeometricLayerId, LoadedCartographicAsset>>>(
    () => {
      if (activeSourceId === 'inegi_intercensal_2025') {
        return {
          entidades: mapLayers.entidades,
          municipios: mapLayers.municipios,
          localidades_urbanas: eic2025LocalityAsset ?? undefined,
          localidades_rurales: undefined,
        };
      }
      return mapLayers;
    },
    [activeSourceId, mapLayers, eic2025LocalityAsset],
  );

  const cartographyLayers = useMemo<Partial<Record<TerritorialLevel, LoadedCartographyLayer>>>(
    () => ({
      entidad: assetToLegacyLayer(effectiveMapLayers.entidades, 'entidad'),
      municipio: assetToLegacyLayer(effectiveMapLayers.municipios, 'municipio'),
      localidad: assetToLegacyLayer(
        effectiveMapLayers.localidades_urbanas ?? effectiveMapLayers.localidades_rurales,
        'localidad',
      ),
    }),
    [effectiveMapLayers],
  );

  // Backward-compatible summary of the most relevant loaded external dataset per institutional source
  const externalDatasets = useMemo<
    Partial<Record<ExternalInstitutionalSourceId, LoadedExternalDataset>>
  >(() => {
    const summary: Partial<Record<ExternalInstitutionalSourceId, LoadedExternalDataset>> = {};
    for (const [srcId, byLevel] of Object.entries(externalDatasetsByLevel) as Array<
      [
        ExternalInstitutionalSourceId,
        Partial<Record<TerritorialLevel, LoadedExternalDataset>> | undefined,
      ]
    >) {
      if (!byLevel) continue;
      const candidate =
        byLevel[filter.level] ?? byLevel.municipio ?? byLevel.entidad ?? byLevel.localidad;
      if (candidate) {
        summary[srcId] = candidate;
      }
    }
    return summary;
  }, [externalDatasetsByLevel, filter.level]);

  // Active tabular dataset map routed dynamically by selected institutional data source
  const activeSourceTabularDatasets = useMemo<
    Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>
  >(() => {
    if (activeSourceId === 'inegi_iter_2020') {
      return tabularDatasets;
    }
    if (activeSourceId === 'inegi_intercensal_2025') {
      return eic2025Datasets;
    }
    return buildTabularMapFromExternalDatasets(externalDatasetsByLevel[activeSourceId]);
  }, [activeSourceId, tabularDatasets, eic2025Datasets, externalDatasetsByLevel]);

  const activeTabularDataset = activeSourceTabularDatasets[filter.level] ?? null;
  const nationalRecord = activeSourceTabularDatasets.nacional?.records[0] ?? null;
  const activeCartographyLayer = cartographyLayers[filter.level] ?? null;

  const geometryVerification = useMemo(
    () => verifyStateMunicipalCoincidence(effectiveMapLayers.entidades, effectiveMapLayers.municipios),
    [effectiveMapLayers.entidades, effectiveMapLayers.municipios],
  );

  const linkageReport = useMemo(
    () => evaluateCensusGeometryLinkage(activeSourceTabularDatasets, effectiveMapLayers),
    [activeSourceTabularDatasets, effectiveMapLayers],
  );

  // Dynamic indicator catalog synchronized to the active institutional data source & loaded CSV/JSON columns
  const availableIndicators = useMemo<IndicatorDefinition[]>(() => {
    return buildIndicatorsForDataSource(
      activeDataSource,
      tabularDatasets,
      activeSourceId === 'inegi_iter_2020' || activeSourceId === 'inegi_intercensal_2025'
        ? undefined
        : externalDatasetsByLevel[activeSourceId],
      activeSourceId === 'inegi_intercensal_2025' ? eic2025Indicators : undefined,
    );
  }, [activeDataSource, activeSourceId, tabularDatasets, externalDatasetsByLevel, eic2025Indicators]);

  const activeIndicator = useMemo<IndicatorDefinition>(() => {
    return (
      availableIndicators.find((item) => item.code === indicatorCode) ??
      availableIndicators[0] ??
      INDICATORS_BY_CODE['POBTOT']
    );
  }, [availableIndicators, indicatorCode]);

  const temporalDiagnostics = useMemo(
    () =>
      evaluateTemporalCompatibility({
        catalog: temporalCompatibilityCatalog,
        editionMode: cartographicEditionMode,
        activeEditionId: activeCartographicEdition,
        statisticalSourceYear,
        tabularDatasets: activeSourceTabularDatasets,
        mapLayers: effectiveMapLayers,
        selectedCveEnt: filter.cveEnt,
      }),
    [
      temporalCompatibilityCatalog,
      cartographicEditionMode,
      activeCartographicEdition,
      statisticalSourceYear,
      activeSourceTabularDatasets,
      effectiveMapLayers,
      filter.cveEnt,
    ],
  );

  const areaKm2Lookup = useMemo(
    () => buildOfficialAreaKm2Lookup(effectiveMapLayers, officialAreasCatalog),
    [effectiveMapLayers, officialAreasCatalog],
  );
  const ambitoLookup = useMemo(
    () => buildOfficialAmbitoLookup(effectiveMapLayers),
    [effectiveMapLayers],
  );
  const historicalPopLookup = useMemo(
    () => buildHistoricalPopulationLookup(historicalPopSummary, historicalMunFiles),
    [historicalPopSummary, historicalMunFiles],
  );
  const availableDensityYears = useMemo(
    () => historicalPopSummary?.years ?? [2000, 2005, 2010, 2020],
    [historicalPopSummary],
  );
  const metricContext = useMemo(
    () => ({
      areaKm2Lookup,
      historicalPopLookup,
      densityCompareFromYear,
      densityCompareToYear,
      densityIncompatibleCvegeos: temporalDiagnostics.densityIncompatibleCvegeos,
      excludedFromExactCalcCvegeos: temporalDiagnostics.excludedFromExactCalcCvegeos,
    }),
    [
      areaKm2Lookup,
      historicalPopLookup,
      densityCompareFromYear,
      densityCompareToYear,
      temporalDiagnostics.densityIncompatibleCvegeos,
      temporalDiagnostics.excludedFromExactCalcCvegeos,
    ],
  );

  const canUsePercentageMode = useMemo(
    () => isPercentageModeValid(activeIndicator),
    [activeIndicator],
  );
  const effectiveValueMode = useMemo(
    () => getEffectiveValueMode(activeIndicator, valueMode),
    [activeIndicator, valueMode],
  );
  const effectiveFormat = useMemo(
    () => getEffectiveIndicatorFormat(activeIndicator, valueMode),
    [activeIndicator, valueMode],
  );
  const effectiveUnit = useMemo(
    () => getEffectiveIndicatorUnit(activeIndicator, valueMode, metricContext),
    [activeIndicator, valueMode, metricContext],
  );

  const availableMunicipalities = useMemo(() => {
    const seen = new Map<string, { cveMun: string; cvegeo: string; name: string }>();
    const tabularSources = [
      ...(activeSourceTabularDatasets.municipio?.records ?? []),
      ...(activeSourceTabularDatasets.localidad?.records ?? []),
    ];
    for (const rec of tabularSources) {
      if (filter.cveEnt && rec.cveEnt !== filter.cveEnt) continue;
      if (rec.cveMun && rec.cveMun !== '000') {
        const fullKey = buildMunicipioKey(rec.cveEnt, rec.cveMun);
        if (!seen.has(fullKey)) {
          seen.set(fullKey, {
            cveMun: rec.cveMun,
            cvegeo: fullKey,
            name: rec.municipalityName ?? rec.name,
          });
        }
      }
    }
    if (mapLayers.municipios) {
      for (const feat of mapLayers.municipios.indexedFeatures) {
        if (filter.cveEnt && feat.cveEnt !== filter.cveEnt) continue;
        if (feat.cveMun && feat.cveMun !== '000') {
          const fullKey = buildMunicipioKey(feat.cveEnt, feat.cveMun);
          if (!seen.has(fullKey)) {
            seen.set(fullKey, {
              cveMun: feat.cveMun,
              cvegeo: fullKey,
              name: feat.name,
            });
          }
        }
      }
    }
    // Include official Veracruz reference keys for initial validation when Veracruz (30) is selected
    if (filter.cveEnt === '30') {
      for (const target of VERACRUZ_VALIDATION_TARGETS) {
        if (target.level === 'municipio' && target.cveMun && !seen.has(target.cvegeo)) {
          seen.set(target.cvegeo, {
            cveMun: target.cveMun,
            cvegeo: target.cvegeo,
            name: target.name,
          });
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name, 'es-MX'));
  }, [
    activeSourceTabularDatasets.municipio,
    activeSourceTabularDatasets.localidad,
    mapLayers.municipios,
    filter.cveEnt,
  ]);

  const availableLocalities = useMemo(() => {
    if (!allowedTerritorialLevels.includes('localidad')) return [];
    const seen = new Map<string, { cveLoc: string; cvegeo: string; name: string }>();
    const tabularSource = activeSourceTabularDatasets.localidad?.records ?? [];
    for (const rec of tabularSource) {
      if (filter.cveEnt && rec.cveEnt !== filter.cveEnt) continue;
      if (filter.cveMun && rec.cveMun !== filter.cveMun) continue;
      if (rec.cveLoc && rec.cveLoc !== '0000' && rec.cveLoc !== '9998' && rec.cveLoc !== '9999') {
        const fullKey = buildLocalidadKey(rec.cveEnt, rec.cveMun, rec.cveLoc);
        if (!seen.has(fullKey)) {
          seen.set(fullKey, { cveLoc: rec.cveLoc, cvegeo: fullKey, name: rec.name });
        }
      }
    }
    const geoLocs = [
      ...(effectiveMapLayers.localidades_urbanas?.indexedFeatures ?? []),
      ...(effectiveMapLayers.localidades_rurales?.indexedFeatures ?? []),
    ];
    for (const feat of geoLocs) {
      if (filter.cveEnt && feat.cveEnt !== filter.cveEnt) continue;
      if (filter.cveMun && feat.cveMun !== filter.cveMun) continue;
      if (
        feat.cveLoc &&
        feat.cveLoc !== '0000' &&
        feat.cveLoc !== '9998' &&
        feat.cveLoc !== '9999'
      ) {
        const fullKey = buildLocalidadKey(feat.cveEnt, feat.cveMun, feat.cveLoc);
        if (!seen.has(fullKey)) {
          seen.set(fullKey, { cveLoc: feat.cveLoc, cvegeo: fullKey, name: feat.name });
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name, 'es-MX'));
  }, [
    allowedTerritorialLevels,
    activeSourceTabularDatasets.localidad,
    effectiveMapLayers.localidades_urbanas,
    effectiveMapLayers.localidades_rurales,
    filter.cveEnt,
    filter.cveMun,
  ]);

  // Unified searchable territorial index (by official CVEGEO and accent-insensitive name)
  const territorialSearchIndex = useMemo<TerritorialSearchItem[]>(() => {
    const items = new Map<string, TerritorialSearchItem>();

    const entCensusSet = new Set(
      (activeSourceTabularDatasets.entidad?.records ?? []).map((r) => r.cvegeo),
    );
    const munCensusSet = new Set(
      (activeSourceTabularDatasets.municipio?.records ?? []).map((r) => r.cvegeo),
    );
    const locCensusSet = new Set(
      (activeSourceTabularDatasets.localidad?.records ?? []).map((r) => r.cvegeo),
    );

    const entGeoSet = new Set(
      (effectiveMapLayers.entidades?.indexedFeatures ?? []).map((f) => f.cvegeo),
    );
    const munGeoSet = new Set(
      (effectiveMapLayers.municipios?.indexedFeatures ?? []).map((f) => f.cvegeo),
    );
    const locGeoSet = new Set([
      ...(effectiveMapLayers.localidades_urbanas?.indexedFeatures ?? []).map((f) => f.cvegeo),
      ...(effectiveMapLayers.localidades_rurales?.indexedFeatures ?? []).map((f) => f.cvegeo),
    ]);

    // 1. All 32 official federal entities
    if (allowedTerritorialLevels.includes('entidad')) {
      for (const ent of Object.values(FEDERAL_ENTITIES_BY_CODE)) {
        items.set(ent.cveEnt, {
          cvegeo: ent.cveEnt,
          cveEnt: ent.cveEnt,
          cveMun: '',
          cveLoc: '',
          name: ent.name,
          contextLabel: 'Entidad federativa',
          level: 'entidad',
          hasCensus: entCensusSet.has(ent.cveEnt),
          hasGeometry: entGeoSet.has(ent.cveEnt),
        });
      }
    }

    // 2. Municipal keys & geometry features (when allowed by active data source)
    if (allowedTerritorialLevels.includes('municipio')) {
      for (const target of VERACRUZ_VALIDATION_TARGETS) {
        if (target.level === 'municipio' && target.cveMun) {
          items.set(target.cvegeo, {
            cvegeo: target.cvegeo,
            cveEnt: target.cveEnt,
            cveMun: target.cveMun,
            cveLoc: '',
            name: target.name,
            contextLabel: 'Municipio · Veracruz de Ignacio de la Llave',
            level: 'municipio',
            hasCensus: munCensusSet.has(target.cvegeo),
            hasGeometry: munGeoSet.has(target.cvegeo),
          });
        }
      }

      for (const rec of activeSourceTabularDatasets.municipio?.records ?? []) {
        const entName = FEDERAL_ENTITIES_BY_CODE[rec.cveEnt]?.shortName ?? `Ent. ${rec.cveEnt}`;
        items.set(rec.cvegeo, {
          cvegeo: rec.cvegeo,
          cveEnt: rec.cveEnt,
          cveMun: rec.cveMun ?? rec.cvegeo.slice(2, 5),
          cveLoc: '',
          name: rec.name,
          contextLabel: `Municipio · ${entName}`,
          level: 'municipio',
          hasCensus: true,
          hasGeometry: munGeoSet.has(rec.cvegeo),
        });
      }
      for (const feat of mapLayers.municipios?.indexedFeatures ?? []) {
        if (!feat.cvegeo || items.has(feat.cvegeo)) continue;
        const entName = FEDERAL_ENTITIES_BY_CODE[feat.cveEnt]?.shortName ?? `Ent. ${feat.cveEnt}`;
        items.set(feat.cvegeo, {
          cvegeo: feat.cvegeo,
          cveEnt: feat.cveEnt,
          cveMun: feat.cveMun,
          cveLoc: '',
          name: feat.name,
          contextLabel: `Municipio · ${entName}`,
          level: 'municipio',
          hasCensus: munCensusSet.has(feat.cvegeo),
          hasGeometry: true,
        });
      }
    }

    // 3. Locality keys & geometry features (only when allowed by active data source)
    if (allowedTerritorialLevels.includes('localidad')) {
      for (const rec of activeSourceTabularDatasets.localidad?.records ?? []) {
        const entName = FEDERAL_ENTITIES_BY_CODE[rec.cveEnt]?.shortName ?? `Ent. ${rec.cveEnt}`;
        const munCtx = rec.municipalityName ? `${rec.municipalityName}, ${entName}` : entName;
        items.set(rec.cvegeo, {
          cvegeo: rec.cvegeo,
          cveEnt: rec.cveEnt,
          cveMun: rec.cveMun ?? rec.cvegeo.slice(2, 5),
          cveLoc: rec.cveLoc ?? rec.cvegeo.slice(5, 9),
          name: rec.name,
          contextLabel: `Localidad · ${munCtx}`,
          level: 'localidad',
          hasCensus: true,
          hasGeometry: locGeoSet.has(rec.cvegeo),
        });
      }
      for (const feat of [
        ...(effectiveMapLayers.localidades_urbanas?.indexedFeatures ?? []),
        ...(effectiveMapLayers.localidades_rurales?.indexedFeatures ?? []),
      ]) {
        if (!feat.cvegeo || items.has(feat.cvegeo)) continue;
        const entName = FEDERAL_ENTITIES_BY_CODE[feat.cveEnt]?.shortName ?? `Ent. ${feat.cveEnt}`;
        items.set(feat.cvegeo, {
          cvegeo: feat.cvegeo,
          cveEnt: feat.cveEnt,
          cveMun: feat.cveMun,
          cveLoc: feat.cveLoc,
          name: feat.name,
          contextLabel: `Localidad · ${entName}`,
          level: 'localidad',
          hasCensus: locCensusSet.has(feat.cvegeo),
          hasGeometry: true,
        });
      }
    }

    return Array.from(items.values());
  }, [
    allowedTerritorialLevels,
    activeSourceTabularDatasets.entidad,
    activeSourceTabularDatasets.municipio,
    activeSourceTabularDatasets.localidad,
    effectiveMapLayers.entidades,
    effectiveMapLayers.municipios,
    effectiveMapLayers.localidades_urbanas,
    effectiveMapLayers.localidades_rurales,
  ]);

  const searchTerritories = useCallback(
    (rawQuery: string, limit = 16): TerritorialSearchItem[] => {
      const clean = rawQuery.trim();
      if (!clean) return [];
      const norm = normalizeSearchText(clean);
      const isNumeric = /^\d+$/.test(clean);

      const matches: Array<{ item: TerritorialSearchItem; score: number }> = [];
      for (const item of territorialSearchIndex) {
        let score = 0;
        if (item.cvegeo === clean) {
          score = 100;
        } else if (isNumeric && item.cvegeo.startsWith(clean)) {
          score = 80 - (item.cvegeo.length - clean.length);
        } else {
          const normName = normalizeSearchText(item.name);
          if (normName === norm) score = 95;
          else if (normName.startsWith(norm)) score = 75;
          else if (normName.includes(norm)) score = 55;
          else if (item.cvegeo.includes(clean)) score = 45;
        }

        if (score > 0) {
          // Slight boost for exact level clarity (entidad > municipio > localidad on ties)
          const tierBonus = item.level === 'entidad' ? 2 : item.level === 'municipio' ? 1 : 0;
          matches.push({ item, score: score + tierBonus });
        }
      }

      matches.sort((a, b) => b.score - a.score || a.item.cvegeo.localeCompare(b.item.cvegeo));
      return matches.slice(0, limit).map((m) => m.item);
    },
    [territorialSearchIndex],
  );

  const scopeRecords = useMemo(() => {
    if (!activeTabularDataset) return [];
    return filterCensusRecords(activeTabularDataset.records, filter);
  }, [activeTabularDataset, filter]);

  const filteredRecords = useMemo(() => {
    if (scopeRecords.length === 0) return [];
    return applyResolvedAnalyticalFilters(
      scopeRecords,
      activeIndicator,
      effectiveValueMode,
      valueFilters,
      advancedRules,
      queryCombinator,
      metricContext,
    );
  }, [
    scopeRecords,
    activeIndicator,
    effectiveValueMode,
    valueFilters,
    advancedRules,
    queryCombinator,
    metricContext,
  ]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (valueFilters.searchText.trim()) count += 1;
    if (valueFilters.minValue.trim()) count += 1;
    if (valueFilters.maxValue.trim()) count += 1;
    if (valueFilters.excludeMissing) count += 1;
    count += advancedRules.filter((r) => r.value.trim() !== '').length;
    return count;
  }, [valueFilters, advancedRules]);

  const statistics = useMemo(() => {
    if (filteredRecords.length === 0) return null;
    return computeResolvedDescriptiveStatistics(
      filteredRecords,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
  }, [filteredRecords, activeIndicator, effectiveValueMode, metricContext]);

  const scopeWeightedMetric = useMemo(() => {
    if (filteredRecords.length === 0) return null;
    return computeScopeWeightedMetric(
      filteredRecords,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
  }, [filteredRecords, activeIndicator, effectiveValueMode, metricContext]);

  const classBreaks = useMemo(() => {
    if (filteredRecords.length === 0) return [];
    const values = filteredRecords.map(
      (rec) => resolveIndicatorMetric(rec, activeIndicator, effectiveValueMode, metricContext).value,
    );
    return computeClassBreaks(
      values,
      classificationMethod,
      classCount,
      colorRampId,
      effectiveFormat,
    );
  }, [
    filteredRecords,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    metricContext,
    classificationMethod,
    classCount,
    colorRampId,
  ]);

  const ranking = useMemo(() => {
    if (filteredRecords.length === 0) return [];
    return computeResolvedTerritorialRanking(
      filteredRecords,
      activeIndicator,
      effectiveValueMode,
      rankingOrder,
      metricContext,
    );
  }, [filteredRecords, activeIndicator, effectiveValueMode, rankingOrder, metricContext]);

  const valueLookup = useMemo(() => {
    return buildResolvedValueLookup(
      filteredRecords,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
  }, [filteredRecords, activeIndicator, effectiveValueMode, metricContext]);

  const cellStatusLookup = useMemo(() => {
    return buildResolvedCellStatusLookup(
      filteredRecords,
      activeIndicator,
      effectiveValueMode,
      metricContext,
    );
  }, [filteredRecords, activeIndicator, effectiveValueMode, metricContext]);

  // Strictly resolve selectedRecord by exact CVEGEO length (2 -> entidad, 5 -> municipio, 9 -> localidad)
  const selectedRecord = useMemo(() => {
    if (!selectedCvegeo) return null;
    const parsed = parseCvegeoHierarchy(selectedCvegeo);
    if (!parsed) {
      return (
        filteredRecords.find((r) => r.cvegeo === selectedCvegeo) ??
        scopeRecords.find((r) => r.cvegeo === selectedCvegeo) ??
        null
      );
    }
    const levelDataset = activeSourceTabularDatasets[parsed.level];
    return levelDataset?.records.find((r) => r.cvegeo === selectedCvegeo) ?? null;
  }, [selectedCvegeo, activeSourceTabularDatasets, filteredRecords, scopeRecords]);

  // Strictly resolve selected official geometry by exact CVEGEO
  const selectedGeoFeature = useMemo<IndexedGeoFeature | null>(() => {
    if (!selectedCvegeo) return null;
    const parsed = parseCvegeoHierarchy(selectedCvegeo);
    if (!parsed) return null;
    if (parsed.level === 'entidad') {
      return (
        effectiveMapLayers.entidades?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ??
        null
      );
    }
    if (parsed.level === 'municipio') {
      return (
        effectiveMapLayers.municipios?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ??
        null
      );
    }
    return (
      effectiveMapLayers.localidades_urbanas?.indexedFeatures.find(
        (f) => f.cvegeo === selectedCvegeo,
      ) ??
      effectiveMapLayers.localidades_rurales?.indexedFeatures.find(
        (f) => f.cvegeo === selectedCvegeo,
      ) ??
      null
    );
  }, [
    selectedCvegeo,
    effectiveMapLayers.entidades,
    effectiveMapLayers.municipios,
    effectiveMapLayers.localidades_urbanas,
    effectiveMapLayers.localidades_rurales,
  ]);

  const selectedTerritoryMeta = useMemo(() => {
    if (!selectedCvegeo) return null;
    const parsed = parseCvegeoHierarchy(selectedCvegeo);
    const searchEntry = territorialSearchIndex.find((item) => item.cvegeo === selectedCvegeo);
    const name =
      selectedRecord?.name ??
      selectedGeoFeature?.name ??
      searchEntry?.name ??
      `Territorio ${selectedCvegeo}`;
    const level = parsed?.level ?? filter.level;
    const hasCensus = Boolean(selectedRecord);
    const hasGeometry = Boolean(selectedGeoFeature);
    const temporalIssue = temporalDiagnostics.issuesByCvegeo[selectedCvegeo] ?? null;
    const isPost2020Municipality =
      level === 'municipio' &&
      (temporalIssue?.category === 'nueva_creacion' || post2020MunicipalitySet.has(selectedCvegeo));
    let linkageWarning: string | null = null;
    if (temporalIssue?.renderAsIncompatibleHatch) {
      linkageWarning = `${INCOMPATIBLE_TERRITORIAL_LABEL}. ${temporalIssue.reason} Se preserva su geometría oficial en tramado diagonal gris sin asignar 0 ni duplicar datos de su municipio de origen.`;
    } else if (temporalIssue) {
      linkageWarning = `${temporalIssue.categoryLabel}: ${temporalIssue.reason}`;
    } else if (isPost2020Municipality && !hasCensus) {
      linkageWarning = `${INCOMPATIBLE_TERRITORIAL_LABEL} (${selectedCvegeo} · ${cartographyEditionLabel}). Se preserva su geometría oficial sin asignar datos del Censo 2020 ni valor 0.`;
    } else if (hasCensus && !hasGeometry) {
      linkageWarning = `Sin geometría oficial cargada para la clave geoestadística ${selectedCvegeo}.`;
    } else if (!hasCensus && hasGeometry) {
      linkageWarning = `Geometría oficial localizada, pero sin registro estadístico coincidente en ${activeDataSource.acronym} (${activeDataSource.referenceYearLabel}) para ${selectedCvegeo}.`;
    } else if (!hasCensus && !hasGeometry) {
      linkageWarning = `Clave ${selectedCvegeo} seleccionada sin tabulado estadístico ni geometría oficial cargados para este nivel.`;
    }
    return {
      cvegeo: selectedCvegeo,
      cveEnt: parsed?.cveEnt ?? '',
      cveMun: parsed?.cveMun ?? '',
      cveLoc: parsed?.cveLoc ?? '',
      level,
      name,
      hasCensus,
      hasGeometry,
      isPost2020Municipality,
      temporalIssue,
      linkageWarning,
    };
  }, [
    selectedCvegeo,
    selectedRecord,
    selectedGeoFeature,
    territorialSearchIndex,
    filter.level,
    post2020MunicipalitySet,
    cartographyEditionLabel,
    temporalDiagnostics.issuesByCvegeo,
    activeDataSource.acronym,
    activeDataSource.referenceYearLabel,
  ]);

  const comparisonRecords = useMemo(() => {
    if (comparisonCvegeos.length === 0) return [];
    const lookup = new Map(scopeRecords.map((r) => [r.cvegeo, r]));
    return comparisonCvegeos
      .map((key) => lookup.get(key))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }, [comparisonCvegeos, scopeRecords]);

  const scopeLabel = useMemo(() => {
    if (!filter.cveEnt) {
      if (activeSourceId === 'inegi_intercensal_2025' && filter.level === 'localidad') {
        return 'República Mexicana (233 localidades de 50,000+ hab. · EIC 2025)';
      }
      return 'República Mexicana (32 entidades)';
    }
    const ent = FEDERAL_ENTITIES_BY_CODE[filter.cveEnt];
    const entLabel = ent ? ent.name : `Entidad ${filter.cveEnt}`;
    if (filter.level === 'entidad' || !filter.cveMun) return entLabel;
    const mun = availableMunicipalities.find((m) => m.cveMun === filter.cveMun);
    const munLabel = mun ? mun.name : `Municipio ${filter.cveMun}`;
    if (filter.level === 'municipio' || !filter.cveLoc) return `${entLabel} / ${munLabel}`;
    const loc = availableLocalities.find((l) => l.cveLoc === filter.cveLoc);
    return `${entLabel} / ${munLabel} / ${loc?.name ?? `Localidad ${filter.cveLoc}`}`;
  }, [activeSourceId, filter, availableMunicipalities, availableLocalities]);

  // Active target record for thematic demographic & social module profiles
  const profileTargetRecord = useMemo(() => {
    if (selectedRecord) return selectedRecord;
    if (filter.cveEnt && filter.cveMun) {
      const munKey = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      const munRec = activeSourceTabularDatasets.municipio?.records.find(
        (r) => r.cvegeo === munKey,
      );
      if (munRec) return munRec;
    }
    if (filter.cveEnt) {
      const entRec = activeSourceTabularDatasets.entidad?.records.find(
        (r) => r.cvegeo === filter.cveEnt,
      );
      if (entRec) return entRec;
    }
    return nationalRecord;
  }, [selectedRecord, filter.cveEnt, filter.cveMun, activeSourceTabularDatasets, nationalRecord]);

  const isSurveySource = activeDataSource.statisticalNature === 'encuesta_probabilistica';

  const activePrecisionDetail = useMemo<StatisticalPrecisionDetail | null>(() => {
    if (!isSurveySource || effectiveValueMode !== 'absolute') return null;
    return resolveRecordPrecision(
      profileTargetRecord,
      activeIndicator.code,
      activeDataSource.confidenceLevelPercent ?? 90,
    );
  }, [
    isSurveySource,
    effectiveValueMode,
    profileTargetRecord,
    activeIndicator.code,
    activeDataSource.confidenceLevelPercent,
  ]);

  const scopePrecisionSummary = useMemo<ScopePrecisionSummary | null>(() => {
    if (!isSurveySource || effectiveValueMode !== 'absolute') return null;
    return computeScopePrecisionSummary(
      filteredRecords,
      activeIndicator.code,
      activeDataSource.confidenceLevelPercent ?? 90,
    );
  }, [
    isSurveySource,
    effectiveValueMode,
    filteredRecords,
    activeIndicator.code,
    activeDataSource.confidenceLevelPercent,
  ]);

  const precisionLookup = useMemo<Record<string, StatisticalPrecisionDetail | null>>(() => {
    if (!isSurveySource || effectiveValueMode !== 'absolute') return {};
    const conf = activeDataSource.confidenceLevelPercent ?? 90;
    const map: Record<string, StatisticalPrecisionDetail | null> = {};
    for (const rec of filteredRecords) {
      map[rec.cvegeo] = resolveRecordPrecision(rec, activeIndicator.code, conf);
    }
    return map;
  }, [
    isSurveySource,
    effectiveValueMode,
    filteredRecords,
    activeIndicator.code,
    activeDataSource.confidenceLevelPercent,
  ]);

  const profileTargetLabel = useMemo(() => {
    if (!profileTargetRecord) return 'Sin territorio cargado';
    if (profileTargetRecord.level === 'nacional') {
      return 'Estados Unidos Mexicanos (Total nacional · 00)';
    }
    return `${profileTargetRecord.name} (${profileTargetRecord.cvegeo})`;
  }, [profileTargetRecord]);

  const urbanRuralDistribution = useMemo(() => {
    const targetEnt =
      profileTargetRecord?.level === 'nacional'
        ? ''
        : (profileTargetRecord?.cveEnt ?? filter.cveEnt);
    const targetMun =
      profileTargetRecord?.level === 'municipio' || profileTargetRecord?.level === 'localidad'
        ? (profileTargetRecord.cveMun ?? filter.cveMun)
        : filter.cveMun;
    return computeUrbanRuralDistribution(
      activeSourceTabularDatasets.localidad?.records ?? [],
      ambitoLookup,
      targetEnt,
      targetMun,
    );
  }, [
    activeSourceTabularDatasets.localidad,
    ambitoLookup,
    profileTargetRecord,
    filter.cveEnt,
    filter.cveMun,
  ]);

  const temporalIssueReasonsByCvegeo = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [cve, issue] of Object.entries(temporalDiagnostics.issuesByCvegeo)) {
      map[cve] = issue.reason;
    }
    return map;
  }, [temporalDiagnostics.issuesByCvegeo]);

  const demographyProfile = useMemo(
    () =>
      buildDemographyProfile(
        profileTargetRecord,
        areaKm2Lookup,
        urbanRuralDistribution,
        temporalDiagnostics.densityIncompatibleCvegeos,
      ),
    [
      profileTargetRecord,
      areaKm2Lookup,
      urbanRuralDistribution,
      temporalDiagnostics.densityIncompatibleCvegeos,
    ],
  );
  const densityAnalysis = useMemo(
    () =>
      buildDensityAnalysisBundle({
        targetRecord: profileTargetRecord,
        targetLabel: profileTargetLabel,
        scopeRecords: filteredRecords,
        stateRecords: activeSourceTabularDatasets.entidad?.records ?? [],
        nationalRecord,
        activeCveEnt: filter.cveEnt,
        areaKm2Lookup,
        historicalPopLookup,
        availableYears: availableDensityYears,
        compareFromYear: densityCompareFromYear,
        compareToYear: densityCompareToYear,
        densityIncompatibleCvegeos: temporalDiagnostics.densityIncompatibleCvegeos,
        temporalIssueReasonsByCvegeo,
        externalPartialCoverageNotice: temporalDiagnostics.partialCoverage.reason,
        externalPartialCoverageExcludedCount: temporalDiagnostics.partialCoverage.excludedCount,
        activeCartographicEditionLabel: temporalDiagnostics.activeEditionLabel,
      }),
    [
      profileTargetRecord,
      profileTargetLabel,
      filteredRecords,
      activeSourceTabularDatasets.entidad,
      nationalRecord,
      filter.cveEnt,
      areaKm2Lookup,
      historicalPopLookup,
      availableDensityYears,
      densityCompareFromYear,
      densityCompareToYear,
      temporalDiagnostics.densityIncompatibleCvegeos,
      temporalIssueReasonsByCvegeo,
      temporalDiagnostics.partialCoverage.reason,
      temporalDiagnostics.partialCoverage.excludedCount,
      temporalDiagnostics.activeEditionLabel,
    ],
  );
  const educationProfile = useMemo(
    () => buildEducationProfile(profileTargetRecord),
    [profileTargetRecord],
  );
  const indigenousAfroProfile = useMemo(
    () => buildIndigenousAfroProfile(profileTargetRecord),
    [profileTargetRecord],
  );
  const migrationProfile = useMemo(
    () => buildMigrationProfile(profileTargetRecord),
    [profileTargetRecord],
  );
  const disabilityProfile = useMemo(
    () => buildDisabilityProfile(profileTargetRecord),
    [profileTargetRecord],
  );
  const economyProfile = useMemo(
    () => buildEconomyEmploymentProfile(profileTargetRecord),
    [profileTargetRecord],
  );
  const healthProfile = useMemo(
    () => buildHealthProfile(profileTargetRecord),
    [profileTargetRecord],
  );

  const toggleLayerVisibility = useCallback((layerId: CartographicLayerId) => {
    setLayerSettings((prev) => ({
      ...prev,
      [layerId]: {
        ...prev[layerId],
        visible: !prev[layerId].visible,
      },
    }));
  }, []);

  const setLayerOpacityFor = useCallback((layerId: CartographicLayerId, opacity: number) => {
    const clamped = Math.max(0.1, Math.min(1, opacity));
    setLayerSettings((prev) => ({
      ...prev,
      [layerId]: {
        ...prev[layerId],
        opacity: clamped,
      },
    }));
  }, []);

  const handleGlobalLayerOpacity = useCallback((opacity: number) => {
    setLayerOpacity(opacity);
    setLayerSettings((prev) => ({
      ...prev,
      entidades: { ...prev.entidades, opacity },
      municipios: { ...prev.municipios, opacity },
      localidades_urbanas: { ...prev.localidades_urbanas, opacity },
      localidades_rurales: { ...prev.localidades_rurales, opacity },
    }));
  }, []);

  /**
   * Switches the active sociodemographic data source, synchronizes the reference year
   * (for temporal cartographic matching), enforces allowed territorial levels, dynamically
   * updates thematic modules/indicators, and loads external static CSV/JSON datasets on demand.
   */
  const setActiveSourceId = useCallback(
    (nextId: InstitutionalSourceId) => {
      const nextSource = INSTITUTIONAL_SOURCES_BY_ID[nextId];
      if (!nextSource) return;

      const reqToken = ++sourceLoadRequestRef.current;
      setActiveSourceIdState(nextId);
      setStatisticalSourceYear(nextSource.referenceYear);
      setValueFilters(DEFAULT_VALUE_FILTERS);
      setAdvancedRules([]);
      setComparisonCvegeos([]);

      // Enforce territorial level compatibility for the newly selected data source
      setFilter((prev) => {
        if (isTerritorialLevelAllowedForSource(nextSource, prev.level)) {
          return prev;
        }
        const fallbackLevel = resolveFallbackLevelForSource(nextSource, prev.level);
        const nextMun = fallbackLevel === 'entidad' ? '' : prev.cveMun;
        const nextLoc = fallbackLevel === 'localidad' ? prev.cveLoc : '';
        const nextSelected =
          fallbackLevel === 'municipio' && prev.cveEnt && nextMun
            ? buildMunicipioKey(prev.cveEnt, nextMun)
            : prev.cveEnt || null;
        setSelectedCvegeo(nextSelected);
        return {
          level: fallbackLevel,
          cveEnt: prev.cveEnt,
          cveMun: nextMun,
          cveLoc: nextLoc,
        };
      });

      const existingExternal =
        nextId === 'inegi_iter_2020' ? undefined : externalDatasetsByLevel[nextId];
      const nextIndicators = buildIndicatorsForDataSource(
        nextSource,
        tabularDatasets,
        existingExternal,
      );
      const preferredIndicator =
        nextId === 'inegi_iter_2020'
          ? (nextIndicators.find((item) => item.code === 'POBTOT') ?? nextIndicators[0])
          : nextIndicators[0];
      if (preferredIndicator) {
        setActiveDomain(preferredIndicator.domain);
        setIndicatorCode(preferredIndicator.code);
      } else if (nextSource.thematicModules[0]) {
        setActiveDomain(nextSource.thematicModules[0].id);
      }

      if (nextId === 'inegi_iter_2020') {
        const loadedIterLevels = (['entidad', 'municipio', 'localidad'] as TerritorialLevel[]).filter(
          (lvl) => Boolean(tabularDatasets[lvl]),
        );
        setSourceLoadState({
          sourceId: nextId,
          status: 'ready',
          message: 'Fuente predeterminada activa: Censo de Población y Vivienda 2020 (INEGI · ITER).',
          loadedLevels: loadedIterLevels,
        });
        return;
      }

      if (nextId === 'inegi_intercensal_2025') {
        setActiveDomain('demografia');
        setIndicatorCode('POBTOT');

        if (eic2025Datasets.entidad && eic2025Indicators.length > 0) {
          const loadedEicLevels = (
            ['nacional', 'entidad', 'municipio', 'localidad'] as CensusTerritorialScope[]
          ).filter((lvl) => Boolean(eic2025Datasets[lvl]));
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `EIC 2025 (INEGI) activa — estimaciones por encuesta probabilística (IC 90%) con ${eic2025Indicators.length} indicadores en 12 módulos temáticos.`,
            loadedLevels: loadedEicLevels,
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message:
            'Cargando resultados oficiales y diccionario de la Encuesta Intercensal 2025 (INEGI · IC 90%)...',
          loadedLevels: [],
        });

        void (async () => {
          try {
            const [manifest, dictIndicators, natStates] = await Promise.all([
              loadEic2025Manifest(),
              loadEic2025Dictionary(),
              loadEic2025NationalAndStates(),
            ]);
            if (sourceLoadRequestRef.current !== reqToken) return;

            setEic2025Manifest(manifest);
            setEic2025Indicators(dictIndicators);
            setEic2025Datasets((prev) => ({
              ...prev,
              nacional: natStates.nacional,
              entidad: natStates.entidad,
            }));

            const defaultInd =
              dictIndicators.find((ind) => ind.code === 'POBTOT') ?? dictIndicators[0];
            if (defaultInd) {
              setActiveDomain(defaultInd.domain);
              setIndicatorCode(defaultInd.code);
            }

            setSourceLoadState({
              sourceId: nextId,
              status: 'ready',
              message: `Encuesta Intercensal 2025 (INEGI) cargada: ${manifest.indicatorCount} indicadores oficiales, 32 entidades, ${manifest.counts.municipio.toLocaleString('es-MX')} municipios (carga bajo demanda) y ${manifest.counts.localidad50k} localidades de 50,000+ hab. (IC 90%).`,
              loadedLevels: ['nacional', 'entidad'],
              loadedAtIso: new Date().toISOString(),
            });
          } catch (err) {
            if (sourceLoadRequestRef.current !== reqToken) return;
            setSourceLoadState({
              sourceId: nextId,
              status: 'error',
              message:
                err instanceof Error
                  ? err.message
                  : 'No fue posible cargar los archivos oficiales de la Encuesta Intercensal 2025.',
              loadedLevels: [],
            });
          }
        })();
        return;
      }

      const loadedManualLevels = Object.keys(existingExternal ?? {}) as TerritorialLevel[];
      if (loadedManualLevels.length > 0) {
        const sample = existingExternal?.[loadedManualLevels[0]];
        setSourceLoadState({
          sourceId: nextId,
          status: sample?.sourceOrigin === 'hosted' ? 'ready' : 'loaded_manual',
          message: `${nextSource.acronym}: ${loadedManualLevels.length} nivel(es) cargado(s) y vinculado(s) por CVEGEO (${sample?.fileFormat ?? 'CSV'}).`,
          loadedLevels: loadedManualLevels,
          loadedAtIso: sample?.loadedAtIso,
        });
        return;
      }

      setSourceLoadState({
        sourceId: nextId,
        status: 'loading',
        message: `Consultando archivos abiertos locales (CSV/JSON) para ${nextSource.acronym}...`,
        loadedLevels: [],
      });

      void loadExternalSourceOnDemand(nextId).then((res) => {
        if (sourceLoadRequestRef.current !== reqToken) return;
        if (res.loadState.status === 'ready' && Object.keys(res.datasetsByLevel).length > 0) {
          setExternalDatasetsByLevel((prev) => ({
            ...prev,
            [nextId]: {
              ...(prev[nextId] ?? {}),
              ...res.datasetsByLevel,
            },
          }));
          const hydratedIndicators = buildIndicatorsForDataSource(
            nextSource,
            tabularDatasets,
            res.datasetsByLevel,
          );
          if (hydratedIndicators[0]) {
            setActiveDomain(hydratedIndicators[0].domain);
            setIndicatorCode(hydratedIndicators[0].code);
          }
        }
        setSourceLoadState(res.loadState);
      });
    },
    [externalDatasetsByLevel, tabularDatasets, eic2025Datasets, eic2025Indicators],
  );

  const setLevel = useCallback(
    (level: TerritorialLevel) => {
      if (!isTerritorialLevelAllowedForSource(activeDataSource, level)) {
        return;
      }
      setComparisonCvegeos([]);
      setFilter((prev) => {
        const nextEnt = prev.cveEnt;
        const nextMun = level === 'entidad' ? '' : prev.cveMun;
        const nextLoc = level === 'localidad' ? prev.cveLoc : '';
        // Synchronize active territorial selection cleanly without leaving stale child keys
        const nextSelected =
          level === 'localidad' && nextEnt && nextMun && nextLoc
            ? buildLocalidadKey(nextEnt, nextMun, nextLoc)
            : level === 'municipio' && nextEnt && nextMun
              ? buildMunicipioKey(nextEnt, nextMun)
              : nextEnt || null;
        setSelectedCvegeo(nextSelected);
        setSelectionZoomNonce((n) => n + 1);
        return {
          level,
          cveEnt: nextEnt,
          cveMun: nextMun,
          cveLoc: nextLoc,
        };
      });
    },
    [activeDataSource],
  );

  const setCveEnt = useCallback((cveEnt: string) => {
    setComparisonCvegeos([]);
    setFilter((prev) => ({
      ...prev,
      cveEnt,
      cveMun: '',
      cveLoc: '',
    }));
    // Clear prior municipal/locality selections and select the chosen federal entity (2d)
    setSelectedCvegeo(cveEnt || null);
    setSelectionZoomNonce((n) => n + 1);
    if (cveEnt) {
      setRightPanelTab('resumen');
    }
  }, []);

  const setCveMun = useCallback(
    (cveMun: string) => {
      if (cveMun && !isTerritorialLevelAllowedForSource(activeDataSource, 'municipio')) {
        return;
      }
      setComparisonCvegeos([]);
      setFilter((prev) => {
        const nextLevel: TerritorialLevel =
          cveMun && prev.level === 'entidad' ? 'municipio' : prev.level;
        const nextSelected =
          cveMun && prev.cveEnt
            ? buildMunicipioKey(prev.cveEnt, cveMun)
            : prev.cveEnt || null;
        setSelectedCvegeo(nextSelected);
        setSelectionZoomNonce((n) => n + 1);
        if (cveMun) {
          setRightPanelTab('resumen');
        }
        return {
          ...prev,
          level: nextLevel,
          cveMun,
          cveLoc: '',
        };
      });
    },
    [activeDataSource],
  );

  const setCveLoc = useCallback(
    (cveLoc: string) => {
      if (cveLoc && !isTerritorialLevelAllowedForSource(activeDataSource, 'localidad')) {
        return;
      }
      setFilter((prev) => {
        const nextLevel: TerritorialLevel = cveLoc ? 'localidad' : prev.level;
        const nextSelected =
          cveLoc && prev.cveEnt && prev.cveMun
            ? buildLocalidadKey(prev.cveEnt, prev.cveMun, cveLoc)
            : prev.cveEnt && prev.cveMun
              ? buildMunicipioKey(prev.cveEnt, prev.cveMun)
              : prev.cveEnt || null;
        setSelectedCvegeo(nextSelected);
        setSelectionZoomNonce((n) => n + 1);
        if (cveLoc) {
          setRightPanelTab('resumen');
        }
        return {
          ...prev,
          level: nextLevel,
          cveLoc,
        };
      });
    },
    [activeDataSource],
  );

  /**
   * Atomically selects a territory by its normalized 2-, 5-, or 9-character CVEGEO
   * (from map click, territorial search, or Veracruz validation targets),
   * enforcing active data source territorial level limits without dropping leading zeros.
   */
  const selectTerritoryByCvegeo = useCallback(
    (cvegeo: string | null) => {
      if (!cvegeo) {
        setSelectedCvegeo(null);
        return;
      }
      const parsed = parseCvegeoHierarchy(cvegeo);
      if (!parsed) {
        setSelectedCvegeo(cvegeo);
        setSelectionZoomNonce((n) => n + 1);
        return;
      }
      const effectiveLevel = resolveFallbackLevelForSource(activeDataSource, parsed.level);
      const nextMun = effectiveLevel === 'entidad' ? '' : parsed.cveMun;
      const nextLoc = effectiveLevel === 'localidad' ? parsed.cveLoc : '';
      const effectiveCvegeo =
        effectiveLevel === 'localidad' && parsed.cveEnt && nextMun && nextLoc
          ? buildLocalidadKey(parsed.cveEnt, nextMun, nextLoc)
          : effectiveLevel === 'municipio' && parsed.cveEnt && nextMun
            ? buildMunicipioKey(parsed.cveEnt, nextMun)
            : parsed.cveEnt;

      setComparisonCvegeos([]);
      setFilter({
        level: effectiveLevel,
        cveEnt: parsed.cveEnt,
        cveMun: nextMun,
        cveLoc: nextLoc,
      });
      setSelectedCvegeo(effectiveCvegeo);
      setSelectionZoomNonce((n) => n + 1);
      setRightPanelTab('resumen');
    },
    [activeDataSource],
  );

  const handleDomainChange = useCallback(
    (domain: CensusDomain) => {
      setActiveDomain(domain);
      const firstInDomain = availableIndicators.find((ind) => ind.domain === domain);
      if (firstInDomain) {
        setIndicatorCode(firstInDomain.code);
      }
    },
    [availableIndicators],
  );

  const selectModuleIndicator = useCallback(
    (code: string, domain?: CensusDomain, mode?: IndicatorValueMode) => {
      const def = availableIndicators.find((ind) => ind.code === code) ?? INDICATORS_BY_CODE[code];
      if (def) {
        setIndicatorCode(def.code);
        setActiveDomain(domain ?? def.domain);
        if (mode) {
          setValueMode(mode);
        }
        // Ensure population density choropleths default to a high-contrast sequential ramp
        if (
          (def.code === 'CALC_DENS_POB' || def.code === 'CALC_DENS_POB_HA') &&
          colorRampId === 'petroleum-green-div'
        ) {
          setColorRampId('density-amber-crimson');
        }
      }
    },
    [availableIndicators, colorRampId],
  );

  const addAdvancedRule = useCallback(() => {
    setAdvancedRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        indicatorCode,
        operator: '>=',
        value: '',
      },
    ]);
  }, [indicatorCode]);

  const updateAdvancedRule = useCallback(
    (id: string, patch: Partial<Omit<AdvancedQueryRule, 'id'>>) => {
      setAdvancedRules((prev) =>
        prev.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
      );
    },
    [],
  );

  const removeAdvancedRule = useCallback((id: string) => {
    setAdvancedRules((prev) => prev.filter((rule) => rule.id !== id));
  }, []);

  const resetAllFilters = useCallback(() => {
    setFilter((prev) => ({
      ...prev,
      cveEnt: '',
      cveMun: '',
      cveLoc: '',
    }));
    setValueFilters(DEFAULT_VALUE_FILTERS);
    setAdvancedRules([]);
    setSelectedCvegeo(null);
  }, []);

  const toggleComparisonCvegeo = useCallback((cvegeo: string) => {
    setComparisonCvegeos((prev) => {
      if (prev.includes(cvegeo)) {
        return prev.filter((item) => item !== cvegeo);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), cvegeo];
      }
      return [...prev, cvegeo];
    });
  }, []);

  /**
   * Unified official ITER 2020 CSV importer: parses national, state, municipal,
   * and locality rows in a single pass with zero duplication.
   */
  const importUnifiedIterFile = useCallback(
    async (file: File) => {
      const rawText = await file.text();
      const result = ingestOfficialIterBundle(rawText, file.name, file.size, 'manual');
      if (result.validation.ok) {
        setTabularDatasets((prev) => ({ ...prev, ...result.datasets }));
        const firstInteractiveLevel = (['entidad', 'municipio', 'localidad'] as TerritorialLevel[]).find(
          (lvl) => Boolean(result.datasets[lvl]),
        );
        if (firstInteractiveLevel) {
          setFilter((prev) => ({ ...prev, level: firstInteractiveLevel }));
        }
        const firstDataset = Object.values(result.datasets)[0];
        if (
          firstDataset &&
          firstDataset.detectedIndicatorCodes.length > 0 &&
          !firstDataset.detectedIndicatorCodes.includes(indicatorCode)
        ) {
          const preferred =
            firstDataset.detectedIndicatorCodes.find((c) => Boolean(INDICATORS_BY_CODE[c])) ??
            firstDataset.detectedIndicatorCodes[0];
          setIndicatorCode(preferred);
          const matchDef = INDICATORS_BY_CODE[preferred];
          if (matchDef) setActiveDomain(matchDef.domain);
        }
      }
      setLastImportFeedback({
        kind: 'tabular',
        level: result.summary.levelsLoaded[0] ?? filter.level,
        levelsLoaded: result.summary.levelsLoaded,
        fileName: file.name,
        validation: result.validation,
      });
    },
    [indicatorCode, filter.level],
  );

  const importTabularFile = useCallback(
    async (file: File, level: TerritorialLevel) => {
      const rawText = await file.text();
      const { dataset, validation } = ingestTabularCensusFile(
        rawText,
        file.name,
        file.size,
        level,
      );
      if (dataset && validation.ok) {
        setTabularDatasets((prev) => ({ ...prev, [level]: dataset }));
        setFilter((prev) => ({ ...prev, level }));
        if (
          dataset.detectedIndicatorCodes.length > 0 &&
          !dataset.detectedIndicatorCodes.includes(indicatorCode)
        ) {
          const preferred =
            dataset.detectedIndicatorCodes.find((c) => Boolean(INDICATORS_BY_CODE[c])) ??
            dataset.detectedIndicatorCodes[0];
          setIndicatorCode(preferred);
          const matchDef = INDICATORS_BY_CODE[preferred];
          if (matchDef) setActiveDomain(matchDef.domain);
        }
      }
      setLastImportFeedback({
        kind: 'tabular',
        level,
        levelsLoaded: validation.ok ? [level] : [],
        fileName: file.name,
        validation,
      });
    },
    [indicatorCode],
  );

  const importCartographicLayer = useCallback(async (file: File, layerId: GeometricLayerId) => {
    const rawText = await file.text();
    const { asset, validation } = ingestOfficialCartographicAsset(
      rawText,
      file.name,
      file.size,
      layerId,
    );
    const level: TerritorialLevel =
      layerId === 'entidades'
        ? 'entidad'
        : layerId === 'municipios'
          ? 'municipio'
          : 'localidad';

    if (asset && validation.ok) {
      if (layerId === 'entidades') {
        setCartographySourceOrigin('manual');
      }
      setMapLayers((prev) => ({ ...prev, [layerId]: asset }));
      setLayerSettings((prev) => ({
        ...prev,
        [layerId]: { ...prev[layerId], visible: true },
      }));
    }
    setLastImportFeedback({
      kind: 'cartography',
      level,
      layerId,
      fileName: file.name,
      validation,
    });
  }, []);

  const importCartographyFile = useCallback(
    async (file: File, level: TerritorialLevel) => {
      const layerId: GeometricLayerId =
        level === 'entidad'
          ? 'entidades'
          : level === 'municipio'
            ? 'municipios'
            : 'localidades_urbanas';
      await importCartographicLayer(file, layerId);
    },
    [importCartographicLayer],
  );

  const clearTabularDataset = useCallback((level: CensusTerritorialScope) => {
    setTabularDatasets((prev) => {
      const next = { ...prev };
      delete next[level];
      return next;
    });
  }, []);

  const importExternalSourceFile = useCallback(
    async (
      sourceId: ExternalInstitutionalSourceId,
      file: File,
      level: TerritorialLevel,
    ) => {
      const rawText = await file.text();
      const adapter = EXTERNAL_SOURCE_ADAPTERS[sourceId];
      const result = adapter.ingestFile(rawText, file.name, file.size, level, undefined, 'manual');
      if (result.dataset && result.validation.ok) {
        const loadedDataset = result.dataset;
        setExternalDatasetsByLevel((prev) => {
          const nextForSource = {
            ...(prev[sourceId] ?? {}),
            [level]: loadedDataset,
          };
          if (activeSourceId === sourceId) {
            const loadedLevels = Object.keys(nextForSource) as TerritorialLevel[];
            setSourceLoadState({
              sourceId,
              status: 'loaded_manual',
              message: `${adapter.spec.acronym}: archivo ${loadedDataset.fileFormat} cargado (${loadedDataset.recordCount.toLocaleString('es-MX')} registros, nivel ${level}).`,
              loadedLevels,
              loadedAtIso: loadedDataset.loadedAtIso,
            });
            const hydratedIndicators = buildIndicatorsForDataSource(
              adapter.spec,
              tabularDatasets,
              nextForSource,
            );
            if (
              loadedDataset.detectedVariableCodes.length > 0 &&
              !loadedDataset.detectedVariableCodes.includes(indicatorCode)
            ) {
              const firstLoaded =
                hydratedIndicators.find((ind) =>
                  loadedDataset.detectedVariableCodes.includes(ind.code),
                ) ?? hydratedIndicators[0];
              if (firstLoaded) {
                setIndicatorCode(firstLoaded.code);
                setActiveDomain(firstLoaded.domain);
              }
            }
          }
          return { ...prev, [sourceId]: nextForSource };
        });
        if (activeSourceId === sourceId) {
          setFilter((prev) => ({
            ...prev,
            level,
            cveMun: level === 'entidad' ? '' : prev.cveMun,
            cveLoc: level === 'localidad' ? prev.cveLoc : '',
          }));
        }
      }
      setLastImportFeedback({
        kind: 'tabular',
        level,
        levelsLoaded: result.validation.ok ? [level] : [],
        fileName: `${adapter.spec.acronym} · ${file.name}`,
        validation: result.validation,
      });
    },
    [activeSourceId, indicatorCode, tabularDatasets],
  );

  const clearExternalSourceDataset = useCallback(
    (sourceId: ExternalInstitutionalSourceId, level?: TerritorialLevel) => {
      setExternalDatasetsByLevel((prev) => {
        const next = { ...prev };
        if (level && next[sourceId]) {
          const copy = { ...next[sourceId] };
          delete copy[level];
          if (Object.keys(copy).length === 0) {
            delete next[sourceId];
          } else {
            next[sourceId] = copy;
          }
        } else {
          delete next[sourceId];
        }
        if (activeSourceId === sourceId) {
          const remaining = Object.keys(next[sourceId] ?? {}) as TerritorialLevel[];
          const spec = INSTITUTIONAL_SOURCES_BY_ID[sourceId];
          if (remaining.length === 0) {
            setSourceLoadState({
              sourceId,
              status: 'pending',
              message: `${spec.acronym} — Pendiente de integración. Puedes cargar un archivo oficial CSV o JSON en Gestión de datos.`,
              loadedLevels: [],
            });
          } else {
            setSourceLoadState({
              sourceId,
              status: 'loaded_manual',
              message: `${spec.acronym}: ${remaining.length} nivel(es) cargado(s).`,
              loadedLevels: remaining,
            });
          }
        }
        return next;
      });
    },
    [activeSourceId],
  );

  const clearCartographicLayer = useCallback((layerId: GeometricLayerId) => {
    setMapLayers((prev) => {
      const next = { ...prev };
      delete next[layerId];
      return next;
    });
  }, []);

  const clearCartographyLayer = useCallback((level: TerritorialLevel) => {
    setMapLayers((prev) => {
      const next = { ...prev };
      if (level === 'entidad') delete next.entidades;
      else if (level === 'municipio') delete next.municipios;
      else {
        delete next.localidades_urbanas;
        delete next.localidades_rurales;
      }
      return next;
    });
  }, []);

  const handleSelectView = useCallback((view: WorkspaceView) => {
    setActiveView(view);
    if (view === 'datos') {
      setActiveModal('datos');
    } else if (view === 'estadistica') {
      setRightPanelCollapsed(false);
      setRightPanelTab('resumen');
      setActiveModal(null);
    } else if (view === 'reportes') {
      setRightPanelCollapsed(false);
      setRightPanelTab('reportes');
      setActiveModal(null);
    } else {
      setActiveModal(null);
    }
  }, []);

  const loadedDatasetCount =
    Object.keys(tabularDatasets).length + Object.keys(mapLayers).length;

  return {
    activeView,
    setActiveView: handleSelectView,
    activeModal,
    setActiveModal,
    sidebarOpen,
    setSidebarOpen,
    rightDrawerOpen,
    setRightDrawerOpen,
    leftPanelCollapsed,
    setLeftPanelCollapsed,
    rightPanelCollapsed,
    setRightPanelCollapsed,
    leftPanelWidth,
    setLeftPanelWidth,
    rightPanelWidth,
    setRightPanelWidth,
    rightPanelTab,
    setRightPanelTab,
    filter,
    setLevel,
    setCveEnt,
    setCveMun,
    setCveLoc,
    activeDomain,
    handleDomainChange,
    indicatorCode,
    setIndicatorCode,
    selectModuleIndicator,
    valueMode,
    setValueMode,
    canUsePercentageMode,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    areaKm2Lookup,
    ambitoLookup,
    officialAreasCatalog,
    historicalPopSummary,
    historicalPopLookup,
    availableDensityYears,
    densityCompareFromYear,
    setDensityCompareFromYear,
    densityCompareToYear,
    setDensityCompareToYear,
    metricContext,
    availableIndicators,
    activeIndicator,
    classificationMethod,
    setClassificationMethod,
    classCount,
    setClassCount,
    colorRampId,
    setColorRampId,
    layerOpacity,
    setLayerOpacity: handleGlobalLayerOpacity,
    layerSettings,
    toggleLayerVisibility,
    setLayerOpacityFor,
    progressiveLoadingEnabled,
    setProgressiveLoadingEnabled,
    basemapId,
    setBasemapId,
    activeBasemap,
    basemapOpacity,
    setBasemapOpacity,
    hypsometricHillshadeEnabled,
    setHypsometricHillshadeEnabled,
    hillshadeConfig,
    updateHillshadeConfig,
    resetHillshadeConfig,
    basemapLoadError,
    setBasemapLoadError,
    lastExportCorsNotice,
    setLastExportCorsNotice,
    registerMapSnapshotProvider,
    captureCurrentMapSnapshot,
    registerMapExtentProvider,
    getCurrentMapExtent,
    reportOptions,
    setReportOptions,
    rankingOrder,
    setRankingOrder,
    selectedCvegeo,
    setSelectedCvegeo,
    selectTerritoryByCvegeo,
    selectionZoomNonce,
    selectedRecord,
    selectedGeoFeature,
    selectedTerritoryMeta,
    territorialSearchIndex,
    searchTerritories,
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
    comparisonCvegeos,
    setComparisonCvegeos,
    toggleComparisonCvegeo,
    comparisonRecords,
    activeSourceId,
    setActiveSourceId,
    activeDataSource,
    isSurveySource,
    eic2025Manifest,
    activePrecisionDetail,
    scopePrecisionSummary,
    precisionLookup,
    dataSourcesCatalog: INSTITUTIONAL_DATA_SOURCES,
    allowedTerritorialLevels,
    activeSourceDomains,
    sourceLoadState,
    tabularDatasets,
    activeSourceTabularDatasets,
    externalDatasets,
    externalDatasetsByLevel,
    nationalRecord,
    autoLoadState,
    retryHostedAutoLoad: runHostedAutoLoad,
    geoEditionMeta,
    topologyDiagnostics,
    temporalCompatibilityCatalog,
    temporalDiagnostics,
    cartographicEditionMode,
    setCartographicEditionMode,
    statisticalSourceYear,
    setStatisticalSourceYear,
    activeCartographicEdition,
    activeGeoScale,
    setMapZoomLevel,
    post2020MunicipalitySet,
    cartographyEditionLabel,
    cartographySourceOrigin,
    isInitialBootLoading,
    progressiveLoadingLabel,
    mapLayers: effectiveMapLayers,
    cartographyLayers,
    activeTabularDataset,
    activeCartographyLayer,
    geometryVerification,
    linkageReport,
    availableMunicipalities,
    availableLocalities,
    scopeRecords,
    filteredRecords,
    statistics,
    scopeWeightedMetric,
    classBreaks,
    ranking,
    valueLookup,
    cellStatusLookup,
    scopeLabel,
    profileTargetRecord,
    profileTargetLabel,
    urbanRuralDistribution,
    demographyProfile,
    densityAnalysis,
    educationProfile,
    indigenousAfroProfile,
    migrationProfile,
    disabilityProfile,
    economyProfile,
    healthProfile,
    lastImportFeedback,
    setLastImportFeedback,
    importUnifiedIterFile,
    importTabularFile,
    importExternalSourceFile,
    clearExternalSourceDataset,
    importCartographyFile,
    importCartographicLayer,
    clearTabularDataset,
    clearCartographyLayer,
    clearCartographicLayer,
    loadedDatasetCount,
  };
}

export type GeoSocialState = ReturnType<typeof useGeoSocialState>;
