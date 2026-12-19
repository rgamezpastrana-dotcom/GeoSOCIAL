import type {
  BoundingBox,
  CartographicLayerId,
  CartographicLayerSpec,
  FederalEntityReference,
  GeometricLayerId,
  TerritorialLevel,
  TerritorialLevelSpec,
} from '../types';

export interface OfficialInegiSource {
  id: string;
  name: string;
  url: string;
  description: string;
}

/**
 * Official INEGI reference portals for the 2020 Population and Housing Census cartography.
 * No fabricated service URLs are used.
 */
export const OFFICIAL_INEGI_SOURCES: OfficialInegiSource[] = [
  {
    id: 'inegi-wscatgeo-v2',
    name: 'Servicio Web Catálogo Único de Claves Geoestadísticas (wscatgeo/v2)',
    url: 'https://gaia.inegi.org.mx/wscatgeo/v2/',
    description:
      'API vectorial y tabular oficial del INEGI con límites estatales, municipales y localidades.',
  },
  {
    id: 'inegi-catalogo-unico',
    name: 'Documentación oficial del Catálogo Único (INEGI)',
    url: 'https://www.inegi.org.mx/servicios/catalogounico.html',
    description:
      'Especificación técnica de endpoints y metadatos de edición del Marco Geoestadístico.',
  },
  {
    id: 'inegi-mg-2020',
    name: 'Marco Geoestadístico (INEGI — Censo 2020)',
    url: 'https://www.inegi.org.mx/temas/mg/',
    description:
      'Geometrías oficiales de límites estatales, municipales y polígonos de localidades urbanas.',
  },
  {
    id: 'inegi-ageeml',
    name: 'Catálogo Único de Claves Geoestadísticas (AGEEML — INEGI)',
    url: 'https://www.inegi.org.mx/app/ageeml/',
    description:
      'Catálogo oficial de claves CVEGEO y coordenadas geográficas de localidades rurales y urbanas.',
  },
];

export const CARTOGRAPHIC_LAYER_ORDER: CartographicLayerId[] = [
  'entidades',
  'municipios',
  'localidades_urbanas',
  'localidades_rurales',
  'etiquetas',
];

export const GEOMETRIC_LAYER_ORDER: GeometricLayerId[] = [
  'entidades',
  'municipios',
  'localidades_urbanas',
  'localidades_rurales',
];

export const CARTOGRAPHIC_LAYER_SPECS: Record<CartographicLayerId, CartographicLayerSpec> = {
  entidades: {
    id: 'entidades',
    label: 'Límites de entidades federativas',
    shortLabel: 'Entidades federativas',
    geometryRule: 'Polígonos oficiales (Marco Geoestadístico 2020 · capa ent)',
    keyFormat: 'CVE_ENT / CVEGEO (2 dígitos)',
    minProgressiveZoom: 4,
    defaultVisible: true,
    defaultOpacity: 0.78,
    associatedLevel: 'entidad',
  },
  municipios: {
    id: 'municipios',
    label: 'Límites municipales',
    shortLabel: 'Municipios',
    geometryRule: 'Polígonos oficiales (Marco Geoestadístico 2020 · capa mun)',
    keyFormat: 'CVEGEO (5 dígitos: CVE_ENT + CVE_MUN)',
    minProgressiveZoom: 6,
    defaultVisible: true,
    defaultOpacity: 0.72,
    associatedLevel: 'municipio',
  },
  localidades_urbanas: {
    id: 'localidades_urbanas',
    label: 'Localidades urbanas',
    shortLabel: 'Localidades urbanas',
    geometryRule: 'Polígonos oficiales urbanos (capa l) o punto si carece de polígono',
    keyFormat: 'CVEGEO (9 dígitos: CVE_ENT + CVE_MUN + CVE_LOC)',
    minProgressiveZoom: 9,
    defaultVisible: true,
    defaultOpacity: 0.8,
    associatedLevel: 'localidad',
  },
  localidades_rurales: {
    id: 'localidades_rurales',
    label: 'Localidades rurales',
    shortLabel: 'Localidades rurales (puntos)',
    geometryRule: 'Puntos geográficos oficiales (capa lpr / AGEEML WGS84)',
    keyFormat: 'CVEGEO (9 dígitos) + geometría Point o LAT_DEC/LON_DEC',
    minProgressiveZoom: 10,
    defaultVisible: true,
    defaultOpacity: 0.85,
    associatedLevel: 'localidad',
  },
  etiquetas: {
    id: 'etiquetas',
    label: 'Etiquetas territoriales',
    shortLabel: 'Etiquetas (Ent/Mun/Loc)',
    geometryRule: 'Etiquetas progresivas derivadas de geometrías oficiales cargadas',
    keyFormat: 'NOMGEO / NOM_ENT / NOM_MUN / NOM_LOC',
    minProgressiveZoom: 5,
    defaultVisible: true,
    defaultOpacity: 0.95,
    associatedLevel: null,
  },
};

/** National geographic extent of Mexico (WGS84 / EPSG:4326) */
export const MEXICO_BOUNDS: BoundingBox = [
  [14.53, -118.45],
  [32.72, -86.71],
];

export const MEXICO_CENTER: [number, number] = [23.6345, -102.5528];
export const MEXICO_DEFAULT_ZOOM = 5;

export const TERRITORIAL_LEVELS: Record<TerritorialLevel, TerritorialLevelSpec> = {
  entidad: {
    id: 'entidad',
    label: 'Entidad federativa',
    pluralLabel: 'Entidades federativas',
    keyField: 'CVE_ENT',
    keyLength: 2,
    keyFormatExample: '09',
    minZoom: 4,
    defaultZoom: 5,
    description: 'Cobertura nacional de las 32 entidades federativas conforme al Marco Geoestadístico.',
  },
  municipio: {
    id: 'municipio',
    label: 'Municipio',
    pluralLabel: 'Municipios y demarcaciones',
    keyField: 'CVEGEO',
    keyLength: 5,
    keyFormatExample: '09015',
    minZoom: 6,
    defaultZoom: 8,
    description: 'Desagregación municipal y de demarcaciones territoriales mediante clave de 5 dígitos (CVE_ENT + CVE_MUN).',
  },
  localidad: {
    id: 'localidad',
    label: 'Localidad',
    pluralLabel: 'Localidades',
    keyField: 'CVEGEO',
    keyLength: 9,
    keyFormatExample: '090150001',
    minZoom: 9,
    defaultZoom: 11,
    description: 'Detalle a nivel localidad urbana o rural mediante clave única de 9 dígitos (CVE_ENT + CVE_MUN + CVE_LOC).',
  },
};

export const TERRITORIAL_LEVEL_ORDER: TerritorialLevel[] = ['entidad', 'municipio', 'localidad'];

/**
 * Official INEGI Catalog of Federal Entities (Catálogo Único de Claves de Áreas Geoestadísticas Estatales).
 * Reference geographic keys only; contains no census values.
 */
export const FEDERAL_ENTITIES: FederalEntityReference[] = [
  { cveEnt: '01', name: 'Aguascalientes', shortName: 'Ags.', center: [22.0, -102.36], defaultZoom: 9 },
  { cveEnt: '02', name: 'Baja California', shortName: 'BC', center: [30.55, -115.1], defaultZoom: 7 },
  { cveEnt: '03', name: 'Baja California Sur', shortName: 'BCS', center: [25.44, -111.67], defaultZoom: 7 },
  { cveEnt: '04', name: 'Campeche', shortName: 'Camp.', center: [19.33, -90.36], defaultZoom: 8 },
  { cveEnt: '05', name: 'Coahuila de Zaragoza', shortName: 'Coah.', center: [27.3, -101.95], defaultZoom: 7 },
  { cveEnt: '06', name: 'Colima', shortName: 'Col.', center: [19.12, -103.9], defaultZoom: 9 },
  { cveEnt: '07', name: 'Chiapas', shortName: 'Chis.', center: [16.51, -92.5], defaultZoom: 8 },
  { cveEnt: '08', name: 'Chihuahua', shortName: 'Chih.', center: [28.63, -106.4], defaultZoom: 7 },
  { cveEnt: '09', name: 'Ciudad de México', shortName: 'CDMX', center: [19.32, -99.15], defaultZoom: 10 },
  { cveEnt: '10', name: 'Durango', shortName: 'Dgo.', center: [24.93, -104.91], defaultZoom: 7 },
  { cveEnt: '11', name: 'Guanajuato', shortName: 'Gto.', center: [21.02, -101.0], defaultZoom: 8 },
  { cveEnt: '12', name: 'Guerrero', shortName: 'Gro.', center: [17.6, -99.95], defaultZoom: 8 },
  { cveEnt: '13', name: 'Hidalgo', shortName: 'Hgo.', center: [20.48, -98.89], defaultZoom: 9 },
  { cveEnt: '14', name: 'Jalisco', shortName: 'Jal.', center: [20.57, -103.68], defaultZoom: 8 },
  { cveEnt: '15', name: 'México', shortName: 'Méx.', center: [19.35, -99.64], defaultZoom: 9 },
  { cveEnt: '16', name: 'Michoacán de Ocampo', shortName: 'Mich.', center: [19.21, -101.9], defaultZoom: 8 },
  { cveEnt: '17', name: 'Morelos', shortName: 'Mor.', center: [18.74, -99.07], defaultZoom: 10 },
  { cveEnt: '18', name: 'Nayarit', shortName: 'Nay.', center: [21.75, -104.85], defaultZoom: 8 },
  { cveEnt: '19', name: 'Nuevo León', shortName: 'NL', center: [25.57, -99.97], defaultZoom: 8 },
  { cveEnt: '20', name: 'Oaxaca', shortName: 'Oax.', center: [17.07, -96.5], defaultZoom: 8 },
  { cveEnt: '21', name: 'Puebla', shortName: 'Pue.', center: [19.04, -97.8], defaultZoom: 8 },
  { cveEnt: '22', name: 'Querétaro', shortName: 'Qro.', center: [20.85, -99.85], defaultZoom: 9 },
  { cveEnt: '23', name: 'Quintana Roo', shortName: 'Q. Roo', center: [19.65, -88.0], defaultZoom: 8 },
  { cveEnt: '24', name: 'San Luis Potosí', shortName: 'SLP', center: [22.58, -100.42], defaultZoom: 8 },
  { cveEnt: '25', name: 'Sinaloa', shortName: 'Sin.', center: [24.8, -107.4], defaultZoom: 7 },
  { cveEnt: '26', name: 'Sonora', shortName: 'Son.', center: [29.65, -110.8], defaultZoom: 7 },
  { cveEnt: '27', name: 'Tabasco', shortName: 'Tab.', center: [17.97, -92.59], defaultZoom: 9 },
  { cveEnt: '28', name: 'Tamaulipas', shortName: 'Tamps.', center: [24.27, -98.84], defaultZoom: 7 },
  { cveEnt: '29', name: 'Tlaxcala', shortName: 'Tlax.', center: [19.42, -98.16], defaultZoom: 10 },
  { cveEnt: '30', name: 'Veracruz de Ignacio de la Llave', shortName: 'Ver.', center: [19.55, -96.6], defaultZoom: 7 },
  { cveEnt: '31', name: 'Yucatán', shortName: 'Yuc.', center: [20.71, -88.9], defaultZoom: 8 },
  { cveEnt: '32', name: 'Zacatecas', shortName: 'Zac.', center: [23.29, -102.7], defaultZoom: 8 },
];

export const FEDERAL_ENTITIES_BY_CODE: Record<string, FederalEntityReference> =
  Object.fromEntries(FEDERAL_ENTITIES.map((entity) => [entity.cveEnt, entity]));
