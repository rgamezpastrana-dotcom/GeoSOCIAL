export type BasemapKind =
  | 'raster'
  | 'vector'
  | 'terrain-hypsometric'
  | 'terrain-hillshade'
  | 'none';

export interface HypsometricBand {
  id: string;
  label: string;
  minMeters: number;
  maxMeters: number | null;
  color: string;
  rgb: [number, number, number];
  colorName: string;
}

/**
 * Official elevation classification (m s.n.m.) for the Hypsometric Basemap.
 * Bathymetry / sea (< 0 m) is rendered neutrally as water without inventing land elevation.
 */
export const HYPSOMETRIC_ELEVATION_BANDS: HypsometricBand[] = [
  {
    id: '0-200',
    label: '0 – 200 m',
    minMeters: 0,
    maxMeters: 200,
    color: '#1f6332',
    rgb: [31, 99, 50],
    colorName: 'Verde oscuro',
  },
  {
    id: '200-500',
    label: '200 – 500 m',
    minMeters: 200,
    maxMeters: 500,
    color: '#7ab849',
    rgb: [122, 184, 73],
    colorName: 'Verde claro',
  },
  {
    id: '500-1000',
    label: '500 – 1,000 m',
    minMeters: 500,
    maxMeters: 1000,
    color: '#c7df63',
    rgb: [199, 223, 99],
    colorName: 'Amarillo verdoso',
  },
  {
    id: '1000-2000',
    label: '1,000 – 2,000 m',
    minMeters: 1000,
    maxMeters: 2000,
    color: '#f2dd4b',
    rgb: [242, 221, 75],
    colorName: 'Amarillo',
  },
  {
    id: '2000-3000',
    label: '2,000 – 3,000 m',
    minMeters: 2000,
    maxMeters: 3000,
    color: '#cc8f2e',
    rgb: [204, 143, 46],
    colorName: 'Ocre',
  },
  {
    id: '3000-4000',
    label: '3,000 – 4,000 m',
    minMeters: 3000,
    maxMeters: 4000,
    color: '#8a4f28',
    rgb: [138, 79, 40],
    colorName: 'Marrón',
  },
  {
    id: '4000-5000',
    label: '4,000 – 5,000 m',
    minMeters: 4000,
    maxMeters: 5000,
    color: '#8c949c',
    rgb: [140, 148, 156],
    colorName: 'Gris',
  },
  {
    id: '5000-plus',
    label: 'Más de 5,000 m',
    minMeters: 5000,
    maxMeters: null,
    color: '#ffffff',
    rgb: [255, 255, 255],
    colorName: 'Blanco',
  },
];

export const HYPSOMETRIC_SEA_RGB: [number, number, number] = [216, 232, 241];
export const HYPSOMETRIC_SEA_COLOR = '#d8e8f1';

/**
 * Public HTTPS real elevation dataset (AWS Open Data / Mapzen Terrarium DEM, zero API key, CORS enabled).
 * Elevation formula: meters = (R * 256 + G + B / 256) - 32768.
 */
export const PUBLIC_TERRARIUM_DEM_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export interface HillshadeConfig {
  /** Sun azimuth in compass degrees clockwise from North (0°–360°, default 315° NW) */
  azimuthDeg: number;
  /** Sun altitude angle above horizon in degrees (10°–90°, default 45°) */
  altitudeDeg: number;
  /** Vertical exaggeration factor (default 1.0) */
  verticalExaggeration: number;
  /** Luminance contrast multiplier pivoted around flat terrain (default 1.0) */
  contrast: number;
  /** 4-azimuth oblique-weighted multidirectional hillshade */
  multidirectional: boolean;
}

export const DEFAULT_HILLSHADE_CONFIG: HillshadeConfig = {
  azimuthDeg: 315,
  altitudeDeg: 45,
  verticalExaggeration: 1,
  contrast: 1,
  multidirectional: false,
};

export interface BasemapOption {
  id: string;
  label: string;
  shortLabel: string;
  kind: BasemapKind;
  techLabel: string;
  description: string;
  url: string | null;
  subdomains?: string[];
  attribution: string;
  attributionPlain: string;
  maxZoom: number;
  supportsOpacity: boolean;
  supportsHillshadeToggle: boolean;
  corsExportFriendly: boolean;
  exportNote?: string;
}

export const BASEMAP_OPTIONS: BasemapOption[] = [
  {
    id: 'osm',
    label: 'OpenStreetMap',
    shortLabel: 'OpenStreetMap',
    kind: 'raster',
    techLabel: 'Teselas raster XYZ',
    description: 'Cartografía colaborativa abierta de referencia general sin API Key.',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    attributionPlain: '© OpenStreetMap contributors',
    maxZoom: 19,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
    exportNote:
      'OpenStreetMap aplica política de uso justo; si su navegador restringe la captura por CORS, use Mapa hipsométrico, Relieve sombreado, OpenFreeMap o Sin mapa base.',
  },
  {
    id: 'opentopomap',
    label: 'OpenTopoMap',
    shortLabel: 'OpenTopoMap',
    kind: 'raster',
    techLabel: 'Raster topográfico (a, b, c)',
    description: 'Mapa topográfico con curvas de nivel y sombreado sobre datos OSM y SRTM.',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    subdomains: ['a', 'b', 'c'],
    attribution:
      'Datos: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, SRTM | Estilo: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>)',
    attributionPlain: 'Datos: © OpenStreetMap, SRTM | Estilo: © OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
  {
    id: 'openfreemap-liberty',
    label: 'OpenFreeMap Liberty',
    shortLabel: 'OpenFreeMap Liberty',
    kind: 'vector',
    techLabel: 'Vectorial · MapLibre GL',
    description: 'Mapa vectorial detallado de uso general sin claves ni cuentas.',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    attribution:
      '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · Datos &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    attributionPlain: 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',
    maxZoom: 18,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
  {
    id: 'openfreemap-positron',
    label: 'OpenFreeMap Positron',
    shortLabel: 'OpenFreeMap Positron',
    kind: 'vector',
    techLabel: 'Vectorial claro · MapLibre GL',
    description: 'Estilo vectorial claro de bajo contraste ideal para mapas coropléticos.',
    url: 'https://tiles.openfreemap.org/styles/positron',
    attribution:
      '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · Datos &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    attributionPlain: 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',
    maxZoom: 18,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
  {
    id: 'openfreemap-dark',
    label: 'OpenFreeMap Dark',
    shortLabel: 'OpenFreeMap Dark',
    kind: 'vector',
    techLabel: 'Vectorial oscuro · MapLibre GL',
    description: 'Cartografía vectorial en tono oscuro para contraste de variables temáticas.',
    url: 'https://tiles.openfreemap.org/styles/dark',
    attribution:
      '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · Datos &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    attributionPlain: 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',
    maxZoom: 18,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
  {
    id: 'hypsometric',
    label: 'Mapa hipsométrico',
    shortLabel: 'Hipsométrico',
    kind: 'terrain-hypsometric',
    techLabel: 'MDT real · Clasificación altitudinal',
    description:
      'Relieve clasificado en 8 pisos altitudinales (m s.n.m.) con sombreado opcional desde datos reales de elevación (SRTM/GMTED/ETOPO1).',
    url: PUBLIC_TERRARIUM_DEM_URL,
    attribution:
      'Elevación MDT: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">AWS Open Data Terrain Tiles</a> (SRTM, GMTED, NED, ETOPO1 — Mapzen Terrarium)',
    attributionPlain:
      'Elevación MDT: AWS Open Data Terrain Tiles (SRTM, GMTED, NED, ETOPO1 — Terrarium)',
    maxZoom: 15,
    supportsOpacity: true,
    supportsHillshadeToggle: true,
    corsExportFriendly: true,
  },
  {
    id: 'hillshade',
    label: 'Relieve sombreado',
    shortLabel: 'Relieve sombreado',
    kind: 'terrain-hillshade',
    techLabel: 'MDT real · Hillshade',
    description:
      'Representación sombreada del terreno calculada localmente a partir de datos reales de elevación.',
    url: PUBLIC_TERRARIUM_DEM_URL,
    attribution:
      'Relieve MDT: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">AWS Open Data Terrain Tiles</a> (SRTM, GMTED, NED, ETOPO1 — Mapzen Terrarium)',
    attributionPlain:
      'Relieve MDT: AWS Open Data Terrain Tiles (SRTM, GMTED, NED, ETOPO1 — Terrarium)',
    maxZoom: 15,
    supportsOpacity: true,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
  {
    id: 'none',
    label: 'Sin mapa base',
    shortLabel: 'Sin mapa base',
    kind: 'none',
    techLabel: 'Fondo neutro temático',
    description: 'Lienzo neutro limpio para visualización exclusiva de capas censales y límites.',
    url: null,
    attribution: 'Fondo cartográfico neutro · Sin mapa base externo',
    attributionPlain: 'Sin mapa base externo (fondo neutro)',
    maxZoom: 18,
    supportsOpacity: false,
    supportsHillshadeToggle: false,
    corsExportFriendly: true,
  },
];

export const BASEMAPS_BY_ID: Record<string, BasemapOption> = Object.fromEntries(
  BASEMAP_OPTIONS.map((item) => [item.id, item]),
);

export const DEFAULT_BASEMAP_ID = 'osm';
