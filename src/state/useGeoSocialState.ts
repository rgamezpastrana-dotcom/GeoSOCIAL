import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BASEMAPS_BY_ID,
  BASEMAP_OPTIONS,
  CARTOGRAPHIC_LAYER_SPECS,
  CENSUS_2020_INDICATORS,
  DEFAULT_BASEMAP_ID,
  DEFAULT_HILLSHADE_CONFIG,
  FEDERAL_ENTITIES_BY_CODE,
  type HillshadeConfig,
  INDICATORS_BY_CODE,
  buildDynamicIterIndicatorDefinition,
} from '../config';
import {
  DEFAULT_COLOR_RAMP_ID,
  type GeoEditionMetadata,
  type MapSnapshotResult,
  VERACRUZ_VALIDATION_TARGETS,
  buildLocalidadKey,
  buildMunicipioKey,
  buildOfficialAmbitoLookup,
  buildOfficialAreaKm2Lookup,
  evaluateCensusGeometryLinkage,
  fetchGeoManifest,
  fetchTopologyDiagnostics,
  ingestOfficialCartographicAsset,
  loadOfficialLocalitiesForMunicipality,
  loadOfficialMunicipalitiesForEntity,
  loadOfficialStatesCartography,
  mergeCartographicAssets,
  normalizeSearchText,
  parseCvegeoHierarchy,
  verifyStateMunicipalCoincidence,
} from '../services/cartography';
import {
  EXTERNAL_SOURCE_ADAPTERS,
  attemptHostedIterAutoLoad,
  ingestOfficialIterBundle,
  ingestTabularCensusFile,
  loadHostedLocalityIterForMunicipality,
  loadHostedMunicipalIterForEntity,
  mergeTabularDatasets,
} from '../services/data';
import {
  applyResolvedAnalyticalFilters,
  buildDemographyProfile,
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
  LayerVisualSettings,
  LoadedCartographicAsset,
  LoadedCartographyLayer,
  LoadedExternalDataset,
  LoadedTabularDataset,
  RightPanelTab,
  TerritorialFilter,
  TerritorialLevel,
  TerritorialSearchItem,
  TopologyDiagnosticsReport,
  ValueFilterOptions,
  WorkspaceView,
} from '../types';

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

  // Loaded official datasets across all 4 ITER levels (nacional, entidad, municipio, localidad)
  const [tabularDatasets, setTabularDatasets] = useState<
    Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>
  >({});
  // Strictly isolated store for independent institutional sources (CONEVAL, CONAPO, Censos Económicos)
  const [externalDatasets, setExternalDatasets] = useState<
    Partial<Record<ExternalInstitutionalSourceId, LoadedExternalDataset>>
  >({});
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
  const [cartographyEditionLabel, setCartographyEditionLabel] = useState<string>(
    'INEGI. Marco Geoestadístico',
  );
  const [cartographySourceOrigin, setCartographySourceOrigin] = useState<
    'hosted' | 'live_inegi' | 'manual'
  >('hosted');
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
      geoEditionMeta?.census2020Correspondence?.post2020MunicipalitiesWithout2020Census ??
      topologyDiagnostics?.post2020Municipalities.map((m) => m.cvegeo) ??
      [];
    return new Set(codes);
  }, [geoEditionMeta, topologyDiagnostics]);

  const loadedMunIterEntitiesRef = useRef<Set<string>>(new Set());
  const loadedMunGeoScaleByEntityRef = useRef<Map<string, 'estatal' | 'municipal'>>(new Map());
  const loadedStatesScaleRef = useRef<'nacional' | 'estatal' | null>(null);
  const loadedLocMunicipalitiesRef = useRef<Set<string>>(new Set());

  const runHostedAutoLoad = useCallback(async () => {
    setIsInitialBootLoading(true);
    setAutoLoadState((prev) => ({
      ...prev,
      status: 'checking',
      message: 'Cargando automáticamente límites estatales TopoJSON y datos ITER 2020 oficiales del INEGI...',
    }));

    const [manifest, diagnostics, statesGeoResult, iterResult] = await Promise.all([
      fetchGeoManifest(),
      fetchTopologyDiagnostics(),
      loadOfficialStatesCartography('nacional'),
      attemptHostedIterAutoLoad(),
    ]);

    if (manifest) {
      setGeoEditionMeta(manifest);
      setCartographyEditionLabel(manifest.editionLabel);
    }
    if (diagnostics) {
      setTopologyDiagnostics(diagnostics);
    }

    if (statesGeoResult.asset) {
      loadedStatesScaleRef.current = 'nacional';
      setMapLayers((prev) => ({
        ...prev,
        entidades: statesGeoResult.asset!,
      }));
      if (statesGeoResult.editionLabel) {
        setCartographyEditionLabel(statesGeoResult.editionLabel);
      }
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

  // Automatically load official 32-state TopoJSON + ITER 2020 on application startup
  useEffect(() => {
    void runHostedAutoLoad();
  }, [runHostedAutoLoad]);

  // Multi-scale LOD upgrade for federal entity outlines (nacional -> estatal TopoJSON when zoomed in)
  useEffect(() => {
    const desiredStateLod: 'nacional' | 'estatal' =
      activeGeoScale === 'nacional' ? 'nacional' : 'estatal';
    if (!loadedStatesScaleRef.current || loadedStatesScaleRef.current === desiredStateLod) return;
    // Do not overwrite manually imported custom state layers
    if (cartographySourceOrigin === 'manual') return;

    let cancelled = false;
    void (async () => {
      const res = await loadOfficialStatesCartography(desiredStateLod);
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
  }, [activeGeoScale, cartographySourceOrigin]);

  // Automatically load municipal TopoJSON (multi-scale: estatal -> municipal full resolution) + ITER 2020
  useEffect(() => {
    const cveEnt = filter.cveEnt;
    if (!cveEnt) return;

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
          needsGeo ? loadOfficialMunicipalitiesForEntity(cveEnt, desiredMunLod) : Promise.resolve(null),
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
  }, [filter.cveEnt, activeGeoScale]);

  // Automatically load urban & rural localities (cartography + census 2020) when a municipality is selected
  useEffect(() => {
    const { cveEnt, cveMun } = filter;
    if (!cveEnt || !cveMun) return;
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
  }, [filter.cveEnt, filter.cveMun]);

  const cartographyLayers = useMemo<Partial<Record<TerritorialLevel, LoadedCartographyLayer>>>(
    () => ({
      entidad: assetToLegacyLayer(mapLayers.entidades, 'entidad'),
      municipio: assetToLegacyLayer(mapLayers.municipios, 'municipio'),
      localidad: assetToLegacyLayer(
        mapLayers.localidades_urbanas ?? mapLayers.localidades_rurales,
        'localidad',
      ),
    }),
    [mapLayers],
  );

  const activeTabularDataset = tabularDatasets[filter.level] ?? null;
  const nationalRecord = tabularDatasets.nacional?.records[0] ?? null;
  const activeCartographyLayer = cartographyLayers[filter.level] ?? null;

  const geometryVerification = useMemo(
    () => verifyStateMunicipalCoincidence(mapLayers.entidades, mapLayers.municipios),
    [mapLayers.entidades, mapLayers.municipios],
  );

  const linkageReport = useMemo(
    () => evaluateCensusGeometryLinkage(tabularDatasets, mapLayers),
    [tabularDatasets, mapLayers],
  );

  // Centralized variable catalog merged dynamically with EVERY indicator column from loaded ITER files
  const availableIndicators = useMemo<IndicatorDefinition[]>(() => {
    const base = [...CENSUS_2020_INDICATORS];
    const existing = new Set(base.map((item) => item.code));
    const extras: IndicatorDefinition[] = [];

    const allLoadedDatasets = Object.values(tabularDatasets).filter(
      (ds): ds is LoadedTabularDataset => Boolean(ds),
    );

    for (const ds of allLoadedDatasets) {
      for (const code of ds.detectedIndicatorCodes) {
        if (!existing.has(code)) {
          existing.add(code);
          extras.push(buildDynamicIterIndicatorDefinition(code, ds.fileName));
        }
      }
    }
    return [...base, ...extras];
  }, [tabularDatasets]);

  const activeIndicator = useMemo<IndicatorDefinition>(() => {
    return (
      availableIndicators.find((item) => item.code === indicatorCode) ??
      INDICATORS_BY_CODE['POBTOT']
    );
  }, [availableIndicators, indicatorCode]);

  const areaKm2Lookup = useMemo(() => buildOfficialAreaKm2Lookup(mapLayers), [mapLayers]);
  const ambitoLookup = useMemo(() => buildOfficialAmbitoLookup(mapLayers), [mapLayers]);
  const metricContext = useMemo(() => ({ areaKm2Lookup }), [areaKm2Lookup]);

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
    () => getEffectiveIndicatorUnit(activeIndicator, valueMode),
    [activeIndicator, valueMode],
  );

  const availableMunicipalities = useMemo(() => {
    const seen = new Map<string, { cveMun: string; cvegeo: string; name: string }>();
    const tabularSources = [
      ...(tabularDatasets.municipio?.records ?? []),
      ...(tabularDatasets.localidad?.records ?? []),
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
  }, [tabularDatasets.municipio, tabularDatasets.localidad, mapLayers.municipios, filter.cveEnt]);

  const availableLocalities = useMemo(() => {
    const seen = new Map<string, { cveLoc: string; cvegeo: string; name: string }>();
    const tabularSource = tabularDatasets.localidad?.records ?? [];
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
      ...(mapLayers.localidades_urbanas?.indexedFeatures ?? []),
      ...(mapLayers.localidades_rurales?.indexedFeatures ?? []),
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
    tabularDatasets.localidad,
    mapLayers.localidades_urbanas,
    mapLayers.localidades_rurales,
    filter.cveEnt,
    filter.cveMun,
  ]);

  // Unified searchable territorial index (by official CVEGEO and accent-insensitive name)
  const territorialSearchIndex = useMemo<TerritorialSearchItem[]>(() => {
    const items = new Map<string, TerritorialSearchItem>();

    const entCensusSet = new Set((tabularDatasets.entidad?.records ?? []).map((r) => r.cvegeo));
    const munCensusSet = new Set((tabularDatasets.municipio?.records ?? []).map((r) => r.cvegeo));
    const locCensusSet = new Set((tabularDatasets.localidad?.records ?? []).map((r) => r.cvegeo));

    const entGeoSet = new Set((mapLayers.entidades?.indexedFeatures ?? []).map((f) => f.cvegeo));
    const munGeoSet = new Set((mapLayers.municipios?.indexedFeatures ?? []).map((f) => f.cvegeo));
    const locGeoSet = new Set([
      ...(mapLayers.localidades_urbanas?.indexedFeatures ?? []).map((f) => f.cvegeo),
      ...(mapLayers.localidades_rurales?.indexedFeatures ?? []).map((f) => f.cvegeo),
    ]);

    // 1. All 32 official federal entities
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

    // 2. Veracruz validation municipal reference keys (official AGEEML keys only, zero census values)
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

    // 3. Loaded municipal census & geometry features
    for (const rec of tabularDatasets.municipio?.records ?? []) {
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

    // 4. Loaded locality census & geometry features
    for (const rec of tabularDatasets.localidad?.records ?? []) {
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
      ...(mapLayers.localidades_urbanas?.indexedFeatures ?? []),
      ...(mapLayers.localidades_rurales?.indexedFeatures ?? []),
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

    return Array.from(items.values());
  }, [
    tabularDatasets.entidad,
    tabularDatasets.municipio,
    tabularDatasets.localidad,
    mapLayers.entidades,
    mapLayers.municipios,
    mapLayers.localidades_urbanas,
    mapLayers.localidades_rurales,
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
    const levelDataset = tabularDatasets[parsed.level];
    return levelDataset?.records.find((r) => r.cvegeo === selectedCvegeo) ?? null;
  }, [selectedCvegeo, tabularDatasets, filteredRecords, scopeRecords]);

  // Strictly resolve selected official geometry by exact CVEGEO
  const selectedGeoFeature = useMemo<IndexedGeoFeature | null>(() => {
    if (!selectedCvegeo) return null;
    const parsed = parseCvegeoHierarchy(selectedCvegeo);
    if (!parsed) return null;
    if (parsed.level === 'entidad') {
      return mapLayers.entidades?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ?? null;
    }
    if (parsed.level === 'municipio') {
      return mapLayers.municipios?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ?? null;
    }
    return (
      mapLayers.localidades_urbanas?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ??
      mapLayers.localidades_rurales?.indexedFeatures.find((f) => f.cvegeo === selectedCvegeo) ??
      null
    );
  }, [
    selectedCvegeo,
    mapLayers.entidades,
    mapLayers.municipios,
    mapLayers.localidades_urbanas,
    mapLayers.localidades_rurales,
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
    const isPost2020Municipality =
      level === 'municipio' && post2020MunicipalitySet.has(selectedCvegeo);
    let linkageWarning: string | null = null;
    if (isPost2020Municipality && !hasCensus) {
      linkageWarning = `Municipio creado después de 2020 (${selectedCvegeo} · ${cartographyEditionLabel}). Se preserva su geometría oficial sin asignar datos del Censo 2020 para evitar atribución incorrecta.`;
    } else if (hasCensus && !hasGeometry) {
      linkageWarning = `Sin geometría oficial cargada para la clave geoestadística ${selectedCvegeo}.`;
    } else if (!hasCensus && hasGeometry) {
      linkageWarning = `Geometría oficial localizada, pero sin registro censal ITER 2020 coincidente para ${selectedCvegeo}.`;
    } else if (!hasCensus && !hasGeometry) {
      linkageWarning = `Clave ${selectedCvegeo} seleccionada sin tabulado ITER 2020 ni geometría oficial cargados para este nivel.`;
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
  ]);

  const comparisonRecords = useMemo(() => {
    if (comparisonCvegeos.length === 0) return [];
    const lookup = new Map(scopeRecords.map((r) => [r.cvegeo, r]));
    return comparisonCvegeos
      .map((key) => lookup.get(key))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }, [comparisonCvegeos, scopeRecords]);

  const scopeLabel = useMemo(() => {
    if (!filter.cveEnt) return 'República Mexicana (32 entidades)';
    const ent = FEDERAL_ENTITIES_BY_CODE[filter.cveEnt];
    const entLabel = ent ? ent.name : `Entidad ${filter.cveEnt}`;
    if (filter.level === 'entidad' || !filter.cveMun) return entLabel;
    const mun = availableMunicipalities.find((m) => m.cveMun === filter.cveMun);
    const munLabel = mun ? mun.name : `Municipio ${filter.cveMun}`;
    if (filter.level === 'municipio' || !filter.cveLoc) return `${entLabel} / ${munLabel}`;
    const loc = availableLocalities.find((l) => l.cveLoc === filter.cveLoc);
    return `${entLabel} / ${munLabel} / ${loc?.name ?? `Localidad ${filter.cveLoc}`}`;
  }, [filter, availableMunicipalities, availableLocalities]);

  // Active target record for thematic demographic & social module profiles
  const profileTargetRecord = useMemo(() => {
    if (selectedRecord) return selectedRecord;
    if (filter.cveEnt && filter.cveMun) {
      const munKey = buildMunicipioKey(filter.cveEnt, filter.cveMun);
      const munRec = tabularDatasets.municipio?.records.find((r) => r.cvegeo === munKey);
      if (munRec) return munRec;
    }
    if (filter.cveEnt) {
      const entRec = tabularDatasets.entidad?.records.find((r) => r.cvegeo === filter.cveEnt);
      if (entRec) return entRec;
    }
    return nationalRecord;
  }, [selectedRecord, filter.cveEnt, filter.cveMun, tabularDatasets, nationalRecord]);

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
      tabularDatasets.localidad?.records ?? [],
      ambitoLookup,
      targetEnt,
      targetMun,
    );
  }, [tabularDatasets.localidad, ambitoLookup, profileTargetRecord, filter.cveEnt, filter.cveMun]);

  const demographyProfile = useMemo(
    () => buildDemographyProfile(profileTargetRecord, areaKm2Lookup, urbanRuralDistribution),
    [profileTargetRecord, areaKm2Lookup, urbanRuralDistribution],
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

  const setLevel = useCallback((level: TerritorialLevel) => {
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
  }, []);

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

  const setCveMun = useCallback((cveMun: string) => {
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
  }, []);

  const setCveLoc = useCallback((cveLoc: string) => {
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
  }, []);

  /**
   * Atomically selects a territory by its normalized 2-, 5-, or 9-character CVEGEO
   * (from map click, territorial search, or Veracruz validation targets),
   * clearing stale selections, updating cascading filters, zooming map, and refreshing results.
   */
  const selectTerritoryByCvegeo = useCallback((cvegeo: string | null) => {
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
    setComparisonCvegeos([]);
    setFilter({
      level: parsed.level,
      cveEnt: parsed.cveEnt,
      cveMun: parsed.cveMun,
      cveLoc: parsed.cveLoc,
    });
    setSelectedCvegeo(cvegeo);
    setSelectionZoomNonce((n) => n + 1);
    setRightPanelTab('resumen');
  }, []);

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
      }
    },
    [availableIndicators],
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
      const result = adapter.ingestCsv(rawText, file.name, file.size, level);
      if (result.dataset && result.validation.ok) {
        setExternalDatasets((prev) => ({ ...prev, [sourceId]: result.dataset! }));
      }
      setLastImportFeedback({
        kind: 'tabular',
        level,
        levelsLoaded: result.validation.ok ? [level] : [],
        fileName: `${adapter.spec.acronym} · ${file.name}`,
        validation: result.validation,
      });
    },
    [],
  );

  const clearExternalSourceDataset = useCallback(
    (sourceId: ExternalInstitutionalSourceId) => {
      setExternalDatasets((prev) => {
        const next = { ...prev };
        delete next[sourceId];
        return next;
      });
    },
    [],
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
    tabularDatasets,
    externalDatasets,
    nationalRecord,
    autoLoadState,
    retryHostedAutoLoad: runHostedAutoLoad,
    geoEditionMeta,
    topologyDiagnostics,
    activeGeoScale,
    setMapZoomLevel,
    post2020MunicipalitySet,
    cartographyEditionLabel,
    cartographySourceOrigin,
    isInitialBootLoading,
    progressiveLoadingLabel,
    mapLayers,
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
