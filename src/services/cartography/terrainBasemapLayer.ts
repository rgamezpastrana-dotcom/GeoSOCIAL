import L from 'leaflet';
import {
  HYPSOMETRIC_ELEVATION_BANDS,
  HYPSOMETRIC_SEA_RGB,
  PUBLIC_TERRARIUM_DEM_URL,
} from '../../config';

export type TerrainRenderMode = 'hypsometric' | 'hillshade';

export interface TerrainDemLayerOptions extends L.GridLayerOptions {
  mode: TerrainRenderMode;
  hillshadeEnabled?: boolean;
  demUrlTemplate?: string;
  onTileLoadError?: (message: string) => void;
  onTileLoadSuccess?: () => void;
}

/**
 * Decodes real elevation in meters from Mapzen Terrarium RGB encoding:
 * elevation (m) = (R * 256 + G + B / 256) - 32768
 */
export function decodeTerrariumElevationMeters(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Classifies an official elevation value (m s.n.m.) into the requested 8-band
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
 * Computes Web Mercator ground resolution (meters per pixel) at a given tile Z and Y.
 */
function metersPerPixelAtTile(z: number, y: number): number {
  const n = Math.pow(2, z);
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
  return Math.max(1, (156543.03392 * Math.cos(latRad)) / n);
}

/**
 * Renders real Terrarium DEM pixels into a 256x256 RGBA buffer using either:
 *  - 'hypsometric': 8-band altitudinal classification with optional Horn hillshade blending
 *  - 'hillshade': pure grayscale terrain hillshade (azimuth 315° NW, altitude 45°)
 */
export function renderDemTilePixels(
  srcRgba: Uint8ClampedArray,
  width: number,
  height: number,
  z: number,
  y: number,
  mode: TerrainRenderMode,
  hillshadeEnabled: boolean,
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

  // Illumination parameters: NW sun (azimuth 315°), elevation 45°
  const zenithRad = (45 * Math.PI) / 180;
  const azimuthRad = (315 * Math.PI) / 180;
  const cosZenith = Math.cos(zenithRad);
  const sinZenith = Math.sin(zenithRad);

  // Subtle vertical exaggeration tuned by zoom so continental and local Mexican relief stay legible
  const zFactor = z <= 5 ? 3.2 : z <= 8 ? 2.2 : z <= 11 ? 1.5 : 1.15;
  const cellSizeMeters = metersPerPixelAtTile(z, y);
  const eightCell = 8 * cellSizeMeters;

  for (let row = 0; row < height; row += 1) {
    const rUp = row > 0 ? row - 1 : 0;
    const rDn = row < height - 1 ? row + 1 : height - 1;

    for (let col = 0; col < width; col += 1) {
      const idx = row * width + col;
      const outIdx = idx * 4;
      const elev = elevations[idx];

      let shade = 0.72; // neutral diffuse light when shading is disabled
      if (needShade) {
        if (elev < 0) {
          // Flat water surface (do not shade bathymetric ocean floor as land mountains)
          shade = 0.88;
        } else {
          const cLt = col > 0 ? col - 1 : 0;
          const cRt = col < width - 1 ? col + 1 : width - 1;

          const a = elevations[rUp * width + cLt];
          const b = elevations[rUp * width + col];
          const c = elevations[rUp * width + cRt];
          const d = elevations[row * width + cLt];
          const f = elevations[row * width + cRt];
          const g = elevations[rDn * width + cLt];
          const h = elevations[rDn * width + col];
          const iVal = elevations[rDn * width + cRt];

          // Horn's 3x3 finite difference gradient
          const dzdx = (c + 2 * f + iVal - (a + 2 * d + g)) / eightCell;
          const dzdy = (g + 2 * h + iVal - (a + 2 * b + c)) / eightCell;

          const slopeRad = Math.atan(zFactor * Math.sqrt(dzdx * dzdx + dzdy * dzdy));
          let aspectRad = Math.atan2(dzdy, -dzdx);
          if (aspectRad < 0) aspectRad += 2 * Math.PI;

          const rawShade =
            cosZenith * Math.cos(slopeRad) +
            sinZenith * Math.sin(slopeRad) * Math.cos(azimuthRad - aspectRad);

          shade = Math.max(0, Math.min(1, rawShade));
        }
      }

      if (mode === 'hillshade') {
        if (elev < 0) {
          // Subtle cool water tint so Mexico's coastline reads cleanly in hillshade mode
          out[outIdx] = 224;
          out[outIdx + 1] = 234;
          out[outIdx + 2] = 240;
          out[outIdx + 3] = 255;
        } else {
          // Crisp cartographic relief luminance (range 68..252)
          const lum = Math.round(68 + shade * 184);
          out[outIdx] = lum;
          out[outIdx + 1] = lum;
          out[outIdx + 2] = Math.min(255, lum + 3);
          out[outIdx + 3] = 255;
        }
      } else {
        const [baseR, baseG, baseB] = classifyHypsometricRgb(elev);
        if (hillshadeEnabled && elev >= 0) {
          // Physically balanced shading modulation preserving true band hues
          const factor = 0.62 + shade * 0.52;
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

// Shared bounded in-memory cache of decoded source DEM images for instant hillshade/mode toggles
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
    this.demUrlTemplate = options.demUrlTemplate ?? PUBLIC_TERRARIUM_DEM_URL;
    this.onTileLoadError = options.onTileLoadError;
    this.onTileLoadSuccess = options.onTileLoadSuccess;
  }

  public setRenderConfig(mode: TerrainRenderMode, hillshadeEnabled: boolean): void {
    const changed = this.mode !== mode || this.hillshadeEnabled !== hillshadeEnabled;
    this.mode = mode;
    this.hillshadeEnabled = hillshadeEnabled;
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
