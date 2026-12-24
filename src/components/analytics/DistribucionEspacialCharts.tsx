import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Download,
  FileDown,
  FileText,
  FileUp,
  Grid3X3,
  Layers,
  Loader2,
  MapPin,
  PenTool,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildDistribucionZonalCsv,
  encodeClippedFloat32GeoTiff,
  type DistribucionAoiMode,
  type DistribucionLayerMeta,
  type RasterColorRampId,
} from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface DistribucionEspacialChartsProps {
  state: GeoSocialState;
}

const THRESHOLD_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0.0001, label: '> 0' },
  { value: 1, label: '≥ 1' },
  { value: 5, label: '≥ 5' },
  { value: 10, label: '≥ 10' },
  { value: 50, label: '≥ 50' },
  { value: 100, label: '≥ 100' },
  { value: 300, label: '≥ 300' },
  { value: 1500, label: '≥ 1,500' },
];

const AOI_MODE_OPTIONS: Array<{ id: DistribucionAoiMode; label: string; short: string }> = [
  { id: 'entidad', label: 'Entidades federativas', short: 'Entidad' },
  { id: 'municipio', label: 'Municipios', short: 'Municipio' },
  { id: 'cuenca', label: 'Cuencas hidrográficas (CONAGUA)', short: 'Cuencas' },
  { id: 'subcuenca', label: 'Subcuencas hidrográficas', short: 'Subcuencas' },
  { id: 'anp', label: 'Áreas Naturales Protegidas (CONANP)', short: 'ANP' },
  { id: 'poligono_dibujado', label: 'Polígono dibujado en mapa', short: 'Dibujar' },
  { id: 'archivo_externo', label: 'Archivo GeoJSON o KML', short: 'GeoJSON/KML' },
];

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFileSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'aoi';
}

export function DistribucionEspacialCharts({ state }: DistribucionEspacialChartsProps) {
  const {
    distribucionBundle,
    distribucionLayerId,
    setDistribucionLayerId,
    activeDistribucionLayer,
    distribucionShowRasterOnMap,
    setDistribucionShowRasterOnMap,
    distribucionRasterOpacity,
    setDistribucionRasterOpacity,
    distribucionRasterRamp,
    setDistribucionRasterRamp,
    distribucionInhabitedThreshold,
    setDistribucionInhabitedThreshold,
    distribucionAoiMode,
    setDistribucionAoiMode,
    distribucionAoiCatalogs,
    distribucionAoiCatalogLoading,
    distribucionActiveAoi,
    setDistribucionActiveAoi,
    distribucionZonalResult,
    distribucionZonalLoading,
    distribucionMultiLayerRows,
    distribucionMultiLayerLoading,
    runDistribucionMultiLayerComparison,
    distribucionDrawActive,
    setDistribucionDrawActive,
    distribucionDrawVertices,
    undoDistribucionDrawVertex,
    clearDistribucionDraw,
    finishDistribucionDrawPolygon,
    distribucionUploadError,
    importDistribucionAoiFile,
    filter,
    setActiveModal,
  } = state;

  const [aoiSearch, setAoiSearch] = useState('');
  const [geotiffBusy, setGeotiffBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const layers = distribucionBundle?.manifest.layers ?? [];

  // Group products so user can pick Product -> Year -> Spatial Resolution cleanly
  const productGroups = useMemo(() => {
    const map = new Map<string, { productId: string; label: string; provider: string; layers: DistribucionLayerMeta[] }>();
    for (const l of layers) {
      const existing = map.get(l.productId);
      if (existing) {
        existing.layers.push(l);
      } else {
        map.set(l.productId, {
          productId: l.productId,
          label: l.productLabel,
          provider: l.provider,
          layers: [l],
        });
      }
    }
    return Array.from(map.values());
  }, [layers]);

  const activeProductGroup = useMemo(() => {
    if (!activeDistribucionLayer) return productGroups[0] ?? null;
    return (
      productGroups.find((g) => g.productId === activeDistribucionLayer.productId) ??
      productGroups[0] ??
      null
    );
  }, [productGroups, activeDistribucionLayer]);

  const availableYearsForProduct = useMemo(() => {
    if (!activeProductGroup) return [];
    return Array.from(new Set(activeProductGroup.layers.map((l) => l.year))).sort((a, b) => a - b);
  }, [activeProductGroup]);

  const availableResolutionsForProductYear = useMemo(() => {
    if (!activeProductGroup || !activeDistribucionLayer) return [];
    return activeProductGroup.layers
      .filter((l) => l.year === activeDistribucionLayer.year)
      .sort((a, b) => b.resolutionArcSec - a.resolutionArcSec);
  }, [activeProductGroup, activeDistribucionLayer]);

  const activeCatalogKind: 'anp' | 'cuencas' | 'subcuencas' | null =
    distribucionAoiMode === 'anp'
      ? 'anp'
      : distribucionAoiMode === 'cuenca'
        ? 'cuencas'
        : distribucionAoiMode === 'subcuenca'
          ? 'subcuencas'
          : null;

  const activeCatalog = activeCatalogKind ? distribucionAoiCatalogs[activeCatalogKind] : undefined;

  const filteredAoiFeatures = useMemo(() => {
    if (!activeCatalog) return [];
    const q = aoiSearch.trim().toLowerCase();
    if (!q) return activeCatalog.features.slice(0, 80);
    return activeCatalog.features
      .filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          (f.subtitle && f.subtitle.toLowerCase().includes(q)) ||
          (f.states && f.states.toLowerCase().includes(q)) ||
          f.id.toLowerCase().includes(q),
      )
      .slice(0, 80);
  }, [activeCatalog, aoiSearch]);

  const handleSelectProduct = (productId: string) => {
    const group = productGroups.find((g) => g.productId === productId);
    if (!group || group.layers.length === 0) return;
    const sameYear = group.layers.find((l) => l.year === activeDistribucionLayer?.year);
    const chosen = sameYear ?? group.layers[group.layers.length - 1];
    setDistribucionLayerId(chosen.id);
  };

  const handleSelectYear = (year: number) => {
    if (!activeProductGroup) return;
    const exactRes = activeProductGroup.layers.find(
      (l) => l.year === year && l.resolutionArcSec === activeDistribucionLayer?.resolutionArcSec,
    );
    const fallback = activeProductGroup.layers.find((l) => l.year === year);
    const chosen = exactRes ?? fallback;
    if (chosen) setDistribucionLayerId(chosen.id);
  };

  const handleExportCsv = () => {
    if (!distribucionZonalResult) return;
    const csv = buildDistribucionZonalCsv(
      distribucionZonalResult,
      distribucionMultiLayerRows.length > 0 ? distribucionMultiLayerRows : undefined,
    );
    const slug = sanitizeFileSlug(
      `${distribucionZonalResult.aoiName}_${distribucionZonalResult.layerId}`,
    );
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `geosocial_distribucion_${slug}.csv`,
    );
  };

  const handleExportGeoTiff = () => {
    if (!distribucionZonalResult?.clippedRaster) return;
    setGeotiffBusy(true);
    try {
      const blob = encodeClippedFloat32GeoTiff(distribucionZonalResult.clippedRaster);
      const slug = sanitizeFileSlug(
        `${distribucionZonalResult.aoiName}_${distribucionZonalResult.layerId}`,
      );
      triggerBlobDownload(blob, `geosocial_recorte_${slug}.tif`);
    } finally {
      setGeotiffBusy(false);
    }
  };

  if (!distribucionBundle || !activeDistribucionLayer) {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-4 text-xs text-slate-600 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-petrol-800" />
        <span>Cargando catálogo oficial WorldPop y Copernicus GHS-POP (COG)...</span>
      </div>
    );
  }

  const z = distribucionZonalResult;
  const binChartData = (z?.distributionBins ?? []).map((b) => ({
    clase: b.label.replace(' hab./km²', ''),
    poblacionPct: Number(b.populationSharePct.toFixed(1)),
    superficiePct: Number(b.areaSharePct.toFixed(1)),
    poblacion: Math.round(b.population),
    areaKm2: Number(b.areaKm2.toFixed(2)),
  }));

  const multiChartData = distribucionMultiLayerRows.map((r) => ({
    etiqueta: `${r.provider.includes('GHS') ? 'GHS' : 'WP'} ${r.year}${r.unitKind === 'density_per_km2' ? ' (D)' : ''}`,
    poblacionM: Number((r.estimatedPopulation / 1e6).toFixed(3)),
    poblacion: Math.round(r.estimatedPopulation),
    densidad: Number(r.densityPerKm2.toFixed(1)),
    fuente: `${r.provider} · ${r.productLabel} (${r.year})`,
  }));

  return (
    <div className="space-y-3">
      {/* 1. Mandatory Modeling Disclaimer */}
      <div className="rounded-md border border-amber-300 bg-amber-50/90 p-2.5 text-[11px] leading-snug text-amber-950">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <div>
            <div className="font-semibold text-amber-950">
              Estimación poblacional modelada (no equivale a conteo censal directo)
            </div>
            <p className="mt-0.5 text-[10.5px] text-amber-900">
              {distribucionBundle.manifest.modelingDisclaimer}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Product, Year & Spatial Resolution Selector */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-petrol-950 flex items-center gap-1.5">
            <Grid3X3 className="h-3.5 w-3.5 text-petrol-800" />
            <span>Producto raster, año y resolución espacial</span>
          </h3>
          <span className="font-mono text-[10px] text-slate-500">
            COG · HTTP Range
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[10.5px] font-semibold text-slate-700">
            Producto oficial (WorldPop / Copernicus GHS-POP)
          </label>
          <select
            value={activeProductGroup?.productId ?? ''}
            onChange={(e) => handleSelectProduct(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-900 focus:border-petrol-800 focus:outline-none"
          >
            {productGroups.map((g) => (
              <option key={g.productId} value={g.productId}>
                {g.provider} — {g.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="text-[10.5px] font-semibold text-slate-700">Año disponible</div>
            <div className="flex flex-wrap gap-1">
              {availableYearsForProduct.map((yr) => {
                const isProj = activeProductGroup?.layers.find((l) => l.year === yr)?.isProjection;
                const active = activeDistribucionLayer.year === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => handleSelectYear(yr)}
                    className={`rounded border px-2 py-1 font-mono text-[10.5px] tabular-nums cursor-pointer ${
                      active
                        ? isProj
                          ? 'border-amber-700 bg-amber-700 text-white font-semibold'
                          : 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {yr}
                    {isProj ? '*' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10.5px] font-semibold text-slate-700">Resolución espacial</div>
            <div className="flex flex-wrap gap-1">
              {availableResolutionsForProductYear.map((layer) => {
                const active = layer.id === distribucionLayerId;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setDistribucionLayerId(layer.id)}
                    className={`rounded border px-2 py-1 font-mono text-[10px] tabular-nums cursor-pointer ${
                      active
                        ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {layer.resolutionArcSec === 15 ? '15" (~460 m)' : '30" (~1 km)'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Strict Physical Unit Verification Box */}
        <div className="rounded border border-slate-200 bg-slate-50/90 p-2 text-[10.5px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-petrol-900">
              <ShieldCheck className="h-3.5 w-3.5 text-sci-green-700 shrink-0" />
              <span>Unidades raster verificadas</span>
            </span>
            <span className="font-mono text-[10px] font-bold text-slate-900">
              {activeDistribucionLayer.unitKind === 'density_per_km2'
                ? 'DENSIDAD (hab./km²)'
                : 'CONTEO (hab./píxel)'}
            </span>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-600">
            {activeDistribucionLayer.unitVerificationNote}
          </p>
        </div>

        {/* Map Display Mini Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10.5px]">
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={distribucionShowRasterOnMap}
              onChange={(e) => setDistribucionShowRasterOnMap(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-petrol-800"
            />
            <span className="font-medium">Mostrar raster en mapa</span>
          </label>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Paleta:</span>
            {(['inferno', 'viridis', 'ylorrd'] as RasterColorRampId[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDistribucionRasterRamp(r)}
                className={`rounded border px-1.5 py-0.5 text-[10px] capitalize cursor-pointer ${
                  distribucionRasterRamp === r
                    ? 'border-petrol-800 bg-petrol-50 font-semibold text-petrol-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] text-slate-600">
          <span className="shrink-0">Opacidad capa raster</span>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={distribucionRasterOpacity}
            onChange={(e) => setDistribucionRasterOpacity(Number(e.target.value))}
            className="flex-1 cursor-pointer accent-petrol-800"
          />
          <span className="font-mono text-[10px] text-slate-800 tabular-nums w-8 text-right">
            {Math.round(distribucionRasterOpacity * 100)}%
          </span>
        </div>
      </div>

      {/* 3. Area of Interest (AOI) Delimitation — 6 Modes */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-petrol-950 flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-petrol-800" />
            <span>Delimitación del área de interés (AOI)</span>
          </h3>
          {distribucionZonalLoading && (
            <span className="inline-flex items-center gap-1 text-[10px] text-petrol-800 font-medium">
              <Loader2 className="h-3 w-3 animate-spin" />
              Calculando...
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {AOI_MODE_OPTIONS.map((opt) => {
            const active = distribucionAoiMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setAoiSearch('');
                  setDistribucionAoiMode(opt.id);
                }}
                title={opt.label}
                className={`rounded border px-2 py-1.5 text-[10.5px] font-medium text-center transition-colors cursor-pointer ${
                  active
                    ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.short}
              </button>
            );
          })}
        </div>

        {/* Mode-specific AOI selector */}
        {(distribucionAoiMode === 'entidad' || distribucionAoiMode === 'municipio') && (
          <div className="rounded border border-slate-200 bg-slate-50 p-2 text-[10.5px] text-slate-700 leading-relaxed">
            {distribucionAoiMode === 'entidad' ? (
              filter.cveEnt ? (
                <span>
                  Entidad seleccionada en el panel territorial o mapa:{' '}
                  <strong className="text-petrol-900">
                    {distribucionActiveAoi?.name ?? filter.cveEnt}
                  </strong>
                  . Cambie la entidad en el panel izquierdo o haga clic en el mapa para recalcular el recorte zonal exacto.
                </span>
              ) : (
                <span>
                  Seleccione una <strong>entidad federativa</strong> en el panel territorial izquierdo o haga clic sobre un estado en el mapa para calcular sus estadísticas zonales exactas.
                </span>
              )
            ) : filter.cveMun ? (
              <span>
                Municipio seleccionado:{' '}
                <strong className="text-petrol-900">
                  {distribucionActiveAoi?.name ?? filter.cveMun}
                </strong>
                . Haga clic en cualquier municipio en el mapa o selecciónelo en el panel izquierdo para recalcular.
              </span>
            ) : (
              <span>
                Seleccione primero una entidad y un <strong>municipio</strong> en el panel territorial izquierdo (o en el mapa) para calcular su estadística zonal con píxeles fraccionales.
              </span>
            )}
          </div>
        )}

        {activeCatalogKind && (
          <div className="space-y-1.5">
            {distribucionAoiCatalogLoading ? (
              <div className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-petrol-800" />
                <span>Cargando capa geográfica oficial ({activeCatalogKind.toUpperCase()})...</span>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={aoiSearch}
                    onChange={(e) => setAoiSearch(e.target.value)}
                    placeholder={
                      activeCatalogKind === 'anp'
                        ? 'Buscar entre 232 ANP federales (CONANP)...'
                        : activeCatalogKind === 'cuencas'
                          ? 'Buscar entre 1,474 cuencas (CONAGUA)...'
                          : 'Buscar entre 976 subcuencas hidrográficas...'
                    }
                    className="w-full rounded border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-[11px] text-slate-900 focus:border-petrol-800 focus:outline-none"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded border border-slate-200 divide-y divide-slate-100">
                  {filteredAoiFeatures.length === 0 ? (
                    <div className="p-2.5 text-[10.5px] text-slate-500">
                      Sin coincidencias. También puede hacer clic directamente sobre los polígonos en el mapa.
                    </div>
                  ) : (
                    filteredAoiFeatures.map((feat) => {
                      const selected = distribucionActiveAoi?.id === feat.id;
                      return (
                        <button
                          key={feat.id}
                          type="button"
                          onClick={() => setDistribucionActiveAoi(feat)}
                          className={`block w-full px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-petrol-50 text-petrol-950 font-semibold'
                              : 'bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <div className="truncate text-[11px]">{feat.name}</div>
                          {(feat.subtitle || feat.states) && (
                            <div className="truncate text-[9.5px] text-slate-500">
                              {[feat.subtitle, feat.states].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
                {activeCatalog && (
                  <div className="text-[9.5px] text-slate-500">
                    Fuente oficial: {activeCatalog.source} ({activeCatalog.features.length.toLocaleString('es-MX')} polígonos).
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {distribucionAoiMode === 'poligono_dibujado' && (
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 space-y-2 text-[10.5px]">
            <p className="text-slate-700 leading-snug">
              Active el modo dibujo y haga clic sobre el mapa para marcar al menos 3 vértices. Al cerrar el polígono se calcularán automáticamente las estadísticas zonales con contribución fraccional de píxeles.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {!distribucionDrawActive ? (
                <button
                  type="button"
                  onClick={() => {
                    clearDistribucionDraw();
                    setDistribucionDrawActive(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-petrol-900 cursor-pointer"
                >
                  <PenTool className="h-3 w-3" />
                  <span>Iniciar dibujo en mapa</span>
                </button>
              ) : (
                <>
                  <span className="font-mono text-[10.5px] font-semibold text-amber-800 tabular-nums">
                    {distribucionDrawVertices.length} vértices marcados
                  </span>
                  <button
                    type="button"
                    disabled={distribucionDrawVertices.length === 0}
                    onClick={undoDistribucionDrawVertex}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>Deshacer</span>
                  </button>
                  <button
                    type="button"
                    disabled={distribucionDrawVertices.length < 3}
                    onClick={() => finishDistribucionDrawPolygon()}
                    className="inline-flex items-center gap-1 rounded border border-sci-green-700 bg-sci-green-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sci-green-800 disabled:opacity-40 cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    <span>Cerrar y calcular</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearDistribucionDraw}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Limpiar</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {distribucionAoiMode === 'archivo_externo' && (
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 space-y-2 text-[10.5px]">
            <p className="text-slate-700 leading-snug">
              Cargue un polígono en formato <strong>GeoJSON</strong> (`.geojson`, `.json`) o{' '}
              <strong>KML</strong> (`.kml`) en coordenadas geográficas WGS84 (EPSG:4326) dentro del territorio mexicano.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".geojson,.json,.kml,application/geo+json,application/vnd.google-earth.kml+xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importDistribucionAoiFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Seleccionar archivo GeoJSON o KML</span>
            </button>
            {distribucionUploadError && (
              <div className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[10.5px] text-red-800">
                {distribucionUploadError}
              </div>
            )}
          </div>
        )}

        {/* Inhabited surface threshold selector */}
        <div className="border-t border-slate-100 pt-2 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="font-semibold text-slate-700">
              Umbral de superficie habitada (hab./km²)
            </span>
            <span className="font-mono text-[10px] font-semibold text-petrol-900 tabular-nums">
              {distribucionInhabitedThreshold <= 0.001
                ? '> 0 hab./km²'
                : `≥ ${distribucionInhabitedThreshold.toLocaleString('es-MX')} hab./km²`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {THRESHOLD_OPTIONS.map((opt) => {
              const active = Math.abs(distribucionInhabitedThreshold - opt.value) < 0.0005;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDistribucionInhabitedThreshold(opt.value)}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums cursor-pointer ${
                    active
                      ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Zonal Statistics Results Card */}
      {z ? (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-petrol-800">
                Estadística zonal exacta ({z.resolutionLabel})
              </div>
              <h4 className="text-xs font-bold text-slate-900 truncate" title={z.aoiName}>
                {z.aoiName}
              </h4>
              {z.aoiSubtitle && (
                <div className="text-[10px] text-slate-500 truncate">{z.aoiSubtitle}</div>
              )}
            </div>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
              {z.computedMs} ms
            </span>
          </div>

          {/* Primary KPI Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[10px] font-medium text-slate-500">
                Población estimada modelada
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-petrol-950 tabular-nums">
                {Math.round(z.estimatedPopulation).toLocaleString('es-MX')}
              </div>
              <div className="text-[9.5px] text-slate-500">
                hab. ({z.provider} {z.year})
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[10px] font-medium text-slate-500">
                Superficie territorial (WGS84)
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {z.areaKm2.toLocaleString('es-MX', { maximumFractionDigits: 2 })} km²
              </div>
              <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                {Math.round(z.areaHa).toLocaleString('es-MX')} ha
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[10px] font-medium text-slate-500">
                Densidad poblacional modelada
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {z.densityPerKm2.toLocaleString('es-MX', { maximumFractionDigits: 1 })}
              </div>
              <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                hab./km² ({z.densityPerHa.toFixed(2)} hab./ha)
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[10px] font-medium text-slate-500">
                Superficie habitada
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-sci-green-800 tabular-nums">
                {z.inhabitedAreaPct.toFixed(2)}%
              </div>
              <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                {z.inhabitedAreaKm2.toLocaleString('es-MX', { maximumFractionDigits: 2 })} km²
              </div>
            </div>
          </div>

          {/* Pixel & Concentration Diagnostics */}
          <div className="grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 text-[10px]">
            <div>
              <div className="text-slate-500">Píxeles / parciales</div>
              <div className="font-mono font-semibold text-slate-800 tabular-nums">
                {z.totalPixelsTouched.toLocaleString('es-MX')} /{' '}
                {z.partialBoundaryPixels.toLocaleString('es-MX')}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Suma fraccional</div>
              <div className="font-mono font-semibold text-slate-800 tabular-nums">
                {z.fractionalPixelSum.toLocaleString('es-MX', { maximumFractionDigits: 1 })} px
              </div>
            </div>
            <div>
              <div className="text-slate-500">Top 10% más denso</div>
              <div className="font-mono font-semibold text-petrol-900 tabular-nums">
                {z.concentrationTop10Pct !== null ? `${z.concentrationTop10Pct.toFixed(1)}% pob.` : 'N/D'}
              </div>
            </div>
          </div>

          {/* Spatial Distribution by Density Classes Chart */}
          <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                Distribución espacial por clases de densidad
              </span>
              <span className="text-[9.5px] text-slate-500">% población vs % superficie</span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={binChartData}
                  margin={{ top: 6, right: 6, left: -18, bottom: 2 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="clase"
                    tick={{ fontSize: 9, fill: '#475569' }}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={36}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: '#475569' }}
                    unit="%"
                    domain={[0, 100]}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      `${Number(val).toFixed(1)}%`,
                      name === 'poblacionPct' ? '% Población' : '% Superficie',
                    ]}
                    contentStyle={{
                      fontSize: '10.5px',
                      borderColor: '#cbd5e1',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar
                    dataKey="poblacionPct"
                    name="poblacionPct"
                    fill="#0e4d64"
                    radius={[2, 2, 0, 0]}
                  />
                  <Bar
                    dataKey="superficiePct"
                    name="superficiePct"
                    fill="#94a3b8"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Multi-year & Cross-Source Comparison on Same AOI */}
          <div className="border-t border-slate-100 pt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                Serie temporal y WorldPop vs. GHS-POP en esta AOI
              </span>
              <button
                type="button"
                disabled={distribucionMultiLayerLoading}
                onClick={() => void runDistribucionMultiLayerComparison()}
                className="inline-flex items-center gap-1 rounded border border-petrol-800 bg-white px-2 py-1 text-[10px] font-semibold text-petrol-900 hover:bg-petrol-50 disabled:opacity-50 cursor-pointer"
              >
                {distribucionMultiLayerLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <BarChart3 className="h-3 w-3" />
                )}
                <span>Comparar 2000–2030</span>
              </button>
            </div>

            {distribucionMultiLayerRows.length > 0 && (
              <div className="space-y-2">
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={multiChartData}
                      margin={{ top: 4, right: 4, left: -12, bottom: 2 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="etiqueta"
                        tick={{ fontSize: 8.5, fill: '#475569' }}
                        interval={0}
                        angle={-25}
                        textAnchor="end"
                        height={38}
                      />
                      <YAxis tick={{ fontSize: 9, fill: '#475569' }} />
                      <Tooltip
                        formatter={(val: unknown) => [
                          `${Number(val).toLocaleString('es-MX')} hab.`,
                          'Población estimada',
                        ]}
                        contentStyle={{
                          fontSize: '10.5px',
                          borderColor: '#cbd5e1',
                          borderRadius: '6px',
                        }}
                      />
                      <Bar dataKey="poblacion" fill="#0f766e" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="max-h-40 overflow-y-auto rounded border border-slate-200">
                  <table className="w-full text-left text-[10px]">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-2 py-1 font-semibold">Producto / Año</th>
                        <th className="px-2 py-1 font-semibold text-right">Pob. est.</th>
                        <th className="px-2 py-1 font-semibold text-right">Densidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {distribucionMultiLayerRows.map((row) => (
                        <tr key={row.layerId} className="hover:bg-slate-50">
                          <td className="px-2 py-1 font-sans text-slate-800">
                            <span className="font-medium">{row.provider}</span> · {row.year}
                            {row.isProjection ? ' (proy.)' : ''}
                            <div className="text-[9px] text-slate-500">
                              {row.unitLabel} · {row.resolutionLabel}
                            </div>
                          </td>
                          <td className="px-2 py-1 text-right text-slate-900">
                            {Math.round(row.estimatedPopulation).toLocaleString('es-MX')}
                          </td>
                          <td className="px-2 py-1 text-right text-slate-700">
                            {row.densityPerKm2.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Exports Toolbar */}
          <div className="border-t border-slate-100 pt-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-petrol-800" />
              <span>Exportar CSV</span>
            </button>

            <button
              type="button"
              disabled={!z.clippedRaster || geotiffBusy}
              onClick={handleExportGeoTiff}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
              title="Descarga el recorte raster Float32 EPSG:4326 correspondiente al área de interés"
            >
              <FileDown className="h-3.5 w-3.5 text-sci-green-700" />
              <span>GeoTIFF (.tif)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('comparador-distribucion')}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-petrol-900 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Comparar entidades</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('reportes-ampliado')}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-petrol-950 hover:bg-slate-100 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-petrol-800" />
              <span>Reporte PDF</span>
            </button>
          </div>

          {/* Fractional Pixel Method Documentation */}
          <div className="rounded border border-slate-200 bg-slate-50/80 p-2 text-[10px] leading-relaxed text-slate-600">
            <span className="font-semibold text-slate-800">Método de píxeles fraccionales: </span>
            {z.fractionalMethodDocumentation}
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-petrol-950">
              Resumen nacional · {activeDistribucionLayer.provider} ({activeDistribucionLayer.year})
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {activeDistribucionLayer.resolutionLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="text-[10px] text-slate-500">Población nacional estimada</div>
              <div className="font-mono text-sm font-bold text-petrol-950 tabular-nums">
                {Math.round(activeDistribucionLayer.nationalSummary.estimatedPopulation).toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="text-[10px] text-slate-500">Densidad nacional modelada</div>
              <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {activeDistribucionLayer.nationalSummary.densityPerKm2.toFixed(1)} hab./km²
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="text-[10px] text-slate-500">Superficie territorial</div>
              <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {Math.round(activeDistribucionLayer.nationalSummary.areaKm2).toLocaleString('es-MX')} km²
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="text-[10px] text-slate-500">Superficie habitada (≥1)</div>
              <div className="font-mono text-xs font-semibold text-sci-green-800 tabular-nums">
                {activeDistribucionLayer.nationalSummary.inhabitedAreaPct.toFixed(2)}%
              </div>
            </div>
          </div>
          <p className="text-[10.5px] text-slate-600 leading-snug">
            Seleccione una entidad, municipio, cuenca, subcuenca o ANP, dibuje un polígono o cargue un archivo GeoJSON/KML para calcular estadísticas zonales exactas con ponderación fraccional de píxeles.
          </p>
          <button
            type="button"
            onClick={() => setActiveModal('comparador-distribucion')}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Abrir comparador estatal y entre fuentes (WorldPop vs. GHS-POP)</span>
          </button>
        </div>
      )}
    </div>
  );
}
