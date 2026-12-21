export type TerritorialLevel = 'entidad' | 'municipio' | 'localidad';

export interface TerritorialLevelSpec {
  id: TerritorialLevel;
  label: string;
  pluralLabel: string;
  keyField: 'CVE_ENT' | 'CVE_MUN' | 'CVE_LOC' | 'CVEGEO';
  keyLength: number;
  keyFormatExample: string;
  minZoom: number;
  defaultZoom: number;
  description: string;
}

export interface FederalEntityReference {
  cveEnt: string;
  name: string;
  shortName: string;
  /** Approximate geographic center [lat, lng] used only to pan the viewport */
  center: [number, number];
  defaultZoom: number;
}

export interface TerritorialUnit {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  name: string;
  entityName?: string;
  municipalityName?: string;
  level: TerritorialLevel;
}

export interface TerritorialFilter {
  level: TerritorialLevel;
  cveEnt: string; // '' means Nacional (all 32 states)
  cveMun: string; // '' means all municipalities in selected state
  cveLoc: string; // '' means all localities in selected municipality
}

export type BoundingBox = [[number, number], [number, number]];

export interface GeoJsonGeometry {
  type: 'Polygon' | 'MultiPolygon' | 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString';
  coordinates: unknown;
}

export interface TerritorialGeoFeature {
  type: 'Feature';
  properties: Record<string, unknown> & {
    CVEGEO?: string;
    CVE_ENT?: string;
    CVE_MUN?: string;
    CVE_LOC?: string;
    NOMGEO?: string;
    NOM_ENT?: string;
    NOM_MUN?: string;
    NOM_LOC?: string;
  };
  geometry: GeoJsonGeometry | null;
}

export interface TerritorialFeatureCollection {
  type: 'FeatureCollection';
  features: TerritorialGeoFeature[];
}

export type CartographicLayerId =
  | 'entidades'
  | 'municipios'
  | 'localidades_urbanas'
  | 'localidades_rurales'
  | 'etiquetas';

export type GeometricLayerId = Exclude<CartographicLayerId, 'etiquetas'>;

export interface CartographicLayerSpec {
  id: CartographicLayerId;
  label: string;
  shortLabel: string;
  geometryRule: string;
  keyFormat: string;
  minProgressiveZoom: number;
  defaultVisible: boolean;
  defaultOpacity: number;
  associatedLevel: TerritorialLevel | null;
}

export interface LayerVisualSettings {
  visible: boolean;
  opacity: number;
}

/** [minLat, minLng, maxLat, maxLng] in WGS84 */
export type FeatureBBox = [number, number, number, number];

export interface IndexedGeoFeature {
  id: string;
  cvegeo: string;
  cveEnt: string;
  cveMun: string;
  cveLoc: string;
  name: string;
  ambito?: 'Urbana' | 'Rural' | 'Desconocido';
  hasPolygonGeometry: boolean;
  bbox: FeatureBBox;
  /** Representative point [lat, lng] used for labels and point fallback */
  centroid: [number, number];
  feature: TerritorialGeoFeature;
}

export type CartographicDetailScale = 'nacional' | 'estatal' | 'municipal';

export interface LoadedCartographicAsset {
  id: string;
  layerId: GeometricLayerId;
  fileName: string;
  fileSizeBytes: number;
  loadedAtIso: string;
  featureCount: number;
  polygonCount: number;
  pointCount: number;
  matchedKeyField: string;
  indexedFeatures: IndexedGeoFeature[];
  geojson: TerritorialFeatureCollection;
  sourceFormat?: 'topojson' | 'geojson';
  detailScale?: CartographicDetailScale;
  /** Single-pass TopoJSON mesh (shared + exterior borders drawn strictly once) */
  borderMesh?: GeoJsonGeometry | null;
  /** Dissolved state outline mesh sharing identical arcs with municipal polygons */
  dissolvedStateBorderMesh?: GeoJsonGeometry | null;
  /** Per-entity border mesh slices for deduplicated merging across states */
  borderMeshByEntity?: Record<string, GeoJsonGeometry>;
  dissolvedStateBorderMeshByEntity?: Record<string, GeoJsonGeometry>;
}

export interface TopologyMetricsSnapshot {
  featureCount: number;
  invalidPolygons: number;
  selfIntersections: number;
  unclosedRings: number;
  duplicateGeometries: number;
  spuriousFragments: number;
  overlaps: number;
  sliverGaps: number;
  legitimateGeographicGaps: number;
  sharedBorderEdgeRatioPct: number;
  stateVsMunicipalAreaDeltaPct: number;
  dissolvedVsOfficialMgeeAreaDeltaPct: number | null;
  maxStateVsMunicipalAreaDeltaPct?: number;
  statesWithBoundaryDiscordance?: number;
  maxDissolvedVsOfficialMgeeAreaDeltaPct?: number;
}

export interface Post2020MunicipalityInfo {
  cvegeo: string;
  cveEnt: string;
  cveMun: string;
  nomgeo: string;
  stateName: string;
}

export interface TopologyDiagnosticsReport {
  generatedAtIso: string;
  editionLabel: string;
  methodology: {
    source: string;
    cleaningRule: string;
    stateDerivation: string;
    multiScaleLod: {
      nacional: string;
      estatal: string;
      municipal: string;
    };
    singlePassBorders: string;
  };
  rawInegiBaseline: {
    municipalitiesCount: number;
    overlapsDetectedAcrossNationalFabric: number;
    sliverGapsDetected: number;
    legitimateGeographicGapsPreserved: number;
  };
  before: {
    description: string;
    national: TopologyMetricsSnapshot;
    priorityStates: Record<string, TopologyMetricsSnapshot>;
  } | null;
  after: {
    description: string;
    national: TopologyMetricsSnapshot;
    priorityStates: Record<string, TopologyMetricsSnapshot>;
    lodEstatalVerification?: Record<
      string,
      {
        featureCount: number;
        overlaps: number;
        sliverGaps: number;
        stateVsMunicipalAreaDeltaPct: number;
      }
    >;
  };
  priorityStateCatalog: Array<{ cveEnt: string; label: string }>;
  post2020Municipalities: Post2020MunicipalityInfo[];
  storageSummary?: {
    entidadesNacionalKb: number;
    entidadesEstatalKb: number;
    municipiosEstatalMb: number;
    municipiosMunicipalMb: number;
  };
}

export interface StateGeometryCheckResult {
  cveEnt: string;
  stateName: string;
  municipalityCount: number;
  containedCentroids: number;
  bboxWithinTolerance: number;
  stateAreaDeg2: number;
  municipalitiesAreaDeg2: number;
  areaDeltaPercent: number;
  status: 'coincidente' | 'advertencia' | 'discrepancia';
  issues: string[];
}

export interface GeometricCoincidenceReport {
  verifiedAtIso: string;
  statesFileName: string;
  municipalitiesFileName: string;
  totalStates: number;
  totalMunicipalities: number;
  orphanMunicipalities: string[];
  statesWithFullCoincidence: number;
  overallCoincidenceRate: number;
  stateResults: StateGeometryCheckResult[];
}

export interface LinkageMismatchEntry {
  cvegeo: string;
  name: string;
  source: 'censo_sin_geometria' | 'geometria_sin_censo';
}

export interface LevelLinkageSummary {
  level: TerritorialLevel;
  hasCensus: boolean;
  hasGeometry: boolean;
  censusCount: number;
  geometryCount: number;
  matchedCount: number;
  censusOnlyCount: number;
  geometryOnlyCount: number;
  matchRatePercent: number;
  status: 'pendiente' | 'vinculado' | 'parcial' | 'sin_coincidencia';
  warnings: string[];
  censusOnlySamples: LinkageMismatchEntry[];
  geometryOnlySamples: LinkageMismatchEntry[];
}

export interface VeracruzTargetValidationStatus {
  cvegeo: string;
  name: string;
  level: TerritorialLevel;
  keyValid: boolean;
  hasCensusRecord: boolean;
  hasGeometry: boolean;
  linked: boolean;
  pobtot: number | null;
  cabeceraCvegeo?: string;
  hasCabeceraCensus: boolean;
  hasCabeceraGeometry: boolean;
}

export interface CensusGeometryLinkageReport {
  evaluatedAtIso: string;
  levels: Record<TerritorialLevel, LevelLinkageSummary>;
  hierarchyIntegrity: {
    nationalRecordPresent: boolean;
    excludedSpecialAggregateRows: number;
    warnings: string[];
  };
  veracruzTargets: VeracruzTargetValidationStatus[];
  allWarnings: string[];
}

export interface TerritorialSearchItem {
  cvegeo: string;
  cveEnt: string;
  cveMun: string;
  cveLoc: string;
  name: string;
  contextLabel: string;
  level: TerritorialLevel;
  hasCensus: boolean;
  hasGeometry: boolean;
}


