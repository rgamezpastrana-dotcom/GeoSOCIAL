import L from 'leaflet';
import {
  DEFAULT_HILLSHADE_CONFIG,
  HYPSOMETRIC_ELEVATION_BANDS,
  HYPSOMETRIC_SEA_RGB,
  type HillshadeConfig,
  PUBLIC_TERRARIUM_DEM_URL,
} from '../../config';

export type TerrainRenderMode = 'hypsometric' | 'hillshade';

export interface TerrainDemLayerOptions extends L.GridLayerOptions {
  mode: TerrainRenderMode;
  hillshadeEnabled?: boolean;
  hillshadeConfig?: HillshadeConfig;
  demUrlTemplate?: string;
  onTileLoadError?: (message: string) => void;
  onTileLoadSuccess?: () => void;
}

const DEG_TO_RAD = Math.PI / 180;
/** Equatorial meters per pixel at Web Mercator zoom 0 (2 * pi * 6378137 / 256) */
const EQUATOR_METERS_PER_PIXEL_Z0 = 156543.03392804097;

/**
 * 4-direction oblique-weighted azimuth offsets relative to primary sun azimuth.
 * At default 315° (NW), lights sit at 315° (NW), 270° (W), 0° (N), and 225° (SW),
 * preserving bright NW / shaded SE orientation while resolving NW–SE ridges cleanly.
 */
const MULTIDIRECTIONAL_OFFSETS: ReadonlyArray<{ deltaDeg: number; weight: number }> = [
  { deltaDeg: 0, weight: 0.46 },
  { deltaDeg: -45, weight: 0.24 },
  { deltaDeg: 45, weight: 0.2 },
  { deltaDeg: -90, weight: 0.1 },
];

/**
 * Decodes real elevation in meters from AWS / Mapzen Terrarium RGB encoding:
 * Elevation (m) = R * 256 + G + B / 256 - 32768
 */
export function decodeTerrariumElevationMeters(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Classifies an official elevation value (m s.n.m.) into the 8-band
 * hypsometric symbology. Negative elevations (< 0 m) represent ocean/bathymetry
 * and are colored neutrally without inventing land elevation.
 */
export function classifyHypsometricRgb(elevationMeters: number): [number, number, number] {
  if (!Number.isFinite(elevationMeters) || elevationMeters < 0) {
    return HYPSOMETRIC_SEA_RGB;
  }
  for (const band of HYPSOMETRIC_ELEVATION_BANDS) {
    if (band.maxMeters === null) {
      if (elevationMeters >= band.minMeters) return band.rgb;
    } else if (elevationMeters >= band.minMeters && elevationMeters < band.maxMeters) {
      return band.rgb;
    }
  }
  return HYPSOMETRIC_ELEVATION_BANDS[HYPSOMETRIC_ELEVATION_BANDS.length - 1].rgb;
}

/**
 * Computes real Web Mercator ground resolution (meters per pixel) for a specific
 * tile (z, y) and pixel row inside that tile, accounting for latitude compression.
 */
export function metersPerPixelAtTileRow(
  z: number,
  y: number,
  row: number,
  tileHeight = 256,
): number {
  const n = Math.pow(2, z);
  const mercatorY = y + (row + 0.5) / tileHeight;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * mercatorY) / n)));
  return Math.max(0.25, (EQUATOR_METERS_PER_PIXEL_Z0 * Math.cos(latRad)) / n);
}

/**
 * Normalizes HillshadeConfig values into safe physical cartographic ranges.
 */
export function normalizeHillshadeConfig(
  config?: Partial<HillshadeConfig>,
): HillshadeConfig {
  const rawAz = Number.isFinite(config?.azimuthDeg)
    ? (config!.azimuthDeg as number)
    : DEFAULT_HILLSHADE_CONFIG.azimuthDeg;
  const azimuthDeg = ((rawAz % 360) + 360) % 360;

  const rawAlt = Number.isFinite(config?.altitudeDeg)
    ? (config!.altitudeDeg as number)
    : DEFAULT_HILLSHADE_CONFIG.altitudeDeg;
  const altitudeDeg = Math.max(10, Math.min(90, rawAlt));

  const rawZ = Number.isFinite(config?.verticalExaggeration)
    ? (config!.verticalExaggeration as number)
    : DEFAULT_HILLSHADE_CONFIG.verticalExaggeration;
  const verticalExaggeration = Math.max(0.25, Math.min(8, rawZ));

  const rawContrast = Number.isFinite(config?.contrast)
    ? (config!.contrast as number)
    : DEFAULT_HILLSHADE_CONFIG.contrast;
  const contrast = Math.max(0.4, Math.min(2.5, rawContrast));

  return {
    azimuthDeg,
    altitudeDeg,
    verticalExaggeration,
    contrast,
    multidirectional: Boolean(config?.multidirectional),
  };
}

/**
 * Computes exact Horn (1981) / GDAL-equivalent Lambertian hillshade illumination in [0, 1]
 * using true cartographic East-North-Up gradients:
 *   - dzdx: elevation change per meter going East (+X)
 *   - dzdyNorth: elevation change per meter going North (+Y)
 *
 * Surface normal n = (-p, -q, 1) / sqrt(1 + p^2 + q^2), where p = zFactor * dzdx, q = zFactor * dzdyNorth.
 * Compass aspect (clockwise from North): atan2(-p, -q).
 * Sun unit vector for compass azimuth A and solar altitude h (zenith = 90° - h):
 *   s = (cos(h)*sin(A), cos(h)*cos(A), sin(h)).
 * Illumination = max(0, cos(zenith)*cos(slope) + sin(zenith)*sin(slope)*cos(A - aspect))
 *              = max(0, (s_U - p*s_E - q*s_N) / sqrt(1 + p^2 + q^2)).
 *
 * Slopes facing the sun (e.g. NW flank with azimuth 315°) produce bright values (> sin(h)),
 * flat terrain produces sin(h) (~0.707 at 45°), and opposite slopes (SE) produce dark values (< sin(h)).
 */
export function computeHornHillshadeIllumination(
  dzdx: number,
  dzdyNorth: number,
  config: HillshadeConfig = DEFAULT_HILLSHADE_CONFIG,
): {
  illumination: number;
  slopeRad: number;
  aspectCompassRad: number;
} {
  const p = config.verticalExaggeration * dzdx;
  const q = config.verticalExaggeration * dzdyNorth;
  const gradMag = Math.hypot(p, q);
  const slopeRad = Math.atan(gradMag);

  // Downslope compass direction (0 = North, pi/2 = East, pi = South, 3pi/2 = West, 7pi/4 = NW)
  let aspectCompassRad = gradMag > 0 ? Math.atan2(-p, -q) : 0;
  if (aspectCompassRad < 0) aspectCompassRad += 2 * Math.PI;

  const altRad = config.altitudeDeg * DEG_TO_RAD;
  const zenithRad = Math.PI / 2 - altRad;
  const cosZenith = Math.cos(zenithRad); // = sin(altitude)
  const sinZenith = Math.sin(zenithRad); // = cos(altitude)
  const cosSlope = Math.cos(slopeRad);
  const sinSlope = Math.sin(slopeRad);

  let rawIllum: number;
  if (config.multidirectional) {
    let weightedSum = 0;
    for (const light of MULTIDIRECTIONAL_OFFSETS) {
      const azRad = (((config.azimuthDeg + light.deltaDeg) % 360) + 360) % 360 * DEG_TO_RAD;
      const directional =
        cosZenith * cosSlope + sinZenith * sinSlope * Math.cos(azRad - aspectCompassRad);
      weightedSum += light.weight * Math.max(0, directional);
    }
    rawIllum = weightedSum;
  } else {
    const azRad = config.azimuthDeg * DEG_TO_RAD;
    rawIllum = Math.max(
      0,
      cosZenith * cosSlope + sinZenith * sinSlope * Math.cos(azRad - aspectCompassRad),
    );
  }

  // Contrast adjustment pivoted strictly around flat-terrain illumination (sin(altitude))
  // so flat plains remain stable and tones are never artificially inverted.
  const flatIllum = cosZenith;
  const adjusted =
    config.contrast === 1
      ? rawIllum
      : flatIllum + (rawIllum - flatIllum) * config.contrast;

  return {
    illumination: Math.max(0, Math.min(1, adjusted)),
    slopeRad,
    aspectCompassRad,
  };
}

/**
 * Renders real Terrarium DEM pixels into a 256x256 RGBA buffer using either:
 *  - 'hypsometric': 8-band altitudinal classification with corrected Horn hillshade modulation
 *  - 'hillshade': pure grayscale terrain hillshade matching GDAL/QGIS illumination geometry
 */
export function renderDemTilePixels(
  srcRgba: Uint8ClampedArray,
  width: number,
  height: number,
  z: number,
  y: number,
  mode: TerrainRenderMode,
  hillshadeEnabled: boolean,
  hillshadeConfigInput?: Partial<HillshadeConfig>,
): Uint8ClampedArray {
  const count = width * height;
  const elevations = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const idx = i * 4;
    elevations[i] = decodeTerrariumElevationMeters(
      srcRgba[idx],
      srcRgba[idx + 1],
      srcRgba[idx + 2],
    );
  }

  const out = new Uint8ClampedArray(count * 4);
  const needShade = mode === 'hillshade' || hillshadeEnabled;
  const config = normalizeHillshadeConfig(hillshadeConfigInput);

  // Precompute solar directional vectors in East-North-Up (ENU) coordinates for fast per-pixel shading
  const altRad = config.altitudeDeg * DEG_TO_RAD;
  const sinAlt = Math.sin(altRad);
  const cosAlt = Math.cos(altRad);

  const primaryAzRad = config.azimuthDeg * DEG_TO_RAD;
  const sE = cosAlt * Math.sin(primaryAzRad);
  const sN = cosAlt * Math.cos(primaryAzRad);
  const sU = sinAlt;

  const multiLights = config.multidirectional
    ? MULTIDIRECTIONAL_OFFSETS.map((item) => {
        const azRad = ((((config.azimuthDeg + item.deltaDeg) % 360) + 360) % 360) * DEG_TO_RAD;
        return {
          sE: cosAlt * Math.sin(azRad),
          sN: cosAlt * Math.cos(azRad),
          sU: sinAlt,
          weight: item.weight,
        };
      })
    : null;

  const zFactor = config.verticalExaggeration;
  const contrast = config.contrast;

  for (let row = 0; row < height; row += 1) {
    const rNorth = row > 0 ? row - 1 : 0;
    const rSouth = row < height - 1 ? row + 1 : height - 1;
    const cellMeters = metersPerPixelAtTileRow(z, y, row, height);
    // One-sided stencil on 1px tile edges spans 1 cell instead of 2 cells
    const dyDenom = (row === 0 || row === height - 1 ? 4 : 8) * cellMeters;

    for (let col = 0; col < width; col += 1) {
      const idx = row * width + col;
      const outIdx = idx * 4;
      const elev = elevations[idx];

      let shade = sinAlt;
      if (needShade && elev >= 0) {
        const cWest = col > 0 ? col - 1 : 0;
        const cEast = col < width - 1 ? col + 1 : width - 1;
        const dxDenom = (col === 0 || col === width - 1 ? 4 : 8) * cellMeters;

        // 3x3 Horn neighborhood: row decreases North (a,b,c) and increases South (g,h,i)
        const a = elevations[rNorth * width + cWest];
        const b = elevations[rNorth * width + col];
        const c = elevations[rNorth * width + cEast];
        const d = elevations[row * width + cWest];
        const f = elevations[row * width + cEast];
        const g = elevations[rSouth * width + cWest];
        const h = elevations[rSouth * width + col];
        const iVal = elevations[rSouth * width + cEast];

        // Cartographic gradients: +X is East, +Y is North
        const dzdx = (c + 2 * f + iVal - (a + 2 * d + g)) / dxDenom;
        const dzdyNorth = (a + 2 * b + c - (g + 2 * h + iVal)) / dyDenom;

        const p = zFactor * dzdx;
        const q = zFactor * dzdyNorth;
        const invNorm = 1 / Math.sqrt(1 + p * p + q * q);

        let rawShade: number;
        if (multiLights) {
          let weighted = 0;
          for (let k = 0; k < multiLights.length; k += 1) {
            const light = multiLights[k];
            const dot = (light.sU - p * light.sE - q * light.sN) * invNorm;
            if (dot > 0) weighted += light.weight * dot;
          }
          rawShade = weighted;
        } else {
          const dot = (sU - p * sE - q * sN) * invNorm;
          rawShade = dot > 0 ? dot : 0;
        }

        const adjusted =
          contrast === 1 ? rawShade : sinAlt + (rawShade - sinAlt) * contrast;
        shade = adjusted < 0 ? 0 : adjusted > 1 ? 1 : adjusted;
      }

      if (mode === 'hillshade') {
        if (elev < 0) {
          // Flat ocean/water surface without bathymetric mountain shading
          out[outIdx] = 220;
          out[outIdx + 1] = 232;
          out[outIdx + 2] = 240;
          out[outIdx + 3] = 255;
        } else {
          // Pure linear GDAL-standard grayscale: sunlit slopes bright (up to 255), opposite slopes dark (down to 0)
          const lum = Math.round(shade * 255);
          out[outIdx] = lum;
          out[outIdx + 1] = lum;
          out[outIdx + 2] = lum;
          out[outIdx + 3] = 255;
        }
      } else {
        const [baseR, baseG, baseB] = classifyHypsometricRgb(elev);
        if (hillshadeEnabled && elev >= 0) {
          // Same corrected relief shading applied cleanly around flat illumination sin(alt)
          // Flat terrain keeps factor = 1.0 (exact official band color); sunlit slopes brighten; opposite slopes darken
          const delta = shade - sinAlt;
          const factor = Math.max(0.32, Math.min(1.32, 1 + delta * 0.95));
          out[outIdx] = Math.max(0, Math.min(255, Math.round(baseR * factor)));
          out[outIdx + 1] = Math.max(0, Math.min(255, Math.round(baseG * factor)));
          out[outIdx + 2] = Math.max(0, Math.min(255, Math.round(baseB * factor)));
          out[outIdx + 3] = 255;
        } else {
          out[outIdx] = baseR;
          out[outIdx + 1] = baseG;
          out[outIdx + 2] = baseB;
          out[outIdx + 3] = 255;
        }
      }
    }
  }

  return out;
}

function hillshadeConfigEquals(a: HillshadeConfig, b: HillshadeConfig): boolean {
  return (
    a.azimuthDeg === b.azimuthDeg &&
    a.altitudeDeg === b.altitudeDeg &&
    a.verticalExaggeration === b.verticalExaggeration &&
    a.contrast === b.contrast &&
    a.multidirectional === b.multidirectional
  );
}

// Shared bounded in-memory cache of decoded source DEM images for instant hillshade/parameter updates
const MAX_CACHED_DEM_TILES = 160;
const demImageCache = new Map<string, HTMLImageElement>();

function cacheDemImage(key: string, img: HTMLImageElement): void {
  if (demImageCache.size >= MAX_CACHED_DEM_TILES) {
    const oldestKey = demImageCache.keys().next().value;
    if (oldestKey) demImageCache.delete(oldestKey);
  }
  demImageCache.set(key, img);
}

/**
 * Leaflet Canvas GridLayer that renders real public HTTPS Terrarium DEM tiles
 * as either an 8-band Hypsometric Relief map (with optional hillshade) or pure Hillshade.
 * Never simulates elevation if a DEM tile fails to load.
 */
export class TerrainDemGridLayer extends L.GridLayer {
  private mode: TerrainRenderMode;
  private hillshadeEnabled: boolean;
  private hillshadeConfig: HillshadeConfig;
  private demUrlTemplate: string;
  private onTileLoadError?: (message: string) => void;
  private onTileLoadSuccess?: () => void;
  private consecutiveErrors = 0;

  constructor(options: TerrainDemLayerOptions) {
    super({
      tileSize: 256,
      maxNativeZoom: 14,
      maxZoom: 18,
      ...options,
    });
    this.mode = options.mode;
    this.hillshadeEnabled = options.hillshadeEnabled ?? true;
    this.hillshadeConfig = normalizeHillshadeConfig(options.hillshadeConfig);
    this.demUrlTemplate = options.demUrlTemplate ?? PUBLIC_TERRARIUM_DEM_URL;
    this.onTileLoadError = options.onTileLoadError;
    this.onTileLoadSuccess = options.onTileLoadSuccess;
  }

  public setRenderConfig(
    mode: TerrainRenderMode,
    hillshadeEnabled: boolean,
    hillshadeConfig?: HillshadeConfig,
  ): void {
    const nextConfig = hillshadeConfig
      ? normalizeHillshadeConfig(hillshadeConfig)
      : this.hillshadeConfig;
    const changed =
      this.mode !== mode ||
      this.hillshadeEnabled !== hillshadeEnabled ||
      !hillshadeConfigEquals(this.hillshadeConfig, nextConfig);
    this.mode = mode;
    this.hillshadeEnabled = hillshadeEnabled;
    this.hillshadeConfig = nextConfig;
    if (changed) {
      this.redraw();
    }
  }

  private drawFromImage(
    img: HTMLImageElement,
    canvas: HTMLCanvasElement,
    coords: L.Coords,
  ): void {
    const size = this.getTileSize();
    canvas.width = size.x;
    canvas.height = size.y;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, size.x, size.y);
    let srcData: ImageData;
    try {
      srcData = ctx.getImageData(0, 0, size.x, size.y);
    } catch {
      ctx.clearRect(0, 0, size.x, size.y);
      this.onTileLoadError?.(
        'No fue posible leer los píxeles de elevación del MDT debido a restricciones CORS del navegador.',
      );
      return;
    }

    const rendered = renderDemTilePixels(
      srcData.data,
      size.x,
      size.y,
      coords.z,
      coords.y,
      this.mode,
      this.hillshadeEnabled,
      this.hillshadeConfig,
    );

    const outImage = ctx.createImageData(size.x, size.y);
    outImage.data.set(rendered);
    ctx.putImageData(outImage, 0, 0);
  }

  protected createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    const size = this.getTileSize();
    canvas.width = size.x;
    canvas.height = size.y;
    canvas.setAttribute('data-geosocial-dem-tile', `${coords.z}/${coords.x}/${coords.y}`);

    const maxIndex = Math.pow(2, coords.z);
    if (coords.y < 0 || coords.y >= maxIndex) {
      done(undefined, canvas);
      return canvas;
    }

    const wrappedX = ((coords.x % maxIndex) + maxIndex) % maxIndex;
    const tileKey = `${coords.z}/${wrappedX}/${coords.y}`;
    const cached = demImageCache.get(tileKey);

    if (cached) {
      this.drawFromImage(cached, canvas, coords);
      this.consecutiveErrors = 0;
      this.onTileLoadSuccess?.();
      setTimeout(() => done(undefined, canvas), 0);
      return canvas;
    }

    const url = this.demUrlTemplate
      .replace('{z}', String(coords.z))
      .replace('{x}', String(wrappedX))
      .replace('{y}', String(coords.y));

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      cacheDemImage(tileKey, img);
      this.drawFromImage(img, canvas, coords);
      this.consecutiveErrors = 0;
      this.onTileLoadSuccess?.();
      done(undefined, canvas);
    };

    img.onerror = () => {
      // Strictly never simulate or invent elevations when a DEM tile is unavailable
      this.consecutiveErrors += 1;
      if (this.consecutiveErrors >= 2) {
        this.onTileLoadError?.(
          'No se pudieron descargar las teselas reales de elevación (MDT). Seleccione otro mapa base disponible.',
        );
      }
      done(new Error(`DEM tile unavailable: ${tileKey}`), canvas);
    };

    img.src = url;
    return canvas;
  }
}
