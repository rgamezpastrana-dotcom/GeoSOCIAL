import type { BasemapOption } from '../../config';

export interface MapSnapshotResult {
  ok: boolean;
  dataUrl: string | null;
  corsBlocked: boolean;
  warningMessage: string | null;
  basemapLabel: string;
  attributionPlain: string;
  width: number;
  height: number;
}

/**
 * Captures the live Leaflet map viewport (including raster tiles, DEM canvas tiles,
 * MapLibre GL WebGL canvas, and Leaflet vector canvas layers) into a clean PNG data URL
 * for reports and direct image exports.
 *
 * Detects CORS tainting cleanly and notifies the user with compatible alternatives
 * without crashing or blocking export workflows.
 */
export function captureLeafletMapSnapshot(
  mapContainer: HTMLElement | null,
  activeBasemap: BasemapOption,
  basemapOpacity: number,
): MapSnapshotResult {
  const emptyResult = (
    warningMessage: string,
    corsBlocked = false,
  ): MapSnapshotResult => ({
    ok: false,
    dataUrl: null,
    corsBlocked,
    warningMessage,
    basemapLabel: activeBasemap.label,
    attributionPlain: activeBasemap.attributionPlain,
    width: 0,
    height: 0,
  });

  if (!mapContainer) {
    return emptyResult('El visor cartográfico aún no está disponible para captura.');
  }

  const containerRect = mapContainer.getBoundingClientRect();
  const width = Math.round(containerRect.width);
  const height = Math.round(containerRect.height);

  if (width < 40 || height < 40) {
    return emptyResult('La extensión visible del mapa es demasiado pequeña para exportar.');
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    return emptyResult('No se pudo inicializar el lienzo de exportación cartográfica.');
  }

  // Neutral canvas backdrop
  ctx.fillStyle = activeBasemap.id === 'openfreemap-dark' ? '#1e293b' : '#edf1f4';
  ctx.fillRect(0, 0, width, height);

  let corsTaintedBasemap = false;
  let drewBasemap = activeBasemap.kind === 'none';

  // 1. Draw basemap elements (MapLibre WebGL canvas, DEM canvas tiles, or raster tile images)
  const tilePane = mapContainer.querySelector('.leaflet-tile-pane');
  if (tilePane && activeBasemap.kind !== 'none') {
    const drawRelativeElement = (
      el: HTMLCanvasElement | HTMLImageElement,
      opacity: number,
    ): boolean => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const dx = rect.left - containerRect.left;
      const dy = rect.top - containerRect.top;
      if (dx + rect.width < 0 || dy + rect.height < 0 || dx > width || dy > height) {
        return false;
      }

      // Probe CORS readability on a 1x1 scratch canvas for raster <img> elements
      if (el instanceof HTMLImageElement) {
        if (!el.complete || el.naturalWidth === 0) return false;
        try {
          const probe = document.createElement('canvas');
          probe.width = 1;
          probe.height = 1;
          const pCtx = probe.getContext('2d');
          pCtx?.drawImage(el, 0, 0, 1, 1);
          pCtx?.getImageData(0, 0, 1, 1);
        } catch {
          corsTaintedBasemap = true;
          return false;
        }
      }

      ctx.save();
      ctx.globalAlpha = opacity;
      try {
        ctx.drawImage(el, dx, dy, rect.width, rect.height);
        drewBasemap = true;
      } catch {
        corsTaintedBasemap = true;
      } finally {
        ctx.restore();
      }
      return true;
    };

    // MapLibre GL canvas
    const glCanvases = tilePane.querySelectorAll<HTMLCanvasElement>(
      '.geosocial-maplibre-basemap canvas',
    );
    glCanvases.forEach((glCanvas) => {
      drawRelativeElement(glCanvas, basemapOpacity);
    });

    // DEM canvas tiles (Hypsometric & Hillshade)
    const demCanvases = tilePane.querySelectorAll<HTMLCanvasElement>(
      'canvas[data-geosocial-dem-tile]',
    );
    demCanvases.forEach((tileCanvas) => {
      drawRelativeElement(tileCanvas, basemapOpacity);
    });

    // Raster tiles (OpenStreetMap, OpenTopoMap)
    const tileImages = tilePane.querySelectorAll<HTMLImageElement>('img.leaflet-tile');
    tileImages.forEach((img) => {
      drawRelativeElement(img, basemapOpacity);
    });
  }

  // 2. Draw all Leaflet vector overlay canvases (preferCanvas: true renders all GeoJSON layers onto canvas!)
  const overlayCanvases = mapContainer.querySelectorAll<HTMLCanvasElement>(
    '.leaflet-pane canvas.leaflet-zoom-animated',
  );
  overlayCanvases.forEach((layerCanvas) => {
    // Skip tile-pane canvases already composited above
    if (layerCanvas.closest('.leaflet-tile-pane')) return;
    const rect = layerCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = rect.left - containerRect.left;
    const dy = rect.top - containerRect.top;
    try {
      ctx.drawImage(layerCanvas, dx, dy, rect.width, rect.height);
    } catch {
      // Ignore empty/uninitialized pane canvases
    }
  });

  // 3. Draw visible territorial labels from etiquetasPane
  const labelNodes = mapContainer.querySelectorAll<HTMLElement>(
    '.leaflet-etiquetasPane-pane .geosocial-map-label > div, .geosocial-map-label > div',
  );
  if (labelNodes.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    labelNodes.forEach((node) => {
      const text = node.textContent?.trim();
      if (!text) return;
      const rect = node.getBoundingClientRect();
      const cx = rect.left - containerRect.left + rect.width / 2;
      const cy = rect.top - containerRect.top + rect.height / 2;
      if (cx < 0 || cy < 0 || cx > width || cy > height) return;
      const computed = window.getComputedStyle(node);
      ctx.font = `${computed.fontWeight || '600'} ${computed.fontSize || '10px'} sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText(text, cx, cy);
      ctx.fillStyle = computed.color || '#0f172a';
      ctx.fillText(text, cx, cy);
    });
    ctx.restore();
  }

  // 4. Burn crisp attribution strip in bottom-right corner to honor provider terms
  const attrText = `${activeBasemap.attributionPlain} · GeoSOCIAL México (INEGI Censo 2020)`;
  ctx.save();
  ctx.font = '11px sans-serif';
  const metrics = ctx.measureText(attrText);
  const padX = 8;
  const barW = Math.min(width - 16, Math.ceil(metrics.width) + padX * 2);
  const barH = 22;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(width - barW - 8, height - barH - 8, barW, barH);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.strokeRect(width - barW - 8, height - barH - 8, barW, barH);
  ctx.fillStyle = '#334155';
  ctx.textBaseline = 'middle';
  ctx.fillText(attrText, width - barW - 8 + padX, height - barH / 2 - 8, barW - padX * 2);
  ctx.restore();

  try {
    const dataUrl = outCanvas.toDataURL('image/png');
    if (corsTaintedBasemap) {
      return {
        ok: true,
        dataUrl,
        corsBlocked: true,
        warningMessage: `El proveedor "${activeBasemap.label}" restringió la lectura de sus teselas por políticas CORS. Se exportaron las capas temáticas sin el mapa base; para incluir fondo cartográfico seleccione "Mapa hipsométrico", "Relieve sombreado", "OpenFreeMap Positron" o "Sin mapa base".`,
        basemapLabel: activeBasemap.label,
        attributionPlain: activeBasemap.attributionPlain,
        width,
        height,
      };
    }

    return {
      ok: true,
      dataUrl,
      corsBlocked: false,
      warningMessage:
        !drewBasemap && activeBasemap.kind !== 'none'
          ? `Las teselas de "${activeBasemap.label}" aún estaban cargando; espere un momento o elija otro mapa base.`
          : null,
      basemapLabel: activeBasemap.label,
      attributionPlain: activeBasemap.attributionPlain,
      width,
      height,
    };
  } catch {
    return emptyResult(
      `El proveedor "${activeBasemap.label}" bloqueó la exportación de imagen por restricciones CORS. Seleccione una alternativa compatible como "Mapa hipsométrico", "Relieve sombreado", "OpenFreeMap Positron" o "Sin mapa base".`,
      true,
    );
  }
}
