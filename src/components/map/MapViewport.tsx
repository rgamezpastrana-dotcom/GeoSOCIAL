import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Grid3X3,
  Layers,
  Loader2,
  Map as MapIcon,
  Minus,
  Pause,
  PenTool,
  Play,
  Plus,
  Ruler,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BASEMAP_OPTIONS,
  CARTOGRAPHIC_LAYER_ORDER,
  CARTOGRAPHIC_LAYER_SPECS,
  FEDERAL_ENTITIES_BY_CODE,
  GEOMETRIC_LAYER_ORDER,
  HYPSOMETRIC_ELEVATION_BANDS,
  MEXICO_BOUNDS,
  MEXICO_CENTER,
  MEXICO_DEFAULT_ZOOM,
  TERRITORIAL_LEVELS,
} from '../../config';
import {
  MapLibreBasemapLayer,
  NO_DATA_FILL_COLOR,
  type ProgressiveQueryResult,
  TerrainDemGridLayer,
  VERACRUZ_VALIDATION_TARGETS,
  type ViewportBounds,
  captureLeafletMapSnapshot,
  extractFeatureKey,
  extractFeatureName,
  queryProgressiveLabels,
  queryProgressiveLayerFeatures,
  resolveChoroplethColor,
} from '../../services/cartography';
import {
  PROJECTIONS_MAX_YEAR,
  PROJECTIONS_MIN_YEAR,
  PROJECTIONS_RECONSTRUCTED_CUTOFF,
  getProjectionPhase,
  isMigrationDivergentIndicator,
  isMigrationDp2InvertedIndicator,
  isProjectionGrowthIndicator,
  evaluateVitalRateStability,
  normalizeEntityToActiveUnit,
  normalizeMunToActiveUnit,
  INFRA_BUFFER_RADIUS_OPTIONS_KM,
  INFRA_CATEGORIES,
  INFRA_CATEGORY_BY_ID,
  INFRA_STRAIGHT_LINE_DISCLAIMER,
  clusterInfraPoints,
  type InfraTileBundle,
  getRampCssGradient,
  renderCogViewportOverlay,
  type RasterColorRampId,
  type RenderedRasterOverlay,
} from '../../services/data';
import { formatIndicatorValue, resolveIndicatorMetric } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { GeometricLayerId } from '../../types';
import { BasemapSelectorCards } from './BasemapSelectorCards';

interface MapViewportProps {
  state: GeoSocialState;
}

function escapePopupHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LAYER_PANES: Record<GeometricLayerId, string> = {
  entidades: 'entidadesPane',
  municipios: 'municipiosPane',
  localidades_urbanas: 'localidadesUrbanasPane',
  localidades_rurales: 'localidadesRuralesPane',
};

export function MapViewport({ state }: MapViewportProps) {
  const {
    filter,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    metricContext,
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
    registerMapSnapshotProvider,
    registerMapExtentProvider,
    mapLayers,
    layerSettings,
    toggleLayerVisibility,
    setLayerOpacityFor,
    progressiveLoadingEnabled,
    setProgressiveLoadingEnabled,
    activeTabularDataset,
    activeSourceTabularDatasets,
    classBreaks,
    valueLookup,
    cellStatusLookup,
    scopeLabel,
    selectedCvegeo,
    selectTerritoryByCvegeo,
    selectionZoomNonce,
    selectedGeoFeature,
    selectedTerritoryMeta,
    leftPanelCollapsed,
    setLeftPanelCollapsed,
    rightPanelCollapsed,
    setRightPanelCollapsed,
    activeModal,
    setActiveModal,
    sidebarOpen,
    rightDrawerOpen,
    activeFilterCount,
    filteredRecords,
    geometryVerification,
    geoEditionMeta,
    activeGeoScale,
    setMapZoomLevel,
    post2020MunicipalitySet,
    activeSourceId,
    activeDataSource,
    isSurveySource,
    isMarginacionSource,
    activeMarginacionYear,
    isPobrezaSource,
    activePobrezaYear,
    isIdhSource,
    activeIdhYear,
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionsManifest,
    projectionYear,
    setProjectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionsMunIndex,
    isMigracionSource,
    migracionYear,
    migracionNacEnt,
    migracionMun,
    isDiversidadSource,
    diversidadNacEnt,
    diversidadMun,
    isVitalesSource,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesNacEnt,
    vitalesMunByYear,
    isInfraSource,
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
    loadInfraTilesForViewport,
    evaluateInfraProbePoint,
    infraProbeNearest,
    infraProbeBuffer,
    isDistribucionSource,
    activeDistribucionLayer,
    distribucionShowRasterOnMap,
    setDistribucionShowRasterOnMap,
    distribucionRasterOpacity,
    setDistribucionRasterOpacity,
    distribucionRasterRamp,
    setDistribucionRasterRamp,
    distribucionAoiMode,
    distribucionAoiCatalogs,
    distribucionActiveAoi,
    setDistribucionActiveAoi,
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
    precisionLookup,
    temporalDiagnostics,
    cartographyEditionLabel,
    isInitialBootLoading,
    progressiveLoadingLabel,
  } = state;

  const [isPlayingProjection, setIsPlayingProjection] = useState<boolean>(false);

  useEffect(() => {
    if (!isProjectionsSource && isPlayingProjection) {
      setIsPlayingProjection(false);
    }
  }, [isProjectionsSource, isPlayingProjection]);

  useEffect(() => {
    if (!isPlayingProjection || !isProjectionsSource) return;
    const timer = window.setInterval(() => {
      if (projectionYear >= PROJECTIONS_MAX_YEAR) {
        setIsPlayingProjection(false);
      } else {
        setProjectionYear(projectionYear + 1);
      }
    }, 480);
    return () => window.clearInterval(timer);
  }, [isPlayingProjection, isProjectionsSource, projectionYear, setProjectionYear]);

  const effectiveIncompatibleCvegeos = useMemo(() => {
    const merged = new Set<string>(temporalDiagnostics.incompatibleMapCvegeos);
    if (isHistoricalSource && historicalComparisonBundle) {
      for (const cg of historicalComparisonBundle.incompatibleCvegeos) {
        merged.add(cg);
      }
    }
    if (isProjectionsSource && projectionsManifest) {
      for (const cg of projectionsManifest.post2022ExcludedCvegeos) {
        merged.add(cg);
      }
    }
    return merged;
  }, [
    temporalDiagnostics.incompatibleMapCvegeos,
    isHistoricalSource,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionsManifest,
  ]);

  const isAnyModalOpen = activeModal !== null || sidebarOpen || rightDrawerOpen;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.Layer | null>(null);
  const basemapAttributionRef = useRef<string | null>(null);
  const vectorLayersRef = useRef<Partial<Record<GeometricLayerId, L.GeoJSON>>>({});
  const incompatibleHatchLayerRef = useRef<L.GeoJSON | null>(null);
  const incompatibleSvgRendererRef = useRef<L.SVG | null>(null);
  const municipalBorderMeshRef = useRef<L.GeoJSON | null>(null);
  const stateBorderMeshRef = useRef<L.GeoJSON | null>(null);
  const highlightLayerRef = useRef<L.GeoJSON | null>(null);
  const labelGroupRef = useRef<L.LayerGroup | null>(null);
  const infraPointsGroupRef = useRef<L.LayerGroup | null>(null);
  const infraMeasureGroupRef = useRef<L.LayerGroup | null>(null);
  const distribucionRasterLayerRef = useRef<L.ImageOverlay | null>(null);
  const distribucionAoiCatalogGroupRef = useRef<L.LayerGroup | null>(null);
  const distribucionActiveAoiGroupRef = useRef<L.LayerGroup | null>(null);
  const distribucionDrawGroupRef = useRef<L.LayerGroup | null>(null);
  const distribucionPixelGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFittedDistribucionAoiIdRef = useRef<string | null>(null);
  const [distribucionOverlayMeta, setDistribucionOverlayMeta] =
    useState<RenderedRasterOverlay | null>(null);
  const [distribucionRasterRendering, setDistribucionRasterRendering] = useState<boolean>(false);

  // Live styling & popup context ref so switching indicators never tears down vector geometries
  const liveStyleCtxRef = useRef({
    filterLevel: filter.level,
    classBreaks,
    valueLookup,
    cellStatusLookup,
    precisionLookup,
    tabularDatasets: activeSourceTabularDatasets,
    selectedCvegeo,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    metricContext,
    layerSettings,
    mapLayers,
    post2020MunicipalitySet,
    temporalDiagnostics,
    activeDataSource,
    isSurveySource,
    isMarginacionSource,
    activeMarginacionYear,
    isPobrezaSource,
    activePobrezaYear,
    isIdhSource,
    activeIdhYear,
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionsMunIndex,
    isMigracionSource,
    migracionYear,
    migracionNacEnt,
    migracionMun,
    isDiversidadSource,
    diversidadNacEnt,
    diversidadMun,
    isVitalesSource,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesNacEnt,
    vitalesMunByYear,
    isInfraSource,
    infraNacEnt,
    infraMun,
    infraMeasureMode,
    evaluateInfraProbePoint,
    isDistribucionSource,
    distribucionDrawActive,
    addDistribucionDrawVertex,
    inspectDistribucionPixel,
    effectiveIncompatibleCvegeos,
  });
  liveStyleCtxRef.current = {
    filterLevel: filter.level,
    classBreaks,
    valueLookup,
    cellStatusLookup,
    precisionLookup,
    tabularDatasets: activeSourceTabularDatasets,
    selectedCvegeo,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
    metricContext,
    layerSettings,
    mapLayers,
    post2020MunicipalitySet,
    temporalDiagnostics,
    activeDataSource,
    isSurveySource,
    isMarginacionSource,
    activeMarginacionYear,
    isPobrezaSource,
    activePobrezaYear,
    isIdhSource,
    activeIdhYear,
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
    historicalComparisonBundle,
    isProjectionsSource,
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionsMunIndex,
    isMigracionSource,
    migracionYear,
    migracionNacEnt,
    migracionMun,
    isDiversidadSource,
    diversidadNacEnt,
    diversidadMun,
    isVitalesSource,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesNacEnt,
    vitalesMunByYear,
    isInfraSource,
    infraNacEnt,
    infraMun,
    infraMeasureMode,
    evaluateInfraProbePoint,
    isDistribucionSource,
    distribucionDrawActive,
    addDistribucionDrawVertex,
    inspectDistribucionPixel,
    effectiveIncompatibleCvegeos,
  };

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(MEXICO_DEFAULT_ZOOM);
  const [viewportBounds, setViewportBounds] = useState<ViewportBounds | null>(null);
  const [layersDrawerOpen, setLayersDrawerOpen] = useState<boolean>(false);
  const [basemapDrawerOpen, setBasemapDrawerOpen] = useState<boolean>(false);

  // Initialize Leaflet map centered on Mexico with ordered panes and ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: MEXICO_CENTER,
      zoom: MEXICO_DEFAULT_ZOOM,
      minZoom: 4,
      maxZoom: 18,
      zoomControl: false,
      preferCanvas: true,
    });

    // Dedicated ordered panes for exact cartographic stacking
    const createPaneWithZ = (name: string, zIndex: number, interactive = true) => {
      const pane = map.createPane(name);
      pane.style.zIndex = String(zIndex);
      if (!interactive) pane.style.pointerEvents = 'none';
    };

    createPaneWithZ('entidadesPane', 410);
    createPaneWithZ('municipiosPane', 420);
    createPaneWithZ('distribucionRasterPane', 422, false);
    createPaneWithZ('incompatibleHatchPane', 423, false);
    createPaneWithZ('municipiosBordersPane', 425, false);
    createPaneWithZ('entidadesBordersPane', 428, false);
    createPaneWithZ('localidadesUrbanasPane', 430);
    createPaneWithZ('localidadesRuralesPane', 440);
    createPaneWithZ('infraMeasurePane', 445, false);
    createPaneWithZ('infraPointsPane', 450, true);
    createPaneWithZ('distribucionAoiPane', 452, true);
    createPaneWithZ('selectionPane', 455, false);
    createPaneWithZ('etiquetasPane', 460, false);

    L.control.scale({ position: 'bottomright', imperial: false, maxWidth: 130 }).addTo(map);

    const syncViewport = () => {
      const b = map.getBounds();
      const z = map.getZoom();
      setCurrentZoom(z);
      setMapZoomLevel(z);
      setViewportBounds({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    };

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.on('mouseout', () => {
      setCursorCoords(null);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const ctx = liveStyleCtxRef.current;
      if (ctx.isInfraSource && ctx.infraMeasureMode) {
        void ctx.evaluateInfraProbePoint(e.latlng.lat, e.latlng.lng);
        return;
      }
      if (ctx.isDistribucionSource) {
        if (ctx.distribucionDrawActive) {
          ctx.addDistribucionDrawVertex(e.latlng.lat, e.latlng.lng);
        } else {
          void ctx.inspectDistribucionPixel(e.latlng.lng, e.latlng.lat);
        }
      }
    });

    map.on('moveend', syncViewport);
    map.on('zoomend', syncViewport);

    mapRef.current = map;
    labelGroupRef.current = L.layerGroup().addTo(map);
    infraMeasureGroupRef.current = L.layerGroup().addTo(map);
    infraPointsGroupRef.current = L.layerGroup().addTo(map);
    distribucionAoiCatalogGroupRef.current = L.layerGroup().addTo(map);
    distribucionActiveAoiGroupRef.current = L.layerGroup().addTo(map);
    distribucionDrawGroupRef.current = L.layerGroup().addTo(map);
    distribucionPixelGroupRef.current = L.layerGroup().addTo(map);
    syncViewport();

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      syncViewport();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      basemapLayerRef.current = null;
      basemapAttributionRef.current = null;
      vectorLayersRef.current = {};
      municipalBorderMeshRef.current = null;
      stateBorderMeshRef.current = null;
      highlightLayerRef.current = null;
      labelGroupRef.current = null;
      infraPointsGroupRef.current = null;
      infraMeasureGroupRef.current = null;
      distribucionRasterLayerRef.current = null;
      distribucionAoiCatalogGroupRef.current = null;
      distribucionActiveAoiGroupRef.current = null;
      distribucionDrawGroupRef.current = null;
      distribucionPixelGroupRef.current = null;
    };
  }, [setMapZoomLevel]);

  // Temporarily lock all Leaflet map interactions while any modal window is open
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const mapWithTap = map as L.Map & { tap?: L.Handler };
    const toggleInteraction = (enable: boolean) => {
      const action = enable ? 'enable' : 'disable';
      map.dragging?.[action]();
      map.scrollWheelZoom?.[action]();
      map.doubleClickZoom?.[action]();
      map.boxZoom?.[action]();
      map.keyboard?.[action]();
      map.touchZoom?.[action]();
      mapWithTap.tap?.[action]();
    };

    if (isAnyModalOpen) {
      toggleInteraction(false);
    } else {
      toggleInteraction(true);
    }

    return () => {
      if (mapRef.current === map) {
        toggleInteraction(true);
      }
    };
  }, [isAnyModalOpen]);

  // Register live map snapshot provider for PNG exports and HTML reports
  useEffect(() => {
    registerMapSnapshotProvider(() =>
      captureLeafletMapSnapshot(containerRef.current, activeBasemap, basemapOpacity),
    );
    return () => registerMapSnapshotProvider(null);
  }, [registerMapSnapshotProvider, activeBasemap, basemapOpacity]);

  // Register lightweight map extent & optional clean WebGL basemap snapshot provider for editorial PDF composer
  useEffect(() => {
    registerMapExtentProvider(() => {
      const map = mapRef.current;
      if (!map) return null;
      const b = map.getBounds();
      const center = map.getCenter();
      let basemapCanvasDataUrl: string | null = null;
      if (activeBasemap.kind === 'vector' && containerRef.current) {
        const glCanvas = containerRef.current.querySelector<HTMLCanvasElement>(
          'canvas.maplibregl-canvas',
        );
        if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
          try {
            basemapCanvasDataUrl = glCanvas.toDataURL('image/png');
          } catch {
            basemapCanvasDataUrl = null;
          }
        }
      }
      return {
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
        zoom: map.getZoom(),
        centerLat: center.lat,
        centerLng: center.lng,
        basemapCanvasDataUrl,
      };
    });
    return () => registerMapExtentProvider(null);
  }, [registerMapExtentProvider, activeBasemap.kind]);

  // Sync active basemap layer (Raster XYZ, MapLibre GL Vector, Real DEM Hypsometric/Hillshade, or Neutral)
  // Swaps ONLY the basemap layer — strictly preserves zoom, extent, AOI, thematic layers, and labels.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const selected = BASEMAP_OPTIONS.find((b) => b.id === basemapId) ?? BASEMAP_OPTIONS[0];

    // Update visible attribution control cleanly
    if (basemapAttributionRef.current && map.attributionControl) {
      map.attributionControl.removeAttribution(basemapAttributionRef.current);
      basemapAttributionRef.current = null;
    }
    if (selected.attribution && map.attributionControl) {
      map.attributionControl.addAttribution(selected.attribution);
      basemapAttributionRef.current = selected.attribution;
    }

    // Reuse existing MapLibre GL instance when switching between OpenFreeMap styles
    if (selected.kind === 'vector' && selected.url && basemapLayerRef.current instanceof MapLibreBasemapLayer) {
      basemapLayerRef.current.setStyleUrl(selected.url);
      basemapLayerRef.current.setOpacity(basemapOpacity);
      return;
    }

    // Reuse existing DEM GridLayer when switching between Hypsometric and Hillshade
    if (
      (selected.kind === 'terrain-hypsometric' || selected.kind === 'terrain-hillshade') &&
      basemapLayerRef.current instanceof TerrainDemGridLayer
    ) {
      basemapLayerRef.current.setRenderConfig(
        selected.kind === 'terrain-hypsometric' ? 'hypsometric' : 'hillshade',
        hypsometricHillshadeEnabled,
        hillshadeConfig,
      );
      basemapLayerRef.current.setOpacity(basemapOpacity);
      return;
    }

    // Remove previous basemap layer before mounting new kind
    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
      basemapLayerRef.current = null;
    }

    if (selected.kind === 'none' || !selected.url) {
      setBasemapLoadError(null);
      return;
    }

    if (selected.kind === 'raster') {
      let tileErrorCount = 0;
      const tileLayer = L.tileLayer(selected.url, {
        subdomains: selected.subdomains ?? 'abc',
        maxZoom: selected.maxZoom,
        opacity: basemapOpacity,
        crossOrigin: true,
      });

      tileLayer.on('tileload', () => {
        tileErrorCount = 0;
        setBasemapLoadError(null);
      });

      tileLayer.on('tileerror', () => {
        tileErrorCount += 1;
        if (tileErrorCount >= 3) {
          setBasemapLoadError(
            `El servicio "${selected.label}" presenta errores al cargar teselas. Puede seleccionar otro mapa base sin perder su análisis.`,
          );
        }
      });

      tileLayer.addTo(map);
      basemapLayerRef.current = tileLayer;
      return;
    }

    if (selected.kind === 'vector') {
      const vectorLayer = new MapLibreBasemapLayer({
        styleUrl: selected.url,
        opacity: basemapOpacity,
        onStyleLoad: () => setBasemapLoadError(null),
        onStyleError: (msg) => setBasemapLoadError(msg),
      });
      vectorLayer.addTo(map);
      basemapLayerRef.current = vectorLayer;
      return;
    }

    // Real DEM Terrain layer (Hypsometric or Hillshade)
    const demLayer = new TerrainDemGridLayer({
      mode: selected.kind === 'terrain-hypsometric' ? 'hypsometric' : 'hillshade',
      hillshadeEnabled: hypsometricHillshadeEnabled,
      hillshadeConfig,
      opacity: basemapOpacity,
      maxZoom: 18,
      onTileLoadSuccess: () => setBasemapLoadError(null),
      onTileLoadError: (msg) => setBasemapLoadError(msg),
    });
    demLayer.addTo(map);
    basemapLayerRef.current = demLayer;
  }, [basemapId, setBasemapLoadError]);

  // Live basemap opacity updates without recreating or reloading layers
  useEffect(() => {
    const layer = basemapLayerRef.current;
    if (!layer) return;
    if (layer instanceof MapLibreBasemapLayer) {
      layer.setOpacity(basemapOpacity);
    } else if (layer instanceof TerrainDemGridLayer || layer instanceof L.TileLayer) {
      layer.setOpacity(basemapOpacity);
    }
  }, [basemapOpacity]);

  // Live hillshade parameter & toggle updates on Hillshade and Hypsometric DEM basemaps without refetching tiles
  useEffect(() => {
    const layer = basemapLayerRef.current;
    if (
      layer instanceof TerrainDemGridLayer &&
      (activeBasemap.kind === 'terrain-hypsometric' || activeBasemap.kind === 'terrain-hillshade')
    ) {
      layer.setRenderConfig(
        activeBasemap.kind === 'terrain-hypsometric' ? 'hypsometric' : 'hillshade',
        hypsometricHillshadeEnabled,
        hillshadeConfig,
      );
    }
  }, [hypsometricHillshadeEnabled, hillshadeConfig, activeBasemap.kind]);

  // Zoom to selected territory's exact official geometry extent (or official reference center)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (selectedGeoFeature) {
      const [minLat, minLng, maxLat, maxLng] = selectedGeoFeature.bbox;
      const isTinyOrPoint =
        !selectedGeoFeature.hasPolygonGeometry ||
        (Math.abs(maxLat - minLat) < 0.0005 && Math.abs(maxLng - minLng) < 0.0005);

      if (isTinyOrPoint) {
        map.setView(selectedGeoFeature.centroid, 14, { animate: true });
      } else {
        map.fitBounds(
          [
            [minLat, minLng],
            [maxLat, maxLng],
          ],
          { padding: [40, 40], maxZoom: 13, animate: true },
        );
      }
      return;
    }

    if (selectedCvegeo) {
      const verTarget = VERACRUZ_VALIDATION_TARGETS.find((t) => t.cvegeo === selectedCvegeo);
      if (verTarget) {
        map.setView(verTarget.fallbackCenter, verTarget.fallbackZoom, { animate: true });
        return;
      }
    }

    if (!filter.cveEnt) {
      map.fitBounds(MEXICO_BOUNDS, { padding: [24, 24], maxZoom: 5 });
      return;
    }

    const entityRef = FEDERAL_ENTITIES_BY_CODE[filter.cveEnt];
    if (entityRef) {
      map.setView(entityRef.center, entityRef.defaultZoom, { animate: true });
    }
  }, [selectedGeoFeature, selectedCvegeo, filter.cveEnt, selectionZoomNonce]);

  // Dedicated highlight overlay for the active selected geometry (replaces any prior highlight)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (highlightLayerRef.current) {
      map.removeLayer(highlightLayerRef.current);
      highlightLayerRef.current = null;
    }

    if (!selectedGeoFeature || !selectedGeoFeature.feature.geometry) return;

    const highlight = L.geoJSON(
      selectedGeoFeature.feature as unknown as GeoJSON.GeoJsonObject,
      {
        pane: 'selectionPane',
        interactive: false,
        style: () => ({
          color: '#072c3a',
          weight: 3.25,
          opacity: 1,
          fillColor: '#1b7a56',
          fillOpacity: 0.22,
          dashArray: undefined,
        }),
        pointToLayer: (_feature, latlng) =>
          L.circleMarker(latlng, {
            pane: 'selectionPane',
            interactive: false,
            radius: 9,
            fillColor: '#1b7a56',
            color: '#072c3a',
            weight: 3,
            opacity: 1,
            fillOpacity: 0.45,
          }),
      },
    ).addTo(map);

    highlightLayerRef.current = highlight;
  }, [selectedGeoFeature]);

  // Progressive spatial query per geometric layer
  const progressiveResults = useMemo<Record<GeometricLayerId, ProgressiveQueryResult>>(() => {
    const analyticalSet =
      activeFilterCount > 0 ? new Set(filteredRecords.map((r) => r.cvegeo)) : null;

    const getFilterForLayer = (layerId: GeometricLayerId): Set<string> | null => {
      const associated = CARTOGRAPHIC_LAYER_SPECS[layerId].associatedLevel;
      return associated === filter.level ? analyticalSet : null;
    };

    return {
      entidades: queryProgressiveLayerFeatures(
        mapLayers.entidades,
        currentZoom,
        viewportBounds,
        filter,
        progressiveLoadingEnabled,
        getFilterForLayer('entidades'),
      ),
      municipios: queryProgressiveLayerFeatures(
        mapLayers.municipios,
        currentZoom,
        viewportBounds,
        filter,
        progressiveLoadingEnabled,
        getFilterForLayer('municipios'),
      ),
      localidades_urbanas: queryProgressiveLayerFeatures(
        mapLayers.localidades_urbanas,
        currentZoom,
        viewportBounds,
        filter,
        // EIC 2025 has exactly 233 published 50k+ localities — render them immediately at any national/state zoom
        activeSourceId === 'inegi_intercensal_2025' ? false : progressiveLoadingEnabled,
        getFilterForLayer('localidades_urbanas'),
      ),
      localidades_rurales: queryProgressiveLayerFeatures(
        mapLayers.localidades_rurales,
        currentZoom,
        viewportBounds,
        filter,
        progressiveLoadingEnabled,
        getFilterForLayer('localidades_rurales'),
      ),
    };
  }, [
    mapLayers,
    currentZoom,
    viewportBounds,
    filter,
    activeSourceId,
    progressiveLoadingEnabled,
    activeFilterCount,
    filteredRecords,
  ]);

  // Helper computing crisp choropleth fill style without double-drawing shared borders
  // or inflating polygons (same-color hairline closes Canvas sub-pixel anti-aliasing seams cleanly)
  const computeFeatureStyle = (
    layerId: GeometricLayerId,
    feature: GeoJSON.Feature | undefined,
  ): L.PathOptions => {
    const ctx = liveStyleCtxRef.current;
    const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
    const visual = ctx.layerSettings[layerId];
    const asset = ctx.mapLayers[layerId];
    const layerLevel = spec.associatedLevel ?? 'localidad';
    const isActiveThematicLayer =
      spec.associatedLevel === ctx.filterLevel && ctx.classBreaks.length > 0;
    const hasSinglePassMesh = Boolean(
      (layerId === 'municipios' || layerId === 'entidades') && asset?.borderMesh,
    );

    const props = (feature?.properties ?? {}) as Record<string, unknown>;
    const { cvegeo } = extractFeatureKey(props, layerLevel);
    const val = isActiveThematicLayer && cvegeo ? ctx.valueLookup[cvegeo] : null;
    const isSelected = Boolean(ctx.selectedCvegeo && cvegeo === ctx.selectedCvegeo);
    const isIncompatibleHatch =
      layerId === 'municipios' &&
      Boolean(cvegeo && ctx.effectiveIncompatibleCvegeos.has(cvegeo));

    if (isIncompatibleHatch) {
      return {
        fillColor: '#e2e8f0',
        fillOpacity: Math.min(0.88, visual.opacity),
        stroke: !hasSinglePassMesh,
        color: '#64748b',
        weight: 0.9,
        opacity: 0.85,
        lineJoin: 'round',
      };
    }

    if (isActiveThematicLayer) {
      const fillColor = resolveChoroplethColor(val, ctx.classBreaks);
      const fillOpacity =
        val !== null && val !== undefined ? visual.opacity : Math.min(0.35, visual.opacity);

      if (hasSinglePassMesh) {
        // Shared borders are drawn strictly ONCE in the dedicated mesh pane above.
        // Matching fillColor at 0.55px prevents Canvas anti-aliasing white seams without altering geometry.
        return {
          fillColor,
          fillOpacity,
          stroke: true,
          color: fillColor,
          weight: 0.55,
          opacity: fillOpacity,
          lineJoin: 'round',
          lineCap: 'round',
        };
      }

      return {
        fillColor,
        color: isSelected ? '#072c3a' : layerId === 'entidades' ? '#0b3f52' : '#334155',
        weight: isSelected ? 2.2 : layerId === 'entidades' ? 2.0 : 0.85,
        opacity: Math.min(1, visual.opacity + 0.15),
        fillOpacity,
        lineJoin: 'round',
      };
    }

    // Non-thematic reference boundaries
    if (layerId === 'entidades') {
      const munActive = Boolean(ctx.mapLayers.municipios && ctx.layerSettings.municipios.visible);
      if (hasSinglePassMesh) {
        return {
          fillColor: '#0e4d64',
          fillOpacity: munActive ? 0.02 : 0.1 * visual.opacity,
          stroke: false,
        };
      }
      return {
        fillColor: '#0e4d64',
        fillOpacity: munActive ? 0.03 : 0.1 * visual.opacity,
        color: isSelected ? '#072c3a' : '#0b3f52',
        weight: isSelected ? 2.4 : 2.0,
        opacity: visual.opacity,
        lineJoin: 'round',
      };
    }

    if (layerId === 'municipios') {
      if (hasSinglePassMesh) {
        return {
          fillColor: '#1b7a56',
          fillOpacity: 0.06 * visual.opacity,
          stroke: false,
        };
      }
      return {
        fillColor: '#1b7a56',
        fillOpacity: 0.06 * visual.opacity,
        color: isSelected ? '#072c3a' : '#334155',
        weight: isSelected ? 1.8 : 0.8,
        opacity: visual.opacity,
        lineJoin: 'round',
      };
    }

    // Urban locality polygons without active census fill
    return {
      fillColor: '#0e4d64',
      fillOpacity: 0.28 * visual.opacity,
      color: isSelected ? '#072c3a' : '#0e4d64',
      weight: isSelected ? 2 : 1,
      opacity: visual.opacity,
    };
  };

  // Helper generating live popup HTML on demand from latest indicator & census state
  const buildLivePopupHtml = (
    layerId: GeometricLayerId,
    feature: GeoJSON.Feature,
  ): string => {
    const ctx = liveStyleCtxRef.current;
    const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
    const layerLevel = spec.associatedLevel ?? 'localidad';
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    const { cvegeo } = extractFeatureKey(props, layerLevel);
    const name = extractFeatureName(props, cvegeo);

    const layerDataset = ctx.tabularDatasets[layerLevel];
    const matchedRecord =
      cvegeo && layerDataset
        ? layerDataset.records.find((r) => r.cvegeo === cvegeo) ?? null
        : null;

    const temporalIssue = cvegeo ? ctx.temporalDiagnostics.issuesByCvegeo[cvegeo] : undefined;
    const histRec =
      ctx.isHistoricalSource && ctx.historicalComparisonBundle && cvegeo
        ? ctx.historicalComparisonBundle.recordsByCvegeo[cvegeo] ?? null
        : null;
    const isHistoricalIncompatible = Boolean(
      histRec && !histRec.compatibility.comparable && ctx.historicalChangeMetric !== 'level_to',
    );
    const isIncompatibleHatch = Boolean(
      layerLevel === 'municipio' &&
        cvegeo &&
        (isHistoricalIncompatible ||
          temporalIssue?.renderAsIncompatibleHatch ||
          ctx.effectiveIncompatibleCvegeos.has(cvegeo)),
    );
    const isDensityExcludedByBoundary = Boolean(
      layerLevel === 'municipio' &&
        cvegeo &&
        !isIncompatibleHatch &&
        ctx.temporalDiagnostics.densityIncompatibleCvegeos.has(cvegeo),
    );

    const resolvedFallback = matchedRecord
      ? resolveIndicatorMetric(matchedRecord, ctx.activeIndicator, ctx.effectiveValueMode, ctx.metricContext)
      : null;
    const val =
      layerLevel === ctx.filterLevel && cvegeo
        ? ctx.valueLookup[cvegeo]
        : (resolvedFallback?.value ?? null);
    const cellStatus =
      layerLevel === ctx.filterLevel && cvegeo
        ? ctx.cellStatusLookup[cvegeo]
        : resolvedFallback?.status;

    const formatted = isHistoricalIncompatible
      ? `No comparable (${histRec?.compatibility.status.replace('_', ' ') ?? 'cambio territorial'})`
      : isIncompatibleHatch
        ? 'Sin correspondencia territorial para el año seleccionado'
        : matchedRecord
          ? formatIndicatorValue(val, ctx.effectiveFormat, cellStatus, true)
          : `Sin registro en ${ctx.activeDataSource.acronym}`;
    const geomTag =
      feature.geometry?.type === 'Point' || feature.geometry?.type === 'MultiPoint'
        ? 'Punto geográfico'
        : 'Polígono oficial INEGI';

    const precisionDetail =
      ctx.isSurveySource && cvegeo && ctx.effectiveValueMode === 'absolute'
        ? ctx.precisionLookup[cvegeo] ?? null
        : null;

    const precisionHtml = precisionDetail
      ? `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:${
          precisionDetail.tier === 'alta' || precisionDetail.tier === 'censado'
            ? '#f0fdf4'
            : precisionDetail.tier === 'moderada'
              ? '#fffbeb'
              : '#fef2f2'
        };border:1px solid ${
          precisionDetail.tier === 'alta' || precisionDetail.tier === 'censado'
            ? '#bbf7d0'
            : precisionDetail.tier === 'moderada'
              ? '#fde68a'
              : '#fecaca'
        };font-size:10.5px;color:#334155;line-height:1.35">
          <div style="font-weight:600;color:#0f172a">Precisión EIC 2025: ${escapePopupHtml(precisionDetail.tierLabel)}</div>
          ${
            precisionDetail.standardError !== null
              ? `<div style="font-family:IBM Plex Mono,monospace;font-size:10px;margin-top:2px">EE: ±${escapePopupHtml(formatIndicatorValue(precisionDetail.standardError, ctx.effectiveFormat))}${
                  precisionDetail.cvPercent !== null
                    ? ` · CV: ${precisionDetail.cvPercent.toFixed(2)}%`
                    : ''
                }</div>`
              : precisionDetail.cvPercent !== null
                ? `<div style="font-family:IBM Plex Mono,monospace;font-size:10px;margin-top:2px">CV: ${precisionDetail.cvPercent.toFixed(2)}%</div>`
                : ''
          }
          ${
            precisionDetail.ciLower90 !== null && precisionDetail.ciUpper90 !== null
              ? `<div style="font-family:IBM Plex Mono,monospace;font-size:10px">IC 90%: [${escapePopupHtml(formatIndicatorValue(precisionDetail.ciLower90, ctx.effectiveFormat))} – ${escapePopupHtml(formatIndicatorValue(precisionDetail.ciUpper90, ctx.effectiveFormat))}]</div>`
              : ''
          }
        </div>`
      : '';

    const temporalNoticeHtml = isHistoricalIncompatible && histRec
      ? `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#fef2f2;border:1px solid #fecaca;font-size:10.5px;color:#7f1d1d;line-height:1.35">
          <strong>Control de compatibilidad territorial (${ctx.historicalYearFrom}–${ctx.historicalYearTo})</strong><br/>
          ${escapePopupHtml(histRec.compatibility.reason)}
        </div>`
      : isIncompatibleHatch
        ? `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#f1f5f9;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.35">
            <strong>Sin correspondencia territorial para el año seleccionado</strong><br/>
            ${escapePopupHtml(
              temporalIssue?.reason ??
                'Geometría sin registro coincidente en la fuente estadística activa. No se asigna 0 ni se duplican datos de origen.',
            )}
          </div>`
        : isDensityExcludedByBoundary && temporalIssue
          ? `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#fffbeb;border:1px solid #fcd34d;font-size:10.5px;color:#92400e;line-height:1.35">
              <strong>${escapePopupHtml(temporalIssue.categoryLabel)}:</strong> ${escapePopupHtml(temporalIssue.reason)}
            </div>`
          : '';

    const projPhase = getProjectionPhase(ctx.projectionYear);
    const sourceNatureLine = ctx.isSurveySource
      ? `Estimación por encuesta · ${ctx.activeDataSource.acronym}`
      : ctx.isMarginacionSource
        ? `${ctx.activeDataSource.id === 'conapo' ? 'CONAPO · Marginación' : 'CONEVAL · Rezago Social'} · Edición ${ctx.activeMarginacionYear}`
        : ctx.isPobrezaSource
          ? `${ctx.activePobrezaYear >= 2022 ? 'INEGI · Pobreza Multidimensional (ENIGH)' : 'CONEVAL · Pobreza Municipal/Estatal'} · ${ctx.activePobrezaYear}`
          : ctx.isIdhSource
            ? `PNUD México · Desarrollo Humano Municipal · Corte ${ctx.activeIdhYear}`
            : ctx.isHistoricalSource
              ? `INEGI Serie Histórica · ${ctx.historicalYearFrom}–${ctx.historicalYearTo}`
              : ctx.isProjectionsSource
                ? projPhase === 'proyectada'
                  ? `CONAPO · Proyección futura (${ctx.projectionYear}) — No es dato censal`
                  : `CONAPO · Población reconstruida (${ctx.projectionYear}) — Conciliación 1950–2019`
                : ctx.isMigracionSource
                  ? `CONAPO IIM (${ctx.migracionYear}) · INEGI Censo 2020 · EIC 2025 (IC 90%)`
                  : ctx.isDiversidadSource
                    ? `INPI 2020 · INEGI Censo 2020 · EIC 2025 (criterios separados)`
                    : ctx.isVitalesSource
                      ? `INEGI Estadísticas Vitales ${ctx.vitalesYear} (${ctx.vitalesTimeBasis === 'ocurrencia' ? 'Año ocurrencia' : 'Año registro'}) · CONAPO`
                      : ctx.isInfraSource
                        ? 'DENUE · CLUES · SEP · Censos Económicos 2024'
                        : `${ctx.activeDataSource.acronym}`;

    let marginacionDetailHtml = '';
    if (ctx.isMarginacionSource && matchedRecord) {
      const isConapo = ctx.activeDataSource.id === 'conapo';
      const gradeLabel = matchedRecord.officialGradeLabel ?? 'N/D';
      const idxVal = isConapo ? matchedRecord.values['CONAPO_IMN'] : matchedRecord.values['CONEVAL_IRS'];
      const rankVal = isConapo
        ? matchedRecord.values['CONAPO_LUGAR_NAC']
        : matchedRecord.values['CONEVAL_LUGAR_NAC'];
      const idxLabel = isConapo ? 'IMN (0–1)' : 'IRS (ACP)';
      marginacionDetailHtml = `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.35">
        <div><strong>Grado oficial (${ctx.activeMarginacionYear}):</strong> ${escapePopupHtml(gradeLabel)}</div>
        ${idxVal !== null && idxVal !== undefined ? `<div style="font-family:IBM Plex Mono,monospace;font-size:10px;margin-top:2px">${idxLabel}: ${idxVal.toFixed(4)}${rankVal ? ` · Lugar nac.: #${Math.round(rankVal).toLocaleString('es-MX')}` : ''}</div>` : ''}
        ${matchedRecord.imputedNeighborMean ? `<div style="margin-top:3px;color:#92400e;font-size:10px">Nota CONAPO 2025: municipio imputado con media de vecinos por muestra insuficiente en EIC 2025.</div>` : ''}
      </div>`;
    }

    let pobrezaDetailHtml = '';
    if (ctx.isPobrezaSource && matchedRecord) {
      const rawPersons = matchedRecord.values[ctx.activeIndicator.code];
      const popRef = matchedRecord.values['POB_REF_POB'];
      const pctVal =
        typeof rawPersons === 'number' && typeof popRef === 'number' && popRef > 0
          ? (rawPersons / popRef) * 100
          : null;
      const ipTuple = matchedRecord.precision?.[ctx.activeIndicator.code];
      const personsLine =
        typeof rawPersons === 'number'
          ? `${Math.round(rawPersons).toLocaleString('es-MX')} personas`
          : 'No disponible (n.d.)';
      const pctLine =
        ctx.activeIndicator.code !== 'POB_REF_POB' && pctVal !== null
          ? `${pctVal.toFixed(2)} %`
          : null;
      pobrezaDetailHtml = `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.4">
        <div style="display:flex;justify-content:space-between;gap:8px"><span>Absoluto:</span><strong style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(personsLine)}</strong></div>
        ${pctLine ? `<div style="display:flex;justify-content:space-between;gap:8px"><span>Porcentaje oficial:</span><strong style="font-family:IBM Plex Mono,monospace;color:#0e4d64">${escapePopupHtml(pctLine)}</strong></div>` : ''}
        ${typeof popRef === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px;color:#64748b;font-size:10px;margin-top:2px"><span>Pob. de referencia:</span><span style="font-family:IBM Plex Mono,monospace">${Math.round(popRef).toLocaleString('es-MX')}</span></div>` : ''}
        ${ipTuple && ipTuple[3] !== null ? `<div style="margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;font-size:9.5px;color:#475569;font-family:IBM Plex Mono,monospace">INEGI 2024 · IC 95%: [${ipTuple[1]?.toFixed(2) ?? '–'}, ${ipTuple[2]?.toFixed(2) ?? '–'}%] · CV: ${ipTuple[3].toFixed(1)}%</div>` : ''}
      </div>`;
    }

    let idhDetailHtml = '';
    if (ctx.isIdhSource && matchedRecord) {
      const idhVal = matchedRecord.values['IDH'];
      const ss = matchedRecord.values['IDH_SALUD'];
      const se = matchedRecord.values['IDH_EDUC'];
      const si = matchedRecord.values['IDH_INGRESO'];
      const idgVal = matchedRecord.values['IDG'];
      const catLabel = matchedRecord.officialGradeLabel ?? 'N/D';
      const f3 = (v: number | null | undefined) =>
        typeof v === 'number' && Number.isFinite(v) ? v.toFixed(3) : 'N/D';
      idhDetailHtml = `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.4">
        <div style="display:flex;justify-content:space-between;gap:8px"><span>IDH (${ctx.activeIdhYear}) · Categoría:</span><strong style="color:#0e4d64">${f3(idhVal)} (${escapePopupHtml(catLabel)})</strong></div>
        <div style="display:flex;justify-content:space-between;gap:6px;font-family:IBM Plex Mono,monospace;font-size:9.5px;margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1">
          <span>Salud: <strong>${f3(ss)}</strong></span>
          <span>Educ.: <strong>${f3(se)}</strong></span>
          <span>Ingr.: <strong>${f3(si)}</strong></span>
        </div>
        ${ctx.activeIdhYear === 2020 && typeof idgVal === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px;margin-top:2px"><span>Desigualdad de género (IDG):</span><strong style="font-family:IBM Plex Mono,monospace;color:#9a3412">${f3(idgVal)}</strong></div>` : ''}
        ${matchedRecord.oaxacaDistrict ? `<div style="margin-top:3px;color:#475569;font-size:9.5px;line-height:1.3">Nota PNUD Oaxaca: IDH estimado por distrito oficial (${escapePopupHtml(matchedRecord.oaxacaDistrict.name)} · ${escapePopupHtml(matchedRecord.oaxacaDistrict.code)}).</div>` : ''}
      </div>`;
    }

    let historicalDetailHtml = '';
    if (ctx.isHistoricalSource && ctx.historicalComparisonBundle && histRec) {
      const b = ctx.historicalComparisonBundle;
      const fmtVal = (v: number | null) => {
        if (v === null || !Number.isFinite(v)) return 'N/D';
        if (b.indicator.unit === '%') return `${v.toFixed(2)}%`;
        if (b.indicator.isRate) return v.toFixed(2);
        return Math.round(v).toLocaleString('es-MX');
      };
      const fmtSigned = (v: number | null, suffix = '') => {
        if (v === null || !Number.isFinite(v)) return 'N/D';
        const sign = v > 0 ? '+' : '';
        const body = suffix === '' && !b.indicator.isRate
          ? Math.round(v).toLocaleString('es-MX')
          : v.toFixed(2);
        return `${sign}${body}${suffix}`;
      };
      const deltaColor =
        histRec.absChange === null
          ? '#64748b'
          : histRec.absChange > 0
            ? '#0f4c5c'
            : histRec.absChange < 0
              ? '#991b1b'
              : '#475569';
      historicalDetailHtml = `<div style="margin-top:6px;padding:5px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.4">
        <div style="display:flex;justify-content:space-between;gap:8px"><span>${b.yearFrom} → ${b.yearTo}:</span><strong style="font-family:IBM Plex Mono,monospace">${fmtVal(histRec.valFrom)} → ${fmtVal(histRec.valTo)}</strong></div>
        ${
          histRec.compatibility.comparable && b.indicatorComparability.status !== 'no_comparable'
            ? `<div style="display:flex;justify-content:space-between;gap:8px;margin-top:2px"><span>Cambio absoluto / %:</span><strong style="font-family:IBM Plex Mono,monospace;color:${deltaColor}">${fmtSigned(histRec.absChange, b.indicator.unit === '%' ? ' pp' : '')}${histRec.pctChange !== null ? ` (${fmtSigned(histRec.pctChange, '%')})` : ''}</strong></div>
              ${histRec.tmacPct !== null ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px"><span>TMAC (${b.elapsedYears.toFixed(1)} a.):</span><strong style="font-family:IBM Plex Mono,monospace;color:${deltaColor}">${fmtSigned(histRec.tmacPct, '% anual')}</strong></div>` : ''}
              ${histRec.densityAbsChange !== null ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px;border-top:1px dashed #cbd5e1;margin-top:2px;padding-top:2px"><span>Δ Densidad:</span><span style="font-family:IBM Plex Mono,monospace">${fmtSigned(histRec.densityAbsChange, ' hab./km²')}</span></div>` : ''}`
            : ''
        }
      </div>`;
    }

    let projectionsDetailHtml = '';
    if (ctx.isProjectionsSource && matchedRecord) {
      const v = matchedRecord.values;
      const pob = v['POB_MIT'];
      const hom = v['HOM_MIT'];
      const muj = v['MUJ_MIT'];
      const dens = v['DENS_PROY'];
      const env65 = v['IND_ENV_65'];
      const dep = v['RAZ_DEP'];
      const edadMed = v['EDAD_MED'];
      const crecPct = v['CREC_PCT_PERIODO'];
      const munMeta = cvegeo.length === 5 ? ctx.projectionsMunIndex?.municipios[cvegeo] : undefined;
      const bg = projPhase === 'proyectada' ? '#fffbeb' : '#f0f9ff';
      const bd = projPhase === 'proyectada' ? '#fcd34d' : '#bae6fd';
      const accent = projPhase === 'proyectada' ? '#92400e' : '#0e4d64';
      projectionsDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:${bg};border:1px solid ${bd};font-size:10.5px;color:#334155;line-height:1.4">
        <div style="font-weight:600;color:${accent};font-size:10px;margin-bottom:3px">${projPhase === 'proyectada' ? `Proyección prospectiva CONAPO (${ctx.projectionYear})` : `Reconstrucción demográfica CONAPO (${ctx.projectionYear})`}</div>
        ${typeof pob === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px"><span>Población total (mitad de año):</span><strong style="font-family:IBM Plex Mono,monospace">${Math.round(pob).toLocaleString('es-MX')}</strong></div>` : ''}
        ${typeof hom === 'number' && typeof muj === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px;color:#475569"><span>Hombres / Mujeres:</span><span style="font-family:IBM Plex Mono,monospace">${Math.round(hom).toLocaleString('es-MX')} / ${Math.round(muj).toLocaleString('es-MX')}</span></div>` : ''}
        ${typeof dens === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px"><span>Densidad (${ctx.projectionYear}):</span><strong style="font-family:IBM Plex Mono,monospace">${dens.toLocaleString('es-MX', { maximumFractionDigits: 1 })} hab./km²</strong></div>` : ''}
        <div style="display:flex;justify-content:space-between;gap:6px;font-family:IBM Plex Mono,monospace;font-size:9.5px;margin-top:3px;padding-top:3px;border-top:1px dashed ${bd}">
          <span>Envej.65+: <strong>${typeof env65 === 'number' ? env65.toFixed(1) : 'N/D'}</strong></span>
          <span>Dep.: <strong>${typeof dep === 'number' ? dep.toFixed(1) : 'N/D'}</strong></span>
          <span>Med.: <strong>${typeof edadMed === 'number' ? `${edadMed.toFixed(1)}a` : 'N/D'}</strong></span>
        </div>
        ${typeof crecPct === 'number' ? `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10px;margin-top:2px"><span>Crecimiento ${ctx.projectionGrowthFromYear}–${ctx.projectionGrowthToYear}:</span><strong style="font-family:IBM Plex Mono,monospace;color:${crecPct >= 0 ? '#0f4c5c' : '#991b1b'}">${crecPct > 0 ? '+' : ''}${crecPct.toFixed(2)}%</strong></div>` : ''}
        ${munMeta && munMeta[2] !== 'N' ? `<div style="margin-top:3px;font-size:9.5px;color:#475569">Nota CONAPO: ${munMeta[2] === 'U' ? `municipio nuevo (${munMeta[3]})` : `municipio modificado (${munMeta[3]})`} con serie reconstruida geoespacialmente.</div>` : ''}
      </div>`;
    } else if (ctx.isProjectionsSource && !matchedRecord && cvegeo.length === 5 && isIncompatibleHatch) {
      projectionsDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:#fffbeb;border:1px solid #fcd34d;font-size:10px;color:#92400e;line-height:1.4">
        Municipio creado después de 2022: no cuenta con serie independiente en CONAPO 2024 (marco municipal 2022, 2,475 municipios). Su población está integrada en su municipio de origen.
      </div>`;
    }

    let migracionDetailHtml = '';
    if (ctx.isMigracionSource) {
      const migUnit =
        cvegeo.length === 5
          ? ctx.migracionMun?.units[cvegeo]
          : ctx.migracionNacEnt?.units[cvegeo];
      if (migUnit) {
        const grade =
          ctx.migracionYear === 2000
            ? migUnit.gim2000
            : ctx.migracionYear === 2010
              ? migUnit.gim2010
              : migUnit.gim2020;
        const rank =
          ctx.migracionYear === 2000
            ? migUnit.lugar2000
            : ctx.migracionYear === 2010
              ? migUnit.lugar2010
              : migUnit.lugar2020;
        const fp = (x: number | null | undefined) =>
          typeof x === 'number' && Number.isFinite(x) ? `${x.toFixed(2)}%` : 'N/D';
        migracionDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;color:#334155;line-height:1.4">
          <div style="display:flex;justify-content:space-between;gap:8px"><span>Grado IIM (${ctx.migracionYear}):</span><strong style="color:#0e4d64">${escapePopupHtml(grade ?? 'N/D')}${rank ? ` (#${rank})` : ''}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:10px;margin-top:2px"><span>Viv. remesas / Emig. EUA:</span><strong style="font-family:IBM Plex Mono,monospace">${fp(migUnit.vivRem)} / ${fp(migUnit.vivEmig)}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:10px"><span>Retorno / Circulares (2020):</span><span style="font-family:IBM Plex Mono,monospace">${fp(migUnit.vivRet)} / ${fp(migUnit.vivCirc)}</span></div>
          ${migUnit.eic25PctHogRemesas !== null ? `<div style="margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;font-size:9.5px;color:#475569">EIC 2025 (IC 90%): Hogares con remesas <strong>${fp(migUnit.eic25PctHogRemesas)}</strong></div>` : ''}
        </div>`;
      }
    }

    let diversidadDetailHtml = '';
    if (ctx.isDiversidadSource) {
      const divUnit =
        cvegeo.length === 5
          ? ctx.diversidadMun?.units[cvegeo]
          : ctx.diversidadNacEnt?.units[cvegeo];
      if (divUnit) {
        const fp = (x: number | null | undefined) =>
          typeof x === 'number' && Number.isFinite(x) ? `${x.toFixed(2)}%` : 'N/D';
        const isMi = divUnit.autoIndCobertura.toLowerCase().includes('muestra insuficiente');
        diversidadDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10px;color:#334155;line-height:1.4">
          <div style="font-weight:600;color:#0e4d64;margin-bottom:2px">Criterios distintos (no equivalentes · 2020)</div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>1. Hablantes 3+ (lingüístico):</span><strong style="font-family:IBM Plex Mono,monospace">${fp(divUnit.pctHli)}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>2. Indígena en hogares (INPI):</span><strong style="font-family:IBM Plex Mono,monospace">${fp(divUnit.pctPHogInd)}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>3. Autoadscripción 3+ (IC 90%):</span><strong style="font-family:IBM Plex Mono,monospace;color:${isMi ? '#b45309' : '#0f172a'}">${isMi ? 'MI (Muestra insuf.)' : fp(divUnit.pctAutoInd)}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>4. Afromexicana (total):</span><strong style="font-family:IBM Plex Mono,monospace">${fp(divUnit.pctPobAfro)}</strong></div>
          ${divUnit.tipoMunIndLabel ? `<div style="margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;color:#475569">INPI: <strong>${escapePopupHtml(divUnit.tipoMunIndLabel)}</strong></div>` : ''}
          ${divUnit.puebloDominante ? `<div style="color:#475569">Pueblo principal (${divUnit.numPueblos} INALI): <strong>${escapePopupHtml(divUnit.puebloDominante)}</strong></div>` : ''}
        </div>`;
      }
    }

    let vitalesDetailHtml = '';
    if (ctx.isVitalesSource) {
      const munBundle = ctx.vitalesMunByYear[ctx.vitalesYear] ?? null;
      const vUnit =
        cvegeo.length === 5 && munBundle?.units[cvegeo]
          ? normalizeMunToActiveUnit(cvegeo, munBundle.units[cvegeo], ctx.vitalesYear)
          : ctx.vitalesNacEnt?.units[cvegeo]
            ? normalizeEntityToActiveUnit(ctx.vitalesNacEnt.units[cvegeo], ctx.vitalesYear)
            : null;
      if (vUnit) {
        const nac = ctx.vitalesTimeBasis === 'ocurrencia' ? vUnit.nacOcurYrRes : vUnit.nacRes;
        const def = ctx.vitalesTimeBasis === 'ocurrencia' ? vUnit.defOcurYrRes : vUnit.defRes;
        const tbn = vUnit.pob && vUnit.pob > 0 ? ((nac / vUnit.pob) * 1000).toFixed(2) : 'N/D';
        const tbm = vUnit.pob && vUnit.pob > 0 ? ((def / vUnit.pob) * 1000).toFixed(2) : 'N/D';
        const tcnNum = vUnit.pob && vUnit.pob > 0 ? ((nac - def) / vUnit.pob) * 1000 : null;
        const tcn =
          tcnNum !== null ? `${tcnNum > 0 ? '+' : ''}${tcnNum.toFixed(2)}` : 'N/D';
        const tmi =
          nac > 0 ? (((vUnit.defAgeT[0] ?? 0) / nac) * 1000).toFixed(2) : 'N/D';
        const stab = evaluateVitalRateStability(def, vUnit.pob);
        const stabBg =
          stab.tier === 'unstable'
            ? '#fef2f2'
            : stab.tier === 'moderate'
              ? '#fffbeb'
              : '#ecfdf5';
        const stabColor =
          stab.tier === 'unstable'
            ? '#991b1b'
            : stab.tier === 'moderate'
              ? '#92400e'
              : '#065f46';
        vitalesDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10px;color:#334155;line-height:1.4">
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Pob. media ${ctx.vitalesYear} (CONAPO):</span><strong style="font-family:IBM Plex Mono,monospace">${vUnit.pob ? Math.round(vUnit.pob).toLocaleString('es-MX') : 'N/D'}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Nacimientos (res. / ocur.):</span><strong style="font-family:IBM Plex Mono,monospace">${nac.toLocaleString('es-MX')} / ${vUnit.nacOcur.toLocaleString('es-MX')}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Defunciones (res. / ocur.):</span><strong style="font-family:IBM Plex Mono,monospace">${def.toLocaleString('es-MX')} / ${vUnit.defOcur.toLocaleString('es-MX')}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>TBN / TBM / TCN (‰):</span><strong style="font-family:IBM Plex Mono,monospace">${tbn} · ${tbm} · <span style="color:${tcnNum !== null && tcnNum < 0 ? '#b91c1c' : '#065f46'}">${tcn}</span></strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Mortalidad infantil (‰ NV):</span><strong style="font-family:IBM Plex Mono,monospace">${tmi}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Matrimonios / Divorcios:</span><strong style="font-family:IBM Plex Mono,monospace">${vUnit.matRes.toLocaleString('es-MX')} / ${vUnit.divRes.toLocaleString('es-MX')}</strong></div>
          <div style="margin-top:4px;padding:3px 5px;border-radius:3px;background:${stabBg};color:${stabColor};font-weight:600;font-size:9.5px">
            Estabilidad: ${escapePopupHtml(stab.label)}${stab.rsePercent !== null ? ` (RSE ${stab.rsePercent.toFixed(1)}%)` : ''}
          </div>
        </div>`;
      }
    }

    let infraDetailHtml = '';
    if (ctx.isInfraSource) {
      const iUnit =
        cvegeo.length === 5
          ? (ctx.infraMun?.units[cvegeo] ?? null)
          : (ctx.infraNacEnt?.units[cvegeo] ?? null);
      if (iUnit) {
        const f1 = (v: number | null) =>
          typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : 'N/D';
        const fCeInt = (v: number | null) =>
          typeof v === 'number' && Number.isFinite(v)
            ? v.toLocaleString('es-MX')
            : iUnit.ceStatus === 'confidential'
              ? 'Confidencial (*)'
              : 'N/D';
        infraDetailHtml = `<div style="margin-top:6px;padding:6px 7px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10px;color:#334155;line-height:1.4">
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Hospitales / Clínicas (CLUES):</span><strong style="font-family:IBM Plex Mono,monospace">${iUnit.hosp.toLocaleString('es-MX')} / ${iUnit.clin.toLocaleString('es-MX')}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Salud / 10,000 hab.:</span><strong style="font-family:IBM Plex Mono,monospace;color:#0f766e">${f1(iUnit.saludX10k)}</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Escuelas (SEP) / 1,000 hab.:</span><strong style="font-family:IBM Plex Mono,monospace;color:#1d4ed8">${iUnit.escTot.toLocaleString('es-MX')} (${f1(iUnit.escX1k)})</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>UE / Personal ocupado (CE 2024):</span><strong style="font-family:IBM Plex Mono,monospace">${fCeInt(iUnit.ceUe)} / ${fCeInt(iUnit.cePo)}</strong></div>
          <div style="margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;display:flex;justify-content:space-between;gap:6px"><span>Dist. línea recta Hosp. / Esc.:</span><strong style="font-family:IBM Plex Mono,monospace">${f1(iUnit.distHospKm)} km / ${f1(iUnit.distEscKm)} km</strong></div>
          <div style="display:flex;justify-content:space-between;gap:6px"><span>Cob. ≤5 km salud / ≤15 km hosp.:</span><strong style="font-family:IBM Plex Mono,monospace">${f1(iUnit.covSalud?.[2] ?? null)}% / ${f1(iUnit.covHosp?.[2] ?? null)}%</strong></div>
          <div style="margin-top:3px;font-size:9px;color:#64748b;line-height:1.3">Distancias geodésicas en línea recta (no equivalen a rutas ni tiempos viales).</div>
        </div>`;
      }
    }

    return `<div style="min-width:240px;max-width:315px">
      <div style="font-size:11px;color:#475569;font-family:IBM Plex Mono,monospace">${escapePopupHtml(cvegeo || 'Sin clave')} · ${escapePopupHtml(spec.shortLabel)}</div>
      <div style="font-weight:600;color:#0f172a;margin-top:2px">${escapePopupHtml(name)}</div>
      <div style="font-size:10.5px;color:#64748b;margin-top:2px">${geomTag} · ${escapePopupHtml(ctx.temporalDiagnostics.activeEditionShortLabel)}</div>
      <div style="font-size:10px;color:${ctx.isSurveySource || (ctx.isProjectionsSource && projPhase === 'proyectada') ? '#92400e' : '#0e4d64'};font-weight:600;margin-top:3px">${escapePopupHtml(sourceNatureLine)}</div>
      <div style="margin-top:7px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:12px;color:#334155">
        <span>${escapePopupHtml(ctx.activeIndicator.shortLabel)} (${escapePopupHtml(ctx.activeIndicator.code)}): </span>
        <strong style="font-variant-numeric:tabular-nums;color:${isIncompatibleHatch ? '#475569' : !matchedRecord || cellStatus === 'confidential' || cellStatus === 'insufficient_sample' ? '#b45309' : '#0e4d64'}">${escapePopupHtml(formatted)}</strong>
      </div>
      ${marginacionDetailHtml}
      ${pobrezaDetailHtml}
      ${idhDetailHtml}
      ${historicalDetailHtml}
      ${projectionsDetailHtml}
      ${migracionDetailHtml}
      ${diversidadDetailHtml}
      ${vitalesDetailHtml}
      ${infraDetailHtml}
      ${precisionHtml}
      ${temporalNoticeHtml}
    </div>`;
  };

  // 1. Rebuild vector geometry layers ONLY when underlying geometries, visibility, or progressive viewport change
  //    (NEVER rebuilt when switching statistical indicators, color ramps, classification, or opacity!)
  const layerVisibilitySignature = `${layerSettings.entidades.visible}-${layerSettings.municipios.visible}-${layerSettings.localidades_urbanas.visible}-${layerSettings.localidades_rurales.visible}`;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const layerId of GEOMETRIC_LAYER_ORDER) {
      const existing = vectorLayersRef.current[layerId];
      if (existing) {
        map.removeLayer(existing);
        delete vectorLayersRef.current[layerId];
      }

      const asset = mapLayers[layerId];
      const visual = liveStyleCtxRef.current.layerSettings[layerId];
      const query = progressiveResults[layerId];

      if (!asset || !visual.visible || query.features.length === 0) {
        continue;
      }

      const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
      const paneName = LAYER_PANES[layerId];
      const layerLevel = spec.associatedLevel ?? 'localidad';

      const collection = {
        type: 'FeatureCollection' as const,
        features: query.features.map((item) => item.feature),
      };

      const geoLayer = L.geoJSON(collection as unknown as GeoJSON.GeoJsonObject, {
        pane: paneName,
        style: (feature) => computeFeatureStyle(layerId, feature),
        pointToLayer: (feature, latlng) => {
          const ctx = liveStyleCtxRef.current;
          const props = (feature?.properties ?? {}) as Record<string, unknown>;
          const { cvegeo } = extractFeatureKey(props, layerLevel);
          const isActiveThematicLayer =
            spec.associatedLevel === ctx.filterLevel && ctx.classBreaks.length > 0;
          const val = isActiveThematicLayer && cvegeo ? ctx.valueLookup[cvegeo] : null;
          const isSelected = Boolean(ctx.selectedCvegeo && cvegeo === ctx.selectedCvegeo);
          const isRural = layerId === 'localidades_rurales';

          const fillColor = isActiveThematicLayer
            ? resolveChoroplethColor(val, ctx.classBreaks)
            : isRural
              ? '#1b7a56'
              : '#0e4d64';

          return L.circleMarker(latlng, {
            pane: paneName,
            radius: isSelected ? 6.5 : isRural ? 4 : 5,
            fillColor,
            color: isSelected ? '#072c3a' : '#ffffff',
            weight: isSelected ? 2 : 1,
            opacity: Math.min(1, ctx.layerSettings[layerId].opacity + 0.1),
            fillOpacity: ctx.layerSettings[layerId].opacity,
          });
        },
        onEachFeature: (feature, leafletLayer) => {
          const props = (feature.properties ?? {}) as Record<string, unknown>;
          const { cvegeo } = extractFeatureKey(props, layerLevel);

          leafletLayer.bindPopup(() => buildLivePopupHtml(layerId, feature));

          leafletLayer.on('click', (ev: L.LeafletMouseEvent) => {
            const ctx = liveStyleCtxRef.current;
            if (ctx.isInfraSource && ctx.infraMeasureMode) {
              leafletLayer.closePopup();
              void ctx.evaluateInfraProbePoint(ev.latlng.lat, ev.latlng.lng);
              return;
            }
            if (cvegeo) selectTerritoryByCvegeo(cvegeo);
          });
        },
      }).addTo(map);

      vectorLayersRef.current[layerId] = geoLayer;
    }

    // Dedicated SVG Diagonal Gray Hatch Overlay for municipalities without territorial correspondence
    // («Sin correspondencia territorial para el año seleccionado» — e.g. 04013 Dzitbalché in MG 2025 vs ITER 2020)
    if (incompatibleHatchLayerRef.current) {
      map.removeLayer(incompatibleHatchLayerRef.current);
      incompatibleHatchLayerRef.current = null;
    }
    const munAsset = mapLayers.municipios;
    const munVisual = liveStyleCtxRef.current.layerSettings.municipios;
    const munQuery = progressiveResults.municipios;
    const incompatibleSet = effectiveIncompatibleCvegeos;
    if (munAsset && munVisual.visible && munQuery.features.length > 0 && incompatibleSet.size > 0) {
      const incompatibleFeatures = munQuery.features
        .filter((f) => Boolean(f.cvegeo && incompatibleSet.has(f.cvegeo)))
        .map((f) => f.feature);

      if (incompatibleFeatures.length > 0) {
        if (!incompatibleSvgRendererRef.current) {
          incompatibleSvgRendererRef.current = L.svg({ pane: 'incompatibleHatchPane' });
        }
        const hatchLayer = L.geoJSON(
          {
            type: 'FeatureCollection',
            features: incompatibleFeatures,
          } as unknown as GeoJSON.GeoJsonObject,
          {
            pane: 'incompatibleHatchPane',
            interactive: false,
            style: () => ({
              renderer: incompatibleSvgRendererRef.current ?? undefined,
              fillColor: 'url(#geosocial-incompatible-hatch)',
              fillOpacity: Math.min(0.95, munVisual.opacity + 0.12),
              stroke: true,
              color: '#475569',
              weight: 1.15,
              dashArray: '3 2',
              opacity: 0.9,
              lineJoin: 'round',
            }),
          },
        ).addTo(map);
        incompatibleHatchLayerRef.current = hatchLayer;

        // Inject SVG diagonal hatch <pattern> into the incompatibleHatchPane <svg>
        const hatchPaneEl = map.getPane('incompatibleHatchPane');
        const svgEl = hatchPaneEl?.querySelector('svg');
        if (svgEl && !svgEl.querySelector('#geosocial-incompatible-hatch')) {
          const svgNS = 'http://www.w3.org/2000/svg';
          let defs = svgEl.querySelector('defs');
          if (!defs) {
            defs = document.createElementNS(svgNS, 'defs');
            svgEl.insertBefore(defs, svgEl.firstChild);
          }
          const pattern = document.createElementNS(svgNS, 'pattern');
          pattern.setAttribute('id', 'geosocial-incompatible-hatch');
          pattern.setAttribute('width', '8');
          pattern.setAttribute('height', '8');
          pattern.setAttribute('patternUnits', 'userSpaceOnUse');
          pattern.setAttribute('patternTransform', 'rotate(45)');

          const bg = document.createElementNS(svgNS, 'rect');
          bg.setAttribute('width', '8');
          bg.setAttribute('height', '8');
          bg.setAttribute('fill', '#e2e8f0');

          const line = document.createElementNS(svgNS, 'line');
          line.setAttribute('x1', '0');
          line.setAttribute('y1', '0');
          line.setAttribute('x2', '0');
          line.setAttribute('y2', '8');
          line.setAttribute('stroke', '#64748b');
          line.setAttribute('stroke-width', '2.2');

          pattern.appendChild(bg);
          pattern.appendChild(line);
          defs.appendChild(pattern);
        }
      }
    }

    // Single-pass Municipal Shared Borders Overlay (drawn STRICTLY ONCE via TopoJSON mesh)
    if (municipalBorderMeshRef.current) {
      map.removeLayer(municipalBorderMeshRef.current);
      municipalBorderMeshRef.current = null;
    }
    if (munAsset && munVisual.visible && munQuery.features.length > 0 && munAsset.borderMesh) {
      const targetMunMesh =
        filter.cveEnt && munAsset.borderMeshByEntity?.[filter.cveEnt]
          ? munAsset.borderMeshByEntity[filter.cveEnt]
          : munAsset.borderMesh;

      if (targetMunMesh) {
        municipalBorderMeshRef.current = L.geoJSON(
          { type: 'Feature', properties: {}, geometry: targetMunMesh } as unknown as GeoJSON.GeoJsonObject,
          {
            pane: 'municipiosBordersPane',
            interactive: false,
            style: () => ({
              color: '#334155',
              weight: 0.85,
              opacity: Math.min(1, liveStyleCtxRef.current.layerSettings.municipios.opacity + 0.18),
              fill: false,
              lineJoin: 'round',
              lineCap: 'round',
            }),
          },
        ).addTo(map);
      }
    }

    // Single-pass Dissolved State Borders Overlay (drawn STRICTLY ONCE via TopoJSON mesh)
    if (stateBorderMeshRef.current) {
      map.removeLayer(stateBorderMeshRef.current);
      stateBorderMeshRef.current = null;
    }
    const entAsset = mapLayers.entidades;
    const entVisual = liveStyleCtxRef.current.layerSettings.entidades;
    const entQuery = progressiveResults.entidades;
    if (entAsset && entVisual.visible && entQuery.features.length > 0) {
      // When viewing a specific state with municipal polygons loaded, prefer the dissolved state outline
      // extracted from that EXACT same municipal TopoJSON so borders coincide to the exact vertex!
      const activeDissolvedStateMesh =
        filter.cveEnt && munAsset?.dissolvedStateBorderMeshByEntity?.[filter.cveEnt]
          ? munAsset.dissolvedStateBorderMeshByEntity[filter.cveEnt]
          : entAsset.borderMesh;

      if (activeDissolvedStateMesh) {
        stateBorderMeshRef.current = L.geoJSON(
          {
            type: 'Feature',
            properties: {},
            geometry: activeDissolvedStateMesh,
          } as unknown as GeoJSON.GeoJsonObject,
          {
            pane: 'entidadesBordersPane',
            interactive: false,
            style: () => ({
              color: '#0b3f52',
              weight: 2.0,
              opacity: Math.min(1, liveStyleCtxRef.current.layerSettings.entidades.opacity + 0.15),
              fill: false,
              lineJoin: 'round',
              lineCap: 'round',
            }),
          },
        ).addTo(map);
      }
    }
  }, [
    mapLayers,
    progressiveResults,
    layerVisibilitySignature,
    filter.cveEnt,
    selectTerritoryByCvegeo,
    effectiveIncompatibleCvegeos,
  ]);

  // 2. Fast in-place restyling when ONLY indicator, color ramp, breaks, selection, or opacity change
  //    (zero GeoJSON recreation, instant <5ms transitions across all 230+ ITER indicators!)
  useEffect(() => {
    for (const layerId of GEOMETRIC_LAYER_ORDER) {
      const geoLayer = vectorLayersRef.current[layerId];
      if (!geoLayer) continue;

      const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
      const layerLevel = spec.associatedLevel ?? 'localidad';
      const isActiveThematicLayer =
        spec.associatedLevel === filter.level && classBreaks.length > 0;

      geoLayer.eachLayer((subLayer) => {
        const typedLayer = subLayer as L.Path & {
          feature?: GeoJSON.Feature;
          setRadius?: (r: number) => void;
        };
        const feat = typedLayer.feature;
        if (!feat) return;

        if (feat.geometry?.type === 'Point' || feat.geometry?.type === 'MultiPoint') {
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const { cvegeo } = extractFeatureKey(props, layerLevel);
          const val = isActiveThematicLayer && cvegeo ? valueLookup[cvegeo] : null;
          const isSelected = Boolean(selectedCvegeo && cvegeo === selectedCvegeo);
          const isRural = layerId === 'localidades_rurales';
          const fillColor = isActiveThematicLayer
            ? resolveChoroplethColor(val, classBreaks)
            : isRural
              ? '#1b7a56'
              : '#0e4d64';
          typedLayer.setStyle?.({
            fillColor,
            color: isSelected ? '#072c3a' : '#ffffff',
            weight: isSelected ? 2 : 1,
            opacity: Math.min(1, layerSettings[layerId].opacity + 0.1),
            fillOpacity: layerSettings[layerId].opacity,
          });
          typedLayer.setRadius?.(isSelected ? 6.5 : isRural ? 4 : 5);
        } else {
          typedLayer.setStyle?.(computeFeatureStyle(layerId, feat));
        }
      });
    }

    if (municipalBorderMeshRef.current) {
      municipalBorderMeshRef.current.setStyle({
        color: '#334155',
        weight: 0.85,
        opacity: Math.min(1, layerSettings.municipios.opacity + 0.18),
        fill: false,
      });
    }
    if (stateBorderMeshRef.current) {
      stateBorderMeshRef.current.setStyle({
        color: '#0b3f52',
        weight: 2.0,
        opacity: Math.min(1, layerSettings.entidades.opacity + 0.15),
        fill: false,
      });
    }
  }, [
    filter.level,
    classBreaks,
    valueLookup,
    layerSettings,
    selectedCvegeo,
    activeIndicator,
    effectiveValueMode,
    effectiveFormat,
  ]);

  // Progressive Territorial Labels Layer (Entidades, Municipios, Localidades)
  const progressiveLabels = useMemo(() => {
    if (!layerSettings.etiquetas.visible) return [];
    return queryProgressiveLabels(mapLayers, currentZoom, viewportBounds, filter);
  }, [layerSettings.etiquetas.visible, mapLayers, currentZoom, viewportBounds, filter]);

  useEffect(() => {
    const group = labelGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!layerSettings.etiquetas.visible || progressiveLabels.length === 0) {
      return;
    }

    const opacity = layerSettings.etiquetas.opacity;
    for (const lbl of progressiveLabels) {
      const sizeClass =
        lbl.tier === 'entidad'
          ? 'font-size:11px;font-weight:700;color:#072c3a;'
          : lbl.tier === 'municipio'
            ? 'font-size:10px;font-weight:600;color:#1e293b;'
            : lbl.tier === 'localidad_urbana'
              ? 'font-size:10px;font-weight:600;color:#0e4d64;'
              : 'font-size:9.5px;font-weight:500;color:#155d42;';

      const icon = L.divIcon({
        className: 'geosocial-map-label',
        html: `<div style="${sizeClass}opacity:${opacity};white-space:nowrap;transform:translate(-50%,-50%);text-shadow:0 0 3px #ffffff,0 0 5px #ffffff,1px 1px 0 #ffffff,-1px -1px 0 #ffffff;pointer-events:none;font-family:Public Sans,sans-serif;">${escapePopupHtml(lbl.text)}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      L.marker([lbl.lat, lbl.lng], {
        icon,
        pane: 'etiquetasPane',
        interactive: false,
        keyboard: false,
      }).addTo(group);
    }
  }, [progressiveLabels, layerSettings.etiquetas]);

  // Cursor hint when interactive straight-line distance / catchment measurement mode is active
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (isInfraSource && infraMeasureMode) {
      el.style.cursor = 'crosshair';
    } else {
      el.style.cursor = '';
    }
    return () => {
      el.style.cursor = '';
    };
  }, [isInfraSource, infraMeasureMode]);

  // Dynamic viewport-based spatial tile loading for Infraestructura (never loads entire country at once)
  useEffect(() => {
    if (!isInfraSource || !infraShowPointsOnMap || !infraTileIndex || !viewportBounds) return;
    void loadInfraTilesForViewport(viewportBounds, currentZoom);
  }, [
    isInfraSource,
    infraShowPointsOnMap,
    infraTileIndex,
    viewportBounds,
    currentZoom,
    loadInfraTilesForViewport,
  ]);

  // Render Infraestructura spatial point layers & dynamic grid clustering
  useEffect(() => {
    const map = mapRef.current;
    const group = infraPointsGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (!isInfraSource || !infraShowPointsOnMap || !infraTileIndex || !viewportBounds) {
      return;
    }

    // National overview (zoom < 7): render macro clusters directly from tile_index.json (0 tile downloads)
    if (currentZoom < 7) {
      for (const tile of infraTileIndex.tiles) {
        let count = 0;
        let domCat = INFRA_CATEGORIES[0].id;
        let domCount = -1;
        for (const cat of INFRA_CATEGORIES) {
          if (!infraCategoriesEnabled[cat.id]) continue;
          const v = tile.counts[cat.id] ?? 0;
          count += v;
          if (v > domCount) {
            domCount = v;
            domCat = cat.id;
          }
        }
        if (count <= 0) continue;
        const meta = INFRA_CATEGORY_BY_ID[domCat];
        const size = count >= 8000 ? 40 : count >= 2000 ? 34 : count >= 400 ? 28 : 24;
        const labelTxt =
          count >= 1000 ? `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k` : String(count);

        const icon = L.divIcon({
          className: 'geosocial-infra-cluster',
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${meta.color};color:#ffffff;border:2px solid #ffffff;box-shadow:0 1px 4px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-family:IBM Plex Mono,monospace;font-size:${size >= 34 ? 10 : 9}px;font-weight:700;font-variant-numeric:tabular-nums;cursor:pointer;">${escapePopupHtml(labelTxt)}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const breakdownRows = INFRA_CATEGORIES.filter((c) => infraCategoriesEnabled[c.id])
          .map(
            (c) =>
              `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10.5px"><span style="display:inline-flex;align-items:center;gap:5px"><span style="width:8px;height:8px;border-radius:9999px;background:${c.color};display:inline-block"></span>${escapePopupHtml(c.shortLabel)}</span><strong style="font-family:IBM Plex Mono,monospace">${(tile.counts[c.id] ?? 0).toLocaleString('es-MX')}</strong></div>`,
          )
          .join('');

        const marker = L.marker([tile.center[0], tile.center[1]], {
          icon,
          pane: 'infraPointsPane',
        });
        marker.bindTooltip(
          `<div style="min-width:170px">
            <div style="font-weight:600;color:#0f172a;font-size:11px;margin-bottom:4px">Tesela espacial (${tile.id})</div>
            ${breakdownRows}
            <div style="margin-top:4px;font-size:9.5px;color:#475569">Clic para acercar y cargar establecimientos dinámicamente</div>
          </div>`,
          { direction: 'top', offset: [0, -size / 2] },
        );
        marker.on('click', (ev: L.LeafletMouseEvent) => {
          if (liveStyleCtxRef.current.infraMeasureMode) {
            void liveStyleCtxRef.current.evaluateInfraProbePoint(ev.latlng.lat, ev.latlng.lng);
            return;
          }
          map.flyTo([tile.center[0], tile.center[1]], 8, { duration: 0.45 });
        });
        marker.addTo(group);
      }
      return;
    }

    // Zoom >= 7: cluster only points from currently visible loaded tiles
    const visibleTiles: InfraTileBundle[] = [];
    for (const tid of infraActiveTileIds) {
      const b = infraLoadedTiles[tid];
      if (b) visibleTiles.push(b);
    }
    if (visibleTiles.length === 0) return;

    const { items } = clusterInfraPoints(
      visibleTiles,
      infraCategoriesEnabled,
      currentZoom,
      viewportBounds,
    );

    for (const item of items) {
      const meta = INFRA_CATEGORY_BY_ID[item.dominantCategory];
      if (item.isCluster) {
        const size = item.count >= 500 ? 36 : item.count >= 100 ? 30 : item.count >= 20 ? 26 : 22;
        const labelTxt =
          item.count >= 1000
            ? `${(item.count / 1000).toFixed(1)}k`
            : String(item.count);
        const icon = L.divIcon({
          className: 'geosocial-infra-cluster',
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${meta.color};color:#ffffff;border:2px solid #ffffff;box-shadow:0 1px 4px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-family:IBM Plex Mono,monospace;font-size:${size >= 30 ? 10 : 9}px;font-weight:700;font-variant-numeric:tabular-nums;cursor:pointer;">${escapePopupHtml(labelTxt)}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const breakdownHtml = INFRA_CATEGORIES.filter((c) => (item.categoryCounts[c.id] ?? 0) > 0)
          .map(
            (c) =>
              `<div style="display:flex;justify-content:space-between;gap:8px;font-size:10.5px"><span style="display:inline-flex;align-items:center;gap:5px"><span style="width:7px;height:7px;border-radius:9999px;background:${c.color};display:inline-block"></span>${escapePopupHtml(c.shortLabel)}</span><strong style="font-family:IBM Plex Mono,monospace">${(item.categoryCounts[c.id] ?? 0).toLocaleString('es-MX')}</strong></div>`,
          )
          .join('');

        const marker = L.marker([item.lat, item.lon], {
          icon,
          pane: 'infraPointsPane',
        });
        marker.bindTooltip(
          `<div style="min-width:165px">
            <div style="font-weight:600;color:#0f172a;font-size:11px;margin-bottom:3px">Agrupamiento: ${item.count.toLocaleString('es-MX')} unidades</div>
            ${breakdownHtml}
            <div style="margin-top:3px;font-size:9.5px;color:#475569">Clic para desagregar (acercar)</div>
          </div>`,
          { direction: 'top', offset: [0, -size / 2] },
        );
        marker.on('click', (ev: L.LeafletMouseEvent) => {
          if (liveStyleCtxRef.current.infraMeasureMode) {
            void liveStyleCtxRef.current.evaluateInfraProbePoint(ev.latlng.lat, ev.latlng.lng);
            return;
          }
          map.flyTo([item.lat, item.lon], Math.min(16, currentZoom + 2), { duration: 0.35 });
        });
        marker.addTo(group);
      } else if (item.point) {
        const pt = item.point;
        const radius = pt.category === 'hospitales' ? 6.5 : 5;
        const cm = L.circleMarker([pt.lat, pt.lon], {
          pane: 'infraPointsPane',
          radius,
          fillColor: meta.color,
          color: '#ffffff',
          weight: 1.5,
          fillOpacity: 0.92,
        });
        cm.bindPopup(
          `<div style="min-width:225px;max-width:300px">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
              <span style="width:9px;height:9px;border-radius:9999px;background:${meta.color};display:inline-block;flex-shrink:0"></span>
              <span style="font-size:10px;font-weight:700;color:${meta.color};text-transform:uppercase">${escapePopupHtml(meta.label)}</span>
              <span style="margin-left:auto;font-family:IBM Plex Mono,monospace;font-size:9.5px;color:#64748b">${escapePopupHtml(meta.sourceLabel)}</span>
            </div>
            <div style="font-weight:600;color:#0f172a;font-size:12px;line-height:1.3">${escapePopupHtml(pt.name || 'Sin denominación')}</div>
            <div style="margin-top:5px;padding-top:5px;border-top:1px solid #e2e8f0;font-size:10.5px;color:#334155;line-height:1.45">
              <div><strong>Clave oficial:</strong> <span style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(pt.id)}</span></div>
              ${pt.subLabel ? `<div><strong>Clasificación:</strong> ${escapePopupHtml(pt.subLabel)}</div>` : ''}
              ${pt.orgOrSize ? `<div><strong>Institución / Estrato:</strong> ${escapePopupHtml(pt.orgOrSize)}</div>` : ''}
              <div><strong>CVEGEO municipal:</strong> <span style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(pt.cveMun)}</span></div>
              <div style="font-family:IBM Plex Mono,monospace;font-size:9.5px;color:#64748b;margin-top:2px">WGS84: ${pt.lat.toFixed(4)}° N, ${Math.abs(pt.lon).toFixed(4)}° O</div>
            </div>
          </div>`,
        );
        cm.on('click', (ev: L.LeafletMouseEvent) => {
          if (liveStyleCtxRef.current.infraMeasureMode) {
            cm.closePopup();
            void liveStyleCtxRef.current.evaluateInfraProbePoint(ev.latlng.lat, ev.latlng.lng);
          }
        });
        cm.addTo(group);
      }
    }
  }, [
    isInfraSource,
    infraShowPointsOnMap,
    infraTileIndex,
    infraActiveTileIds,
    infraLoadedTiles,
    infraCategoriesEnabled,
    currentZoom,
    viewportBounds,
  ]);

  // Render interactive catchment buffer circle & geodesic straight-line distances to nearest facilities
  useEffect(() => {
    const group = infraMeasureGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!isInfraSource || !infraProbePoint) return;

    const { lat, lng } = infraProbePoint;

    // 1. Geodesic catchment area circle (approximate straight-line radius)
    L.circle([lat, lng], {
      pane: 'infraMeasurePane',
      radius: infraBufferRadiusKm * 1000,
      color: '#0e4d64',
      weight: 2,
      dashArray: '6 4',
      fillColor: '#0e7490',
      fillOpacity: 0.11,
      interactive: false,
    }).addTo(group);

    // 2. Straight-line geodesic polylines to nearest Hospital, Clinic, and School
    const priorityCats = new Set(['hospitales', 'clinicas', 'escuelas']);
    for (const nearest of infraProbeNearest) {
      if (!priorityCats.has(nearest.category)) continue;
      const meta = INFRA_CATEGORY_BY_ID[nearest.category];
      const line = L.polyline(
        [
          [lat, lng],
          [nearest.point.lat, nearest.point.lon],
        ],
        {
          pane: 'infraMeasurePane',
          color: meta.color,
          weight: 2.2,
          dashArray: '4 4',
          opacity: 0.9,
          interactive: false,
        },
      );
      line.bindTooltip(
        `${meta.shortLabel}: ${nearest.distanceKm.toFixed(2)} km (línea recta)`,
        {
          permanent: true,
          direction: 'center',
          className: 'geosocial-dist-label',
        },
      );
      line.addTo(group);
    }

    // 3. Probe origin point marker
    const originMarker = L.circleMarker([lat, lng], {
      pane: 'infraPointsPane',
      radius: 7,
      fillColor: '#d97706',
      color: '#ffffff',
      weight: 2.5,
      fillOpacity: 1,
    });
    originMarker.bindPopup(
      `<div style="min-width:230px">
        <div style="font-weight:700;color:#0f172a;font-size:11.5px">Punto de evaluación espacial</div>
        <div style="font-family:IBM Plex Mono,monospace;font-size:10px;color:#475569;margin-top:2px">${lat.toFixed(4)}° N, ${Math.abs(lng).toFixed(4)}° O · Radio ${infraBufferRadiusKm} km</div>
        ${
          infraProbeBuffer
            ? `<div style="margin-top:5px;padding:5px 6px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;line-height:1.4">
                <div><strong>Población aprox. (ITER 2020):</strong> <span style="font-family:IBM Plex Mono,monospace">${infraProbeBuffer.estimatedPopulation.toLocaleString('es-MX')}</span> hab. (${infraProbeBuffer.localitiesInside} loc.)</div>
                <div><strong>Establecimientos en buffer:</strong> <span style="font-family:IBM Plex Mono,monospace">${infraProbeBuffer.totalFacilitiesInside.toLocaleString('es-MX')}</span></div>
              </div>`
            : ''
        }
        <div style="margin-top:5px;font-size:9.5px;color:#92400e;line-height:1.35">${escapePopupHtml(INFRA_STRAIGHT_LINE_DISCLAIMER)}</div>
      </div>`,
    );
    originMarker.addTo(group);
  }, [isInfraSource, infraProbePoint, infraBufferRadiusKm, infraProbeNearest, infraProbeBuffer]);

  // ---------------------------------------------------------------------------
  // Distribución espacial de la población (WorldPop & GHS-POP COG Raster Layer)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (
      !isDistribucionSource ||
      !distribucionShowRasterOnMap ||
      !activeDistribucionLayer ||
      !viewportBounds
    ) {
      if (distribucionRasterLayerRef.current) {
        map.removeLayer(distribucionRasterLayerRef.current);
        distribucionRasterLayerRef.current = null;
      }
      setDistribucionOverlayMeta(null);
      setDistribucionRasterRendering(false);
      return;
    }

    let cancelled = false;
    setDistribucionRasterRendering(true);

    const timer = window.setTimeout(() => {
      void renderCogViewportOverlay({
        layer: activeDistribucionLayer,
        viewportBbox: [
          viewportBounds.west,
          viewportBounds.south,
          viewportBounds.east,
          viewportBounds.north,
        ],
        zoom: currentZoom,
        rampId: distribucionRasterRamp,
      })
        .then((rendered) => {
          if (cancelled || !mapRef.current) return;
          if (!rendered) {
            if (distribucionRasterLayerRef.current) {
              mapRef.current.removeLayer(distribucionRasterLayerRef.current);
              distribucionRasterLayerRef.current = null;
            }
            setDistribucionOverlayMeta(null);
            return;
          }

          if (distribucionRasterLayerRef.current) {
            mapRef.current.removeLayer(distribucionRasterLayerRef.current);
          }

          const overlay = L.imageOverlay(rendered.dataUrl, rendered.bounds, {
            pane: 'distribucionRasterPane',
            opacity: distribucionRasterOpacity,
            interactive: false,
            className: 'distribucion-cog-overlay',
          });
          overlay.addTo(mapRef.current);
          distribucionRasterLayerRef.current = overlay;
          setDistribucionOverlayMeta(rendered);
        })
        .catch(() => {
          if (!cancelled) {
            setDistribucionOverlayMeta(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setDistribucionRasterRendering(false);
          }
        });
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isDistribucionSource,
    distribucionShowRasterOnMap,
    activeDistribucionLayer,
    viewportBounds,
    currentZoom,
    distribucionRasterRamp,
  ]);

  // Adjust COG overlay opacity smoothly without re-reading TIFF tiles
  useEffect(() => {
    if (distribucionRasterLayerRef.current) {
      distribucionRasterLayerRef.current.setOpacity(distribucionRasterOpacity);
    }
  }, [distribucionRasterOpacity]);

  // Render selectable ANP / Cuencas / Subcuencas polygons on the map when one of those AOI modes is active
  useEffect(() => {
    const group = distribucionAoiCatalogGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!isDistribucionSource) return;
    const kind =
      distribucionAoiMode === 'anp'
        ? 'anp'
        : distribucionAoiMode === 'cuenca'
          ? 'cuencas'
          : distribucionAoiMode === 'subcuenca'
            ? 'subcuencas'
            : null;
    if (!kind) return;

    const catalog = distribucionAoiCatalogs[kind];
    if (!catalog || catalog.features.length === 0) return;

    const strokeColor =
      kind === 'anp' ? '#15803d' : kind === 'cuencas' ? '#0284c7' : '#0d9488';

    const fc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: catalog.features.map((f) => ({
        type: 'Feature',
        properties: {
          id: f.id,
          name: f.name,
          subtitle: f.subtitle ?? '',
        },
        geometry: f.geometry,
      })),
    };

    const byId = new Map(catalog.features.map((f) => [f.id, f]));

    const geoLayer = L.geoJSON(fc, {
      pane: 'distribucionAoiPane',
      style: (feat) => {
        const isSelected = distribucionActiveAoi?.id === feat?.properties?.id;
        return {
          color: isSelected ? '#f59e0b' : strokeColor,
          weight: isSelected ? 2.6 : 1.1,
          opacity: isSelected ? 1 : 0.78,
          fillColor: strokeColor,
          fillOpacity: isSelected ? 0.14 : 0.04,
        };
      },
      onEachFeature: (feat, lyr) => {
        const fid = String(feat.properties?.id ?? '');
        const fname = String(feat.properties?.name ?? fid);
        const fsub = String(feat.properties?.subtitle ?? '');
        lyr.bindTooltip(
          `<div style="font-size:11px;font-weight:600;color:#0f172a">${escapePopupHtml(fname)}</div>${
            fsub
              ? `<div style="font-size:10px;color:#475569">${escapePopupHtml(fsub)}</div>`
              : ''
          }<div style="font-size:9.5px;color:#0e4d64;margin-top:2px">Clic para calcular estadísticas zonales</div>`,
          { sticky: true, direction: 'top' },
        );
        lyr.on('click', (ev: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(ev);
          const target = byId.get(fid);
          if (target) {
            setDistribucionActiveAoi(target);
          }
        });
      },
    });
    geoLayer.addTo(group);
  }, [
    isDistribucionSource,
    distribucionAoiMode,
    distribucionAoiCatalogs,
    distribucionActiveAoi?.id,
    setDistribucionActiveAoi,
  ]);

  // Highlight active AOI boundary & fit map when user chooses ANP/Cuenca/Subcuenca/Uploaded/Drawn AOI
  useEffect(() => {
    const group = distribucionActiveAoiGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    if (!isDistribucionSource || !distribucionActiveAoi) {
      lastFittedDistribucionAoiIdRef.current = null;
      return;
    }

    const aoiLayer = L.geoJSON(
      {
        type: 'Feature',
        properties: { name: distribucionActiveAoi.name },
        geometry: distribucionActiveAoi.geometry,
      } as GeoJSON.Feature,
      {
        pane: 'distribucionAoiPane',
        interactive: false,
        style: {
          color: '#f59e0b',
          weight: 2.8,
          opacity: 0.98,
          fillColor: '#f59e0b',
          fillOpacity: 0.08,
          dashArray:
            distribucionAoiMode === 'poligono_dibujado' ||
            distribucionAoiMode === 'archivo_externo'
              ? '6 4'
              : undefined,
        },
      },
    );
    aoiLayer.addTo(group);

    if (
      lastFittedDistribucionAoiIdRef.current !== distribucionActiveAoi.id &&
      (distribucionAoiMode === 'anp' ||
        distribucionAoiMode === 'cuenca' ||
        distribucionAoiMode === 'subcuenca' ||
        distribucionAoiMode === 'archivo_externo' ||
        distribucionAoiMode === 'poligono_dibujado')
    ) {
      lastFittedDistribucionAoiIdRef.current = distribucionActiveAoi.id;
      const [minLon, minLat, maxLon, maxLat] = distribucionActiveAoi.bbox;
      if (
        Number.isFinite(minLon) &&
        Number.isFinite(minLat) &&
        Number.isFinite(maxLon) &&
        Number.isFinite(maxLat)
      ) {
        map.fitBounds(
          [
            [minLat, minLon],
            [maxLat, maxLon],
          ],
          { padding: [44, 44], maxZoom: 12 },
        );
      }
    }
  }, [isDistribucionSource, distribucionActiveAoi, distribucionAoiMode]);

  // Render interactive drawn polygon vertices & preview outline
  useEffect(() => {
    const group = distribucionDrawGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!isDistribucionSource || distribucionDrawVertices.length === 0) return;

    if (distribucionDrawVertices.length >= 3) {
      L.polygon(distribucionDrawVertices, {
        pane: 'distribucionAoiPane',
        color: '#0e4d64',
        weight: 2.2,
        dashArray: '5 4',
        fillColor: '#0ea5e9',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(group);
    } else if (distribucionDrawVertices.length === 2) {
      L.polyline(distribucionDrawVertices, {
        pane: 'distribucionAoiPane',
        color: '#0e4d64',
        weight: 2.2,
        dashArray: '5 4',
        interactive: false,
      }).addTo(group);
    }

    distribucionDrawVertices.forEach(([lat, lng], idx) => {
      L.circleMarker([lat, lng], {
        pane: 'distribucionAoiPane',
        radius: idx === 0 ? 5.5 : 4,
        color: '#ffffff',
        weight: 1.5,
        fillColor: idx === 0 ? '#d97706' : '#0e4d64',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group);
    });
  }, [isDistribucionSource, distribucionDrawVertices]);

  // Render pixel click inspector marker & popup
  useEffect(() => {
    const group = distribucionPixelGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!isDistribucionSource || !distribucionPixelSample) return;

    const s = distribucionPixelSample;
    const marker = L.circleMarker([s.lat, s.lon], {
      pane: 'distribucionAoiPane',
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: '#0e4d64',
      fillOpacity: 0.95,
    });

    const rawText =
      s.rawValue === null
        ? 'Sin datos (NoData / mar)'
        : `${s.rawValue.toLocaleString('es-MX', { maximumFractionDigits: 2 })} ${s.unitLabel}`;
    const popText =
      s.estimatedPixelPopulation === null
        ? 'N/D'
        : `${s.estimatedPixelPopulation.toLocaleString('es-MX', { maximumFractionDigits: 1 })} hab.`;
    const densText =
      s.estimatedDensityPerKm2 === null
        ? 'N/D'
        : `${s.estimatedDensityPerKm2.toLocaleString('es-MX', { maximumFractionDigits: 1 })} hab./km²`;

    marker.bindPopup(
      `<div style="min-width:210px;font-family:Inter,system-ui,sans-serif">
        <div style="font-size:11px;font-weight:700;color:#0e4d64">Inspector de píxel raster (${escapePopupHtml(s.resolutionLabel)})</div>
        <div style="font-size:10px;color:#475569;margin-top:2px">${escapePopupHtml(s.layerLabel)} · ${s.year}</div>
        <div style="font-family:IBM Plex Mono,monospace;font-size:10px;color:#64748b;margin-top:2px">${s.lat.toFixed(4)}° N, ${Math.abs(s.lon).toFixed(4)}° O</div>
        <div style="margin-top:6px;padding:6px;border-radius:4px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10.5px;line-height:1.45">
          <div><strong>Valor crudo:</strong> <span style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(rawText)}</span></div>
          <div><strong>Población en píxel:</strong> <span style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(popText)}</span></div>
          <div><strong>Densidad local:</strong> <span style="font-family:IBM Plex Mono,monospace">${escapePopupHtml(densText)}</span></div>
          <div><strong>Área geodésica píxel:</strong> <span style="font-family:IBM Plex Mono,monospace">${s.pixelAreaKm2.toFixed(4)} km²</span></div>
        </div>
        <div style="margin-top:5px;font-size:9.5px;color:#92400e;line-height:1.3">Estimación poblacional modelada (no equivale a conteo censal directo del INEGI).</div>
      </div>`,
    );
    marker.addTo(group);
    marker.openPopup();
  }, [isDistribucionSource, distribucionPixelSample]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleResetExtent = () => {
    mapRef.current?.fitBounds(MEXICO_BOUNDS, { padding: [24, 24], maxZoom: 5 });
  };

  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const anyGeometricLayerLoaded = Object.keys(mapLayers).length > 0;
  const activeLevelHasGeometry =
    filter.level === 'entidad'
      ? Boolean(mapLayers.entidades)
      : filter.level === 'municipio'
        ? Boolean(mapLayers.municipios)
        : Boolean(mapLayers.localidades_urbanas || mapLayers.localidades_rurales);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-slate-100">
      {/* Map Controls Toolbar: Scope + Basemap Selector + Layers Drawer Toggle + Extent */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {leftPanelCollapsed && (
            <button
              type="button"
              onClick={() => setLeftPanelCollapsed(false)}
              title="Mostrar panel izquierdo"
              className="hidden lg:inline-flex min-h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-petrol-900 hover:bg-petrol-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
              <span>Controles</span>
            </button>
          )}

          <div className="min-w-0 truncate text-xs text-slate-600">
            <span className="font-semibold text-petrol-900">{levelSpec.label}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">/</span>
            <span className="text-slate-800">{scopeLabel}</span>
            <span className="mx-1.5 text-slate-300 hidden md:inline" aria-hidden="true">/</span>
            <span className="hidden md:inline font-mono text-[11px] text-sci-green-800">
              {activeIndicator.code}
              {effectiveValueMode === 'percentage' ? ' (%)' : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Card-based Basemap gallery toggle directly on the map toolbar */}
          <button
            type="button"
            onClick={() => {
              setBasemapDrawerOpen((prev) => !prev);
              setLayersDrawerOpen(false);
            }}
            aria-expanded={basemapDrawerOpen}
            title="Seleccionar mapa base"
            className={`inline-flex min-h-8 items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              basemapDrawerOpen
                ? 'border-petrol-800/35 bg-petrol-50 text-petrol-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5 text-petrol-800 shrink-0" aria-hidden="true" />
            <span className="max-w-[132px] truncate">{activeBasemap.shortLabel}</span>
          </button>

          {/* Floating Layers & Opacity toggle */}
          <button
            type="button"
            onClick={() => {
              setLayersDrawerOpen((prev) => !prev);
              setBasemapDrawerOpen(false);
            }}
            aria-expanded={layersDrawerOpen}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layersDrawerOpen
                ? 'border-petrol-800/35 bg-petrol-50 text-petrol-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-petrol-800" aria-hidden="true" />
            <span>Capas</span>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              ({Object.keys(mapLayers).length}/4)
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetExtent}
            title="Restablecer vista nacional de México"
            className="inline-flex min-h-8 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-petrol-800" aria-hidden="true" />
            <span className="hidden xl:inline">México</span>
          </button>

          {rightPanelCollapsed && (
            <button
              type="button"
              onClick={() => setRightPanelCollapsed(false)}
              title="Mostrar panel derecho"
              className="hidden lg:inline-flex min-h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-sci-green-800 hover:bg-sci-green-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Análisis</span>
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Leaflet Viewport — isolated at low z-index and locked while modals are open */}
      <div
        aria-hidden={isAnyModalOpen || undefined}
        className={`relative z-0 isolate min-h-0 flex-1 overflow-hidden bg-[#edf1f4] ${
          isAnyModalOpen ? 'pointer-events-none select-none' : ''
        }`}
      >
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label="Mapa interactivo de México basado en el Marco Geoestadístico 2020 del INEGI"
        />

        {/* Top-left: Coordinates, Zoom & Selected Linkage Status */}
        <div className="pointer-events-none absolute top-3 left-3 z-[400] flex flex-col items-start gap-1.5 max-w-[calc(100%-90px)]">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 shadow-xs tabular-nums">
            <span className="font-semibold text-petrol-900">WGS84</span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span>
              {cursorCoords
                ? `${cursorCoords.lat.toFixed(4)}° N, ${cursorCoords.lng.toFixed(4)}° O`
                : `${MEXICO_CENTER[0].toFixed(4)}° N, ${MEXICO_CENTER[1].toFixed(4)}° O`}
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span>Z{currentZoom}</span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">|</span>
            <span className="hidden sm:inline text-sci-green-800" title="Nivel de detalle topológico TopoJSON activo">
              {activeGeoScale === 'nacional'
                ? 'Escala nacional'
                : activeGeoScale === 'estatal'
                  ? 'Escala estatal'
                  : 'Escala municipal'}
            </span>
          </div>

          {progressiveLoadingLabel && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-petrol-800/30 bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-petrol-900 shadow-xs">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-petrol-800" aria-hidden="true" />
              <span className="leading-snug">{progressiveLoadingLabel}</span>
            </div>
          )}

          {basemapLoadError && (
            <div className="pointer-events-auto max-w-md rounded-md border border-amber-300 bg-amber-50/95 p-2.5 text-[11px] text-amber-950 shadow-sm space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span className="leading-snug">{basemapLoadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBasemapLoadError(null)}
                  aria-label="Cerrar aviso de mapa base"
                  className="text-amber-700 hover:text-amber-950 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'osm', label: 'OpenStreetMap' },
                  { id: 'hypsometric', label: 'Mapa hipsométrico' },
                  { id: 'none', label: 'Sin mapa base' },
                ]
                  .filter((alt) => alt.id !== basemapId)
                  .map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => setBasemapId(alt.id)}
                      className="rounded border border-amber-400/80 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      Cambiar a {alt.label}
                    </button>
                  ))}
              </div>
            </div>
          )}

          {selectedTerritoryMeta?.linkageWarning && !progressiveLoadingLabel && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-[11px] text-amber-950 shadow-xs">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span className="leading-snug">{selectedTerritoryMeta.linkageWarning}</span>
            </div>
          )}
        </div>

        {/* Top-right: Custom crisp Zoom controls */}
        <div
          className="absolute top-3 right-3 z-[400] flex flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xs"
          role="group"
          aria-label="Controles de acercamiento del mapa"
        >
          <button
            type="button"
            onClick={handleZoomIn}
            title="Acercar"
            aria-label="Acercar mapa"
            className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-petrol-50 hover:text-petrol-900 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Alejar"
            aria-label="Alejar mapa"
            className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-petrol-50 hover:text-petrol-900 cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleResetExtent}
            title="Vista completa de México"
            aria-label="Restablecer extensión nacional"
            className="flex h-8 w-8 items-center justify-center text-petrol-800 hover:bg-petrol-50 cursor-pointer"
          >
            <Compass className="h-4 w-4" />
          </button>
        </div>

        {/* Floating Card-Based Basemap Selector Drawer */}
        {basemapDrawerOpen && (
          <div className="panel-scroll absolute top-3 right-14 z-[450] max-h-[calc(100%-56px)] w-80 max-w-[calc(100%-70px)] overflow-y-auto rounded-md border border-slate-200 bg-white/98 p-3.5 shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 mb-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900">Mapas base abiertos</h3>
                <p className="text-[10px] text-slate-500">
                  Fuentes HTTPS sin API Key ni cuentas · Conserva extensión y capas
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBasemapDrawerOpen(false)}
                aria-label="Cerrar selector de mapas base"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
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
            />
          </div>
        )}

        {/* Floating Layer Visibility, Transparency & Progressive Loading Control Panel */}
        {layersDrawerOpen && (
          <div className="panel-scroll absolute top-3 right-14 z-[450] max-h-[calc(100%-56px)] w-72 max-w-[calc(100%-70px)] overflow-y-auto rounded-md border border-slate-200 bg-white/98 p-3.5 shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Capas del Marco Geoestadístico
                </h3>
                <p className="text-[10px] text-slate-500">
                  Visibilidad, transparencia y carga progresiva
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLayersDrawerOpen(false)}
                aria-label="Cerrar panel de capas"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="mt-2.5 flex items-center gap-2 border-b border-slate-100 pb-2.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={progressiveLoadingEnabled}
                onChange={(e) => setProgressiveLoadingEnabled(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-petrol-800"
              />
              <span>Carga progresiva por zoom y región</span>
            </label>

            <div className="mt-2.5 space-y-2.5">
              {CARTOGRAPHIC_LAYER_ORDER.map((layerId) => {
                const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
                const visual = layerSettings[layerId];
                const isLabelLayer = layerId === 'etiquetas';
                const asset = !isLabelLayer ? mapLayers[layerId] : undefined;
                const prog = !isLabelLayer ? progressiveResults[layerId] : undefined;

                let statusText = '';
                if (isLabelLayer) {
                  statusText = visual.visible
                    ? `${progressiveLabels.length} etiquetas visibles (Z${currentZoom})`
                    : 'Ocultas';
                } else if (!asset) {
                  statusText =
                    layerId === 'municipios'
                      ? 'Carga automática al seleccionar entidad'
                      : layerId === 'entidades'
                        ? 'Cargando automáticamente...'
                        : 'Carga automática al seleccionar municipio';
                } else if (prog?.deferredByZoom) {
                  statusText = `Carga progresiva: acercar a Z≥${prog.requiredZoom}`;
                } else {
                  statusText = `${prog?.features.length.toLocaleString('es-MX')} de ${prog?.totalInRegion.toLocaleString('es-MX')} en vista`;
                }

                return (
                  <div
                    key={layerId}
                    className="rounded border border-slate-200 bg-slate-50/60 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleLayerVisibility(layerId)}
                        className="flex min-w-0 items-center gap-1.5 text-left text-xs font-semibold text-slate-900 cursor-pointer"
                      >
                        {visual.visible ? (
                          <Eye className="h-3.5 w-3.5 shrink-0 text-petrol-800" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate">{spec.shortLabel}</span>
                      </button>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                        {Math.round(visual.opacity * 100)}%
                      </span>
                    </div>

                    <div className="mt-1 text-[10px] text-slate-500 truncate">{statusText}</div>

                    <input
                      type="range"
                      aria-label={`Transparencia de ${spec.label}`}
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round(visual.opacity * 100)}
                      onChange={(e) => setLayerOpacityFor(layerId, Number(e.target.value) / 100)}
                      className="mt-1.5 w-full accent-petrol-800 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>

            {/* State-Municipal Geometric Coincidence Quick Status */}
            <div className="mt-3 border-t border-slate-200 pt-2.5">
              {geometryVerification ? (
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    {geometryVerification.overallCoincidenceRate >= 95 &&
                    geometryVerification.orphanMunicipalities.length === 0 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sci-green-700" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                    <span>Coincidencia estatal-municipal</span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-600 tabular-nums">
                    {geometryVerification.statesWithFullCoincidence}/
                    {geometryVerification.totalStates} entidades exactas (
                    {geometryVerification.overallCoincidenceRate.toFixed(1)}%)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLayersDrawerOpen(false);
                      setActiveModal('datos');
                    }}
                    className="mt-1.5 text-[11px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                  >
                    Ver reporte geométrico completo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLayersDrawerOpen(false);
                    setActiveModal('datos');
                  }}
                  className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <SlidersHorizontal className="h-3 w-3 text-petrol-800" />
                  Fuentes oficiales y opciones avanzadas
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-left: Thematic Legend & Official Cartography Edition Notice */}
        <div className="pointer-events-auto absolute bottom-4 left-3 z-[400] max-w-[290px] rounded-md border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur-xs">
          {isInitialBootLoading ? (
            <div className="flex items-center gap-2 text-xs text-petrol-900">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-petrol-800" aria-hidden="true" />
              <div>
                <div className="font-semibold">Cargando cartografía oficial</div>
                <div className="text-[11px] text-slate-500">
                  Entidades federativas y Censo 2020 (INEGI)
                </div>
              </div>
            </div>
          ) : classBreaks.length > 0 && activeLevelHasGeometry ? (
            <div>
              <div className="text-xs font-semibold text-slate-900 truncate">
                {activeIndicator.shortLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                {activeIndicator.code} · {effectiveUnit}
              </div>
              <div
                className={`mt-1 text-[10px] font-semibold ${
                  isSurveySource ||
                  (isProjectionsSource && getProjectionPhase(projectionYear) === 'proyectada')
                    ? 'text-amber-800'
                    : 'text-petrol-800'
                }`}
              >
                {isSurveySource
                  ? `Estimación por encuesta · EIC 2025 (IC ${activeDataSource.confidenceLevelPercent ?? 90}%)`
                  : isMarginacionSource
                    ? `${activeSourceId === 'conapo' ? 'CONAPO · Índice de Marginación' : 'CONEVAL · Índice de Rezago Social'} (${activeMarginacionYear})`
                    : isPobrezaSource
                      ? `${activePobrezaYear >= 2022 ? 'INEGI · Pobreza Multidimensional' : 'CONEVAL · Pobreza Municipal/Estatal'} (${activePobrezaYear})`
                      : isIdhSource
                        ? `PNUD México · Desarrollo Humano Municipal (${activeIdhYear})`
                        : isHistoricalSource
                          ? `INEGI Serie Histórica · ${historicalYearFrom}–${historicalYearTo}`
                          : isProjectionsSource
                            ? getProjectionPhase(projectionYear) === 'proyectada'
                              ? `CONAPO · Proyección futura (${projectionYear}) — No es dato censal`
                              : `CONAPO · Población reconstruida (${projectionYear})`
                            : isMigracionSource
                              ? `CONAPO IIM (${migracionYear}) · INEGI Migración`
                              : isDiversidadSource
                                ? 'INPI 2020 · INEGI Diversidad Cultural'
                                : isVitalesSource
                                  ? `INEGI Estadísticas Vitales (${vitalesYear}) · CONAPO`
                                  : isInfraSource
                                    ? 'DENUE · CLUES · SEP · CE 2024'
                                    : `${activeDataSource.acronym}`}
              </div>
              {isInfraSource && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  Distancias en línea recta (Haversine WGS84) — no equivalen a tiempos ni rutas viales.
                </div>
              )}
              {isProjectionsSource && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  {isProjectionGrowthIndicator(activeIndicator.code)
                    ? `Rampa divergente (decrecimiento ↔ crecimiento) · Periodo ${projectionGrowthFromYear}–${projectionGrowthToYear}`
                    : getProjectionPhase(projectionYear) === 'proyectada'
                      ? 'Escenario prospectivo (Proyecciones 2020–2070 · Mitad de año)'
                      : 'Conciliación Demográfica 1950–2019 · Población a mitad de año'}
                </div>
              )}
              {isMigracionSource && isMigrationDivergentIndicator(activeIndicator.code) && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  Rampa divergente centrada en 0 (expulsión neta ↔ atracción neta · 2015–2020)
                </div>
              )}
              {isMigracionSource && isMigrationDp2InvertedIndicator(activeIndicator.code) && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  Escala DP2: menor valor numérico = mayor intensidad migratoria
                </div>
              )}
              {isDiversidadSource && activeIndicator.code.includes('AUTO_IND') && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-amber-800">
                  Muestra Censal 2020 (IC 90% · 3+ años) — 3 mun. con muestra insuficiente (MI)
                </div>
              )}
              {isVitalesSource && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  {activeIndicator.code === 'VIT_TCN' || activeIndicator.code === 'VIT_CREC_NAT'
                    ? 'Rampa divergente centrada en 0 (saldo natural negativo ↔ positivo) · Residencia habitual'
                    : activeIndicator.code.startsWith('VIT_CAUSA_')
                      ? 'Tasas por 100,000 hab. (CIE-10 · residencia habitual). Verificar RSE en municipios pequeños.'
                      : `Criterio: ${vitalesTimeBasis === 'ocurrencia' ? 'Año de ocurrencia' : 'Año de registro'} · Residencia habitual / CONAPO`}
                </div>
              )}
              {isHistoricalSource && historicalComparisonBundle && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  {historicalChangeMetric !== 'level_to'
                    ? `Rampa divergente (decrecimiento ↔ crecimiento) · Δt ${historicalComparisonBundle.elapsedYears.toFixed(1)} años`
                    : `Corte ${historicalYearTo} (${historicalComparisonBundle.editionTo.type === 'encuesta' ? 'Encuesta Intercensal' : historicalComparisonBundle.editionTo.type === 'conteo' ? 'Conteo' : 'Censo'})`}
                </div>
              )}
              {isPobrezaSource && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  {activePobrezaYear >= 2022
                    ? `ENIGH ${activePobrezaYear} · Solo Nacional y Entidad (sin publicación municipal)`
                    : `Base oficial CONEVAL ${activePobrezaYear} · Modo: ${effectiveValueMode === 'percentage' ? 'Porcentaje (%)' : 'Absolutos (personas)'}`}
                </div>
              )}
              {isIdhSource && !activeIndicator.isOfficialGrade && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  {activeIndicator.code === 'IDG'
                    ? 'Escala 0–1 (menor valor = menor desigualdad de género)'
                    : 'Informe PNUD 2010–2020 · Promedio regional ponderado por población'}
                </div>
              )}
              {activeIndicator.isOfficialGrade && (
                <div className="mt-0.5 text-[9.5px] font-medium leading-tight text-sci-green-800">
                  {activeIndicator.format === 'categorical_idh'
                    ? '4 categorías oficiales PNUD (Bajo, Medio, Alto, Muy alto · sin cuantiles)'
                    : activeIndicator.format === 'categorical_iim'
                      ? '6 grados oficiales CONAPO IIM (Nulo a Muy alto · sin cuantiles)'
                      : activeIndicator.format === 'categorical_inpi_ind'
                        ? '4 categorías oficiales INPI indígena (sin recálculo por cuantiles)'
                        : activeIndicator.format === 'categorical_inpi_afro'
                          ? '5 categorías oficiales INPI afromexicana (sin recálculo por cuantiles)'
                          : '5 categorías oficiales publicadas (sin recálculo por cuantiles)'}
                </div>
              )}
              {activeIndicator.higherIsBetter && !activeIndicator.isOfficialGrade && isMarginacionSource && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  Escala DP2: mayor valor numérico = menor marginación (tonos oscuros = mayor marginación)
                </div>
              )}
              {activeSourceId === 'inegi_intercensal_2025' && filter.level === 'localidad' && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-amber-800">
                  Únicamente 233 localidades de 50,000+ hab. (cobertura no exhaustiva)
                </div>
              )}
              {activeSourceId === 'coneval' && activeMarginacionYear === 2020 && filter.level === 'localidad' && (
                <div className="mt-0.5 text-[9.5px] leading-tight text-slate-600">
                  108,149 localidades oficiales CONEVAL 2020 (carga por entidad/municipio)
                </div>
              )}
              <ul className="mt-2 space-y-1">
                {classBreaks.map((item) => (
                  <li
                    key={item.index}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3.5 shrink-0 rounded-[2px] border border-slate-900/15"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-mono text-slate-700 tabular-nums">
                        {item.label}
                      </span>
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums shrink-0">
                      {item.count}
                    </span>
                  </li>
                ))}
                <li className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                  <span
                    className="h-3 w-3.5 shrink-0 rounded-[2px] border border-slate-900/15"
                    style={{ backgroundColor: NO_DATA_FILL_COLOR }}
                    aria-hidden="true"
                  />
                  <span>
                    {isSurveySource
                      ? 'No disponible (NA) / Muestra insuficiente (MI)'
                      : 'No disponible (N/D) / Confidencial (*)'}
                  </span>
                </li>
                {((!temporalDiagnostics.isTemporallyAligned &&
                  temporalDiagnostics.incompatibleMapCvegeos.size > 0) ||
                  (isHistoricalSource &&
                    historicalComparisonBundle &&
                    historicalComparisonBundle.incompatibleCvegeos.size > 0)) && (
                  <li className="flex items-start gap-2 pt-1 text-[10.5px] text-slate-600 leading-tight">
                    <span
                      className="mt-0.5 h-3 w-3.5 shrink-0 rounded-[2px] border border-slate-500"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(45deg, #e2e8f0, #e2e8f0 2.5px, #64748b 2.5px, #64748b 4px)',
                      }}
                      aria-hidden="true"
                    />
                    <span>
                      {isHistoricalSource
                        ? `No comparable (${historicalYearFrom}–${historicalYearTo}: cambio territorial)`
                        : 'Sin correspondencia territorial para el año seleccionado'}
                    </span>
                  </li>
                )}
              </ul>
              <div className="mt-2 border-t border-slate-200/80 pt-1.5 text-[10px] leading-snug text-slate-500">
                <div className="truncate font-medium text-slate-600" title={cartographyEditionLabel}>
                  {cartographyEditionLabel}
                </div>
                {temporalDiagnostics.isTemporallyAligned ? (
                  <div className="text-sci-green-700 font-medium">
                    Correspondencia temporal 1:1 · {temporalDiagnostics.statisticalSourceYear}
                  </div>
                ) : (
                  <div className="text-amber-700 font-medium">
                    Modo reciente ({temporalDiagnostics.activeEditionYear}) vs fuente{' '}
                    {temporalDiagnostics.statisticalSourceYear}
                    {temporalDiagnostics.partialCoverage.isPartial
                      ? ' · Cobertura parcial'
                      : ''}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-xs font-semibold text-petrol-900">
                {filter.level === 'municipio' && !filter.cveEnt
                  ? 'Nivel municipal listo bajo demanda'
                  : filter.level === 'localidad' && (!filter.cveEnt || !filter.cveMun)
                    ? 'Nivel localidad listo bajo demanda'
                    : progressiveLoadingLabel
                      ? 'Cargando capa territorial oficial...'
                      : anyGeometricLayerLoaded
                        ? 'Cartografía oficial activa'
                        : 'Cartografía oficial INEGI'}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                {filter.level === 'municipio' && !filter.cveEnt
                  ? `Seleccione una entidad federativa en el panel izquierdo o haga clic sobre un estado para cargar automáticamente sus municipios e indicadores de ${activeDataSource.id === 'inegi_iter_2020' ? 'ITER 2020' : activeDataSource.acronym}.`
                  : filter.level === 'localidad' && (!filter.cveEnt || !filter.cveMun)
                    ? 'Seleccione una entidad federativa y un municipio para cargar automáticamente sus localidades urbanas y rurales oficiales.'
                    : progressiveLoadingLabel
                      ? progressiveLoadingLabel
                      : !activeTabularDataset
                        ? `Capas oficiales cargadas (${Object.keys(mapLayers).length}). Seleccione una entidad o municipio para consultar ${activeIndicator.code}.`
                        : `Seleccione una entidad o municipio para desplegar las geometrías oficiales de ${levelSpec.pluralLabel.toLowerCase()}.`}
              </p>
              <div className="mt-2 border-t border-slate-200/80 pt-1.5 text-[10px] text-slate-500 truncate">
                {cartographyEditionLabel}
              </div>
            </div>
          )}
        </div>
        {/* Bottom-center: Floating 1990–2040 Temporal Slider for CONAPO Proyecciones demográficas */}
        {isProjectionsSource && !isAnyModalOpen && (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-[400] hidden w-[min(460px,calc(100%-340px))] -translate-x-1/2 rounded-md border border-slate-300 bg-white/96 px-3 py-2 shadow-sm backdrop-blur-xs md:block">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!isPlayingProjection && projectionYear >= PROJECTIONS_MAX_YEAR) {
                      setProjectionYear(PROJECTIONS_MIN_YEAR);
                    }
                    setIsPlayingProjection((prev) => !prev);
                  }}
                  aria-label={isPlayingProjection ? 'Pausar serie temporal' : 'Reproducir serie 1990–2040'}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-petrol-800 bg-petrol-800 text-white hover:bg-petrol-900 cursor-pointer"
                >
                  {isPlayingProjection ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        getProjectionPhase(projectionYear) === 'proyectada'
                          ? 'text-amber-800'
                          : 'text-petrol-900'
                      }`}
                    >
                      {projectionYear}
                    </span>
                    <span className="truncate text-[10.5px] font-medium text-slate-700">
                      {getProjectionPhase(projectionYear) === 'proyectada'
                        ? 'Proyección futura CONAPO (no censal)'
                        : 'Población reconstruida CONAPO (1990–2019)'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {[1990, 2005, 2019, 2020, 2030, 2040].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => {
                      setIsPlayingProjection(false);
                      setProjectionYear(yr);
                    }}
                    className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums cursor-pointer ${
                      projectionYear === yr
                        ? yr > PROJECTIONS_RECONSTRUCTED_CUTOFF
                          ? 'bg-amber-700 text-white font-semibold'
                          : 'bg-petrol-800 text-white font-semibold'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-1.5 space-y-0.5">
              <div className="flex h-1 w-full overflow-hidden rounded-xs bg-slate-100">
                <div
                  className="h-full bg-petrol-800"
                  style={{
                    width: `${((PROJECTIONS_RECONSTRUCTED_CUTOFF - PROJECTIONS_MIN_YEAR + 1) / (PROJECTIONS_MAX_YEAR - PROJECTIONS_MIN_YEAR + 1)) * 100}%`,
                  }}
                />
                <div
                  className="h-full bg-amber-600"
                  style={{
                    width: `${((PROJECTIONS_MAX_YEAR - PROJECTIONS_RECONSTRUCTED_CUTOFF) / (PROJECTIONS_MAX_YEAR - PROJECTIONS_MIN_YEAR + 1)) * 100}%`,
                  }}
                />
              </div>
              <input
                type="range"
                aria-label="Deslizador temporal de proyecciones 1990 a 2040"
                min={PROJECTIONS_MIN_YEAR}
                max={PROJECTIONS_MAX_YEAR}
                step={1}
                value={projectionYear}
                onChange={(e) => {
                  setIsPlayingProjection(false);
                  setProjectionYear(Number(e.target.value));
                }}
                className="w-full cursor-pointer accent-petrol-800"
              />
            </div>
          </div>
        )}

        {/* Bottom-center: Floating GIS Controls for Infraestructura, Servicios y Actividad Económica */}
        {isInfraSource && !isAnyModalOpen && (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-[400] hidden w-[min(640px,calc(100%-340px))] -translate-x-1/2 rounded-md border border-slate-300 bg-white/96 px-3 py-2 shadow-sm backdrop-blur-xs md:block">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setInfraShowPointsOnMap(!infraShowPointsOnMap)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    infraShowPointsOnMap
                      ? 'border-petrol-800 bg-petrol-800 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {infraShowPointsOnMap ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  <span>Capas</span>
                </button>
                {INFRA_CATEGORIES.map((cat) => {
                  const active = infraCategoriesEnabled[cat.id];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={!infraShowPointsOnMap}
                      onClick={() => toggleInfraCategory(cat.id)}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition cursor-pointer disabled:opacity-40 ${
                        active
                          ? 'border-slate-400 bg-slate-50 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-400 line-through'
                      }`}
                      title={`${cat.label} (${cat.sourceLabel})`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-white shadow-2xs"
                        style={{ backgroundColor: active ? cat.color : '#cbd5e1' }}
                        aria-hidden="true"
                      />
                      <span>{cat.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInfraMeasureMode(!infraMeasureMode)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    infraMeasureMode
                      ? 'border-amber-700 bg-amber-700 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                  title="Haz clic en cualquier punto del mapa para medir distancias en línea recta y población en el área de influencia"
                >
                  <Ruler className="h-3 w-3" />
                  <span>{infraMeasureMode ? 'Clic en mapa activo' : 'Medir distancia / buffer'}</span>
                </button>

                {(infraMeasureMode || infraProbePoint) && (
                  <div className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                    <span className="text-[9.5px] font-semibold text-slate-600">Radio:</span>
                    {INFRA_BUFFER_RADIUS_OPTIONS_KM.map((rKm) => (
                      <button
                        key={rKm}
                        type="button"
                        onClick={() => {
                          setInfraBufferRadiusKm(rKm);
                          if (infraProbePoint) {
                            void evaluateInfraProbePoint(
                              infraProbePoint.lat,
                              infraProbePoint.lng,
                              rKm,
                            );
                          }
                        }}
                        className={`rounded px-1 py-0.5 font-mono text-[9.5px] tabular-nums cursor-pointer ${
                          infraBufferRadiusKm === rKm
                            ? 'bg-petrol-800 text-white font-semibold'
                            : 'text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        {rKm}km
                      </button>
                    ))}
                  </div>
                )}

                {infraProbePoint && (
                  <button
                    type="button"
                    onClick={() => setInfraProbePoint(null)}
                    aria-label="Limpiar punto de medición"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-1 text-[10px] text-slate-600">
              <div className="flex items-center gap-2 min-w-0">
                {infraLoadingTiles ? (
                  <span className="inline-flex items-center gap-1 text-petrol-800 font-medium">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Cargando teselas visibles...
                  </span>
                ) : currentZoom < 7 ? (
                  <span>
                    Vista nacional (zoom {currentZoom}): macro-clústeres por tesela (acerca a zoom ≥ 7 para carga dinámica de establecimientos).
                  </span>
                ) : (
                  <span className="font-mono tabular-nums">
                    Carga dinámica: {infraActiveTileIds.length}/{infraTileIndex?.tileCount ?? 0} teselas visibles (zoom {currentZoom})
                  </span>
                )}
              </div>
              {infraProbePoint && infraProbeBuffer && (
                <div className="flex items-center gap-2 font-mono text-[10px] text-petrol-900 tabular-nums">
                  <Crosshair className="h-3 w-3 text-amber-700 shrink-0" />
                  <span>
                    Buffer {infraProbeBuffer.radiusKm} km: ~{infraProbeBuffer.estimatedPopulation.toLocaleString('es-MX')} hab. · {infraProbeBuffer.totalFacilitiesInside.toLocaleString('es-MX')} estab.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom-center: Floating COG Raster & Polygon Draw Controls for Distribución Espacial */}
        {isDistribucionSource && !isAnyModalOpen && activeDistribucionLayer && (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-[400] hidden w-[min(680px,calc(100%-340px))] -translate-x-1/2 rounded-md border border-slate-300 bg-white/96 px-3 py-2 shadow-sm backdrop-blur-xs md:block">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setDistribucionShowRasterOnMap(!distribucionShowRasterOnMap)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    distribucionShowRasterOnMap
                      ? 'border-petrol-800 bg-petrol-800 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {distribucionShowRasterOnMap ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3" />
                  )}
                  <span>Raster COG</span>
                </button>

                <div className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                  <span className="text-[9.5px] font-medium text-slate-600">Opacidad</span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={distribucionRasterOpacity}
                    onChange={(e) => setDistribucionRasterOpacity(Number(e.target.value))}
                    aria-label="Opacidad de capa raster"
                    className="w-16 cursor-pointer accent-petrol-800"
                  />
                  <span className="font-mono text-[9.5px] text-slate-700 tabular-nums">
                    {Math.round(distribucionRasterOpacity * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 p-0.5">
                  {(
                    [
                      { id: 'inferno', label: 'Inferno' },
                      { id: 'viridis', label: 'Viridis' },
                      { id: 'ylorrd', label: 'YlOrRd' },
                    ] as Array<{ id: RasterColorRampId; label: string }>
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDistribucionRasterRamp(r.id)}
                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium cursor-pointer ${
                        distribucionRasterRamp === r.id
                          ? 'bg-petrol-800 text-white'
                          : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1">
                {!distribucionDrawActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      clearDistribucionDraw();
                      setDistribucionDrawActive(true);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    title="Dibuja un polígono personalizado haciendo clic sobre el mapa"
                  >
                    <PenTool className="h-3 w-3 text-petrol-800" />
                    <span>Dibujar polígono</span>
                  </button>
                ) : (
                  <>
                    <span className="font-mono text-[10px] font-semibold text-amber-800 tabular-nums px-1">
                      {distribucionDrawVertices.length} vért.
                    </span>
                    <button
                      type="button"
                      disabled={distribucionDrawVertices.length === 0}
                      onClick={undoDistribucionDrawVertex}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      title="Deshacer último vértice"
                    >
                      <Undo2 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={distribucionDrawVertices.length < 3}
                      onClick={() => finishDistribucionDrawPolygon()}
                      className="inline-flex items-center gap-1 rounded border border-sci-green-700 bg-sci-green-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sci-green-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                      <span>Cerrar AOI</span>
                    </button>
                    <button
                      type="button"
                      onClick={clearDistribucionDraw}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="Cancelar dibujo"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                )}

                {distribucionPixelSample && (
                  <button
                    type="button"
                    onClick={() => setDistribucionPixelSample(null)}
                    aria-label="Cerrar inspector de píxel"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-1 text-[10px] text-slate-600">
              <div className="flex items-center gap-2 min-w-0">
                <Grid3X3 className="h-3 w-3 shrink-0 text-petrol-800" />
                <span className="truncate font-medium text-slate-800">
                  {activeDistribucionLayer.provider} · {activeDistribucionLayer.year} ·{' '}
                  {activeDistribucionLayer.resolutionLabel}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] font-semibold text-petrol-900">
                  [{activeDistribucionLayer.unitLabel}]
                </span>
                {distribucionRasterRendering && (
                  <Loader2 className="h-3 w-3 animate-spin text-petrol-800 shrink-0" />
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">0</span>
                <div
                  className="h-2.5 w-24 rounded-xs border border-slate-300"
                  style={{ background: getRampCssGradient(distribucionRasterRamp) }}
                  aria-hidden="true"
                />
                <span className="font-mono text-[9.5px] text-slate-700 tabular-nums">
                  ≥
                  {Math.round(
                    distribucionOverlayMeta?.scaleMax ??
                      Math.max(activeDistribucionLayer.stats.p99Positive * 3.5, 1200),
                  ).toLocaleString('es-MX')}{' '}
                  {activeDistribucionLayer.unitLabel}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Bottom-right (above scale/attribution): Altitudinal Legend when Hypsometric Basemap is active */}
        {activeBasemap.kind === 'terrain-hypsometric' && (
          <div className="pointer-events-auto absolute right-3 bottom-12 z-[400] w-52 rounded-md border border-slate-200 bg-white/95 p-2.5 shadow-sm backdrop-blur-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                Elevación (m s.n.m.)
              </span>
              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                {Math.round(basemapOpacity * 100)}%
              </span>
            </div>
            <ul className="mt-1.5 space-y-0.5 text-[10px] text-slate-700">
              {HYPSOMETRIC_ELEVATION_BANDS.map((band) => (
                <li key={band.id} className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2.5 w-3.5 shrink-0 rounded-[2px] border border-slate-900/20"
                      style={{ backgroundColor: band.color }}
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums truncate">{band.label}</span>
                  </span>
                  <span className="text-[9.5px] text-slate-500 shrink-0">{band.colorName}</span>
                </li>
              ))}
            </ul>
            <label className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-1.5 text-[10px] text-slate-700 cursor-pointer">
              <span>Sombreado del relieve</span>
              <input
                type="checkbox"
                checked={hypsometricHillshadeEnabled}
                onChange={(e) => setHypsometricHillshadeEnabled(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-petrol-800 cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
