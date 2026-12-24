import {
  HYPSOMETRIC_ELEVATION_BANDS,
  PUBLIC_TERRARIUM_DEM_URL,
  type BasemapOption,
  type HillshadeConfig,
} from '../../config';
import { renderDemTilePixels } from '../cartography/terrainBasemapLayer';
import { CLASSIFICATION_METHODS } from '../statistics';
import type {
  CartographicLayerId,
  CensusCellStatus,
  ClassBreak,
  ClassificationMethod,
  FeatureBBox,
  GeoJsonGeometry,
  GeometricLayerId,
  IndexedGeoFeature,
  IndicatorDefinition,
  LayerVisualSettings,
  LoadedCartographicAsset,
  MapExtentSnapshot,
  PdfOrientation,
  TerritorialFilter,
} from '../../types';

/** [westLng, southLat, eastLng, northLat] */
type WsenBBox = [number, number, number, number];

function featureBBoxToWsen(fb: FeatureBBox): WsenBBox {
  // FeatureBBox is [minLat, minLng, maxLat, maxLng]
  return [fb[1], fb[0], fb[3], fb[2]];
}

function resolveColorForValue(val: number, breaks: ClassBreak[]): string | null {
  if (breaks.length === 0 || !Number.isFinite(val)) return null;
  if (breaks[0]?.isOfficialGrade) {
    const code = Math.round(val);
    const exact = breaks.find((b) => b.min === code);
    return exact ? exact.color : null;
  }
  for (let i = 0; i < breaks.length; i += 1) {
    const b = breaks[i];
    const isLast = i === breaks.length - 1;
    if (
      b.min === b.max
        ? val === b.min
        : isLast
          ? val >= b.min && val <= b.max
          : val >= b.min && val < b.max
    ) {
      return b.color;
    }
  }
  if (val < breaks[0].min) return breaks[0].color;
  return breaks[breaks.length - 1].color;
}

export interface PdfMapComposeInput {
  orientation: PdfOrientation;
  filter: TerritorialFilter;
  scopeLabel: string;
  indicator: IndicatorDefinition;
  effectiveUnit: string;
  classificationMethod: ClassificationMethod;
  classBreaks: ClassBreak[];
  valueLookup: Record<string, number | null>;
  cellStatusLookup: Record<string, CensusCellStatus>;
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>;
  layerSettings: Record<CartographicLayerId, LayerVisualSettings>;
  selectedCvegeo: string | null;
  selectedGeoFeature: IndexedGeoFeature | null;
  post2020MunicipalitySet: Set<string>;
  incompatibleMapCvegeos?: Set<string>;
  partialCoverageNotice?: string | null;
  activeBasemap: BasemapOption;
  basemapOpacity: number;
  hypsometricHillshadeEnabled: boolean;
  hillshadeConfig: HillshadeConfig;
  cartographyEditionLabel: string;
  sourceLabel?: string;
  isSurveySource?: boolean;
  localityCoverageNote?: string | null;
  mapExtent: MapExtentSnapshot | null;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface PdfMapComposeResult {
  dataUrl: string;
  width: number;
  height: number;
  usedNeutralFallback: boolean;
  corsNotice: string | null;
  boundsUsed: WsenBBox;
  scaleText: string;
}

const MEXICO_FALLBACK_BBOX: WsenBBox = [-118.4, 14.4, -86.5, 32.8];
const MAX_MERCATOR_LAT = 85.05112878;

function clampLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

function lngToMercX(lng: number): number {
  return (lng + 180) / 360;
}

function latToMercY(lat: number): number {
  const rad = (clampLat(lat) * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

function mercXToLng(mx: number): number {
  return mx * 360 - 180;
}

function mercYToLat(my: number): number {
  const n = Math.PI - 2 * Math.PI * my;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Generación cancelada por el usuario.', 'AbortError');
  }
}

function mergeBBoxes(boxes: WsenBBox[]): WsenBBox | null {
  if (boxes.length === 0) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [w, s, e, n] of boxes) {
    if (!Number.isFinite(w) || !Number.isFinite(s) || !Number.isFinite(e) || !Number.isFinite(n)) {
      continue;
    }
    if (w < minLng) minLng = w;
    if (s < minLat) minLat = s;
    if (e > maxLng) maxLng = e;
    if (n > maxLat) maxLat = n;
  }
  if (!Number.isFinite(minLng)) return null;
  return [minLng, minLat, maxLng, maxLat];
}

function expandBBox(bbox: WsenBBox, padFraction = 0.06): WsenBBox {
  const [w, s, e, n] = bbox;
  const dx = Math.max(0.02, e - w) * padFraction;
  const dy = Math.max(0.02, n - s) * padFraction;
  return [w - dx, Math.max(-84, s - dy), e + dx, Math.min(84, n + dy)];
}

function resolveTargetBounds(input: PdfMapComposeInput): WsenBBox {
  const { mapExtent, selectedGeoFeature, filter, mapLayers } = input;
  if (
    mapExtent &&
    Number.isFinite(mapExtent.west) &&
    Number.isFinite(mapExtent.south) &&
    Number.isFinite(mapExtent.east) &&
    Number.isFinite(mapExtent.north) &&
    mapExtent.east > mapExtent.west &&
    mapExtent.north > mapExtent.south
  ) {
    return [mapExtent.west, mapExtent.south, mapExtent.east, mapExtent.north];
  }

  if (selectedGeoFeature?.bbox) {
    return expandBBox(featureBBoxToWsen(selectedGeoFeature.bbox), 0.25);
  }

  if (filter.cveEnt) {
    const stateFeat = mapLayers.entidades?.indexedFeatures.find(
      (f) => f.cvegeo === filter.cveEnt,
    );
    if (stateFeat?.bbox) return expandBBox(featureBBoxToWsen(stateFeat.bbox), 0.1);
  }

  const entBoxes = (mapLayers.entidades?.indexedFeatures ?? []).map((f) =>
    featureBBoxToWsen(f.bbox),
  );
  const allMexico = mergeBBoxes(entBoxes);
  return allMexico ? expandBBox(allMexico, 0.04) : MEXICO_FALLBACK_BBOX;
}

interface MercatorViewport {
  x: number;
  y: number;
  width: number;
  height: number;
  minMx: number;
  maxMx: number;
  minMy: number;
  maxMy: number;
  toCanvasX: (lng: number) => number;
  toCanvasY: (lat: number) => number;
  bbox: WsenBBox;
}

function createMercatorViewport(
  targetBBox: WsenBBox,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
): MercatorViewport {
  const rawMinMx = lngToMercX(targetBBox[0]);
  const rawMaxMx = lngToMercX(targetBBox[2]);
  const rawMinMy = latToMercY(targetBBox[3]); // north has smaller mercator Y
  const rawMaxMy = latToMercY(targetBBox[1]); // south has larger mercator Y

  const spanX = Math.max(1e-6, rawMaxMx - rawMinMx);
  const spanY = Math.max(1e-6, rawMaxMy - rawMinMy);
  const centerX = (rawMinMx + rawMaxMx) / 2;
  const centerY = (rawMinMy + rawMaxMy) / 2;

  const rectAspect = rectW / rectH;
  const dataAspect = spanX / spanY;

  let finalSpanX = spanX;
  let finalSpanY = spanY;
  if (dataAspect > rectAspect) {
    finalSpanY = spanX / rectAspect;
  } else {
    finalSpanX = spanY * rectAspect;
  }

  const minMx = centerX - finalSpanX / 2;
  const maxMx = centerX + finalSpanX / 2;
  const minMy = centerY - finalSpanY / 2;
  const maxMy = centerY + finalSpanY / 2;

  return {
    x: rectX,
    y: rectY,
    width: rectW,
    height: rectH,
    minMx,
    maxMx,
    minMy,
    maxMy,
    toCanvasX: (lng: number) => rectX + ((lngToMercX(lng) - minMx) / (maxMx - minMx)) * rectW,
    toCanvasY: (lat: number) => rectY + ((latToMercY(lat) - minMy) / (maxMy - minMy)) * rectH,
    bbox: [mercXToLng(minMx), mercYToLat(maxMy), mercXToLng(maxMx), mercYToLat(minMy)],
  };
}

function loadImageWithTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onAbort = () => {
      img.src = '';
      finish(null);
    };

    const timer = window.setTimeout(() => {
      img.src = '';
      finish(null);
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function isImageCorsReadable(img: HTMLImageElement): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const pctx = probe.getContext('2d');
    if (!pctx) return false;
    pctx.drawImage(img, 0, 0, 2, 2);
    pctx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

async function renderBasemapIntoViewport(
  ctx: CanvasRenderingContext2D,
  vp: MercatorViewport,
  input: PdfMapComposeInput,
): Promise<{ usedNeutralFallback: boolean; corsNotice: string | null }> {
  const { activeBasemap, basemapOpacity, hypsometricHillshadeEnabled, hillshadeConfig, signal } =
    input;
  const timeoutMs = input.timeoutMs ?? 5000;

  // Neutral editorial ocean/land backdrop always drawn first
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(vp.x, vp.y, vp.width, vp.height);

  if (activeBasemap.kind === 'none' || basemapOpacity <= 0.01) {
    return { usedNeutralFallback: false, corsNotice: null };
  }

  // OpenFreeMap WebGL vector basemap: composite clean GL canvas snapshot if provided and aligned
  if (activeBasemap.kind === 'vector') {
    const dataUrl = input.mapExtent?.basemapCanvasDataUrl;
    if (!dataUrl) {
      return {
        usedNeutralFallback: true,
        corsNotice: `El mapa base vectorial «${activeBasemap.label}» no estuvo disponible para lectura directa; se aplicó composición vectorial limpia sobre fondo neutro conservando polígonos, simbología y leyenda.`,
      };
    }
    const img = await loadImageWithTimeout(dataUrl, Math.min(2000, timeoutMs), signal);
    checkAborted(signal);
    if (!img || !isImageCorsReadable(img)) {
      return {
        usedNeutralFallback: true,
        corsNotice: `Restricción de lectura WebGL/CORS en «${activeBasemap.label}»; se exportó cartografía vectorial editorial sobre fondo neutro.`,
      };
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.width, vp.height);
    ctx.clip();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, basemapOpacity));

    // Cover-fit preserving image aspect ratio without distortion
    const imgRatio = img.width / img.height;
    const vpRatio = vp.width / vp.height;
    let drawW = vp.width;
    let drawH = vp.height;
    let drawX = vp.x;
    let drawY = vp.y;
    if (imgRatio > vpRatio) {
      drawH = vp.height;
      drawW = drawH * imgRatio;
      drawX = vp.x - (drawW - vp.width) / 2;
    } else {
      drawW = vp.width;
      drawH = drawW / imgRatio;
      drawY = vp.y - (drawH - vp.height) / 2;
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();
    return { usedNeutralFallback: false, corsNotice: null };
  }

  // Raster XYZ (OSM / OpenTopoMap) or Real Terrarium DEM (Hypsometric / Hillshade)
  const isDem =
    activeBasemap.kind === 'terrain-hypsometric' || activeBasemap.kind === 'terrain-hillshade';
  const urlTemplate = isDem ? PUBLIC_TERRARIUM_DEM_URL : activeBasemap.url;
  if (!urlTemplate) {
    return { usedNeutralFallback: true, corsNotice: null };
  }

  // Pick crisp native tile zoom so tile count stays reasonable (<= 36 tiles) and sharp
  const idealZoom = Math.round(Math.log2(vp.width / (256 * (vp.maxMx - vp.minMx))));
  const maxAllowedZoom = isDem ? 11 : Math.min(14, activeBasemap.maxZoom);
  let z = Math.max(4, Math.min(maxAllowedZoom, idealZoom));
  let nTiles = Math.pow(2, z);
  let minTx = Math.floor(vp.minMx * nTiles);
  let maxTx = Math.floor(vp.maxMx * nTiles);
  let minTy = Math.max(0, Math.floor(vp.minMy * nTiles));
  let maxTy = Math.min(nTiles - 1, Math.floor(vp.maxMy * nTiles));

  while ((maxTx - minTx + 1) * (maxTy - minTy + 1) > 42 && z > 4) {
    z -= 1;
    nTiles = Math.pow(2, z);
    minTx = Math.floor(vp.minMx * nTiles);
    maxTx = Math.floor(vp.maxMx * nTiles);
    minTy = Math.max(0, Math.floor(vp.minMy * nTiles));
    maxTy = Math.min(nTiles - 1, Math.floor(vp.maxMy * nTiles));
  }

  const subdomains = activeBasemap.subdomains ?? 'abc';
  const jobs: Array<{ tx: number; ty: number; url: string }> = [];
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const wrappedX = ((tx % nTiles) + nTiles) % nTiles;
      const sub = subdomains[(Math.abs(tx + ty)) % subdomains.length] ?? 'a';
      const url = urlTemplate
        .replace('{s}', sub)
        .replace('{z}', String(z))
        .replace('{x}', String(wrappedX))
        .replace('{y}', String(ty));
      jobs.push({ tx, ty, url });
    }
  }

  const loaded = await Promise.all(
    jobs.map(async (job) => {
      const img = await loadImageWithTimeout(job.url, timeoutMs, signal);
      return { ...job, img };
    }),
  );
  checkAborted(signal);

  const validReadable = loaded.filter((t) => t.img && isImageCorsReadable(t.img));
  if (validReadable.length === 0) {
    return {
      usedNeutralFallback: true,
      corsNotice: `Las teselas del mapa base «${activeBasemap.label}» no permitieron lectura CORS o superaron el tiempo de espera; se generó el mapa temático vectorial sobre fondo neutro conservando polígonos, simbología, escala y leyenda.`,
    };
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.width, vp.height);
  ctx.clip();
  ctx.globalAlpha = Math.max(0.1, Math.min(1, basemapOpacity));

  const demScratch = isDem ? document.createElement('canvas') : null;
  if (demScratch) {
    demScratch.width = 256;
    demScratch.height = 256;
  }
  const demCtx = demScratch?.getContext('2d', { willReadFrequently: true }) ?? null;

  for (const tile of validReadable) {
    const tileMinMx = tile.tx / nTiles;
    const tileMaxMx = (tile.tx + 1) / nTiles;
    const tileMinMy = tile.ty / nTiles;
    const tileMaxMy = (tile.ty + 1) / nTiles;

    const dx = vp.x + ((tileMinMx - vp.minMx) / (vp.maxMx - vp.minMx)) * vp.width;
    const dy = vp.y + ((tileMinMy - vp.minMy) / (vp.maxMy - vp.minMy)) * vp.height;
    const dw = ((tileMaxMx - tileMinMx) / (vp.maxMx - vp.minMx)) * vp.width;
    const dh = ((tileMaxMy - tileMinMy) / (vp.maxMy - vp.minMy)) * vp.height;

    if (isDem && demScratch && demCtx && tile.img) {
      demCtx.clearRect(0, 0, 256, 256);
      demCtx.drawImage(tile.img, 0, 0, 256, 256);
      try {
        const src = demCtx.getImageData(0, 0, 256, 256);
        const mode =
          activeBasemap.kind === 'terrain-hypsometric' ? 'hypsometric' : 'hillshade';
        const rendered = renderDemTilePixels(
          src.data,
          256,
          256,
          z,
          tile.ty,
          mode,
          hypsometricHillshadeEnabled,
          hillshadeConfig,
        );
        const outImg = demCtx.createImageData(256, 256);
        outImg.data.set(rendered);
        demCtx.putImageData(outImg, 0, 0);
        // +0.5 px overlap avoids subpixel hairline seams between scaled tiles
        ctx.drawImage(demScratch, dx, dy, dw + 0.6, dh + 0.6);
      } catch {
        // Ignore single corrupted DEM tile
      }
    } else if (tile.img) {
      ctx.drawImage(tile.img, dx, dy, dw + 0.6, dh + 0.6);
    }
  }

  ctx.restore();
  const partialMissing = validReadable.length < loaded.length * 0.5;
  return {
    usedNeutralFallback: false,
    corsNotice: partialMissing
      ? `Algunas teselas del mapa base «${activeBasemap.label}» no respondieron dentro del tiempo límite; las capas temáticas vectoriales se incluyeron completas.`
      : null,
  };
}

function traceRing(
  ctx: CanvasRenderingContext2D,
  ring: number[][],
  vp: MercatorViewport,
): void {
  if (ring.length < 2) return;
  ctx.moveTo(vp.toCanvasX(ring[0][0]), vp.toCanvasY(ring[0][1]));
  for (let i = 1; i < ring.length; i += 1) {
    ctx.lineTo(vp.toCanvasX(ring[i][0]), vp.toCanvasY(ring[i][1]));
  }
  ctx.closePath();
}

function traceGeometry(
  ctx: CanvasRenderingContext2D,
  geom: GeoJsonGeometry | null | undefined,
  vp: MercatorViewport,
): void {
  if (!geom || !geom.coordinates) return;
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as number[][][];
    for (const ring of rings) {
      traceRing(ctx, ring, vp);
    }
  } else if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as number[][][][];
    for (const poly of polys) {
      for (const ring of poly) {
        traceRing(ctx, ring, vp);
      }
    }
  } else if (geom.type === 'LineString') {
    const coords = geom.coordinates as number[][];
    if (coords.length >= 2) {
      ctx.moveTo(vp.toCanvasX(coords[0][0]), vp.toCanvasY(coords[0][1]));
      for (let i = 1; i < coords.length; i += 1) {
        ctx.lineTo(vp.toCanvasX(coords[i][0]), vp.toCanvasY(coords[i][1]));
      }
    }
  } else if (geom.type === 'MultiLineString') {
    const lines = geom.coordinates as number[][][];
    for (const line of lines) {
      if (line.length < 2) continue;
      ctx.moveTo(vp.toCanvasX(line[0][0]), vp.toCanvasY(line[0][1]));
      for (let i = 1; i < line.length; i += 1) {
        ctx.lineTo(vp.toCanvasX(line[i][0]), vp.toCanvasY(line[i][1]));
      }
    }
  }
}

function bboxIntersects(a: WsenBBox, b: WsenBBox): boolean {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function resolveFeatureFill(
  cvegeo: string,
  isPrimaryLevel: boolean,
  input: PdfMapComposeInput,
): { fill: string; opacityMultiplier: number; useDiagonalHatch: boolean } {
  if (!isPrimaryLevel) {
    return { fill: '#e2e8f0', opacityMultiplier: 0.14, useDiagonalHatch: false };
  }
  const isIncompatible =
    input.filter.level === 'municipio' &&
    Boolean(input.incompatibleMapCvegeos?.has(cvegeo));
  if (isIncompatible) {
    return { fill: '#e2e8f0', opacityMultiplier: 0.92, useDiagonalHatch: true };
  }
  const status = input.cellStatusLookup[cvegeo];
  if (status === 'confidential' || status === 'insufficient_sample') {
    return { fill: '#fef3c7', opacityMultiplier: 0.85, useDiagonalHatch: false };
  }
  const val = input.valueLookup[cvegeo];
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { fill: '#e2e8f0', opacityMultiplier: 0.65, useDiagonalHatch: false };
  }
  return {
    fill: resolveColorForValue(val, input.classBreaks) ?? '#cbd5e1',
    opacityMultiplier: 1,
    useDiagonalHatch: false,
  };
}

function createDiagonalHatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 10;
  tile.height = 10;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#e2e8f0';
  tctx.fillRect(0, 0, 10, 10);
  tctx.strokeStyle = '#64748b';
  tctx.lineWidth = 2;
  tctx.beginPath();
  tctx.moveTo(-2, 10);
  tctx.lineTo(10, -2);
  tctx.moveTo(0, 12);
  tctx.lineTo(12, 0);
  tctx.stroke();
  return ctx.createPattern(tile, 'repeat');
}

function drawPolygonLayer(
  ctx: CanvasRenderingContext2D,
  asset: LoadedCartographicAsset,
  layerId: GeometricLayerId,
  isPrimary: boolean,
  vp: MercatorViewport,
  input: PdfMapComposeInput,
): void {
  const settings = input.layerSettings[layerId];
  if (!settings?.visible) return;

  const baseOpacity = Math.max(0.05, Math.min(1, settings.opacity));
  const useSinglePassMesh = Boolean(asset.borderMesh);
  const hatchPattern = createDiagonalHatchPattern(ctx);

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.width, vp.height);
  ctx.clip();

  // 1. Draw polygon fills
  for (const feat of asset.indexedFeatures) {
    if (!bboxIntersects(featureBBoxToWsen(feat.bbox), vp.bbox)) continue;
    if (
      input.filter.cveEnt &&
      layerId === 'municipios' &&
      feat.cveEnt &&
      feat.cveEnt !== input.filter.cveEnt
    ) {
      continue;
    }

    const { fill, opacityMultiplier, useDiagonalHatch } = resolveFeatureFill(
      feat.cvegeo,
      isPrimary,
      input,
    );
    ctx.beginPath();
    traceGeometry(ctx, feat.feature.geometry, vp);
    ctx.fillStyle = useDiagonalHatch && hatchPattern ? hatchPattern : fill;
    ctx.globalAlpha = baseOpacity * opacityMultiplier;
    ctx.fill('evenodd');

    // Only stroke per-polygon if no topological single-pass border mesh exists
    if (!useSinglePassMesh || useDiagonalHatch) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = useDiagonalHatch ? '#475569' : isPrimary ? '#334155' : '#64748b';
      ctx.lineWidth = layerId === 'entidades' ? 1.15 : 0.75;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  // 2. Single-pass topological border mesh (zero double-stroked boundaries)
  if (asset.borderMesh) {
    ctx.beginPath();
    traceGeometry(ctx, asset.borderMesh, vp);
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = layerId === 'entidades' ? '#1e293b' : '#475569';
    ctx.lineWidth = layerId === 'entidades' ? 1.3 : 0.75;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // 3. Dissolved state border reinforcement above municipalities
  if (asset.dissolvedStateBorderMesh && layerId === 'municipios') {
    ctx.beginPath();
    traceGeometry(ctx, asset.dissolvedStateBorderMesh, vp);
    ctx.globalAlpha = 0.96;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

function drawRuralPointsLayer(
  ctx: CanvasRenderingContext2D,
  asset: LoadedCartographicAsset,
  isPrimary: boolean,
  vp: MercatorViewport,
  input: PdfMapComposeInput,
): void {
  const settings = input.layerSettings.localidades_rurales;
  if (!settings?.visible) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.width, vp.height);
  ctx.clip();

  for (const feat of asset.indexedFeatures) {
    if (!bboxIntersects(featureBBoxToWsen(feat.bbox), vp.bbox)) continue;
    // centroid is [lat, lng]
    const cx = vp.toCanvasX(feat.centroid[1]);
    const cy = vp.toCanvasY(feat.centroid[0]);
    const { fill } = resolveFeatureFill(feat.cvegeo, isPrimary, input);
    ctx.beginPath();
    ctx.arc(cx, cy, isPrimary ? 4.2 : 2.8, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.globalAlpha = Math.max(0.25, settings.opacity);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

function drawSelectionHighlight(
  ctx: CanvasRenderingContext2D,
  feat: IndexedGeoFeature | null,
  vp: MercatorViewport,
): void {
  if (!feat || !feat.feature.geometry) return;
  const geom = feat.feature.geometry;
  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.width, vp.height);
  ctx.clip();

  if (geom.type === 'Point') {
    const pt = geom.coordinates as [number, number];
    const cx = vp.toCanvasX(pt[0]);
    const cy = vp.toCanvasY(pt[1]);
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  } else {
    ctx.beginPath();
    traceGeometry(ctx, geom, vp);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawMapLabels(
  ctx: CanvasRenderingContext2D,
  vp: MercatorViewport,
  input: PdfMapComposeInput,
): void {
  if (!input.layerSettings.etiquetas?.visible) return;
  const targetLayer =
    input.filter.level === 'entidad'
      ? input.mapLayers.entidades
      : input.filter.level === 'municipio'
        ? input.mapLayers.municipios
        : input.mapLayers.localidades_urbanas ?? input.mapLayers.localidades_rurales;
  if (!targetLayer) return;

  const visible = targetLayer.indexedFeatures.filter((f) =>
    bboxIntersects(featureBBoxToWsen(f.bbox), vp.bbox),
  );
  // Rank by value or area so labels stay clean and uncluttered
  const sorted = [...visible].sort((a, b) => {
    const va = input.valueLookup[a.cvegeo] ?? -Infinity;
    const vb = input.valueLookup[b.cvegeo] ?? -Infinity;
    return vb - va;
  });

  const maxLabels = input.filter.level === 'entidad' ? 32 : 24;
  const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x + 8, vp.y + 8, vp.width - 16, vp.height - 16);
  ctx.clip();
  ctx.font = '600 11px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let count = 0;
  for (const feat of sorted) {
    if (count >= maxLabels) break;
    // centroid is [lat, lng]
    const x = vp.toCanvasX(feat.centroid[1]);
    const y = vp.toCanvasY(feat.centroid[0]);
    if (x < vp.x + 24 || x > vp.x + vp.width - 24 || y < vp.y + 18 || y > vp.y + vp.height - 18) {
      continue;
    }
    const label = feat.name.length > 22 ? `${feat.name.slice(0, 20)}…` : feat.name;
    const w = ctx.measureText(label).width + 10;
    const h = 15;
    const box = { x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2 };

    const collides = placed.some(
      (p) => !(box.x2 < p.x1 || box.x1 > p.x2 || box.y2 < p.y1 || box.y1 > p.y2),
    );
    if (collides) continue;
    placed.push(box);
    count += 1;

    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeText(label, x, y);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(label, x, y);
  }
  ctx.restore();
}

function drawGraticuleTicks(ctx: CanvasRenderingContext2D, vp: MercatorViewport): void {
  const [west, south, east, north] = vp.bbox;
  const spanLng = east - west;
  const spanLat = north - south;

  const pickStep = (span: number): number => {
    const raw = span / 4;
    const candidates = [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 5, 10];
    return candidates.find((c) => c >= raw) ?? 10;
  };

  const stepLng = pickStep(spanLng);
  const stepLat = pickStep(spanLat);

  ctx.save();
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
  ctx.lineWidth = 0.7;

  // Longitude ticks along bottom neatline
  const startLng = Math.ceil(west / stepLng) * stepLng;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let lng = startLng; lng <= east; lng += stepLng) {
    const x = vp.toCanvasX(lng);
    if (x < vp.x + 28 || x > vp.x + vp.width - 28) continue;
    ctx.beginPath();
    ctx.moveTo(x, vp.y);
    ctx.lineTo(x, vp.y + vp.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = '#64748b';
    ctx.moveTo(x, vp.y + vp.height);
    ctx.lineTo(x, vp.y + vp.height + 5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';

    const label = `${Math.abs(lng).toFixed(stepLng < 1 ? 1 : 0)}°${lng < 0 ? 'O' : 'E'}`;
    ctx.fillText(label, x, vp.y + vp.height + 7);
  }

  // Latitude ticks along left neatline
  const startLat = Math.ceil(south / stepLat) * stepLat;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let lat = startLat; lat <= north; lat += stepLat) {
    const y = vp.toCanvasY(lat);
    if (y < vp.y + 18 || y > vp.y + vp.height - 18) continue;
    ctx.beginPath();
    ctx.moveTo(vp.x, y);
    ctx.lineTo(vp.x + vp.width, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = '#64748b';
    ctx.moveTo(vp.x - 5, y);
    ctx.lineTo(vp.x, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';

    const label = `${Math.abs(lat).toFixed(stepLat < 1 ? 1 : 0)}°${lat >= 0 ? 'N' : 'S'}`;
    ctx.fillText(label, vp.x - 8, y);
  }
  ctx.restore();
}

function drawNorthArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  // Clean white badge behind north arrow
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(cx - 22, cy - 26, 44, 56, 6);
  ctx.fill();
  ctx.stroke();

  // "N" label
  ctx.fillStyle = '#072c3a';
  ctx.font = '700 12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('N', cx, cy - 22);

  // Two-tone compass needle
  const topY = cy - 6;
  const botY = cy + 21;
  const midY = cy + 13;
  // Left dark half
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx - 9, botY);
  ctx.lineTo(cx, midY);
  ctx.closePath();
  ctx.fillStyle = '#0e4d64';
  ctx.fill();

  // Right light half
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx + 9, botY);
  ctx.lineTo(cx, midY);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0e4d64';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  vp: MercatorViewport,
): string {
  const centerLat = (vp.bbox[1] + vp.bbox[3]) / 2;
  const earthCircMeters = 40075016.68557849;
  const metersAcrossViewport =
    (vp.maxMx - vp.minMx) * earthCircMeters * Math.cos((centerLat * Math.PI) / 180);
  const metersPerPx = metersAcrossViewport / vp.width;

  const targetPx = Math.min(210, vp.width * 0.24);
  const rawKm = (targetPx * metersPerPx) / 1000;
  const niceSteps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const chosenKm =
    niceSteps.reduce((best, step) =>
      Math.abs(step - rawKm) < Math.abs(best - rawKm) ? step : best,
    ) || 100;

  const barPx = (chosenKm * 1000) / metersPerPx;
  const bx = vp.x + 16;
  const by = vp.y + vp.height - 46;
  const padX = 12;
  const boxW = Math.max(120, barPx + padX * 2 + 24);

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, 34, 5);
  ctx.fill();
  ctx.stroke();

  const startX = bx + padX;
  const barY = by + 18;
  const barH = 7;
  const halfPx = barPx / 2;

  ctx.fillStyle = '#072c3a';
  ctx.fillRect(startX, barY, halfPx, barH);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(startX + halfPx, barY, halfPx, barH);
  ctx.strokeStyle = '#072c3a';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(startX, barY, barPx, barH);

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText('0', startX, barY - 3);
  ctx.textAlign = 'center';
  const midLabel = chosenKm >= 2 ? String(chosenKm / 2) : (chosenKm / 2).toFixed(2);
  ctx.fillText(midLabel, startX + halfPx, barY - 3);
  ctx.textAlign = 'left';
  ctx.fillText(`${chosenKm} km`, startX + barPx - 6, barY - 3);

  ctx.restore();

  // Approximate representative scale fraction (assuming ~96 DPI on editorial print)
  const approxDenom = Math.round((metersPerPx * 96) / 0.0254);
  const roundedDenom = Math.max(5000, Math.round(approxDenom / 1000) * 1000);
  return `1:${roundedDenom.toLocaleString('es-MX')} (aprox.)`;
}

function drawNationalInsetMap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  input: PdfMapComposeInput,
  mainBounds: WsenBBox,
): void {
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  // Inset title bar
  ctx.fillStyle = '#072c3a';
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('LOCALIZACIÓN NACIONAL (MÉXICO)', x + 10, y + 8);

  const innerVp = createMercatorViewport(
    MEXICO_FALLBACK_BBOX,
    x + 8,
    y + 24,
    w - 16,
    h - 32,
  );

  ctx.beginPath();
  ctx.rect(innerVp.x, innerVp.y, innerVp.width, innerVp.height);
  ctx.clip();

  ctx.fillStyle = '#eef4f8';
  ctx.fillRect(innerVp.x, innerVp.y, innerVp.width, innerVp.height);

  const entidades = input.mapLayers.entidades;
  if (entidades) {
    for (const feat of entidades.indexedFeatures) {
      const isHighlightedEnt =
        Boolean(input.filter.cveEnt) && feat.cvegeo === input.filter.cveEnt;
      ctx.beginPath();
      traceGeometry(ctx, feat.feature.geometry, innerVp);
      ctx.fillStyle = isHighlightedEnt ? '#0e4d64' : '#cbd5e1';
      ctx.fill('evenodd');
      ctx.strokeStyle = isHighlightedEnt ? '#072c3a' : '#94a3b8';
      ctx.lineWidth = isHighlightedEnt ? 1.1 : 0.45;
      ctx.stroke();
    }
  }

  // Extent indicator rectangle on Mexico locator map
  const rx1 = Math.max(innerVp.x, innerVp.toCanvasX(mainBounds[0]));
  const ry1 = Math.max(innerVp.y, innerVp.toCanvasY(mainBounds[3]));
  const rx2 = Math.min(innerVp.x + innerVp.width, innerVp.toCanvasX(mainBounds[2]));
  const ry2 = Math.min(innerVp.y + innerVp.height, innerVp.toCanvasY(mainBounds[1]));
  const rw = Math.max(8, rx2 - rx1);
  const rh = Math.max(8, ry2 - ry1);
  const cx = (rx1 + rx2) / 2;
  const cy = (ry1 + ry2) / 2;

  ctx.strokeStyle = '#dc2626';
  ctx.fillStyle = 'rgba(220, 38, 38, 0.14)';
  ctx.lineWidth = 1.8;
  ctx.fillRect(cx - rw / 2, cy - rh / 2, rw, rh);
  ctx.strokeRect(cx - rw / 2, cy - rh / 2, rw, rh);

  ctx.restore();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;
  return lines;
}

function drawEditorialMarginalia(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  input: PdfMapComposeInput,
  mainBounds: WsenBBox,
  scaleText: string,
): void {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  let cursorY = y + 14;
  const pad = 14;
  const innerW = w - pad * 2;

  // 1. Thematic indicator header
  ctx.fillStyle = '#0e4d64';
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('LEYENDA CARTOGRÁFICA', x + pad, cursorY);
  cursorY += 16;

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 12.5px Inter, system-ui, sans-serif';
  const titleLines = wrapCanvasText(
    ctx,
    `${input.indicator.shortLabel} (${input.indicator.code})`,
    innerW,
    2,
  );
  for (const line of titleLines) {
    ctx.fillText(line, x + pad, cursorY);
    cursorY += 15;
  }

  ctx.fillStyle = '#475569';
  ctx.font = '500 10.5px Inter, system-ui, sans-serif';
  ctx.fillText(`Unidad: ${input.effectiveUnit}`, x + pad, cursorY);
  cursorY += 14;

  const isOfficialGrade = Boolean(
    input.indicator.isOfficialGrade || input.classBreaks[0]?.isOfficialGrade,
  );
  const isIdhOfficialCat = input.indicator.format === 'categorical_idh';
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === input.classificationMethod);
  ctx.fillText(
    isOfficialGrade
      ? isIdhOfficialCat
        ? 'Clasificación: Oficial PNUD (4 categorías · sin cuantiles)'
        : 'Clasificación: Oficial (5 grados · sin cuantiles)'
      : `Método: ${methodSpec?.label ?? input.classificationMethod}`,
    x + pad,
    cursorY,
  );
  cursorY += 18;

  // 2. Class breaks swatches
  const swatchW = 20;
  const swatchH = 12;
  for (const brk of input.classBreaks) {
    ctx.fillStyle = brk.color;
    ctx.fillRect(x + pad, cursorY, swatchW, swatchH);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(x + pad, cursorY, swatchW, swatchH);

    ctx.fillStyle = '#1e293b';
    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(brk.label, x + pad + swatchW + 8, cursorY + 1);
    cursorY += 17;
  }

  // Special cartographic categories
  const specials: Array<{ color: string; label: string; isHatch?: boolean }> = input.isSurveySource
    ? [
        { color: '#fef3c7', label: 'MI Muestra insuficiente (**)' },
        { color: '#e2e8f0', label: 'NA Sin dato disponible' },
      ]
    : [
        { color: '#fef3c7', label: '* Confidencialidad censal' },
        { color: '#e2e8f0', label: 'N/D Sin dato disponible' },
      ];
  if (input.incompatibleMapCvegeos && input.incompatibleMapCvegeos.size > 0) {
    specials.push({
      color: '#e2e8f0',
      label: 'Sin correspondencia territorial',
      isHatch: true,
    });
  }
  if (input.selectedGeoFeature) {
    specials.push({ color: '#d97706', label: 'Territorio seleccionado' });
  }
  const legendHatchPattern = createDiagonalHatchPattern(ctx);
  cursorY += 3;
  for (const sp of specials) {
    ctx.fillStyle = sp.isHatch && legendHatchPattern ? legendHatchPattern : sp.color;
    ctx.fillRect(x + pad, cursorY, swatchW, 10);
    ctx.strokeStyle = sp.isHatch ? '#475569' : '#64748b';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(x + pad, cursorY, swatchW, 10);

    ctx.fillStyle = '#475569';
    ctx.font = '500 9.5px Inter, system-ui, sans-serif';
    ctx.fillText(sp.label, x + pad + swatchW + 8, cursorY);
    cursorY += 14;
  }

  // Optional Hypsometric legend (compact horizontal bar)
  if (input.activeBasemap.kind === 'terrain-hypsometric') {
    cursorY += 6;
    ctx.fillStyle = '#0e4d64';
    ctx.font = '700 9.5px Inter, system-ui, sans-serif';
    ctx.fillText('ELEVACIÓN HIPSOMÉTRICA (m s.n.m.)', x + pad, cursorY);
    cursorY += 13;
    const segW = innerW / HYPSOMETRIC_ELEVATION_BANDS.length;
    HYPSOMETRIC_ELEVATION_BANDS.forEach((band, idx) => {
      ctx.fillStyle = band.color;
      ctx.fillRect(x + pad + idx * segW, cursorY, segW + 0.5, 9);
    });
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(x + pad, cursorY, innerW, 9);
    cursorY += 12;
    ctx.fillStyle = '#475569';
    ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('0 m', x + pad, cursorY);
    ctx.textAlign = 'right';
    ctx.fillText('> 3,500 m', x + pad + innerW, cursorY);
    ctx.textAlign = 'left';
    cursorY += 14;
  }

  // Divider
  cursorY += 4;
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(x + pad, cursorY);
  ctx.lineTo(x + w - pad, cursorY);
  ctx.stroke();
  cursorY += 10;

  // 3. National Locator Inset Map
  const metaFooterH = 98;
  const insetH = Math.max(120, Math.min(200, y + h - cursorY - metaFooterH - 12));
  drawNationalInsetMap(ctx, x + pad, cursorY, innerW, insetH, input, mainBounds);
  cursorY += insetH + 12;

  // 4. Cartographic metadata & attribution block
  ctx.fillStyle = '#072c3a';
  ctx.font = '700 9.5px Inter, system-ui, sans-serif';
  ctx.fillText('FUENTES Y REFERENCIA CARTOGRÁFICA', x + pad, cursorY);
  cursorY += 13;

  ctx.fillStyle = '#334155';
  ctx.font = '500 9px Inter, system-ui, sans-serif';
  const sourceLine = input.sourceLabel
    ? `Datos: ${input.sourceLabel}${
        input.isSurveySource
          ? ' (Encuesta · IC 90%)'
          : input.indicator.domain === 'marginacion_rezago'
            ? ' (Índice oficial)'
            : ' (Conteo censal)'
      }`
    : 'Datos: INEGI, Censo 2020 (ITER)';
  const metaItems = [
    `Cartografía: ${input.cartographyEditionLabel}`,
    sourceLine,
    `Mapa base: ${input.activeBasemap.label}`,
    `Escala: ${scaleText} · WGS84`,
    ...(input.localityCoverageNote ? [input.localityCoverageNote] : []),
  ];
  for (const item of metaItems) {
    const wrapped = wrapCanvasText(ctx, item, innerW, 2);
    for (const line of wrapped) {
      if (cursorY > y + h - 22) break;
      ctx.fillText(line, x + pad, cursorY);
      cursorY += 11.5;
    }
  }

  if (cursorY <= y + h - 12) {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 8px Inter, system-ui, sans-serif';
    const attrLines = wrapCanvasText(
      ctx,
      `Atribución: ${input.activeBasemap.attributionPlain}`,
      innerW,
      2,
    );
    for (const line of attrLines) {
      if (cursorY > y + h - 8) break;
      ctx.fillText(line, x + pad, cursorY);
      cursorY += 10;
    }
  }

  ctx.restore();
}

/**
 * Generates an independent, publication-grade high-DPI cartographic plate on an offscreen canvas.
 * Never captures interactive Leaflet controls or UI overlays, enforces CORS verification with
 * timeout, and gracefully degrades to a crisp neutral editorial vector backdrop when CORS blocks.
 */
export async function composeEditorialPdfMap(
  input: PdfMapComposeInput,
): Promise<PdfMapComposeResult> {
  checkAborted(input.signal);

  // High-resolution editorial dimensions (sharp 200+ DPI on A4/Letter pages)
  const width = input.orientation === 'landscape' ? 1860 : 1520;
  const height = input.orientation === 'landscape' ? 1040 : 960;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible inicializar el contexto gráfico del mapa editorial.');
  }

  // Clean editorial paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Layout geometry: outer neatline + 73% map frame + 27% marginalia
  const topHeaderH = 44;
  const leftMargin = 46;
  const bottomMargin = 26;
  const rightMargin = 14;
  const gap = 14;
  const marginaliaW = Math.round(width * 0.27);
  const mapX = leftMargin;
  const mapY = topHeaderH;
  const mapW = width - leftMargin - marginaliaW - gap - rightMargin;
  const mapH = height - topHeaderH - bottomMargin;

  // Compact editorial plate header strip
  ctx.fillStyle = '#072c3a';
  ctx.fillRect(0, 0, width, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${input.indicator.label} (${input.indicator.code}) · ${input.effectiveUnit}`,
    16,
    17,
  );
  ctx.textAlign = 'right';
  ctx.font = '500 11.5px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`Ámbito: ${input.scopeLabel}`, width - 16, 17);

  const targetBounds = resolveTargetBounds(input);
  const vp = createMercatorViewport(targetBounds, mapX, mapY, mapW, mapH);

  // 1. Render basemap with CORS check & timeout
  const { usedNeutralFallback, corsNotice } = await renderBasemapIntoViewport(ctx, vp, input);
  checkAborted(input.signal);

  // Yield briefly so UI remains responsive
  await new Promise((r) => window.setTimeout(r, 0));
  checkAborted(input.signal);

  // 2. Render official vector cartographic layers in exact stacking order
  const primaryLevel = input.filter.level;
  if (input.mapLayers.entidades) {
    drawPolygonLayer(
      ctx,
      input.mapLayers.entidades,
      'entidades',
      primaryLevel === 'entidad',
      vp,
      input,
    );
  }
  if (input.mapLayers.municipios) {
    drawPolygonLayer(
      ctx,
      input.mapLayers.municipios,
      'municipios',
      primaryLevel === 'municipio',
      vp,
      input,
    );
  }
  if (input.mapLayers.localidades_urbanas) {
    drawPolygonLayer(
      ctx,
      input.mapLayers.localidades_urbanas,
      'localidades_urbanas',
      primaryLevel === 'localidad',
      vp,
      input,
    );
  }
  if (input.mapLayers.localidades_rurales) {
    drawRuralPointsLayer(
      ctx,
      input.mapLayers.localidades_rurales,
      primaryLevel === 'localidad',
      vp,
      input,
    );
  }

  // 3. Selection highlight + labels
  drawSelectionHighlight(ctx, input.selectedGeoFeature, vp);
  drawMapLabels(ctx, vp, input);

  // 4. Neatline border, WGS84 graticule ticks, North Arrow & Scale Bar
  drawGraticuleTicks(ctx, vp);
  ctx.strokeStyle = '#072c3a';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(vp.x, vp.y, vp.width, vp.height);

  drawNorthArrow(ctx, vp.x + vp.width - 36, vp.y + 40);
  const scaleText = drawScaleBar(ctx, vp);

  // 5. Right Editorial Marginalia (Legend + Hypsometric + National Inset + Sources)
  drawEditorialMarginalia(
    ctx,
    mapX + mapW + gap,
    mapY,
    marginaliaW,
    mapH,
    input,
    vp.bbox,
    scaleText,
  );

  // Export clean PNG (never tainted because every raster tile passed CORS readability verification)
  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    width,
    height,
    usedNeutralFallback,
    corsNotice,
    boundsUsed: vp.bbox,
    scaleText,
  };
}
