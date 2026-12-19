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


