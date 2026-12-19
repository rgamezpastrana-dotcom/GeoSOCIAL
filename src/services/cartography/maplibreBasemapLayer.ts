import L from 'leaflet';
import * as maplibregl from 'maplibre-gl';

export interface MapLibreBasemapLayerOptions extends L.LayerOptions {
  styleUrl: string;
  opacity?: number;
  onStyleLoad?: () => void;
  onStyleError?: (message: string) => void;
}

function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')),
    );
  } catch {
    return false;
  }
}

/**
 * Integrates MapLibre GL JS vector styles (OpenFreeMap Liberty / Positron / Dark)
 * directly inside the existing Leaflet map viewport without remounting Leaflet or
 * losing geographic extent, zoom, AOI, or thematic layers.
 */
export class MapLibreBasemapLayer extends L.Layer {
  private styleUrl: string;
  private opacityValue: number;
  private onStyleLoad?: () => void;
  private onStyleError?: (message: string) => void;

  private container: HTMLDivElement | null = null;
  private glMap: maplibregl.Map | null = null;
  private attachedMap: L.Map | null = null;
  private reportedError = false;

  constructor(options: MapLibreBasemapLayerOptions) {
    super(options);
    this.styleUrl = options.styleUrl;
    this.opacityValue = options.opacity ?? 1;
    this.onStyleLoad = options.onStyleLoad;
    this.onStyleError = options.onStyleError;
  }

  public getGlCanvas(): HTMLCanvasElement | null {
    return this.glMap ? this.glMap.getCanvas() : null;
  }

  public setOpacity(opacity: number): void {
    this.opacityValue = Math.max(0, Math.min(1, opacity));
    if (this.container) {
      this.container.style.opacity = String(this.opacityValue);
    }
  }

  public setStyleUrl(nextStyleUrl: string): void {
    if (this.styleUrl === nextStyleUrl) return;
    this.styleUrl = nextStyleUrl;
    this.reportedError = false;
    if (this.glMap) {
      this.glMap.setStyle(nextStyleUrl);
    }
  }

  public onAdd(map: L.Map): this {
    this.attachedMap = map;
    this.reportedError = false;

    if (!isWebGlSupported()) {
      this.onStyleError?.(
        'El navegador no dispone de aceleración WebGL para teselas vectoriales MapLibre. Seleccione OpenStreetMap, OpenTopoMap, Mapa hipsométrico o Sin mapa base.',
      );
      return this;
    }

    const container = L.DomUtil.create('div', 'geosocial-maplibre-basemap');
    container.style.position = 'absolute';
    container.style.top = '0';
    container.style.left = '0';
    container.style.pointerEvents = 'none';
    container.style.opacity = String(this.opacityValue);
    container.style.zIndex = '1';

    const pane = map.getPane('tilePane');
    if (pane) {
      pane.appendChild(container);
    }
    this.container = container;

    const size = map.getSize();
    container.style.width = `${size.x}px`;
    container.style.height = `${size.y}px`;
    this.repositionContainer();

    const center = map.getCenter();
    const glZoom = Math.max(0, map.getZoom() - 1);

    try {
      const glMap = new maplibregl.Map({
        container,
        style: this.styleUrl,
        center: [center.lng, center.lat],
        zoom: glZoom,
        interactive: false,
        attributionControl: false,
        trackResize: false,
        fadeDuration: 0,
        canvasContextAttributes: {
          antialias: true,
          preserveDrawingBuffer: true,
        },
      });

      glMap.on('load', () => {
        this.reportedError = false;
        this.syncView();
        this.onStyleLoad?.();
      });

      glMap.on('styledata', () => {
        this.syncView();
      });

      glMap.on('error', (evt: maplibregl.ErrorEvent) => {
        if (this.reportedError) return;
        const msg =
          evt?.error instanceof Error
            ? evt.error.message
            : 'No fue posible cargar el estilo vectorial OpenFreeMap.';
        // Ignore transient aborted tile cancels during fast pan/zoom
        if (/abort/i.test(msg)) return;
        this.reportedError = true;
        this.onStyleError?.(
          `Error al cargar el mapa vectorial OpenFreeMap (${msg}). Puede cambiar a otro mapa base sin perder su análisis.`,
        );
      });

      this.glMap = glMap;
    } catch {
      this.onStyleError?.(
        'No fue posible inicializar el motor vectorial MapLibre GL JS. Seleccione otro mapa base disponible.',
      );
    }

    map.on('move', this.handleMapSync, this);
    map.on('zoom', this.handleMapSync, this);
    map.on('moveend', this.handleMapSync, this);
    map.on('zoomend', this.handleMapSync, this);
    map.on('viewreset', this.handleMapSync, this);
    map.on('resize', this.handleResize, this);

    return this;
  }

  public onRemove(map: L.Map): this {
    map.off('move', this.handleMapSync, this);
    map.off('zoom', this.handleMapSync, this);
    map.off('moveend', this.handleMapSync, this);
    map.off('zoomend', this.handleMapSync, this);
    map.off('viewreset', this.handleMapSync, this);
    map.off('resize', this.handleResize, this);

    if (this.glMap) {
      try {
        this.glMap.remove();
      } catch {
        // Ignore cleanup errors if WebGL context already lost
      }
      this.glMap = null;
    }

    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.attachedMap = null;
    return this;
  }

  private repositionContainer(): void {
    if (!this.attachedMap || !this.container) return;
    const topLeft = this.attachedMap.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(this.container, topLeft);
  }

  private handleResize = (): void => {
    if (!this.attachedMap || !this.container) return;
    const size = this.attachedMap.getSize();
    this.container.style.width = `${size.x}px`;
    this.container.style.height = `${size.y}px`;
    this.repositionContainer();
    if (this.glMap) {
      this.glMap.resize();
      this.syncView();
    }
  };

  private handleMapSync = (): void => {
    this.repositionContainer();
    this.syncView();
  };

  private syncView(): void {
    if (!this.attachedMap || !this.glMap) return;
    const center = this.attachedMap.getCenter();
    const glZoom = Math.max(0, this.attachedMap.getZoom() - 1);
    this.glMap.jumpTo({
      center: [center.lng, center.lat],
      zoom: glZoom,
    });
  }
}
