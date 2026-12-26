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
  DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID,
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
  type LoadedMarginacionEdition,
  type LoadedPobrezaEdition,
  type MarginacionSourceId,
  type PobrezaEditionYear,
  type PobrezaRegionalAggregate,
  type StateMunicipalHistoricalFile,
  DEFAULT_CONAPO_YEAR,
  DEFAULT_CONEVAL_YEAR,
  DEFAULT_POBREZA_YEAR,
  IDH_AVAILABLE_YEARS,
  POBREZA_AVAILABLE_YEARS,
  attemptHostedIterAutoLoad,
  buildHistoricalComparisonBundle,
  buildHistoricalIndicators,
  buildHistoricalPopulationLookup,
  buildIdhIndicators,
  buildIndicatorsForDataSource,
  buildMarginacionIndicators,
  buildPobrezaIndicators,
  buildTabularMapFromExternalDatasets,
  computeIdhCategoryDistribution,
  computeIdhRegionalSummary,
  computePobrezaRegionalAggregate,
  computeScopePrecisionSummary,
  extractUnitTimeSeries,
  getAllowedLevelsForMarginacionEdition,
  getAllowedLevelsForPobrezaYear,
  getAvailableYearsForMarginacionSource,
  getPobrezaInstitutionForYear,
  ingestOfficialIterBundle,
  ingestTabularCensusFile,
  isTerritorialLevelAllowedForSource,
  loadAllHistoricalMunicipalityYears,
  loadConevalLocalitiesByEntity,
  loadEic2025Dictionary,
  loadEic2025Localities50k,
  loadEic2025Localities50kGeo,
  loadEic2025Manifest,
  loadEic2025MunicipalitiesForEntity,
  loadEic2025NationalAndStates,
  loadExternalSourceOnDemand,
  loadHistoricalManifest,
  loadHistoricalMunicipalitiesYear,
  loadHistoricalNacionalEntidades,
  loadHistoricalPopulationSummary,
  loadHostedLocalityIterForMunicipality,
  loadHostedMunicipalIterForEntity,
  loadIdhEdition,
  loadMarginacionEdition,
  loadPobrezaEdition,
  loadStateMunicipalHistoricalPopulation,
  mergeEic2025Datasets,
  mergeTabularDatasets,
  resolveFallbackLevelForSource,
  resolveRecordPrecision,
  buildConapoProjectionsIndicators,
  buildProjectionsTabularDatasets,
  extractUnitProjectionTimeSeries,
  extractUnitPyramid,
  getProjectionPhase,
  isProjectionGrowthIndicator,
  loadConapoAnnualMunicipios,
  loadConapoMunicipiosIndex,
  loadConapoMunicipiosPobSeries,
  loadConapoNacionalEntidades,
  loadConapoProjectionsManifest,
  loadConapoStatePyramids,
  PROJECTIONS_MAX_YEAR,
  PROJECTIONS_MIN_YEAR,
  type CensusVsProjectionComparisonPoint,
  type ConapoAnnualMunFile,
  type ConapoMunicipiosIndexFile,
  type ConapoMunicipiosPobSeriesFile,
  type ConapoNacionalEntidadesFile,
  type ConapoProjectionsManifest,
  type ConapoStatePyramidsFile,
  type HistoricalChangeMetric,
  type HistoricalComparisonBundle,
  type HistoricalEditionYear,
  type HistoricalManifest,
  type HistoricalMunicipalityYearFile,
  type HistoricalNacionalEntidadesFile,
  type HistoricalSeriesPoint,
  type IdhCategoryDistributionRow,
  type IdhReferenceYear,
  type IdhRegionalSummary,
  type LoadedIdhEditionBundle,
  type ProjectionPyramidRow,
  type ProjectionTimeSeriesPoint,
  buildMigracionIndicators,
  buildMigracionTabularDatasets,
  isMigrationDivergentIndicator,
  isMigrationDp2InvertedIndicator,
  loadMigracionConapoManifest,
  loadMigracionConapoMunicipios,
  loadMigracionConapoNacEnt,
  MIGRACION_IIM_YEARS,
  type MigracionConapoManifest,
  type MigracionIimYear,
  type MigracionUnitBundle,
  type MigracionUnitRecord,
  buildDiversidadTabularDatasets,
  DIVERSIDAD_INPI_INDICATORS,
  loadDiversidadInpiManifest,
  loadDiversidadInpiMunicipios,
  loadDiversidadInpiNacEnt,
  type DiversidadInpiManifest,
  type DiversidadUnitBundle,
  type DiversidadUnitRecord,
  buildVitalesIndicators,
  buildVitalesTabularDatasets,
  evaluateVitalRateStability,
  loadVitalesManifest,
  loadVitalesMunSeries,
  loadVitalesMunYear,
  loadVitalesNacEnt,
  normalizeEntityToActiveUnit,
  normalizeMunToActiveUnit,
  VITALES_YEARS,
  type VitalesActiveUnitView,
  type VitalesAgeFilter,
  type VitalesGeoBasis,
  type VitalesManifest,
  type VitalesMunSeriesBundle,
  type VitalesMunYearBundle,
  type VitalesNacEntBundle,
  type VitalesSexFilter,
  type VitalesTimeBasis,
  type VitalesYear,
  type VitalRateStabilityInfo,
  buildInfraestructuraIndicators,
  buildInfraestructuraTabularDatasets,
  computeBufferCoverageFromPoint,
  computeNearestFacilitiesFromPoint,
  findIntersectingTiles,
  findTilesWithinRadius,
  getCachedInfraTile,
  loadInfraManifest,
  loadInfraMunicipios,
  loadInfraNacEnt,
  loadInfraTile,
  loadInfraTileIndex,
  type InfraBufferResult,
  type InfraCategoryId,
  type InfraManifest,
  type InfraMunicipiosFile,
  type InfraNacEntFile,
  type InfraNearestResult,
  type InfraTileBundle,
  type InfraTileIndexFile,
  type InfraUnitRecord,
  type InfraViewportBounds,
  buildDistribucionEspacialIndicators,
  buildDistribucionTabularDatasets,
  computeAoiMultiLayerComparison,
  computeDistribucionZonalStats,
  loadDistribucionAoiCollection,
  loadDistribucionEspacialBundle,
  parseAoiUploadFile,
  sampleCogPixelAtLonLat,
  type DistribucionAoiCollection,
  type DistribucionAoiFeature,
  type DistribucionAoiMode,
  type DistribucionBundle,
  type DistribucionLayerMeta,
  type DistribucionMultiLayerComparisonRow,
  type DistribucionPixelSample,
  type DistribucionZonalResult,
  type RasterColorRampId,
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
  | 'reportes-ampliado'
  | 'mapa-comparativo-marginacion'
  | 'mapa-comparativo-historico'
  | 'comparador-proyecciones'
  | 'comparador-migracion'
  | 'comparador-diversidad'
  | 'comparador-vitales'
  | 'comparador-infraestructura'
  | 'comparador-distribucion';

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
  const [marginacionYearBySource, setMarginacionYearBySource] = useState<
    Record<MarginacionSourceId, number>
  >({
    conapo: DEFAULT_CONAPO_YEAR,
    coneval: DEFAULT_CONEVAL_YEAR,
  });
  const [marginacionEditions, setMarginacionEditions] = useState<
    Record<string, LoadedMarginacionEdition>
  >({});
  const [pobrezaYear, setPobrezaYearState] = useState<PobrezaEditionYear>(DEFAULT_POBREZA_YEAR);
  const [pobrezaEditions, setPobrezaEditions] = useState<
    Partial<Record<PobrezaEditionYear, LoadedPobrezaEdition>>
  >({});
  const [idhYear, setIdhYearState] = useState<IdhReferenceYear>(2020);
  const [idhEditions, setIdhEditions] = useState<
    Partial<Record<IdhReferenceYear, LoadedIdhEditionBundle>>
  >({});

  // Isolated on-demand store for Análisis histórico y temporal de la población (INEGI 1990–2025)
  const [historicalYearFrom, setHistoricalYearFromState] = useState<HistoricalEditionYear>(2010);
  const [historicalYearTo, setHistoricalYearToState] = useState<HistoricalEditionYear>(2020);
  const [historicalChangeMetric, setHistoricalChangeMetricState] =
    useState<HistoricalChangeMetric>('tmac');
  const [historicalManifest, setHistoricalManifest] = useState<HistoricalManifest | null>(null);
  const [historicalNacionalEntidades, setHistoricalNacionalEntidades] =
    useState<HistoricalNacionalEntidadesFile | null>(null);
  const [historicalMuniByYear, setHistoricalMuniByYear] = useState<
    Partial<Record<HistoricalEditionYear, HistoricalMunicipalityYearFile>>
  >({});
  const historicalMuniLoadedAllRef = useRef<boolean>(false);

  // Isolated on-demand store for CONAPO Proyecciones demográficas (1990–2040)
  const [projectionYear, setProjectionYearState] = useState<number>(2025);
  const [projectionGrowthFromYear, setProjectionGrowthFromYearState] = useState<number>(2020);
  const [projectionGrowthToYear, setProjectionGrowthToYearState] = useState<number>(2040);
  const [projectionsManifest, setProjectionsManifest] =
    useState<ConapoProjectionsManifest | null>(null);
  const [projectionsNacEnt, setProjectionsNacEnt] =
    useState<ConapoNacionalEntidadesFile | null>(null);
  const [projectionsMunIndex, setProjectionsMunIndex] =
    useState<ConapoMunicipiosIndexFile | null>(null);
  const [projectionsMunPobSeries, setProjectionsMunPobSeries] =
    useState<ConapoMunicipiosPobSeriesFile | null>(null);
  const [projectionsAnnualMunByYear, setProjectionsAnnualMunByYear] = useState<
    Record<number, ConapoAnnualMunFile>
  >({});
  const [projectionsStatePyramidsByEnt, setProjectionsStatePyramidsByEnt] = useState<
    Record<string, ConapoStatePyramidsFile>
  >({});
  const loadingProjectionPyramidEntsRef = useRef<Set<string>>(new Set());

  // Isolated on-demand store for Migración (CONAPO IIM 2000–2020 + INEGI Censo 2020 + EIC 2025)
  const [migracionYear, setMigracionYearState] = useState<MigracionIimYear>(2020);
  const [migracionManifest, setMigracionManifest] = useState<MigracionConapoManifest | null>(null);
  const [migracionNacEnt, setMigracionNacEnt] = useState<MigracionUnitBundle | null>(null);
  const [migracionMun, setMigracionMun] = useState<MigracionUnitBundle | null>(null);

  // Isolated on-demand store for Diversidad Cultural (INPI 2020 + INEGI Censo 2020 + EIC 2025)
  const [diversidadManifest, setDiversidadManifest] = useState<DiversidadInpiManifest | null>(null);
  const [diversidadNacEnt, setDiversidadNacEnt] = useState<DiversidadUnitBundle | null>(null);
  const [diversidadMun, setDiversidadMun] = useState<DiversidadUnitBundle | null>(null);

  // Isolated on-demand store for Estadísticas Vitales y Dinámica Poblacional (INEGI 2019–2025 + CONAPO)
  const [vitalesYear, setVitalesYearState] = useState<VitalesYear>(2024);
  const [vitalesGeoBasis, setVitalesGeoBasis] = useState<VitalesGeoBasis>('residencia');
  const [vitalesTimeBasis, setVitalesTimeBasis] = useState<VitalesTimeBasis>('registro');
  const [vitalesSex, setVitalesSex] = useState<VitalesSexFilter>('total');
  const [vitalesAgeGroup, setVitalesAgeGroup] = useState<VitalesAgeFilter>('all');
  const [vitalesManifest, setVitalesManifest] = useState<VitalesManifest | null>(null);
  const [vitalesNacEnt, setVitalesNacEnt] = useState<VitalesNacEntBundle | null>(null);
  const [vitalesMunSeries, setVitalesMunSeries] = useState<VitalesMunSeriesBundle | null>(null);
  const [vitalesMunByYear, setVitalesMunByYear] = useState<
    Partial<Record<VitalesYear, VitalesMunYearBundle>>
  >({});

  // Isolated on-demand store for Infraestructura, Servicios y Actividad Económica (DENUE · CLUES · SEP · CE 2024)
  const [infraManifest, setInfraManifest] = useState<InfraManifest | null>(null);
  const [infraNacEnt, setInfraNacEnt] = useState<InfraNacEntFile | null>(null);
  const [infraMun, setInfraMun] = useState<InfraMunicipiosFile | null>(null);
  const [infraTileIndex, setInfraTileIndex] = useState<InfraTileIndexFile | null>(null);
  const [infraLoadedTiles, setInfraLoadedTiles] = useState<Record<string, InfraTileBundle>>({});
  const [infraActiveTileIds, setInfraActiveTileIds] = useState<string[]>([]);
  const [infraLoadingTiles, setInfraLoadingTiles] = useState(false);
  const [infraShowPointsOnMap, setInfraShowPointsOnMap] = useState(true);
  const [infraMeasureMode, setInfraMeasureMode] = useState(false);
  const [infraProbePoint, setInfraProbePoint] = useState<{ lat: number; lng: number } | null>(null);
  const [infraBufferRadiusKm, setInfraBufferRadiusKm] = useState<number>(5);
  const [infraCategoriesEnabled, setInfraCategoriesEnabled] = useState<
    Record<InfraCategoryId, boolean>
  >({
    hospitales: true,
    clinicas: true,
    escuelas: true,
    comercio: true,
    industria: true,
    servicios: true,
  });

  // Isolated on-demand store for Distribución espacial de la población (WorldPop & EC JRC GHS-POP R2023A COGs)
  const [distribucionBundle, setDistribucionBundle] = useState<DistribucionBundle | null>(null);
  const [distribucionLayerId, setDistribucionLayerId] = useState<string>('worldpop_r2024b_cn_2020_30ss');
  const [distribucionShowRasterOnMap, setDistribucionShowRasterOnMap] = useState<boolean>(true);
  const [distribucionRasterOpacity, setDistribucionRasterOpacity] = useState<number>(0.78);
  const [distribucionRasterRamp, setDistribucionRasterRamp] = useState<RasterColorRampId>('inferno');
  const [distribucionInhabitedThreshold, setDistribucionInhabitedThreshold] = useState<number>(1);
  const [distribucionAoiMode, setDistribucionAoiModeState] = useState<DistribucionAoiMode>('entidad');
  const [distribucionAoiCatalogs, setDistribucionAoiCatalogs] = useState<
    Partial<Record<'anp' | 'cuencas' | 'subcuencas', DistribucionAoiCollection>>
  >({});
  const [distribucionAoiCatalogLoading, setDistribucionAoiCatalogLoading] = useState(false);
  const [distribucionActiveAoi, setDistribucionActiveAoi] = useState<DistribucionAoiFeature | null>(null);
  const [distribucionZonalResult, setDistribucionZonalResult] =
    useState<DistribucionZonalResult | null>(null);
  const [distribucionZonalLoading, setDistribucionZonalLoading] = useState(false);
  const [distribucionMultiLayerRows, setDistribucionMultiLayerRows] = useState<
    DistribucionMultiLayerComparisonRow[]
  >([]);
  const [distribucionMultiLayerLoading, setDistribucionMultiLayerLoading] = useState(false);
  const [distribucionPixelSample, setDistribucionPixelSample] =
    useState<DistribucionPixelSample | null>(null);
  const [distribucionDrawActive, setDistribucionDrawActive] = useState(false);
  const [distribucionDrawVertices, setDistribucionDrawVertices] = useState<Array<[number, number]>>([]);
  const [distribucionUploadError, setDistribucionUploadError] = useState<string | null>(null);

  const [conevalLocalitiesByEntity, setConevalLocalitiesByEntity] = useState<
    Record<string, import('../types').CensusRecord[]>
  >({});
  const loadedConevalLocEntitiesRef = useRef<Set<string>>(new Set());
  const sourceLoadRequestRef = useRef<number>(0);

  const isMarginacionSource = activeSourceId === 'conapo' || activeSourceId === 'coneval';
  const isPobrezaSource = activeSourceId === 'pobreza_coneval_inegi';
  const isIdhSource = activeSourceId === 'pnud_idh_2010_2020';
  const isHistoricalSource = activeSourceId === 'inegi_historico_1990_2025';
  const isProjectionsSource = activeSourceId === 'conapo_proyecciones_1990_2040';
  const isMigracionSource = activeSourceId === 'conapo_migracion_2000_2020';
  const isDiversidadSource = activeSourceId === 'inpi_diversidad_2020';
  const isVitalesSource = activeSourceId === 'inegi_vitales_2019_2025';
  const isInfraSource = activeSourceId === 'infraestructura_servicios_economia';
  const isDistribucionSource = activeSourceId === 'distribucion_espacial_poblacion';

  const activeDistribucionLayer = useMemo<DistribucionLayerMeta | null>(() => {
    if (!distribucionBundle) return null;
    return (
      distribucionBundle.manifest.layers.find((l) => l.id === distribucionLayerId) ??
      distribucionBundle.manifest.layers[0] ??
      null
    );
  }, [distribucionBundle, distribucionLayerId]);
  const activeMarginacionYear = isMarginacionSource
    ? marginacionYearBySource[activeSourceId]
    : 2020;
  const availableMarginacionYears = useMemo(
    () => (isMarginacionSource ? getAvailableYearsForMarginacionSource(activeSourceId) : []),
    [isMarginacionSource, activeSourceId],
  );
  const activeMarginacionEdition = useMemo<LoadedMarginacionEdition | null>(
    () =>
      isMarginacionSource
        ? (marginacionEditions[`${activeSourceId}:${activeMarginacionYear}`] ?? null)
        : null,
    [isMarginacionSource, activeSourceId, activeMarginacionYear, marginacionEditions],
  );
  const availablePobrezaYears = useMemo<PobrezaEditionYear[]>(
    () => [...POBREZA_AVAILABLE_YEARS],
    [],
  );
  const activePobrezaEdition = useMemo<LoadedPobrezaEdition | null>(
    () => (isPobrezaSource ? (pobrezaEditions[pobrezaYear] ?? null) : null),
    [isPobrezaSource, pobrezaEditions, pobrezaYear],
  );
  const availableIdhYears = useMemo<IdhReferenceYear[]>(
    () => [...IDH_AVAILABLE_YEARS],
    [],
  );
  const activeIdhEdition = useMemo<LoadedIdhEditionBundle | null>(
    () => (isIdhSource ? (idhEditions[idhYear] ?? null) : null),
    [isIdhSource, idhEditions, idhYear],
  );

  const activeDataSource = useMemo(
    () => INSTITUTIONAL_SOURCES_BY_ID[activeSourceId],
    [activeSourceId],
  );
  const allowedTerritorialLevels = useMemo<TerritorialLevel[]>(() => {
    if (isMarginacionSource) {
      return getAllowedLevelsForMarginacionEdition(activeSourceId, activeMarginacionYear);
    }
    if (isPobrezaSource) {
      return getAllowedLevelsForPobrezaYear(pobrezaYear);
    }
    return activeDataSource.interactiveTerritorialLevels;
  }, [
    isMarginacionSource,
    isPobrezaSource,
    activeSourceId,
    activeMarginacionYear,
    pobrezaYear,
    activeDataSource,
  ]);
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

  // On-demand locality loader for CONEVAL IRS 2020 (108,149 official localities partitioned by entity)
  useEffect(() => {
    if (activeSourceId !== 'coneval' || activeMarginacionYear !== 2020) return;
    const cveEnt = filter.cveEnt;
    if (!cveEnt) return;
    if (filter.level !== 'localidad' && !filter.cveMun) return;

    let cancelled = false;
    const needsLocTab = !loadedConevalLocEntitiesRef.current.has(cveEnt);
    const munKey = filter.cveMun ? buildMunicipioKey(cveEnt, filter.cveMun) : '';
    const needsLocGeo = Boolean(munKey && !loadedLocMunicipalitiesRef.current.has(munKey));

    if (!needsLocTab && !needsLocGeo) return;
    if (needsLocTab) loadedConevalLocEntitiesRef.current.add(cveEnt);
    if (needsLocGeo && munKey) loadedLocMunicipalitiesRef.current.add(munKey);

    const entName = FEDERAL_ENTITIES_BY_CODE[cveEnt]?.shortName ?? `Entidad ${cveEnt}`;
    setProgressiveLoadingLabel(`Cargando localidades IRS CONEVAL 2020 de ${entName}...`);

    void (async () => {
      try {
        const entityNameMap = Object.fromEntries(
          Object.entries(FEDERAL_ENTITIES_BY_CODE).map(([k, v]) => [k, v.name]),
        );
        const [locRecords, locGeoBundle] = await Promise.all([
          needsLocTab ? loadConevalLocalitiesByEntity(cveEnt, entityNameMap) : Promise.resolve(null),
          needsLocGeo && filter.cveMun
            ? loadOfficialLocalitiesForMunicipality(cveEnt, filter.cveMun)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (locRecords && locRecords.length > 0) {
          setConevalLocalitiesByEntity((prev) => ({ ...prev, [cveEnt]: locRecords }));
        }
        if (locGeoBundle && (locGeoBundle.urbanAsset || locGeoBundle.ruralAsset)) {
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
      } catch {
        if (needsLocTab) loadedConevalLocEntitiesRef.current.delete(cveEnt);
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSourceId, activeMarginacionYear, filter.cveEnt, filter.cveMun, filter.level]);

  // On-demand loader for INEGI Análisis Histórico y Temporal (1990–2025) municipal year files
  useEffect(() => {
    if (!isHistoricalSource) return;
    const neededYears: HistoricalEditionYear[] = [];
    if (!historicalMuniByYear[historicalYearFrom]) neededYears.push(historicalYearFrom);
    if (
      historicalYearTo !== historicalYearFrom &&
      !historicalMuniByYear[historicalYearTo]
    ) {
      neededYears.push(historicalYearTo);
    }

    let cancelled = false;
    const targetCartoYear: StatisticalSourceReferenceYear = historicalYearTo >= 2025 ? 2025 : 2020;
    setStatisticalSourceYear(targetCartoYear);

    if (!historicalManifest || !historicalNacionalEntidades || neededYears.length > 0) {
      setProgressiveLoadingLabel(
        `Cargando series oficiales INEGI ${historicalYearFrom}–${historicalYearTo}...`,
      );
      void (async () => {
        try {
          const [man, natEnt, ...muniFiles] = await Promise.all([
            historicalManifest ? Promise.resolve(historicalManifest) : loadHistoricalManifest(),
            historicalNacionalEntidades
              ? Promise.resolve(historicalNacionalEntidades)
              : loadHistoricalNacionalEntidades(),
            ...neededYears.map((yr) => loadHistoricalMunicipalitiesYear(yr)),
          ]);
          if (cancelled) return;
          if (man && !historicalManifest) setHistoricalManifest(man);
          if (natEnt && !historicalNacionalEntidades) setHistoricalNacionalEntidades(natEnt);
          if (neededYears.length > 0) {
            setHistoricalMuniByYear((prev) => {
              const next = { ...prev };
              neededYears.forEach((yr, idx) => {
                const loaded = muniFiles[idx];
                if (loaded) next[yr] = loaded;
              });
              return next;
            });
          }
          if (man) {
            setSourceLoadState({
              sourceId: 'inegi_historico_1990_2025',
              status: 'ready',
              message: `INEGI Serie Histórica ${historicalYearFrom}–${historicalYearTo} activa (${man.editions.length} ediciones oficiales 1990–2025 · control territorial de ${man.territorialEventCount} municipios).`,
              loadedLevels: ['nacional', 'entidad', 'municipio'],
              loadedAtIso: new Date().toISOString(),
            });
          }
        } catch (err) {
          if (cancelled) return;
          setSourceLoadState({
            sourceId: 'inegi_historico_1990_2025',
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'No fue posible cargar las bases históricas oficiales INEGI 1990–2025.',
            loadedLevels: [],
          });
        } finally {
          if (!cancelled) setProgressiveLoadingLabel(null);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
    historicalManifest,
    historicalNacionalEntidades,
    historicalMuniByYear,
  ]);

  const ensureAllHistoricalMuniYears = useCallback(async () => {
    if (historicalMuniLoadedAllRef.current || !historicalManifest) return;
    historicalMuniLoadedAllRef.current = true;
    try {
      const loadedAll = await loadAllHistoricalMunicipalityYears(historicalManifest.years);
      setHistoricalMuniByYear((prev) => ({ ...prev, ...loadedAll }));
    } catch {
      historicalMuniLoadedAllRef.current = false;
    }
  }, [historicalManifest]);

  const setHistoricalYearFrom = useCallback(
    (nextFrom: HistoricalEditionYear) => {
      setHistoricalYearFromState(nextFrom);
      if (nextFrom >= historicalYearTo) {
        const allYears: HistoricalEditionYear[] = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025];
        const nextHigher = allYears.find((y) => y > nextFrom);
        if (nextHigher) setHistoricalYearToState(nextHigher);
      }
    },
    [historicalYearTo],
  );

  const setHistoricalYearTo = useCallback(
    (nextTo: HistoricalEditionYear) => {
      setHistoricalYearToState(nextTo);
      if (nextTo <= historicalYearFrom) {
        const allYears: HistoricalEditionYear[] = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025];
        const nextLower = [...allYears].reverse().find((y) => y < nextTo);
        if (nextLower) setHistoricalYearFromState(nextLower);
      }
    },
    [historicalYearFrom],
  );

  const setHistoricalChangeMetric = useCallback(
    (nextMetric: HistoricalChangeMetric) => {
      setHistoricalChangeMetricState(nextMetric);
      if (nextMetric === 'level_to') {
        if (
          colorRampId === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID ||
          colorRampId === 'divergent-amber-petrol'
        ) {
          setColorRampId(DEFAULT_COLOR_RAMP_ID);
        }
      } else if (
        colorRampId !== DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID &&
        colorRampId !== 'divergent-amber-petrol'
      ) {
        setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
      }
    },
    [colorRampId],
  );

  // On-demand loader for CONAPO Proyecciones demográficas (1990–2040)
  useEffect(() => {
    if (!isProjectionsSource) return;
    let cancelled = false;

    const needsBase =
      !projectionsManifest || !projectionsNacEnt || !projectionsMunIndex || !projectionsMunPobSeries;
    const needsAnnual = !projectionsAnnualMunByYear[projectionYear];

    if (needsBase || needsAnnual) {
      if (needsBase) {
        setProgressiveLoadingLabel('Cargando proyecciones oficiales CONAPO 1990–2040...');
      }
      void (async () => {
        try {
          const [man, nacEnt, munIdx, munPob, annualMun, histMan, histNacEnt] = await Promise.all([
            projectionsManifest ? Promise.resolve(projectionsManifest) : loadConapoProjectionsManifest(),
            projectionsNacEnt ? Promise.resolve(projectionsNacEnt) : loadConapoNacionalEntidades(),
            projectionsMunIndex ? Promise.resolve(projectionsMunIndex) : loadConapoMunicipiosIndex(),
            projectionsMunPobSeries
              ? Promise.resolve(projectionsMunPobSeries)
              : loadConapoMunicipiosPobSeries(),
            projectionsAnnualMunByYear[projectionYear]
              ? Promise.resolve(projectionsAnnualMunByYear[projectionYear])
              : loadConapoAnnualMunicipios(projectionYear),
            historicalManifest ? Promise.resolve(historicalManifest) : loadHistoricalManifest().catch(() => null),
            historicalNacionalEntidades
              ? Promise.resolve(historicalNacionalEntidades)
              : loadHistoricalNacionalEntidades().catch(() => null),
          ]);
          if (cancelled) return;
          if (man && !projectionsManifest) setProjectionsManifest(man);
          if (nacEnt && !projectionsNacEnt) setProjectionsNacEnt(nacEnt);
          if (munIdx && !projectionsMunIndex) setProjectionsMunIndex(munIdx);
          if (munPob && !projectionsMunPobSeries) setProjectionsMunPobSeries(munPob);
          if (annualMun && !projectionsAnnualMunByYear[projectionYear]) {
            setProjectionsAnnualMunByYear((prev) => ({ ...prev, [projectionYear]: annualMun }));
          }
          if (histMan && !historicalManifest) setHistoricalManifest(histMan);
          if (histNacEnt && !historicalNacionalEntidades) setHistoricalNacionalEntidades(histNacEnt);
          if (man) {
            const phaseLabel =
              projectionYear <= man.reconstructedCutoffYear
                ? 'población reconstruida (Conciliación 1950–2019)'
                : 'proyección prospectiva (Proyecciones 2020–2070)';
            setSourceLoadState({
              sourceId: 'conapo_proyecciones_1990_2040',
              status: 'ready',
              message: `CONAPO ${projectionYear} activa — ${phaseLabel} · ${man.municipalityCount.toLocaleString('es-MX')} municipios.`,
              loadedLevels: ['nacional', 'entidad', 'municipio'],
              loadedAtIso: new Date().toISOString(),
            });
          }
        } catch (err) {
          if (cancelled) return;
          setSourceLoadState({
            sourceId: 'conapo_proyecciones_1990_2040',
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'No fue posible cargar las proyecciones demográficas oficiales de CONAPO.',
            loadedLevels: [],
          });
        } finally {
          if (!cancelled) setProgressiveLoadingLabel(null);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [
    isProjectionsSource,
    projectionYear,
    projectionsManifest,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsMunPobSeries,
    projectionsAnnualMunByYear,
    historicalManifest,
    historicalNacionalEntidades,
  ]);

  const ensureProjectionStatePyramids = useCallback(
    async (cveEnt: string) => {
      const padded = cveEnt.padStart(2, '0');
      if (!padded || padded === '00') return;
      if (projectionsStatePyramidsByEnt[padded] || loadingProjectionPyramidEntsRef.current.has(padded)) {
        return;
      }
      loadingProjectionPyramidEntsRef.current.add(padded);
      try {
        const loaded = await loadConapoStatePyramids(padded);
        setProjectionsStatePyramidsByEnt((prev) => ({ ...prev, [padded]: loaded }));
      } catch {
        // Ignore transient fetch errors; user can re-select
      } finally {
        loadingProjectionPyramidEntsRef.current.delete(padded);
      }
    },
    [projectionsStatePyramidsByEnt],
  );

  // Lazily load municipal pyramids for the focused municipality's state
  useEffect(() => {
    if (!isProjectionsSource) return;
    const focusedMunCve =
      selectedCvegeo && selectedCvegeo.length === 5
        ? selectedCvegeo
        : filter.cveEnt && filter.cveMun
          ? buildMunicipioKey(filter.cveEnt, filter.cveMun)
          : null;
    if (!focusedMunCve) return;
    const cveEnt = focusedMunCve.slice(0, 2);
    void ensureProjectionStatePyramids(cveEnt);
  }, [isProjectionsSource, selectedCvegeo, filter.cveEnt, filter.cveMun, ensureProjectionStatePyramids]);

  // Synchronize divergent vs sequential color ramp automatically for CONAPO growth indicators
  useEffect(() => {
    if (!isProjectionsSource) return;
    const isGrowth = isProjectionGrowthIndicator(indicatorCode);
    if (isGrowth) {
      if (
        colorRampId !== DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID &&
        colorRampId !== 'divergent-amber-petrol'
      ) {
        setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
      }
    } else if (
      colorRampId === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID ||
      colorRampId === 'divergent-amber-petrol'
    ) {
      setColorRampId(DEFAULT_COLOR_RAMP_ID);
    }
  }, [isProjectionsSource, indicatorCode, colorRampId]);

  const setProjectionYear = useCallback((nextYear: number) => {
    const clamped = Math.max(PROJECTIONS_MIN_YEAR, Math.min(PROJECTIONS_MAX_YEAR, Math.round(nextYear)));
    setProjectionYearState(clamped);
  }, []);

  const setProjectionGrowthFromYear = useCallback(
    (nextFrom: number) => {
      const clamped = Math.max(PROJECTIONS_MIN_YEAR, Math.min(PROJECTIONS_MAX_YEAR - 1, Math.round(nextFrom)));
      setProjectionGrowthFromYearState(clamped);
      if (clamped >= projectionGrowthToYear) {
        setProjectionGrowthToYearState(Math.min(PROJECTIONS_MAX_YEAR, clamped + 5));
      }
    },
    [projectionGrowthToYear],
  );

  const setProjectionGrowthToYear = useCallback(
    (nextTo: number) => {
      const clamped = Math.max(PROJECTIONS_MIN_YEAR + 1, Math.min(PROJECTIONS_MAX_YEAR, Math.round(nextTo)));
      setProjectionGrowthToYearState(clamped);
      if (clamped <= projectionGrowthFromYear) {
        setProjectionGrowthFromYearState(Math.max(PROJECTIONS_MIN_YEAR, clamped - 5));
      }
    },
    [projectionGrowthFromYear],
  );

  // On-demand loader for Migración (CONAPO IIM 2000–2020 + INEGI Censo 2020 + EIC 2025)
  useEffect(() => {
    if (!isMigracionSource) return;
    if (migracionManifest && migracionNacEnt && migracionMun) return;
    let cancelled = false;
    setProgressiveLoadingLabel('Cargando bases oficiales CONAPO IIM 2000–2020 e INEGI Migración...');
    void (async () => {
      try {
        const [man, nacEnt, mun] = await Promise.all([
          migracionManifest ? Promise.resolve(migracionManifest) : loadMigracionConapoManifest(),
          migracionNacEnt ? Promise.resolve(migracionNacEnt) : loadMigracionConapoNacEnt(),
          migracionMun ? Promise.resolve(migracionMun) : loadMigracionConapoMunicipios(),
        ]);
        if (cancelled) return;
        if (man) setMigracionManifest(man);
        if (nacEnt) setMigracionNacEnt(nacEnt);
        if (mun) setMigracionMun(mun);
        if (man && nacEnt && mun) {
          setSourceLoadState({
            sourceId: 'conapo_migracion_2000_2020',
            status: 'ready',
            message: `CONAPO IIM (${migracionYear}) + INEGI Migración cargados — 32 entidades y ${man.municipalityCount.toLocaleString('es-MX')} municipios (6 grados oficiales preservados).`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
            loadedAtIso: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'conapo_migracion_2000_2020',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'No fue posible cargar las bases oficiales de Migración (CONAPO / INEGI).',
          loadedLevels: [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isMigracionSource, migracionManifest, migracionNacEnt, migracionMun, migracionYear]);

  // On-demand loader for Diversidad Cultural (INPI 2020 + INEGI Censo 2020 + EIC 2025)
  useEffect(() => {
    if (!isDiversidadSource) return;
    if (diversidadManifest && diversidadNacEnt && diversidadMun) return;
    let cancelled = false;
    setProgressiveLoadingLabel('Cargando indicadores oficiales INPI 2020 e INEGI Diversidad Cultural...');
    void (async () => {
      try {
        const [man, nacEnt, mun] = await Promise.all([
          diversidadManifest ? Promise.resolve(diversidadManifest) : loadDiversidadInpiManifest(),
          diversidadNacEnt ? Promise.resolve(diversidadNacEnt) : loadDiversidadInpiNacEnt(),
          diversidadMun ? Promise.resolve(diversidadMun) : loadDiversidadInpiMunicipios(),
        ]);
        if (cancelled) return;
        if (man) setDiversidadManifest(man);
        if (nacEnt) setDiversidadNacEnt(nacEnt);
        if (mun) setDiversidadMun(mun);
        if (man && nacEnt && mun) {
          setSourceLoadState({
            sourceId: 'inpi_diversidad_2020',
            status: 'ready',
            message: `INPI 2020 + INEGI Etnicidad cargados — 32 entidades, ${man.municipalityCount.toLocaleString('es-MX')} municipios y ${man.pueblosCount} pueblos indígenas (INALI).`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
            loadedAtIso: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'inpi_diversidad_2020',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'No fue posible cargar las bases oficiales de Diversidad Cultural (INPI / INEGI).',
          loadedLevels: [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDiversidadSource, diversidadManifest, diversidadNacEnt, diversidadMun]);

  // Synchronize divergent vs sequential color ramp automatically for signed migration balance indicators
  useEffect(() => {
    if (!isMigracionSource) return;
    const isDivergent = isMigrationDivergentIndicator(indicatorCode);
    if (isDivergent) {
      if (
        colorRampId !== DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID &&
        colorRampId !== 'divergent-amber-petrol'
      ) {
        setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
      }
    } else if (
      colorRampId === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID ||
      colorRampId === 'divergent-amber-petrol'
    ) {
      setColorRampId(DEFAULT_COLOR_RAMP_ID);
    }
  }, [isMigracionSource, indicatorCode, colorRampId]);

  // Ensure indicator matches active territorial level in Migración & Diversidad (avoid empty map on level switch)
  useEffect(() => {
    if (isMigracionSource && filter.level === 'municipio') {
      const stateOnlyCodes = new Set(['TASA_NETA_MIG', 'SALDO_NETO_MIG', 'MIG_INTL_15_20', 'PCT_RET_INTL']);
      if (stateOnlyCodes.has(indicatorCode)) {
        setIndicatorCode('IIM_GIM');
      }
    }
    if (isDiversidadSource) {
      if (filter.level === 'entidad') {
        if (indicatorCode === 'INPI_TIPOMUN_IND') setIndicatorCode('INPI_PCT_PHOG_IND');
        else if (indicatorCode === 'INPI_TIPOMUN_AFRO') setIndicatorCode('INPI_PCT_POB_AFRO');
      } else if (filter.level === 'municipio') {
        const stateOnlyDiv = new Set(['HLI_PCT_ANALF', 'AFRO_PCT_ANALF', 'HLI_PCT_PEA', 'AFRO_PCT_PEA']);
        if (stateOnlyDiv.has(indicatorCode)) {
          setIndicatorCode('INPI_TIPOMUN_IND');
        }
      }
    }
  }, [isMigracionSource, isDiversidadSource, filter.level, indicatorCode]);

  const setMigracionYear = useCallback((nextYear: MigracionIimYear) => {
    if (!MIGRACION_IIM_YEARS.includes(nextYear)) return;
    setMigracionYearState(nextYear);
  }, []);

  const setVitalesYear = useCallback((nextYear: VitalesYear) => {
    if (!VITALES_YEARS.includes(nextYear)) return;
    setVitalesYearState(nextYear);
  }, []);

  // On-demand loader for Estadísticas Vitales core bundles (manifest + nacional/entidades + municipal 7-year series)
  useEffect(() => {
    if (!isVitalesSource) return;
    if (vitalesManifest && vitalesNacEnt && vitalesMunSeries) return;
    let cancelled = false;
    setProgressiveLoadingLabel(
      'Cargando estadísticas vitales oficiales INEGI (ENR/EDR/EMAT/ED 2019–2025) y denominadores CONAPO...',
    );
    void (async () => {
      try {
        const [man, nacEnt, munSer] = await Promise.all([
          vitalesManifest ? Promise.resolve(vitalesManifest) : loadVitalesManifest(),
          vitalesNacEnt ? Promise.resolve(vitalesNacEnt) : loadVitalesNacEnt(),
          vitalesMunSeries ? Promise.resolve(vitalesMunSeries) : loadVitalesMunSeries(),
        ]);
        if (cancelled) return;
        if (man) setVitalesManifest(man);
        if (nacEnt) setVitalesNacEnt(nacEnt);
        if (munSer) setVitalesMunSeries(munSer);
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'inegi_vitales_2019_2025',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'No fue posible cargar las bases oficiales de Estadísticas Vitales (INEGI 2019–2025).',
          loadedLevels: [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isVitalesSource, vitalesManifest, vitalesNacEnt, vitalesMunSeries]);

  // Lazy annual municipal loader for selected Vitales year (2019–2025)
  useEffect(() => {
    if (!isVitalesSource) return;
    if (vitalesMunByYear[vitalesYear]) {
      if (vitalesManifest && vitalesNacEnt) {
        setSourceLoadState({
          sourceId: 'inegi_vitales_2019_2025',
          status: 'ready',
          message: `INEGI Estadísticas Vitales ${vitalesYear} + CONAPO activos — 32 entidades y ${vitalesManifest.municipalityCount.toLocaleString('es-MX')} municipios.`,
          loadedLevels: ['nacional', 'entidad', 'municipio'],
          loadedAtIso: new Date().toISOString(),
        });
      }
      return;
    }
    let cancelled = false;
    setProgressiveLoadingLabel(`Cargando microdatos municipales INEGI Estadísticas Vitales ${vitalesYear}...`);
    void (async () => {
      try {
        const munYr = await loadVitalesMunYear(vitalesYear);
        if (cancelled) return;
        if (munYr) {
          setVitalesMunByYear((prev) => ({ ...prev, [vitalesYear]: munYr }));
          setSourceLoadState({
            sourceId: 'inegi_vitales_2019_2025',
            status: 'ready',
            message: `INEGI Estadísticas Vitales ${vitalesYear} + CONAPO cargados — 32 entidades y ${Object.keys(munYr.units).length.toLocaleString('es-MX')} municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
            loadedAtIso: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'inegi_vitales_2019_2025',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : `No fue posible cargar los datos municipales de Estadísticas Vitales ${vitalesYear}.`,
          loadedLevels: vitalesNacEnt ? ['nacional', 'entidad'] : [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isVitalesSource, vitalesYear, vitalesMunByYear, vitalesManifest, vitalesNacEnt]);

  // Auto-switch divergent color ramp for signed natural growth balance indicators (VIT_TCN, VIT_CREC_NAT)
  useEffect(() => {
    if (!isVitalesSource) return;
    const isSignedBalance = indicatorCode === 'VIT_TCN' || indicatorCode === 'VIT_CREC_NAT';
    if (isSignedBalance) {
      if (
        colorRampId !== DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID &&
        colorRampId !== 'divergent-amber-petrol'
      ) {
        setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
      }
    } else if (
      colorRampId === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID ||
      colorRampId === 'divergent-amber-petrol'
    ) {
      setColorRampId(DEFAULT_COLOR_RAMP_ID);
    }
  }, [isVitalesSource, indicatorCode, colorRampId]);

  // Lazy loader for Infraestructura, Servicios y Actividad Económica (never loads all country points upfront)
  useEffect(() => {
    if (!isInfraSource) return;
    if (infraManifest && infraNacEnt && infraMun && infraTileIndex) {
      setSourceLoadState({
        sourceId: 'infraestructura_servicios_economia',
        status: 'ready',
        message: `Infraestructura y Economía activos — 32 entidades, ${infraManifest.municipalityCount.toLocaleString('es-MX')} municipios y ${infraManifest.tileCount} teselas espaciales bajo demanda.`,
        loadedLevels: ['nacional', 'entidad', 'municipio'],
        loadedAtIso: new Date().toISOString(),
      });
      return;
    }
    let cancelled = false;
    setProgressiveLoadingLabel(
      'Cargando indicadores oficiales CLUES, SEP, DENUE y Censos Económicos 2024 + índice de teselas...',
    );
    void (async () => {
      try {
        const [man, nacEnt, munFile, tIdx] = await Promise.all([
          infraManifest ? Promise.resolve(infraManifest) : loadInfraManifest(),
          infraNacEnt ? Promise.resolve(infraNacEnt) : loadInfraNacEnt(),
          infraMun ? Promise.resolve(infraMun) : loadInfraMunicipios(),
          infraTileIndex ? Promise.resolve(infraTileIndex) : loadInfraTileIndex(),
        ]);
        if (cancelled) return;
        if (man) setInfraManifest(man);
        if (nacEnt) setInfraNacEnt(nacEnt);
        if (munFile) setInfraMun(munFile);
        if (tIdx) setInfraTileIndex(tIdx);
        setSourceLoadState({
          sourceId: 'infraestructura_servicios_economia',
          status: 'ready',
          message: `CLUES · SEP · DENUE · CE 2024 cargados — ${man.municipalityCount.toLocaleString('es-MX')} municipios y ${tIdx.tileCount} teselas espaciales (carga por extensión del mapa).`,
          loadedLevels: ['nacional', 'entidad', 'municipio'],
          loadedAtIso: new Date().toISOString(),
        });
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'infraestructura_servicios_economia',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'No fue posible cargar las bases de Infraestructura, servicios y actividad económica.',
          loadedLevels: [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isInfraSource, infraManifest, infraNacEnt, infraMun, infraTileIndex]);

  // Lazy loader for Distribución espacial de la población (COG manifest + state baselines)
  useEffect(() => {
    if (!isDistribucionSource) return;
    if (distribucionBundle) {
      setSourceLoadState({
        sourceId: 'distribucion_espacial_poblacion',
        status: 'ready',
        message: `Distribución espacial activa — ${distribucionBundle.manifest.layers.length} capas raster COG (WorldPop 2000–2030 y EC JRC GHS-POP R2023A 2025) con lectura parcial HTTP Range.`,
        loadedLevels: ['nacional', 'entidad'],
        loadedAtIso: new Date().toISOString(),
      });
      return;
    }
    let cancelled = false;
    setProgressiveLoadingLabel('Cargando catálogo raster COG (WorldPop y GHS-POP R2023A)...');
    void (async () => {
      try {
        const bundle = await loadDistribucionEspacialBundle();
        if (cancelled) return;
        setDistribucionBundle(bundle);
        setDistribucionLayerId(bundle.manifest.defaultLayerId || bundle.manifest.layers[0]?.id || 'worldpop_r2024b_cn_2020_30ss');
        setSourceLoadState({
          sourceId: 'distribucion_espacial_poblacion',
          status: 'ready',
          message: `WorldPop y GHS-POP R2023A cargados (${bundle.manifest.layers.length} capas COG, 232 ANP, 1,474 cuencas y 976 subcuencas disponibles bajo demanda).`,
          loadedLevels: ['nacional', 'entidad'],
          loadedAtIso: new Date().toISOString(),
        });
      } catch (err) {
        if (cancelled) return;
        setSourceLoadState({
          sourceId: 'distribucion_espacial_poblacion',
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'No fue posible cargar el manifiesto de Distribución espacial de la población.',
          loadedLevels: [],
        });
      } finally {
        if (!cancelled) setProgressiveLoadingLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDistribucionSource, distribucionBundle]);

  // Lazy load ANP / Cuencas / Subcuencas GeoJSON catalogs only when user picks that AOI mode
  const setDistribucionAoiMode = useCallback(
    (nextMode: DistribucionAoiMode) => {
      setDistribucionAoiModeState(nextMode);
      setDistribucionUploadError(null);
      if (nextMode !== 'poligono_dibujado') {
        setDistribucionDrawActive(false);
      } else {
        setDistribucionDrawActive(true);
      }
      const catalogKind: 'anp' | 'cuencas' | 'subcuencas' | null =
        nextMode === 'anp'
          ? 'anp'
          : nextMode === 'cuenca'
            ? 'cuencas'
            : nextMode === 'subcuenca'
              ? 'subcuencas'
              : null;
      if (catalogKind && !distribucionAoiCatalogs[catalogKind]) {
        setDistribucionAoiCatalogLoading(true);
        void loadDistribucionAoiCollection(catalogKind)
          .then((col) => {
            setDistribucionAoiCatalogs((prev) => ({ ...prev, [catalogKind]: col }));
          })
          .finally(() => {
            setDistribucionAoiCatalogLoading(false);
          });
      }
    },
    [distribucionAoiCatalogs],
  );

  // Sync Entidad / Municipio selection from map or sidebar into distribucionActiveAoi when in entidad/municipio AOI mode
  useEffect(() => {
    if (!isDistribucionSource) return;
    if (distribucionAoiMode !== 'entidad' && distribucionAoiMode !== 'municipio') return;

    const targetKey =
      distribucionAoiMode === 'municipio'
        ? selectedCvegeo && selectedCvegeo.length === 5
          ? selectedCvegeo
          : filter.cveEnt && filter.cveMun
            ? buildMunicipioKey(filter.cveEnt, filter.cveMun)
            : null
        : selectedCvegeo && selectedCvegeo.length === 2
          ? selectedCvegeo
          : filter.cveEnt || null;

    if (!targetKey) return;
    if (distribucionActiveAoi?.id === `${distribucionAoiMode}:${targetKey}`) return;

    const asset =
      distribucionAoiMode === 'municipio' ? mapLayers.municipios : mapLayers.entidades;
    if (!asset) return;

    const indexed = asset.indexedFeatures.find((f) => f.cvegeo === targetKey);
    const geom = indexed?.feature.geometry;
    if (!indexed || !geom) return;
    if (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon') return;

    // IndexedGeoFeature.bbox is [minLat, minLng, maxLat, maxLng]; convert to [minLon, minLat, maxLon, maxLat]
    const [minLat, minLon, maxLat, maxLon] = indexed.bbox;
    const entityLabel = FEDERAL_ENTITIES_BY_CODE[indexed.cveEnt]?.name ?? '';

    setDistribucionActiveAoi({
      id: `${distribucionAoiMode}:${targetKey}`,
      name: indexed.name,
      subtitle:
        distribucionAoiMode === 'municipio'
          ? `Municipio CVEGEO ${targetKey}${entityLabel ? ` · ${entityLabel}` : ''}`
          : `Entidad federativa CVEGEO ${targetKey}`,
      geometry: geom as GeoJSON.Polygon | GeoJSON.MultiPolygon,
      bbox: [minLon, minLat, maxLon, maxLat],
    });
  }, [
    isDistribucionSource,
    distribucionAoiMode,
    selectedCvegeo,
    filter.cveEnt,
    filter.cveMun,
    mapLayers.entidades,
    mapLayers.municipios,
    distribucionActiveAoi?.id,
  ]);

  // Live fractional-pixel COG zonal calculation whenever active layer, AOI, or inhabited threshold changes
  useEffect(() => {
    if (!isDistribucionSource || !distribucionBundle || !activeDistribucionLayer || !distribucionActiveAoi) {
      return;
    }
    let cancelled = false;
    setDistribucionZonalLoading(true);
    setDistribucionMultiLayerRows([]);
    void computeDistribucionZonalStats({
      layer: activeDistribucionLayer,
      manifest: distribucionBundle.manifest,
      geometry: distribucionActiveAoi.geometry,
      aoiMode: distribucionAoiMode,
      aoiId: distribucionActiveAoi.id,
      aoiName: distribucionActiveAoi.name,
      aoiSubtitle: distribucionActiveAoi.subtitle,
      inhabitedThresholdDensity: distribucionInhabitedThreshold,
      includeClippedRaster: true,
    })
      .then((res) => {
        if (!cancelled) setDistribucionZonalResult(res);
      })
      .catch(() => {
        if (!cancelled) setDistribucionZonalResult(null);
      })
      .finally(() => {
        if (!cancelled) setDistribucionZonalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isDistribucionSource,
    distribucionBundle,
    activeDistribucionLayer,
    distribucionActiveAoi,
    distribucionAoiMode,
    distribucionInhabitedThreshold,
  ]);

  const runDistribucionMultiLayerComparison = useCallback(async () => {
    if (!distribucionBundle || !distribucionActiveAoi) return;
    setDistribucionMultiLayerLoading(true);
    try {
      const rows = await computeAoiMultiLayerComparison({
        manifest: distribucionBundle.manifest,
        geometry: distribucionActiveAoi.geometry,
        aoiMode: distribucionAoiMode,
        aoiId: distribucionActiveAoi.id,
        aoiName: distribucionActiveAoi.name,
        inhabitedThresholdDensity: distribucionInhabitedThreshold,
      });
      setDistribucionMultiLayerRows(rows);
    } finally {
      setDistribucionMultiLayerLoading(false);
    }
  }, [
    distribucionBundle,
    distribucionActiveAoi,
    distribucionAoiMode,
    distribucionInhabitedThreshold,
  ]);

  const inspectDistribucionPixel = useCallback(
    async (lon: number, lat: number) => {
      if (!activeDistribucionLayer) return;
      const sample = await sampleCogPixelAtLonLat(activeDistribucionLayer, lon, lat);
      setDistribucionPixelSample(sample);
    },
    [activeDistribucionLayer],
  );

  const addDistribucionDrawVertex = useCallback((lat: number, lng: number) => {
    setDistribucionDrawVertices((prev) => [...prev, [lat, lng]]);
  }, []);

  const undoDistribucionDrawVertex = useCallback(() => {
    setDistribucionDrawVertices((prev) => prev.slice(0, -1));
  }, []);

  const clearDistribucionDraw = useCallback(() => {
    setDistribucionDrawVertices([]);
    setDistribucionActiveAoi(null);
    setDistribucionZonalResult(null);
    setDistribucionMultiLayerRows([]);
  }, []);

  const finishDistribucionDrawPolygon = useCallback(
    (customName?: string) => {
      if (distribucionDrawVertices.length < 3) return;
      const ring: number[][] = distribucionDrawVertices.map(([lat, lng]) => [lng, lat]);
      ring.push([ring[0][0], ring[0][1]]);
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const label = customName?.trim() || `Polígono dibujado (${distribucionDrawVertices.length} vértices)`;
      setDistribucionAoiModeState('poligono_dibujado');
      setDistribucionDrawActive(false);
      setDistribucionActiveAoi({
        id: `drawn-${Date.now()}`,
        name: label,
        subtitle: `Área delimitada interactivamente en mapa (${distribucionDrawVertices.length} vértices WGS84)`,
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
        bbox: [minX, minY, maxX, maxY],
      });
    },
    [distribucionDrawVertices],
  );

  const importDistribucionAoiFile = useCallback(async (file: File) => {
    setDistribucionUploadError(null);
    try {
      const text = await file.text();
      const parsed = parseAoiUploadFile(text, file.name);
      if (!parsed.ok || !parsed.aoi) {
        setDistribucionUploadError(parsed.error ?? 'No se pudo leer el archivo espacial.');
        return;
      }
      setDistribucionAoiModeState('archivo_externo');
      setDistribucionDrawActive(false);
      setDistribucionActiveAoi(parsed.aoi);
    } catch {
      setDistribucionUploadError('Error al leer el archivo GeoJSON o KML seleccionado.');
    }
  }, []);

  const toggleInfraCategory = useCallback((cat: InfraCategoryId) => {
    setInfraCategoriesEnabled((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }, []);

  const setAllInfraCategories = useCallback((enabled: boolean) => {
    setInfraCategoriesEnabled({
      hospitales: enabled,
      clinicas: enabled,
      escuelas: enabled,
      comercio: enabled,
      industria: enabled,
      servicios: enabled,
    });
  }, []);

  const loadInfraTilesForViewport = useCallback(
    async (bounds: InfraViewportBounds, zoom: number) => {
      if (!isInfraSource || !infraTileIndex || !infraShowPointsOnMap) return;
      // At national zoom (< 7), show macro clusters from tile_index.json without downloading individual tile payloads
      if (zoom < 7) {
        setInfraActiveTileIds([]);
        return;
      }
      const intersecting = findIntersectingTiles(infraTileIndex, bounds, 0.05);
      // Guard: cap concurrent viewport fetch to 12 tiles max to avoid ever downloading the entire country
      const capped = intersecting.slice(0, 12);
      const ids = capped.map((t) => t.id);
      setInfraActiveTileIds(ids);

      const missing = ids.filter((id) => !getCachedInfraTile(id));
      if (missing.length === 0) {
        // Ensure state map reflects cached tiles
        setInfraLoadedTiles((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const id of ids) {
            const cached = getCachedInfraTile(id);
            if (cached && !next[id]) {
              next[id] = cached;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        return;
      }

      setInfraLoadingTiles(true);
      try {
        const fetched = await Promise.all(missing.map((id) => loadInfraTile(id)));
        setInfraLoadedTiles((prev) => {
          const next = { ...prev };
          for (const bundle of fetched) {
            if (bundle) next[bundle.id] = bundle;
          }
          return next;
        });
      } finally {
        setInfraLoadingTiles(false);
      }
    },
    [isInfraSource, infraTileIndex, infraShowPointsOnMap],
  );

  const evaluateInfraProbePoint = useCallback(
    async (lat: number, lng: number, radiusKmOverride?: number) => {
      setInfraProbePoint({ lat, lng });
      if (!infraTileIndex) return;
      const rad = Math.max(radiusKmOverride ?? infraBufferRadiusKm, 35);
      const nearby = findTilesWithinRadius(infraTileIndex, lat, lng, rad).slice(0, 9);
      const missing = nearby.map((t) => t.id).filter((id) => !getCachedInfraTile(id));
      if (missing.length === 0) {
        setInfraLoadedTiles((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const t of nearby) {
            const c = getCachedInfraTile(t.id);
            if (c && !next[t.id]) {
              next[t.id] = c;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        return;
      }
      setInfraLoadingTiles(true);
      try {
        const fetched = await Promise.all(missing.map((id) => loadInfraTile(id)));
        setInfraLoadedTiles((prev) => {
          const next = { ...prev };
          for (const b of fetched) {
            if (b) next[b.id] = b;
          }
          return next;
        });
      } finally {
        setInfraLoadingTiles(false);
      }
    },
    [infraTileIndex, infraBufferRadiusKm],
  );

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

  const areaKm2Lookup = useMemo(
    () => buildOfficialAreaKm2Lookup(effectiveMapLayers, officialAreasCatalog),
    [effectiveMapLayers, officialAreasCatalog],
  );

  const historicalSurfaceAreasByCvegeo = useMemo<Record<string, { areaKm2: number }>>(() => {
    const out: Record<string, { areaKm2: number }> = {};
    for (const [cg, km2] of Object.entries(areaKm2Lookup)) {
      if (typeof km2 === 'number' && Number.isFinite(km2) && km2 > 0) {
        out[cg] = { areaKm2: km2 };
      }
    }
    return out;
  }, [areaKm2Lookup]);

  const historicalComparisonBundle = useMemo<HistoricalComparisonBundle | null>(() => {
    if (!isHistoricalSource || !historicalManifest || !historicalNacionalEntidades) return null;
    const effectiveLevel: TerritorialLevel =
      filter.level === 'municipio' ? 'municipio' : 'entidad';
    return buildHistoricalComparisonBundle({
      manifest: historicalManifest,
      nacionalEntidades: historicalNacionalEntidades,
      muniFrom: historicalMuniByYear[historicalYearFrom] ?? null,
      muniTo: historicalMuniByYear[historicalYearTo] ?? null,
      level: effectiveLevel,
      selectedEntityCode: effectiveLevel === 'municipio' ? (filter.cveEnt || null) : null,
      yearFrom: historicalYearFrom,
      yearTo: historicalYearTo,
      indicatorCode,
      changeMetric: historicalChangeMetric,
      surfaceAreasByCvegeo: historicalSurfaceAreasByCvegeo,
    });
  }, [
    isHistoricalSource,
    historicalManifest,
    historicalNacionalEntidades,
    historicalMuniByYear,
    historicalYearFrom,
    historicalYearTo,
    filter.level,
    filter.cveEnt,
    indicatorCode,
    historicalChangeMetric,
    historicalSurfaceAreasByCvegeo,
  ]);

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
    if (activeSourceId === 'conapo' || activeSourceId === 'coneval') {
      const baseMap: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {
        ...(activeMarginacionEdition?.tabularByLevel ?? {}),
      };
      if (activeSourceId === 'coneval' && activeMarginacionYear === 2020) {
        const allLocs = Object.values(conevalLocalitiesByEntity).flat();
        if (allLocs.length > 0) {
          baseMap.localidad = {
            id: 'coneval-2020-localidad',
            level: 'localidad',
            fileName: 'IRS_localidades_2020.json',
            fileSizeBytes: 0,
            loadedAtIso: new Date().toISOString(),
            sourceOrigin: 'hosted',
            recordCount: allLocs.length,
            detectedIndicatorCodes: Object.keys(allLocs[0].values),
            zeroCellCount: 0,
            confidentialCellCount: 0,
            unavailableCellCount: 0,
            suppressedCellCount: 0,
            duplicateRowsSkipped: 0,
            excludedAggregateRows: 0,
            records: allLocs,
          };
        }
      }
      return baseMap;
    }
    if (activeSourceId === 'pobreza_coneval_inegi') {
      return activePobrezaEdition?.tabularByLevel ?? {};
    }
    if (activeSourceId === 'pnud_idh_2010_2020') {
      return activeIdhEdition?.datasets ?? {};
    }
    if (activeSourceId === 'inegi_historico_1990_2025') {
      if (!historicalComparisonBundle) return {};
      const out: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {
        [historicalComparisonBundle.tabularDataset.level]:
          historicalComparisonBundle.tabularDataset,
      };
      if (historicalComparisonBundle.nationalRecord) {
        const nr = historicalComparisonBundle.nationalRecord;
        out.nacional = {
          id: `inegi-historico-nacional-${historicalComparisonBundle.yearFrom}-${historicalComparisonBundle.yearTo}`,
          level: 'nacional',
          fileName: 'nacional_entidades.json',
          fileSizeBytes: 0,
          loadedAtIso: new Date().toISOString(),
          sourceOrigin: 'hosted',
          recordCount: 1,
          detectedIndicatorCodes: [historicalComparisonBundle.indicator.code],
          zeroCellCount: 0,
          confidentialCellCount: 0,
          unavailableCellCount: nr.activeValue === null ? 1 : 0,
          suppressedCellCount: 0,
          duplicateRowsSkipped: 0,
          excludedAggregateRows: 0,
          records: [
            {
              cvegeo: '00',
              cveEnt: '00',
              name: nr.name,
              entityName: 'Nacional',
              level: 'nacional',
              values: { [historicalComparisonBundle.indicator.code]: nr.activeValue },
            },
          ],
        };
      }
      return out;
    }
    if (activeSourceId === 'conapo_proyecciones_1990_2040') {
      if (!projectionsNacEnt) return {};
      const entityAreas: Record<string, { areaKm2: number }> = {};
      const muniAreas: Record<string, { areaKm2: number }> = {};
      for (const [cg, km2] of Object.entries(areaKm2Lookup)) {
        if (typeof km2 !== 'number' || !Number.isFinite(km2) || km2 <= 0) continue;
        if (cg.length === 2) entityAreas[cg] = { areaKm2: km2 };
        else if (cg.length === 5) muniAreas[cg] = { areaKm2: km2 };
      }
      return buildProjectionsTabularDatasets({
        activeYear: projectionYear,
        growthFromYear: projectionGrowthFromYear,
        growthToYear: projectionGrowthToYear,
        nacEnt: projectionsNacEnt,
        munIndex: projectionsMunIndex,
        munPobSeries: projectionsMunPobSeries,
        annualMun: projectionsAnnualMunByYear[projectionYear] ?? null,
        entityAreasKm2: entityAreas,
        municipalityAreasKm2: muniAreas,
      });
    }
    if (activeSourceId === 'conapo_migracion_2000_2020') {
      if (!migracionNacEnt) return {};
      return buildMigracionTabularDatasets({
        activeYear: migracionYear,
        nacEnt: migracionNacEnt,
        municipios: migracionMun,
      });
    }
    if (activeSourceId === 'inpi_diversidad_2020') {
      if (!diversidadNacEnt) return {};
      return buildDiversidadTabularDatasets({
        nacEnt: diversidadNacEnt,
        municipios: diversidadMun,
      });
    }
    if (activeSourceId === 'inegi_vitales_2019_2025') {
      if (!vitalesNacEnt) return {};
      return buildVitalesTabularDatasets({
        year: vitalesYear,
        geoBasis: vitalesGeoBasis,
        timeBasis: vitalesTimeBasis,
        sex: vitalesSex,
        ageGroup: vitalesAgeGroup,
        nacEnt: vitalesNacEnt,
        munYear: vitalesMunByYear[vitalesYear] ?? null,
      });
    }
    if (activeSourceId === 'infraestructura_servicios_economia') {
      if (!infraNacEnt) return {};
      return buildInfraestructuraTabularDatasets(infraNacEnt, infraMun);
    }
    if (activeSourceId === 'distribucion_espacial_poblacion') {
      if (!distribucionBundle) return {};
      return buildDistribucionTabularDatasets(distribucionBundle, distribucionLayerId);
    }
    return buildTabularMapFromExternalDatasets(externalDatasetsByLevel[activeSourceId]);
  }, [
    activeSourceId,
    tabularDatasets,
    eic2025Datasets,
    activeMarginacionEdition,
    activeMarginacionYear,
    conevalLocalitiesByEntity,
    activePobrezaEdition,
    activeIdhEdition,
    historicalComparisonBundle,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsMunPobSeries,
    projectionsAnnualMunByYear,
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    areaKm2Lookup,
    migracionYear,
    migracionNacEnt,
    migracionMun,
    diversidadNacEnt,
    diversidadMun,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesSex,
    vitalesAgeGroup,
    vitalesNacEnt,
    vitalesMunByYear,
    infraNacEnt,
    infraMun,
    distribucionBundle,
    distribucionLayerId,
    externalDatasetsByLevel,
  ]);

  const activeTabularDataset = activeSourceTabularDatasets[filter.level] ?? null;
  const nationalRecord = activeSourceTabularDatasets.nacional?.records[0] ?? null;
  const activeCartographyLayer = cartographyLayers[filter.level] ?? null;

  const geometryVerification = useMemo(
    () => verifyStateMunicipalCoincidence(effectiveMapLayers.entidades, effectiveMapLayers.municipios),
    [effectiveMapLayers.entidades, effectiveMapLayers.municipios],
  );

  const activeSourceDiagnosticLabel = useMemo(() => {
    if (activeSourceId === 'inegi_iter_2020') return 'ITER 2020 (INEGI)';
    return activeDataSource.acronym;
  }, [activeSourceId, activeDataSource.acronym]);

  const linkageReport = useMemo(
    () =>
      evaluateCensusGeometryLinkage(
        activeSourceTabularDatasets,
        effectiveMapLayers,
        activeSourceDiagnosticLabel,
      ),
    [activeSourceTabularDatasets, effectiveMapLayers, activeSourceDiagnosticLabel],
  );

  const activeMarginacionIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'conapo' || activeSourceId === 'coneval') {
      return buildMarginacionIndicators(activeSourceId, activeMarginacionYear);
    }
    return [];
  }, [activeSourceId, activeMarginacionYear]);

  const activePobrezaIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'pobreza_coneval_inegi') {
      return buildPobrezaIndicators(pobrezaYear);
    }
    return [];
  }, [activeSourceId, pobrezaYear]);

  const activeIdhIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'pnud_idh_2010_2020') {
      return buildIdhIndicators(idhYear);
    }
    return [];
  }, [activeSourceId, idhYear]);

  const activeHistoricalIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'inegi_historico_1990_2025' && historicalManifest) {
      return buildHistoricalIndicators(
        historicalManifest,
        historicalYearFrom,
        historicalYearTo,
        historicalChangeMetric,
      );
    }
    return [];
  }, [
    activeSourceId,
    historicalManifest,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
  ]);

  const activeProjectionsIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'conapo_proyecciones_1990_2040') {
      return buildConapoProjectionsIndicators(
        projectionYear,
        projectionGrowthFromYear,
        projectionGrowthToYear,
      );
    }
    return [];
  }, [activeSourceId, projectionYear, projectionGrowthFromYear, projectionGrowthToYear]);

  const activeMigracionIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'conapo_migracion_2000_2020') {
      return buildMigracionIndicators(migracionYear);
    }
    return [];
  }, [activeSourceId, migracionYear]);

  const activeDiversidadIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'inpi_diversidad_2020') {
      return DIVERSIDAD_INPI_INDICATORS;
    }
    return [];
  }, [activeSourceId]);

  const activeVitalesIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'inegi_vitales_2019_2025') {
      return buildVitalesIndicators({
        year: vitalesYear,
        geoBasis: vitalesGeoBasis,
        timeBasis: vitalesTimeBasis,
        sex: vitalesSex,
        ageGroup: vitalesAgeGroup,
      });
    }
    return [];
  }, [activeSourceId, vitalesYear, vitalesGeoBasis, vitalesTimeBasis, vitalesSex, vitalesAgeGroup]);

  const activeInfraIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'infraestructura_servicios_economia') {
      return buildInfraestructuraIndicators();
    }
    return [];
  }, [activeSourceId]);

  const activeDistribucionIndicators = useMemo<IndicatorDefinition[]>(() => {
    if (activeSourceId === 'distribucion_espacial_poblacion') {
      return buildDistribucionEspacialIndicators(activeDistribucionLayer);
    }
    return [];
  }, [activeSourceId, activeDistribucionLayer]);

  // Dynamic indicator catalog synchronized to the active institutional data source & loaded CSV/JSON columns
  const availableIndicators = useMemo<IndicatorDefinition[]>(() => {
    return buildIndicatorsForDataSource(
      activeDataSource,
      tabularDatasets,
      activeSourceId === 'inegi_iter_2020' ||
        activeSourceId === 'inegi_intercensal_2025' ||
        activeSourceId === 'conapo' ||
        activeSourceId === 'coneval' ||
        activeSourceId === 'pobreza_coneval_inegi' ||
        activeSourceId === 'pnud_idh_2010_2020' ||
        activeSourceId === 'inegi_historico_1990_2025' ||
        activeSourceId === 'conapo_proyecciones_1990_2040' ||
        activeSourceId === 'conapo_migracion_2000_2020' ||
        activeSourceId === 'inpi_diversidad_2020' ||
        activeSourceId === 'inegi_vitales_2019_2025' ||
        activeSourceId === 'infraestructura_servicios_economia' ||
        activeSourceId === 'distribucion_espacial_poblacion'
        ? undefined
        : externalDatasetsByLevel[activeSourceId],
      activeSourceId === 'inegi_intercensal_2025' ? eic2025Indicators : undefined,
      activeMarginacionIndicators.length > 0 ? activeMarginacionIndicators : undefined,
      activePobrezaIndicators.length > 0 ? activePobrezaIndicators : undefined,
      activeIdhIndicators.length > 0 ? activeIdhIndicators : undefined,
      activeHistoricalIndicators.length > 0 ? activeHistoricalIndicators : undefined,
      activeProjectionsIndicators.length > 0 ? activeProjectionsIndicators : undefined,
      activeMigracionIndicators.length > 0 ? activeMigracionIndicators : undefined,
      activeDiversidadIndicators.length > 0 ? activeDiversidadIndicators : undefined,
      activeVitalesIndicators.length > 0 ? activeVitalesIndicators : undefined,
      activeInfraIndicators.length > 0 ? activeInfraIndicators : undefined,
      activeDistribucionIndicators.length > 0 ? activeDistribucionIndicators : undefined,
    );
  }, [
    activeDataSource,
    activeSourceId,
    tabularDatasets,
    externalDatasetsByLevel,
    eic2025Indicators,
    activeMarginacionIndicators,
    activePobrezaIndicators,
    activeIdhIndicators,
    activeHistoricalIndicators,
    activeProjectionsIndicators,
    activeMigracionIndicators,
    activeDiversidadIndicators,
    activeVitalesIndicators,
    activeInfraIndicators,
    activeDistribucionIndicators,
  ]);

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
        statisticalSourceLabel: activeSourceDiagnosticLabel,
        tabularDatasets: activeSourceTabularDatasets,
        mapLayers: effectiveMapLayers,
        selectedCveEnt: filter.cveEnt,
      }),
    [
      temporalCompatibilityCatalog,
      cartographicEditionMode,
      activeCartographicEdition,
      statisticalSourceYear,
      activeSourceDiagnosticLabel,
      activeSourceTabularDatasets,
      effectiveMapLayers,
      filter.cveEnt,
    ],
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

  const pobrezaRegionalAggregate = useMemo<PobrezaRegionalAggregate | null>(() => {
    if (!isPobrezaSource || filteredRecords.length === 0) return null;
    return computePobrezaRegionalAggregate(filteredRecords, activeIndicator.code);
  }, [isPobrezaSource, filteredRecords, activeIndicator.code]);

  const idhRegionalSummary = useMemo<IdhRegionalSummary | null>(() => {
    if (!isIdhSource || filteredRecords.length === 0) return null;
    return computeIdhRegionalSummary(filteredRecords, activeIndicator.code);
  }, [isIdhSource, filteredRecords, activeIndicator.code]);

  const idhCategoryDistribution = useMemo<IdhCategoryDistributionRow[]>(() => {
    if (!isIdhSource || filteredRecords.length === 0) return [];
    return computeIdhCategoryDistribution(filteredRecords);
  }, [isIdhSource, filteredRecords]);

  const classBreaks = useMemo(() => {
    if (filteredRecords.length === 0) return [];
    const values = filteredRecords.map(
      (rec) => resolveIndicatorMetric(rec, activeIndicator, effectiveValueMode, metricContext).value,
    );
    const useDivergentZero =
      (isHistoricalSource && historicalChangeMetric !== 'level_to') ||
      (isProjectionsSource && isProjectionGrowthIndicator(activeIndicator.code)) ||
      (isMigracionSource && isMigrationDivergentIndicator(activeIndicator.code)) ||
      (isVitalesSource &&
        (activeIndicator.code === 'VIT_TCN' || activeIndicator.code === 'VIT_CREC_NAT'));
    return computeClassBreaks(
      values,
      classificationMethod,
      useDivergentZero ? 7 : classCount,
      colorRampId,
      effectiveFormat,
      {
        isOfficialGrade: activeIndicator.isOfficialGrade,
        invertRamp:
          (isMarginacionSource && Boolean(activeIndicator.higherIsBetter)) ||
          (isMigracionSource && isMigrationDp2InvertedIndicator(activeIndicator.code)),
        divergentZeroCentered: useDivergentZero,
      },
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
    isMarginacionSource,
    isHistoricalSource,
    historicalChangeMetric,
    isProjectionsSource,
    isMigracionSource,
    isVitalesSource,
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
      linkageWarning = `${INCOMPATIBLE_TERRITORIAL_LABEL} (${selectedCvegeo} · ${cartographyEditionLabel}). Se preserva su geometría oficial sin asignar datos de ${activeDataSource.acronym} (${activeDataSource.referenceYearLabel}) ni valor 0.`;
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

  const selectedUnitHistoricalSeries = useMemo<HistoricalSeriesPoint[]>(() => {
    if (!isHistoricalSource || !historicalManifest || !historicalNacionalEntidades) return [];
    const targetCvegeo =
      selectedCvegeo && (selectedCvegeo.length === 2 || selectedCvegeo.length === 5)
        ? selectedCvegeo
        : filter.cveEnt && filter.cveMun
          ? buildMunicipioKey(filter.cveEnt, filter.cveMun)
          : filter.cveEnt || '00';
    const areaKm2 =
      areaKm2Lookup[targetCvegeo] ??
      (targetCvegeo === '00' ? 1960646.7 : null);
    return extractUnitTimeSeries({
      cvegeo: targetCvegeo,
      indicatorCode: activeIndicator.code,
      manifest: historicalManifest,
      nacionalEntidades: historicalNacionalEntidades,
      allMuniYears: historicalMuniByYear,
      areaKm2,
    });
  }, [
    isHistoricalSource,
    historicalManifest,
    historicalNacionalEntidades,
    historicalMuniByYear,
    selectedCvegeo,
    filter.cveEnt,
    filter.cveMun,
    areaKm2Lookup,
    activeIndicator.code,
  ]);

  const projectionFocusUnit = useMemo<{
    cvegeo: string;
    level: CensusTerritorialScope;
    name: string;
  }>(() => {
    if (selectedCvegeo && selectedCvegeo.length === 5) {
      const m = projectionsMunIndex?.municipios[selectedCvegeo];
      return {
        cvegeo: selectedCvegeo,
        level: 'municipio',
        name: m
          ? `${m[1]}, ${projectionsNacEnt?.units[m[0]]?.name ?? m[0]}`
          : selectedCvegeo,
      };
    }
    if (filter.cveEnt && filter.cveMun) {
      const cve = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      const m = projectionsMunIndex?.municipios[cve];
      return {
        cvegeo: cve,
        level: 'municipio',
        name: m ? `${m[1]}, ${projectionsNacEnt?.units[m[0]]?.name ?? m[0]}` : cve,
      };
    }
    if (selectedCvegeo && selectedCvegeo.length === 2 && selectedCvegeo !== '00') {
      return {
        cvegeo: selectedCvegeo,
        level: 'entidad',
        name: projectionsNacEnt?.units[selectedCvegeo]?.name ?? selectedCvegeo,
      };
    }
    if (filter.cveEnt) {
      return {
        cvegeo: filter.cveEnt,
        level: 'entidad',
        name: projectionsNacEnt?.units[filter.cveEnt]?.name ?? filter.cveEnt,
      };
    }
    return { cvegeo: '00', level: 'nacional', name: 'Estados Unidos Mexicanos' };
  }, [selectedCvegeo, filter.cveEnt, filter.cveMun, projectionsMunIndex, projectionsNacEnt]);

  const activeMigracionUnit = useMemo<MigracionUnitRecord | null>(() => {
    if (!isMigracionSource || !migracionNacEnt) return null;
    if (selectedCvegeo && selectedCvegeo.length === 5 && migracionMun?.units[selectedCvegeo]) {
      return migracionMun.units[selectedCvegeo];
    }
    if (filter.cveEnt && filter.cveMun) {
      const key = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      if (migracionMun?.units[key]) return migracionMun.units[key];
    }
    if (selectedCvegeo && selectedCvegeo.length === 2 && migracionNacEnt.units[selectedCvegeo]) {
      return migracionNacEnt.units[selectedCvegeo];
    }
    if (filter.cveEnt && migracionNacEnt.units[filter.cveEnt]) {
      return migracionNacEnt.units[filter.cveEnt];
    }
    return migracionNacEnt.units['00'] ?? null;
  }, [isMigracionSource, migracionNacEnt, migracionMun, selectedCvegeo, filter.cveEnt, filter.cveMun]);

  const activeDiversidadUnit = useMemo<DiversidadUnitRecord | null>(() => {
    if (!isDiversidadSource || !diversidadNacEnt) return null;
    if (selectedCvegeo && selectedCvegeo.length === 5 && diversidadMun?.units[selectedCvegeo]) {
      return diversidadMun.units[selectedCvegeo];
    }
    if (filter.cveEnt && filter.cveMun) {
      const key = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      if (diversidadMun?.units[key]) return diversidadMun.units[key];
    }
    if (selectedCvegeo && selectedCvegeo.length === 2 && diversidadNacEnt.units[selectedCvegeo]) {
      return diversidadNacEnt.units[selectedCvegeo];
    }
    if (filter.cveEnt && diversidadNacEnt.units[filter.cveEnt]) {
      return diversidadNacEnt.units[filter.cveEnt];
    }
    return diversidadNacEnt.units['00'] ?? null;
  }, [isDiversidadSource, diversidadNacEnt, diversidadMun, selectedCvegeo, filter.cveEnt, filter.cveMun]);

  const activeVitalesUnit = useMemo<VitalesActiveUnitView | null>(() => {
    if (!isVitalesSource || !vitalesNacEnt) return null;
    const munBundle = vitalesMunByYear[vitalesYear] ?? null;
    if (selectedCvegeo && selectedCvegeo.length === 5 && munBundle?.units[selectedCvegeo]) {
      return normalizeMunToActiveUnit(selectedCvegeo, munBundle.units[selectedCvegeo], vitalesYear);
    }
    if (filter.cveEnt && filter.cveMun) {
      const key = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      if (munBundle?.units[key]) {
        return normalizeMunToActiveUnit(key, munBundle.units[key], vitalesYear);
      }
    }
    if (selectedCvegeo && selectedCvegeo.length === 2 && vitalesNacEnt.units[selectedCvegeo]) {
      return normalizeEntityToActiveUnit(vitalesNacEnt.units[selectedCvegeo], vitalesYear);
    }
    if (filter.cveEnt && vitalesNacEnt.units[filter.cveEnt]) {
      return normalizeEntityToActiveUnit(vitalesNacEnt.units[filter.cveEnt], vitalesYear);
    }
    const nacUnit = vitalesNacEnt.units['00'];
    return nacUnit ? normalizeEntityToActiveUnit(nacUnit, vitalesYear) : null;
  }, [
    isVitalesSource,
    vitalesNacEnt,
    vitalesMunByYear,
    vitalesYear,
    selectedCvegeo,
    filter.cveEnt,
    filter.cveMun,
  ]);

  const activeVitalesStability = useMemo<VitalRateStabilityInfo | null>(() => {
    if (!activeVitalesUnit) return null;
    const code = activeIndicator.code;
    let events = activeVitalesUnit.defRes;
    if (code === 'VIT_TBN' || code === 'VIT_NAC' || code === 'VIT_PCT_EXTEMP_NAC' || code === 'VIT_PCT_MADRE_U20') {
      events = vitalesTimeBasis === 'ocurrencia' ? activeVitalesUnit.nacOcurYrRes : activeVitalesUnit.nacRes;
    } else if (code === 'VIT_TMI') {
      events = activeVitalesUnit.defAgeT[0] ?? 0;
    } else if (code === 'VIT_TASA_MAT' || code === 'VIT_MAT') {
      events = activeVitalesUnit.matRes;
    } else if (code === 'VIT_TASA_DIV' || code === 'VIT_DIV' || code === 'VIT_DIV_X100_MAT') {
      events = activeVitalesUnit.divRes;
    } else if (code === 'VIT_TCN' || code === 'VIT_CREC_NAT') {
      events = Math.min(activeVitalesUnit.nacRes, activeVitalesUnit.defRes);
    } else if (code.startsWith('VIT_CAUSA_')) {
      const idxMap: Record<string, number> = {
        VIT_CAUSA_CORAZON: 0,
        VIT_CAUSA_DIABETES: 1,
        VIT_CAUSA_TUMORES: 2,
        VIT_CAUSA_HIGADO: 3,
        VIT_CAUSA_ACCIDENTES: 4,
        VIT_CAUSA_INFLUENZA: 5,
        VIT_CAUSA_CEREBRO: 6,
        VIT_CAUSA_HOMICIDIO: 7,
        VIT_CAUSA_COVID: 8,
        VIT_CAUSA_EPOC: 9,
        VIT_CAUSA_RENAL: 10,
        VIT_CAUSA_PERINATAL: 11,
        VIT_CAUSA_SUICIDIO: 12,
      };
      const cIdx = idxMap[code] ?? 0;
      events = activeVitalesUnit.causesT[cIdx] ?? 0;
    } else {
      events = vitalesTimeBasis === 'ocurrencia' ? activeVitalesUnit.defOcurYrRes : activeVitalesUnit.defRes;
    }
    return evaluateVitalRateStability(events, activeVitalesUnit.pob);
  }, [activeVitalesUnit, activeIndicator.code, vitalesTimeBasis]);

  const activeInfraUnit = useMemo<InfraUnitRecord | null>(() => {
    if (!isInfraSource) return null;
    if (selectedCvegeo) {
      if (selectedCvegeo.length >= 5 && infraMun?.units[selectedCvegeo.slice(0, 5)]) {
        return infraMun.units[selectedCvegeo.slice(0, 5)];
      }
      if (selectedCvegeo.length === 2 && infraNacEnt?.units[selectedCvegeo]) {
        return infraNacEnt.units[selectedCvegeo];
      }
    }
    if (filter.cveMun && infraMun?.units[filter.cveMun]) {
      return infraMun.units[filter.cveMun];
    }
    if (filter.cveEnt && infraNacEnt?.units[filter.cveEnt]) {
      return infraNacEnt.units[filter.cveEnt];
    }
    return infraNacEnt?.units['00'] ?? null;
  }, [isInfraSource, selectedCvegeo, filter.cveMun, filter.cveEnt, infraMun, infraNacEnt]);

  const infraProbeTiles = useMemo<InfraTileBundle[]>(() => {
    if (!isInfraSource || !infraProbePoint || !infraTileIndex) return [];
    const nearby = findTilesWithinRadius(
      infraTileIndex,
      infraProbePoint.lat,
      infraProbePoint.lng,
      Math.max(infraBufferRadiusKm, 35),
    );
    const list: InfraTileBundle[] = [];
    for (const t of nearby) {
      const b = infraLoadedTiles[t.id] ?? getCachedInfraTile(t.id);
      if (b) list.push(b);
    }
    return list;
  }, [isInfraSource, infraProbePoint, infraTileIndex, infraBufferRadiusKm, infraLoadedTiles]);

  const infraProbeNearest = useMemo<InfraNearestResult[]>(() => {
    if (!isInfraSource || !infraProbePoint || infraProbeTiles.length === 0) return [];
    return computeNearestFacilitiesFromPoint(
      infraProbePoint.lat,
      infraProbePoint.lng,
      infraProbeTiles,
    );
  }, [isInfraSource, infraProbePoint, infraProbeTiles]);

  const infraProbeBuffer = useMemo<InfraBufferResult | null>(() => {
    if (!isInfraSource || !infraProbePoint || infraProbeTiles.length === 0) return null;
    return computeBufferCoverageFromPoint(
      infraProbePoint.lat,
      infraProbePoint.lng,
      infraBufferRadiusKm,
      infraProbeTiles,
    );
  }, [isInfraSource, infraProbePoint, infraBufferRadiusKm, infraProbeTiles]);

  const selectedUnitProjectionSeries = useMemo<ProjectionTimeSeriesPoint[]>(() => {
    if (!isProjectionsSource) return [];
    const areaKm2 =
      areaKm2Lookup[projectionFocusUnit.cvegeo] ??
      (projectionFocusUnit.cvegeo === '00' ? 1960646.7 : null);
    return extractUnitProjectionTimeSeries({
      cvegeo: projectionFocusUnit.cvegeo,
      level: projectionFocusUnit.level,
      nacEnt: projectionsNacEnt,
      munPobSeries: projectionsMunPobSeries,
      areaKm2,
    });
  }, [isProjectionsSource, projectionFocusUnit, projectionsNacEnt, projectionsMunPobSeries, areaKm2Lookup]);

  const selectedUnitProjectionPyramid = useMemo<ProjectionPyramidRow[]>(() => {
    if (!isProjectionsSource) return [];
    const entKey =
      projectionFocusUnit.level === 'municipio' ? projectionFocusUnit.cvegeo.slice(0, 2) : '';
    return extractUnitPyramid({
      cvegeo: projectionFocusUnit.cvegeo,
      level: projectionFocusUnit.level,
      year: projectionYear,
      nacEnt: projectionsNacEnt,
      statePyramids: entKey ? (projectionsStatePyramidsByEnt[entKey] ?? null) : null,
    });
  }, [
    isProjectionsSource,
    projectionFocusUnit,
    projectionYear,
    projectionsNacEnt,
    projectionsStatePyramidsByEnt,
  ]);

  const selectedUnitCensusVsProjection = useMemo<CensusVsProjectionComparisonPoint[]>(() => {
    if (!isProjectionsSource || selectedUnitProjectionSeries.length === 0) return [];
    const inegiEditions: Array<{
      year: HistoricalEditionYear;
      type: 'censo' | 'conteo' | 'encuesta';
      label: string;
    }> = [
      { year: 1990, type: 'censo', label: 'Censo 1990 (INEGI)' },
      { year: 1995, type: 'conteo', label: 'Conteo 1995 (INEGI)' },
      { year: 2000, type: 'censo', label: 'Censo 2000 (INEGI)' },
      { year: 2005, type: 'conteo', label: 'Conteo 2005 (INEGI)' },
      { year: 2010, type: 'censo', label: 'Censo 2010 (INEGI)' },
      { year: 2015, type: 'encuesta', label: 'Enc. Intercensal 2015 (INEGI)' },
      { year: 2020, type: 'censo', label: 'Censo 2020 (INEGI)' },
      { year: 2025, type: 'encuesta', label: 'Enc. Intercensal 2025 (INEGI)' },
    ];
    const conapoByYear = new Map<number, number>();
    for (const pt of selectedUnitProjectionSeries) {
      conapoByYear.set(pt.year, pt.population);
    }

    return inegiEditions.map((ed) => {
      let inegiPop: number | null = null;
      const yrKey = String(ed.year);
      if (projectionFocusUnit.level === 'nacional') {
        const rec = historicalNacionalEntidades?.records?.['00']?.series?.[yrKey];
        inegiPop = typeof rec?.POBTOT === 'number' ? rec.POBTOT : null;
      } else if (projectionFocusUnit.level === 'entidad') {
        const rec = historicalNacionalEntidades?.records?.[projectionFocusUnit.cvegeo]?.series?.[yrKey];
        inegiPop = typeof rec?.POBTOT === 'number' ? rec.POBTOT : null;
      } else if (projectionFocusUnit.level === 'municipio') {
        const mRec = historicalMuniByYear[ed.year]?.records?.[projectionFocusUnit.cvegeo];
        if (mRec && typeof mRec.m?.POBTOT === 'number') {
          inegiPop = mRec.m.POBTOT;
        } else if (ed.year === 2020) {
          // Always available from default ITER 2020 if loaded
          const iterRec = tabularDatasets.municipio?.records.find(
            (r) => r.cvegeo === projectionFocusUnit.cvegeo,
          );
          if (iterRec && typeof iterRec.values.POBTOT === 'number') {
            inegiPop = iterRec.values.POBTOT;
          }
        }
      }

      const conapoPop = conapoByYear.get(ed.year) ?? null;
      const diffAbs = inegiPop !== null && conapoPop !== null ? conapoPop - inegiPop : null;
      const diffPct =
        inegiPop !== null && inegiPop > 0 && conapoPop !== null
          ? Number((((conapoPop - inegiPop) / inegiPop) * 100).toFixed(2))
          : null;

      return {
        year: ed.year,
        inegiType: ed.type,
        inegiLabel: ed.label,
        inegiPopulation: inegiPop,
        conapoPhase: getProjectionPhase(ed.year),
        conapoPopulation: conapoPop,
        diffAbs,
        diffPct,
      };
    });
  }, [
    isProjectionsSource,
    selectedUnitProjectionSeries,
    projectionFocusUnit,
    historicalNacionalEntidades,
    historicalMuniByYear,
    tabularDatasets.municipio,
  ]);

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

      // Restore sequential ramp when leaving historical divergent mode
      if (
        nextId !== 'inegi_historico_1990_2025' &&
        (colorRampId === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID ||
          colorRampId === 'divergent-amber-petrol')
      ) {
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
      }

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

      if (nextId === 'conapo' || nextId === 'coneval') {
        const chosenYear = marginacionYearBySource[nextId];
        const targetCartoYear: StatisticalSourceReferenceYear =
          nextId === 'conapo' && chosenYear === 2025 ? 2025 : 2020;
        setStatisticalSourceYear(targetCartoYear);

        const editionLevels = getAllowedLevelsForMarginacionEdition(nextId, chosenYear);
        setFilter((prev) => {
          if (editionLevels.includes(prev.level)) return prev;
          const fallback: TerritorialLevel = editionLevels.includes('municipio')
            ? 'municipio'
            : 'entidad';
          return {
            level: fallback,
            cveEnt: prev.cveEnt,
            cveMun: fallback === 'entidad' ? '' : prev.cveMun,
            cveLoc: '',
          };
        });

        const nextIndicators = buildMarginacionIndicators(nextId, chosenYear);
        setActiveDomain('marginacion_rezago');
        setIndicatorCode(nextIndicators[0]?.code ?? (nextId === 'conapo' ? 'CONAPO_GM' : 'CONEVAL_GRS'));

        const cacheKey = `${nextId}:${chosenYear}`;
        const cachedEd = marginacionEditions[cacheKey];
        if (cachedEd) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `${nextId === 'conapo' ? 'CONAPO · Marginación' : 'CONEVAL · Rezago Social'} (${chosenYear}) activa — ${cachedEd.meta.counts.municipio?.toLocaleString('es-MX') ?? ''} municipios · 5 grados oficiales preservados sin recálculo por cuantiles.`,
            loadedLevels: ['nacional', ...cachedEd.meta.levels],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: `Cargando base oficial ${nextId === 'conapo' ? 'CONAPO (Índice de Marginación)' : 'CONEVAL (Índice de Rezago Social)'} ${chosenYear}...`,
          loadedLevels: [],
        });

        void (async () => {
          try {
            const loaded = await loadMarginacionEdition(nextId, chosenYear);
            if (sourceLoadRequestRef.current !== reqToken) return;
            setMarginacionEditions((prev) => ({ ...prev, [cacheKey]: loaded }));
            setSourceLoadState({
              sourceId: nextId,
              status: 'ready',
              message: `${nextId === 'conapo' ? 'CONAPO · Índice de Marginación' : 'CONEVAL · Índice de Rezago Social'} (${chosenYear}) cargado: 32 entidades y ${loaded.meta.counts.municipio?.toLocaleString('es-MX') ?? ''} municipios${loaded.meta.counts.localidad ? ` (+ ${loaded.meta.counts.localidad.toLocaleString('es-MX')} localidades bajo demanda)` : ''}. Grados oficiales preservados sin recálculo.`,
              loadedLevels: ['nacional', ...loaded.meta.levels],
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
                  : `No fue posible cargar la edición ${chosenYear} de ${nextId.toUpperCase()}.`,
              loadedLevels: [],
            });
          }
        })();
        return;
      }

      if (nextId === 'pobreza_coneval_inegi') {
        const chosenYear = pobrezaYear;
        const targetCartoYear: StatisticalSourceReferenceYear = chosenYear >= 2024 ? 2025 : 2020;
        setStatisticalSourceYear(targetCartoYear);

        const editionLevels = getAllowedLevelsForPobrezaYear(chosenYear);
        setFilter((prev) => {
          if (editionLevels.includes(prev.level)) return prev;
          const fallback: TerritorialLevel = editionLevels.includes('municipio')
            ? 'municipio'
            : 'entidad';
          return {
            level: fallback,
            cveEnt: prev.cveEnt,
            cveMun: fallback === 'entidad' ? '' : prev.cveMun,
            cveLoc: '',
          };
        });

        const nextIndicators = buildPobrezaIndicators(chosenYear);
        setActiveDomain('pobreza_carencias');
        setIndicatorCode(nextIndicators[0]?.code ?? 'POB_POBREZA');
        setValueMode('percentage');

        const inst = getPobrezaInstitutionForYear(chosenYear);
        const cachedEd = pobrezaEditions[chosenYear];
        if (cachedEd) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `${inst} · Pobreza y carencias sociales (${chosenYear}) activa — ${cachedEd.meta.availabilityNote}`,
            loadedLevels: ['nacional', ...cachedEd.meta.levels],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: `Cargando base oficial de pobreza ${inst} ${chosenYear}...`,
          loadedLevels: [],
        });

        void (async () => {
          try {
            const loaded = await loadPobrezaEdition(chosenYear);
            if (sourceLoadRequestRef.current !== reqToken) return;
            setPobrezaEditions((prev) => ({ ...prev, [chosenYear]: loaded }));
            setSourceLoadState({
              sourceId: nextId,
              status: 'ready',
              message: `${loaded.meta.institution} · Pobreza y carencias sociales (${chosenYear}) cargado — ${loaded.meta.availabilityNote}`,
              loadedLevels: ['nacional', ...loaded.meta.levels],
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
                  : `No fue posible cargar la medición oficial de pobreza ${chosenYear}.`,
              loadedLevels: [],
            });
          }
        })();
        return;
      }

      if (nextId === 'pnud_idh_2010_2020') {
        const chosenYear = idhYear;
        setStatisticalSourceYear(2020);

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        const nextIndicators = buildIdhIndicators(chosenYear);
        setActiveDomain('desarrollo_humano');
        setIndicatorCode(nextIndicators[0]?.code ?? 'IDH');
        setValueMode('absolute');

        const cachedEd = idhEditions[chosenYear];
        if (cachedEd) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `PNUD México · Informe de Desarrollo Humano Municipal (${chosenYear}) activo — 32 entidades y 2,457 municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: `Cargando base oficial PNUD México · IDH y Desigualdad (${chosenYear})...`,
          loadedLevels: [],
        });

        void (async () => {
          try {
            const loaded = await loadIdhEdition(chosenYear);
            if (sourceLoadRequestRef.current !== reqToken) return;
            setIdhEditions((prev) => ({ ...prev, [chosenYear]: loaded }));
            setSourceLoadState({
              sourceId: nextId,
              status: 'ready',
              message: `PNUD México · Desarrollo Humano y Desigualdad (${chosenYear}) cargado: 32 entidades y 2,457 municipios${chosenYear === 2020 ? ' (incluye IDG 2020 e ICFM)' : ''}.`,
              loadedLevels: ['nacional', 'entidad', 'municipio'],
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
                  : `No fue posible cargar la base oficial del PNUD México (${chosenYear}).`,
              loadedLevels: [],
            });
          }
        })();
        return;
      }

      if (nextId === 'inegi_historico_1990_2025') {
        const targetCartoYear: StatisticalSourceReferenceYear =
          historicalYearTo >= 2025 ? 2025 : 2020;
        setStatisticalSourceYear(targetCartoYear);
        setActiveDomain('analisis_historico');
        setIndicatorCode('POBTOT');
        setValueMode('absolute');
        if (historicalChangeMetric !== 'level_to') {
          setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
        }

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (
          historicalManifest &&
          historicalNacionalEntidades &&
          historicalMuniByYear[historicalYearFrom] &&
          historicalMuniByYear[historicalYearTo]
        ) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `INEGI Serie Histórica ${historicalYearFrom}–${historicalYearTo} activa (${historicalManifest.editions.length} ediciones oficiales 1990–2025 · control territorial de ${historicalManifest.territorialEventCount} municipios).`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: `Cargando serie histórica oficial INEGI (${historicalYearFrom}–${historicalYearTo})...`,
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'conapo_proyecciones_1990_2040') {
        // CONAPO 2024 covers all 2,475 municipalities through 2022 — MG 2025 aligns 2,475/2,478 polygons cleanly
        setStatisticalSourceYear(2025);
        setActiveDomain('proyecciones_demograficas');
        setIndicatorCode('POB_MIT');
        setValueMode('absolute');
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
        setRightPanelTab('graficas');

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (
          projectionsManifest &&
          projectionsNacEnt &&
          projectionsMunIndex &&
          projectionsMunPobSeries
        ) {
          const phaseLabel =
            projectionYear <= projectionsManifest.reconstructedCutoffYear
              ? 'población reconstruida (1990–2019)'
              : 'proyección prospectiva (2020–2040)';
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `CONAPO ${projectionYear} activa — ${phaseLabel} · ${projectionsManifest.municipalityCount.toLocaleString('es-MX')} municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: 'Cargando reconstrucción y proyecciones oficiales CONAPO 1990–2040...',
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'conapo_migracion_2000_2020') {
        // CONAPO IIM 2020 + INEGI Censo 2020 cover 2,469 MG 2020 municipalities
        setStatisticalSourceYear(2020);
        setActiveDomain('migracion');
        setIndicatorCode('IIM_GIM');
        setValueMode('absolute');
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
        setRightPanelTab('graficas');

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (migracionManifest && migracionNacEnt && migracionMun) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `CONAPO IIM (${migracionYear}) + INEGI Migración activos — 32 entidades y ${migracionManifest.municipalityCount.toLocaleString('es-MX')} municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: 'Cargando Índices de Intensidad Migratoria (CONAPO 2000–2020) e INEGI Migración...',
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'inpi_diversidad_2020') {
        // INPI 2020 + INEGI Censo 2020 cover 2,469 MG 2020 municipalities
        setStatisticalSourceYear(2020);
        setActiveDomain('indigena_afromexicana');
        setValueMode('absolute');
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
        setRightPanelTab('graficas');

        setFilter((prev) => {
          const effectiveLevel: TerritorialLevel =
            prev.level === 'entidad' || prev.level === 'municipio' ? prev.level : 'municipio';
          setIndicatorCode(effectiveLevel === 'municipio' ? 'INPI_TIPOMUN_IND' : 'INPI_PCT_PHOG_IND');
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (diversidadManifest && diversidadNacEnt && diversidadMun) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `INPI 2020 + INEGI Etnicidad activos — 32 entidades, ${diversidadManifest.municipalityCount.toLocaleString('es-MX')} municipios y ${diversidadManifest.pueblosCount} pueblos indígenas (INALI).`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: 'Cargando indicadores oficiales de pueblos indígenas y afromexicano (INPI 2020 / INEGI)...',
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'inegi_vitales_2019_2025') {
        // INEGI Estadísticas Vitales 2019–2025 cover MG 2024/2025 (2,475 municipalities)
        setStatisticalSourceYear(2025);
        setActiveDomain('estadisticas_vitales');
        setValueMode('absolute');
        setColorRampId(DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID);
        setIndicatorCode('VIT_TCN');
        setRightPanelTab('graficas');

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (vitalesManifest && vitalesNacEnt && vitalesMunByYear[vitalesYear]) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `INEGI Estadísticas Vitales ${vitalesYear} + CONAPO activos — 32 entidades y ${vitalesManifest.municipalityCount.toLocaleString('es-MX')} municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message: `Cargando Estadísticas Vitales oficiales INEGI (${vitalesYear}) y denominadores CONAPO...`,
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'infraestructura_servicios_economia') {
        setStatisticalSourceYear(2020);
        setActiveDomain('infraestructura_economia');
        setValueMode('absolute');
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
        setIndicatorCode('INF_SALUD_X10K');
        setRightPanelTab('graficas');

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'municipio',
            cveEnt: prev.cveEnt,
            cveMun: prev.cveMun,
            cveLoc: '',
          };
        });

        if (infraManifest && infraNacEnt && infraMun && infraTileIndex) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `CLUES · SEP · DENUE · CE 2024 activos — ${infraManifest.municipalityCount.toLocaleString('es-MX')} municipios y ${infraTileIndex.tileCount} teselas espaciales.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message:
            'Cargando bases oficiales de Infraestructura, servicios y actividad económica (CLUES · SEP · DENUE · CE 2024)...',
          loadedLevels: [],
        });
        return;
      }

      if (nextId === 'distribucion_espacial_poblacion') {
        setStatisticalSourceYear(2020);
        setActiveDomain('distribucion_espacial');
        setValueMode('absolute');
        setColorRampId(DEFAULT_COLOR_RAMP_ID);
        setIndicatorCode('DIST_DENS_KM2');
        setRightPanelTab('graficas');

        setFilter((prev) => {
          if (prev.level === 'entidad' || prev.level === 'municipio') return prev;
          return {
            level: 'entidad',
            cveEnt: prev.cveEnt,
            cveMun: '',
            cveLoc: '',
          };
        });

        if (distribucionBundle) {
          setSourceLoadState({
            sourceId: nextId,
            status: 'ready',
            message: `WorldPop y EC JRC GHS-POP R2023A activos (${distribucionBundle.manifest.layers.length} capas COG con lectura parcial HTTP Range).`,
            loadedLevels: ['nacional', 'entidad'],
          });
          return;
        }

        setSourceLoadState({
          sourceId: nextId,
          status: 'loading',
          message:
            'Cargando catálogo oficial raster COG (WorldPop 2000–2030 y Copernicus / EC JRC GHS-POP R2023A)...',
          loadedLevels: [],
        });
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
          const extId = nextId as ExternalInstitutionalSourceId;
          setExternalDatasetsByLevel((prev) => ({
            ...prev,
            [extId]: {
              ...(prev[extId] ?? {}),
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
    [
      externalDatasetsByLevel,
      tabularDatasets,
      eic2025Datasets,
      eic2025Indicators,
      marginacionYearBySource,
      marginacionEditions,
      pobrezaYear,
      pobrezaEditions,
      idhYear,
      idhEditions,
      colorRampId,
      historicalYearFrom,
      historicalYearTo,
      historicalChangeMetric,
      historicalManifest,
      historicalNacionalEntidades,
      historicalMuniByYear,
      projectionsManifest,
      projectionsNacEnt,
      projectionsMunIndex,
      projectionsMunPobSeries,
      projectionYear,
      migracionManifest,
      migracionNacEnt,
      migracionMun,
      migracionYear,
      diversidadManifest,
      diversidadNacEnt,
      diversidadMun,
      distribucionBundle,
    ],
  );

  /**
   * Switches the active edition year inside CONAPO (2010–2025) or CONEVAL IRS (2000–2020),
   * synchronizes cartography (MG 2020 vs MG 2025), updates allowed territorial levels,
   * and loads the selected official edition on demand.
   */
  const setMarginacionYear = useCallback(
    (nextYear: number) => {
      if (activeSourceId !== 'conapo' && activeSourceId !== 'coneval') return;
      const srcId: MarginacionSourceId = activeSourceId;
      const validYears = getAvailableYearsForMarginacionSource(srcId);
      if (!validYears.includes(nextYear)) return;

      const reqToken = ++sourceLoadRequestRef.current;
      setMarginacionYearBySource((prev) => ({ ...prev, [srcId]: nextYear }));
      const targetCartoYear: StatisticalSourceReferenceYear =
        srcId === 'conapo' && nextYear === 2025 ? 2025 : 2020;
      setStatisticalSourceYear(targetCartoYear);

      const editionLevels = getAllowedLevelsForMarginacionEdition(srcId, nextYear);
      setFilter((prev) => {
        if (editionLevels.includes(prev.level)) return prev;
        const fallback: TerritorialLevel = editionLevels.includes('municipio')
          ? 'municipio'
          : 'entidad';
        return {
          level: fallback,
          cveEnt: prev.cveEnt,
          cveMun: fallback === 'entidad' ? '' : prev.cveMun,
          cveLoc: '',
        };
      });

      const cacheKey = `${srcId}:${nextYear}`;
      const cachedEd = marginacionEditions[cacheKey];
      if (cachedEd) {
        setSourceLoadState({
          sourceId: srcId,
          status: 'ready',
          message: `${srcId === 'conapo' ? 'CONAPO · Marginación' : 'CONEVAL · Rezago Social'} (${nextYear}) activa — ${cachedEd.meta.counts.municipio?.toLocaleString('es-MX') ?? ''} municipios · 5 grados oficiales preservados.`,
          loadedLevels: ['nacional', ...cachedEd.meta.levels],
        });
        return;
      }

      setSourceLoadState({
        sourceId: srcId,
        status: 'loading',
        message: `Cargando edición ${nextYear} de ${srcId === 'conapo' ? 'CONAPO' : 'CONEVAL'}...`,
        loadedLevels: [],
      });

      void (async () => {
        try {
          const loaded = await loadMarginacionEdition(srcId, nextYear);
          if (sourceLoadRequestRef.current !== reqToken) return;
          setMarginacionEditions((prev) => ({ ...prev, [cacheKey]: loaded }));
          setSourceLoadState({
            sourceId: srcId,
            status: 'ready',
            message: `${srcId === 'conapo' ? 'CONAPO · Índice de Marginación' : 'CONEVAL · Índice de Rezago Social'} (${nextYear}) cargado: 32 entidades y ${loaded.meta.counts.municipio?.toLocaleString('es-MX') ?? ''} municipios${loaded.meta.counts.localidad ? ` (+ ${loaded.meta.counts.localidad.toLocaleString('es-MX')} localidades bajo demanda)` : ''}.`,
            loadedLevels: ['nacional', ...loaded.meta.levels],
            loadedAtIso: new Date().toISOString(),
          });
        } catch (err) {
          if (sourceLoadRequestRef.current !== reqToken) return;
          setSourceLoadState({
            sourceId: srcId,
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : `No fue posible cargar la edición ${nextYear}.`,
            loadedLevels: [],
          });
        }
      })();
    },
    [activeSourceId, marginacionEditions],
  );

  /**
   * Switches the active edition year inside «Pobreza y carencias sociales»
   * (CONEVAL 2010/2015/2020 municipal & estatal · INEGI 2022/2024 nacional & estatal).
   * Strictly enforces territorial level availability (steps back from municipio to entidad
   * when switching to INEGI 2022/2024).
   */
  const setPobrezaYear = useCallback(
    (nextYear: PobrezaEditionYear) => {
      if (!POBREZA_AVAILABLE_YEARS.includes(nextYear)) return;
      const reqToken = ++sourceLoadRequestRef.current;
      setPobrezaYearState(nextYear);

      if (activeSourceId !== 'pobreza_coneval_inegi') return;

      const targetCartoYear: StatisticalSourceReferenceYear = nextYear >= 2024 ? 2025 : 2020;
      setStatisticalSourceYear(targetCartoYear);

      const editionLevels = getAllowedLevelsForPobrezaYear(nextYear);
      setFilter((prev) => {
        if (editionLevels.includes(prev.level)) return prev;
        const fallback: TerritorialLevel = editionLevels.includes('municipio')
          ? 'municipio'
          : 'entidad';
        return {
          level: fallback,
          cveEnt: prev.cveEnt,
          cveMun: fallback === 'entidad' ? '' : prev.cveMun,
          cveLoc: '',
        };
      });

      const inst = getPobrezaInstitutionForYear(nextYear);
      const cachedEd = pobrezaEditions[nextYear];
      if (cachedEd) {
        setSourceLoadState({
          sourceId: 'pobreza_coneval_inegi',
          status: 'ready',
          message: `${inst} · Pobreza y carencias sociales (${nextYear}) activa — ${cachedEd.meta.availabilityNote}`,
          loadedLevels: ['nacional', ...cachedEd.meta.levels],
        });
        return;
      }

      setSourceLoadState({
        sourceId: 'pobreza_coneval_inegi',
        status: 'loading',
        message: `Cargando edición oficial de pobreza ${inst} ${nextYear}...`,
        loadedLevels: [],
      });

      void (async () => {
        try {
          const loaded = await loadPobrezaEdition(nextYear);
          if (sourceLoadRequestRef.current !== reqToken) return;
          setPobrezaEditions((prev) => ({ ...prev, [nextYear]: loaded }));
          setSourceLoadState({
            sourceId: 'pobreza_coneval_inegi',
            status: 'ready',
            message: `${loaded.meta.institution} · Pobreza y carencias sociales (${nextYear}) cargado — ${loaded.meta.availabilityNote}`,
            loadedLevels: ['nacional', ...loaded.meta.levels],
            loadedAtIso: new Date().toISOString(),
          });
        } catch (err) {
          if (sourceLoadRequestRef.current !== reqToken) return;
          setSourceLoadState({
            sourceId: 'pobreza_coneval_inegi',
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : `No fue posible cargar la medición oficial de pobreza ${nextYear}.`,
            loadedLevels: [],
          });
        }
      })();
    },
    [activeSourceId, pobrezaEditions],
  );

  /**
   * Switches the active edition year inside «Desarrollo humano y desigualdad» (PNUD 2010, 2015, 2020).
   * If switching away from 2020 while viewing a 2020-only indicator (IDG/ICFM), switches cleanly to IDH.
   */
  const setIdhYear = useCallback(
    (nextYear: IdhReferenceYear) => {
      if (!IDH_AVAILABLE_YEARS.includes(nextYear)) return;
      const reqToken = ++sourceLoadRequestRef.current;
      setIdhYearState(nextYear);

      if (activeSourceId !== 'pnud_idh_2010_2020') return;

      const validForYear = buildIdhIndicators(nextYear);
      if (!validForYear.some((ind) => ind.code === indicatorCode)) {
        setIndicatorCode('IDH');
      }

      const cachedEd = idhEditions[nextYear];
      if (cachedEd) {
        setSourceLoadState({
          sourceId: 'pnud_idh_2010_2020',
          status: 'ready',
          message: `PNUD México · Desarrollo Humano (${nextYear}) activo — 32 entidades y 2,457 municipios.`,
          loadedLevels: ['nacional', 'entidad', 'municipio'],
        });
        return;
      }

      setSourceLoadState({
        sourceId: 'pnud_idh_2010_2020',
        status: 'loading',
        message: `Cargando edición oficial PNUD México (${nextYear})...`,
        loadedLevels: [],
      });

      void (async () => {
        try {
          const loaded = await loadIdhEdition(nextYear);
          if (sourceLoadRequestRef.current !== reqToken) return;
          setIdhEditions((prev) => ({ ...prev, [nextYear]: loaded }));
          setSourceLoadState({
            sourceId: 'pnud_idh_2010_2020',
            status: 'ready',
            message: `PNUD México · Desarrollo Humano (${nextYear}) cargado — 32 entidades y 2,457 municipios.`,
            loadedLevels: ['nacional', 'entidad', 'municipio'],
            loadedAtIso: new Date().toISOString(),
          });
        } catch (err) {
          if (sourceLoadRequestRef.current !== reqToken) return;
          setSourceLoadState({
            sourceId: 'pnud_idh_2010_2020',
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : `No fue posible cargar la edición PNUD ${nextYear}.`,
            loadedLevels: [],
          });
        }
      })();
    },
    [activeSourceId, idhEditions, indicatorCode],
  );

  const setLevel = useCallback(
    (level: TerritorialLevel) => {
      if (!allowedTerritorialLevels.includes(level)) {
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
    [allowedTerritorialLevels],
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
      if (cveMun && !allowedTerritorialLevels.includes('municipio')) {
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
    [allowedTerritorialLevels],
  );

  const setCveLoc = useCallback(
    (cveLoc: string) => {
      if (cveLoc && !allowedTerritorialLevels.includes('localidad')) {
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
    [allowedTerritorialLevels],
  );

  /**
   * Atomically selects a territory by its normalized 2-, 5-, or 9-character CVEGEO
   * (from map click, territorial search, or Veracruz validation targets),
   * enforcing active data source & edition territorial level limits without dropping leading zeros.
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
      const effectiveLevel: TerritorialLevel = allowedTerritorialLevels.includes(parsed.level)
        ? parsed.level
        : parsed.level === 'localidad' && allowedTerritorialLevels.includes('municipio')
          ? 'municipio'
          : (allowedTerritorialLevels[0] ?? 'entidad');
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
    [allowedTerritorialLevels],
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
    isMarginacionSource,
    activeMarginacionYear,
    setMarginacionYear,
    availableMarginacionYears,
    activeMarginacionEdition,
    isPobrezaSource,
    activePobrezaYear: pobrezaYear,
    setPobrezaYear,
    availablePobrezaYears,
    activePobrezaEdition,
    pobrezaRegionalAggregate,
    isIdhSource,
    activeIdhYear: idhYear,
    setIdhYear,
    availableIdhYears,
    activeIdhEdition,
    idhRegionalSummary,
    idhCategoryDistribution,
    isHistoricalSource,
    historicalManifest,
    historicalNacionalEntidades,
    historicalMuniByYear,
    ensureAllHistoricalMuniYears,
    historicalYearFrom,
    setHistoricalYearFrom,
    historicalYearTo,
    setHistoricalYearTo,
    historicalChangeMetric,
    setHistoricalChangeMetric,
    historicalComparisonBundle,
    selectedUnitHistoricalSeries,
    isProjectionsSource,
    projectionsManifest,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsMunPobSeries,
    projectionsAnnualMunByYear,
    projectionsStatePyramidsByEnt,
    ensureProjectionStatePyramids,
    projectionYear,
    setProjectionYear,
    projectionGrowthFromYear,
    setProjectionGrowthFromYear,
    projectionGrowthToYear,
    setProjectionGrowthToYear,
    projectionFocusUnit,
    selectedUnitProjectionSeries,
    selectedUnitProjectionPyramid,
    selectedUnitCensusVsProjection,
    isMigracionSource,
    migracionYear,
    setMigracionYear,
    migracionManifest,
    migracionNacEnt,
    migracionMun,
    activeMigracionUnit,
    isDiversidadSource,
    diversidadManifest,
    diversidadNacEnt,
    diversidadMun,
    activeDiversidadUnit,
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
    vitalesNacEnt,
    vitalesMunSeries,
    vitalesMunByYear,
    activeVitalesUnit,
    activeVitalesStability,
    isInfraSource,
    infraManifest,
    infraNacEnt,
    infraMun,
    infraTileIndex,
    infraLoadedTiles,
    infraActiveTileIds,
    infraLoadingTiles,
    infraShowPointsOnMap,
    setInfraShowPointsOnMap,
    infraMeasureMode,
    setInfraMeasureMode,
    infraProbePoint,
    setInfraProbePoint,
    infraBufferRadiusKm,
    setInfraBufferRadiusKm,
    infraCategoriesEnabled,
    toggleInfraCategory,
    setAllInfraCategories,
    loadInfraTilesForViewport,
    evaluateInfraProbePoint,
    activeInfraUnit,
    infraProbeNearest,
    infraProbeBuffer,
    isDistribucionSource,
    distribucionBundle,
    distribucionLayerId,
    setDistribucionLayerId,
    activeDistribucionLayer,
    distribucionShowRasterOnMap,
    setDistribucionShowRasterOnMap,
    distribucionRasterOpacity,
    setDistribucionRasterOpacity,
    distribucionRasterRamp,
    setDistribucionRasterRamp,
    distribucionInhabitedThreshold,
    setDistribucionInhabitedThreshold,
    distribucionAoiMode,
    setDistribucionAoiMode,
    distribucionAoiCatalogs,
    distribucionAoiCatalogLoading,
    distribucionActiveAoi,
    setDistribucionActiveAoi,
    distribucionZonalResult,
    distribucionZonalLoading,
    distribucionMultiLayerRows,
    distribucionMultiLayerLoading,
    runDistribucionMultiLayerComparison,
    distribucionPixelSample,
    setDistribucionPixelSample,
    inspectDistribucionPixel,
    distribucionDrawActive,
    setDistribucionDrawActive,
    distribucionDrawVertices,
    addDistribucionDrawVertex,
    undoDistribucionDrawVertex,
    clearDistribucionDraw,
    finishDistribucionDrawPolygon,
    distribucionUploadError,
    importDistribucionAoiFile,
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
