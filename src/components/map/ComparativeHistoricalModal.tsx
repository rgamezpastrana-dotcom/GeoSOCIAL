import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Lock,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { FEDERAL_ENTITIES } from '../../config';
import {
  CHOROPLETH_COLOR_RAMPS,
  DEFAULT_COLOR_RAMP_ID,
  DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID,
  NO_DATA_FILL_COLOR,
  extractFeatureKey,
} from '../../services/cartography';
import {
  buildHistoricalComparisonBundle,
  loadHistoricalMunicipalitiesYear,
  type HistoricalChangeMetric,
  type HistoricalChangeRecord,
  type HistoricalEditionYear,
  type HistoricalMunicipalityYearFile,
} from '../../services/data';
import { computeClassBreaks } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { ClassBreak, TerritorialGeoFeature } from '../../types';

function resolveBreakColor(val: number | null | undefined, breaks: ClassBreak[]): string {
  if (val === null || val === undefined || !Number.isFinite(val) || breaks.length === 0) {
    return NO_DATA_FILL_COLOR;
  }
  for (let i = 0; i < breaks.length; i += 1) {
    const b = breaks[i];
    const isLast = i === breaks.length - 1;
    if (isLast ? val >= b.min && val <= b.max : val >= b.min && val < b.max) {
      return b.color;
    }
  }
  return val < breaks[0].min ? breaks[0].color : breaks[breaks.length - 1].color;
}

interface ComparativeHistoricalModalProps {
  state: GeoSocialState;
}

interface ProjectedPolygon {
  cvegeo: string;
  name: string;
  rings: Array<Array<[number, number]>>;
  bbox: [number, number, number, number];
}

const CANVAS_W = 400;
const CANVAS_H = 290;

function projectGeoFeatures(
  features: TerritorialGeoFeature[],
  level: 'entidad' | 'municipio',
  canvasW: number,
  canvasH: number,
  padding = 14,
): ProjectedPolygon[] {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const rawPolys: Array<{ cvegeo: string; name: string; rings: Array<Array<[number, number]>> }> = [];

  const collectRings = (geom: TerritorialGeoFeature['geometry']): Array<Array<[number, number]>> => {
    if (!geom) return [];
    if (geom.type === 'Polygon') {
      const coords = geom.coordinates as number[][][];
      return coords.map((ring) => ring.map(([x, y]) => [x, y] as [number, number]));
    }
    if (geom.type === 'MultiPolygon') {
      const coords = geom.coordinates as number[][][][];
      const out: Array<Array<[number, number]>> = [];
      for (const poly of coords) {
        for (const ring of poly) {
          out.push(ring.map(([x, y]) => [x, y] as [number, number]));
        }
      }
      return out;
    }
    return [];
  };

  for (const feat of features) {
    const keyInfo = extractFeatureKey(feat.properties, level);
    if (!keyInfo.cvegeo) continue;
    const rings = collectRings(feat.geometry);
    if (rings.length === 0) continue;
    for (const ring of rings) {
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    rawPolys.push({
      cvegeo: keyInfo.cvegeo,
      name: String(
        feat.properties?.NOMGEO ??
          feat.properties?.NOM_MUN ??
          feat.properties?.NOM_ENT ??
          keyInfo.cvegeo,
      ),
      rings,
    });
  }

  if (!Number.isFinite(minLon) || rawPolys.length === 0) return [];

  const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));
  const geoW = Math.max(1e-6, (maxLon - minLon) * cosLat);
  const geoH = Math.max(1e-6, maxLat - minLat);

  const availW = canvasW - padding * 2;
  const availH = canvasH - padding * 2;
  const scale = Math.min(availW / geoW, availH / geoH);
  const offsetX = padding + (availW - geoW * scale) / 2;
  const offsetY = padding + (availH - geoH * scale) / 2;

  return rawPolys.map((p) => {
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    const projectedRings = p.rings.map((ring) =>
      ring.map(([lon, lat]) => {
        const x = offsetX + (lon - minLon) * cosLat * scale;
        const y = offsetY + (maxLat - lat) * scale;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
        return [x, y] as [number, number];
      }),
    );
    return {
      cvegeo: p.cvegeo,
      name: p.name,
      rings: projectedRings,
      bbox: [bx0, by0, bx1, by1],
    };
  });
}

function pointInRing(px: number, py: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function createDiagonalHatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 8;
  tile.height = 8;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#e2e8f0';
  tctx.fillRect(0, 0, 8, 8);
  tctx.strokeStyle = '#64748b';
  tctx.lineWidth = 1.6;
  tctx.beginPath();
  tctx.moveTo(-2, 8);
  tctx.lineTo(8, -2);
  tctx.moveTo(2, 10);
  tctx.lineTo(10, 2);
  tctx.stroke();
  return ctx.createPattern(tile, 'repeat');
}

interface SyncMapCanvasProps {
  title: string;
  subtitle: string;
  polygons: ProjectedPolygon[];
  colorByCvegeo: Record<string, string>;
  hatchedCvegeos?: Set<string>;
  hoveredCvegeo: string | null;
  onHoverCvegeo: (cvegeo: string | null) => void;
  blockedMessage?: string | null;
  legendSwatches: Array<{ color: string; label: string }>;
}

function SyncMapCanvas({
  title,
  subtitle,
  polygons,
  colorByCvegeo,
  hatchedCvegeos,
  hoveredCvegeo,
  onHoverCvegeo,
  blockedMessage,
  legendSwatches,
}: SyncMapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const hatchPattern = hatchedCvegeos && hatchedCvegeos.size > 0 ? createDiagonalHatchPattern(ctx) : null;

    for (const poly of polygons) {
      const isHatched = Boolean(hatchedCvegeos?.has(poly.cvegeo));
      const fill = isHatched && hatchPattern ? hatchPattern : (colorByCvegeo[poly.cvegeo] ?? '#e2e8f0');
      ctx.beginPath();
      for (const ring of poly.rings) {
        if (ring.length < 2) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let i = 1; i < ring.length; i++) {
          ctx.lineTo(ring[i][0], ring[i][1]);
        }
        ctx.closePath();
      }
      ctx.fillStyle = fill;
      ctx.fill('evenodd');
      ctx.strokeStyle = isHatched ? '#475569' : '#334155';
      ctx.lineWidth = polygons.length > 60 ? 0.55 : 0.9;
      ctx.stroke();
    }

    if (hoveredCvegeo) {
      const target = polygons.find((p) => p.cvegeo === hoveredCvegeo);
      if (target) {
        ctx.beginPath();
        for (const ring of target.rings) {
          if (ring.length < 2) continue;
          ctx.moveTo(ring[0][0], ring[0][1]);
          for (let i = 1; i < ring.length; i++) {
            ctx.lineTo(ring[i][0], ring[i][1]);
          }
          ctx.closePath();
        }
        ctx.strokeStyle = '#072c3a';
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [polygons, colorByCvegeo, hatchedCvegeos, hoveredCvegeo]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || polygons.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const py = ((e.clientY - rect.top) / rect.height) * CANVAS_H;

    for (const poly of polygons) {
      const [bx0, by0, bx1, by1] = poly.bbox;
      if (px < bx0 || px > bx1 || py < by0 || py > by1) continue;
      if (poly.rings.some((ring) => pointInRing(px, py, ring))) {
        if (hoveredCvegeo !== poly.cvegeo) onHoverCvegeo(poly.cvegeo);
        return;
      }
    }
    if (hoveredCvegeo !== null) onHoverCvegeo(null);
  };

  return (
    <div className="flex flex-col rounded-md border border-slate-200 bg-white overflow-hidden">
      <div className="border-b border-slate-200 px-3 py-2 bg-slate-50/75">
        <div className="text-xs font-bold text-slate-900 truncate">{title}</div>
        <div className="text-[10.5px] text-slate-500 truncate">{subtitle}</div>
      </div>

      <div className="relative bg-slate-50">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => onHoverCvegeo(null)}
          className="block w-full h-auto aspect-[400/290] cursor-crosshair"
        />
        {blockedMessage && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/85 p-4 text-center backdrop-blur-[1px]">
            <div className="max-w-xs space-y-1.5 rounded-md border border-rose-300 bg-rose-50 p-3 text-rose-950">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold">
                <Lock className="h-3.5 w-3.5 text-rose-700" />
                <span>Comparación bloqueada</span>
              </div>
              <p className="text-[11px] leading-snug">{blockedMessage}</p>
            </div>
          </div>
        )}
      </div>

      {legendSwatches.length > 0 && (
        <div className="border-t border-slate-100 px-2.5 py-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9.5px] text-slate-600">
          {legendSwatches.map((sw, idx) => (
            <span key={idx} className="inline-flex items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-[2px] border border-slate-900/15 shrink-0"
                style={{ backgroundColor: sw.color }}
              />
              <span className="font-mono tabular-nums">{sw.label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

type TableSortField = 'name' | 'valFrom' | 'valTo' | 'absChange' | 'pctChange' | 'tmacPct' | 'densityAbsChange';

function fmtCell(v: number | null | undefined, unit: string, isRate: boolean): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  if (unit === '%') return `${v.toFixed(2)}%`;
  if (isRate) return v.toFixed(2);
  return Math.round(v).toLocaleString('es-MX');
}

function fmtDeltaCell(v: number | null | undefined, suffix: string, decimals = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  const body = decimals === 0 ? Math.round(v).toLocaleString('es-MX') : v.toFixed(decimals);
  return `${sign}${body}${suffix}`;
}

export function ComparativeHistoricalModal({ state }: ComparativeHistoricalModalProps) {
  const {
    historicalManifest,
    historicalNacionalEntidades,
    historicalMuniByYear,
    historicalYearFrom,
    setHistoricalYearFrom,
    historicalYearTo,
    setHistoricalYearTo,
    historicalChangeMetric,
    setHistoricalChangeMetric,
    indicatorCode,
    setIndicatorCode,
    mapLayers,
    areaKm2Lookup,
    filter,
    setCveEnt,
    setLevel,
    selectTerritoryByCvegeo,
    setActiveModal,
  } = state;

  const [scopeMode, setScopeMode] = useState<'entidad' | 'municipio'>(
    filter.level === 'municipio' && filter.cveEnt ? 'municipio' : 'entidad',
  );
  const [selectedEntForMun, setSelectedEntForMun] = useState<string>(filter.cveEnt || '15');
  const [localMuniCache, setLocalMuniCache] = useState<
    Partial<Record<HistoricalEditionYear, HistoricalMunicipalityYearFile>>
  >({});
  const [hoveredCvegeo, setHoveredCvegeo] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'tabla' | 'compatibilidad'>('tabla');
  const [tableSearch, setTableSearch] = useState('');
  const [sortField, setSortField] = useState<TableSortField>('tmacPct');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  // Ensure municipal files for selected yearFrom / yearTo are available locally
  useEffect(() => {
    const missing: HistoricalEditionYear[] = [];
    if (!historicalMuniByYear[historicalYearFrom] && !localMuniCache[historicalYearFrom]) {
      missing.push(historicalYearFrom);
    }
    if (
      historicalYearTo !== historicalYearFrom &&
      !historicalMuniByYear[historicalYearTo] &&
      !localMuniCache[historicalYearTo]
    ) {
      missing.push(historicalYearTo);
    }
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(missing.map((y) => loadHistoricalMunicipalitiesYear(y))).then((files) => {
      if (cancelled) return;
      setLocalMuniCache((prev) => {
        const next = { ...prev };
        missing.forEach((yr, idx) => {
          if (files[idx]) next[yr] = files[idx]!;
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [historicalYearFrom, historicalYearTo, historicalMuniByYear, localMuniCache]);

  const effectiveMuniFrom =
    historicalMuniByYear[historicalYearFrom] ?? localMuniCache[historicalYearFrom] ?? null;
  const effectiveMuniTo =
    historicalMuniByYear[historicalYearTo] ?? localMuniCache[historicalYearTo] ?? null;

  // Trigger municipal geometry load if user switches to municipio scope inside modal
  useEffect(() => {
    if (scopeMode === 'municipio' && selectedEntForMun) {
      const hasMunGeom = Boolean(
        mapLayers.municipios?.indexedFeatures.some((f) => f.cveEnt === selectedEntForMun),
      );
      if (!hasMunGeom && filter.cveEnt !== selectedEntForMun) {
        setCveEnt(selectedEntForMun);
        setLevel('municipio');
      }
    }
  }, [scopeMode, selectedEntForMun, mapLayers.municipios, filter.cveEnt, setCveEnt, setLevel]);

  const surfaceAreasMap = useMemo(() => {
    const out: Record<string, { areaKm2: number }> = {};
    for (const [cg, km2] of Object.entries(areaKm2Lookup)) {
      if (typeof km2 === 'number' && Number.isFinite(km2) && km2 > 0) {
        out[cg] = { areaKm2: km2 };
      }
    }
    return out;
  }, [areaKm2Lookup]);

  const effectiveMetric: HistoricalChangeMetric =
    historicalChangeMetric === 'level_to' ? 'tmac' : historicalChangeMetric;

  const modalBundle = useMemo(() => {
    if (!historicalManifest || !historicalNacionalEntidades) return null;
    return buildHistoricalComparisonBundle({
      manifest: historicalManifest,
      nacionalEntidades: historicalNacionalEntidades,
      muniFrom: effectiveMuniFrom,
      muniTo: effectiveMuniTo,
      level: scopeMode,
      selectedEntityCode: scopeMode === 'municipio' ? selectedEntForMun : null,
      yearFrom: historicalYearFrom,
      yearTo: historicalYearTo,
      indicatorCode,
      changeMetric: effectiveMetric,
      surfaceAreasByCvegeo: surfaceAreasMap,
    });
  }, [
    historicalManifest,
    historicalNacionalEntidades,
    effectiveMuniFrom,
    effectiveMuniTo,
    scopeMode,
    selectedEntForMun,
    historicalYearFrom,
    historicalYearTo,
    indicatorCode,
    effectiveMetric,
    surfaceAreasMap,
  ]);

  // Project GeoJSON features for active scope
  const projectedPolygons = useMemo(() => {
    if (scopeMode === 'entidad') {
      const feats = (mapLayers.entidades?.geojson.features ?? []) as TerritorialGeoFeature[];
      return projectGeoFeatures(feats, 'entidad', CANVAS_W, CANVAS_H);
    }
    const feats = (
      mapLayers.municipios?.indexedFeatures
        .filter((f) => f.cveEnt === selectedEntForMun)
        .map((f) => f.feature) ?? []
    ) as TerritorialGeoFeature[];
    return projectGeoFeatures(feats, 'municipio', CANVAS_W, CANVAS_H);
  }, [scopeMode, selectedEntForMun, mapLayers.entidades, mapLayers.municipios]);

  // Shared sequential scale across Year A and Year B so both maps are 100% visually comparable
  const { colorMapA, colorMapB, seqSwatches, colorMapChange, divSwatches } = useMemo(() => {
    if (!modalBundle) {
      return {
        colorMapA: {} as Record<string, string>,
        colorMapB: {} as Record<string, string>,
        seqSwatches: [] as Array<{ color: string; label: string }>,
        colorMapChange: {} as Record<string, string>,
        divSwatches: [] as Array<{ color: string; label: string }>,
      };
    }
    const fmt =
      modalBundle.indicator.unit === '%'
        ? 'percentage'
        : modalBundle.indicator.isRate
          ? 'decimal'
          : 'integer';

    const combinedLevels: Array<number | null> = [];
    for (const r of modalBundle.records) {
      combinedLevels.push(r.valFrom, r.valTo);
    }
    const sharedBreaks = computeClassBreaks(
      combinedLevels,
      'quantiles',
      5,
      DEFAULT_COLOR_RAMP_ID,
      fmt,
    );

    const mapA: Record<string, string> = {};
    const mapB: Record<string, string> = {};
    for (const r of modalBundle.records) {
      mapA[r.cvegeo] = resolveBreakColor(r.valFrom, sharedBreaks);
      mapB[r.cvegeo] = resolveBreakColor(r.valTo, sharedBreaks);
    }

    const changeVals = modalBundle.records.map((r) => r.activeValue);
    const changeFmt =
      effectiveMetric === 'abs' && !modalBundle.indicator.isRate
        ? 'integer'
        : effectiveMetric === 'density_abs' || effectiveMetric === 'abs'
          ? 'decimal'
          : 'percentage';

    const divBreaks = computeClassBreaks(
      changeVals,
      'quantiles',
      7,
      DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID,
      changeFmt,
      { divergentZeroCentered: true },
    );

    const mapC: Record<string, string> = {};
    for (const r of modalBundle.records) {
      mapC[r.cvegeo] = resolveBreakColor(r.activeValue, divBreaks);
    }

    const divRamp =
      CHOROPLETH_COLOR_RAMPS.find((r) => r.id === DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID) ??
      CHOROPLETH_COLOR_RAMPS[0];
    const seqSw = sharedBreaks.map((b) => ({ color: b.color, label: b.label }));
    const divSw =
      divBreaks.length > 0
        ? [
            { color: divRamp.colors[0], label: 'Fuerte descenso' },
            { color: divRamp.colors[3], label: 'Estable (≈0)' },
            { color: divRamp.colors[6], label: 'Fuerte aumento' },
          ]
        : [];

    return {
      colorMapA: mapA,
      colorMapB: mapB,
      seqSwatches: seqSw,
      colorMapChange: mapC,
      divSwatches: divSw,
    };
  }, [modalBundle, effectiveMetric]);

  const hoveredRec: HistoricalChangeRecord | null =
    hoveredCvegeo && modalBundle ? (modalBundle.recordsByCvegeo[hoveredCvegeo] ?? null) : null;

  // Filtered and sorted table rows
  const sortedRows = useMemo(() => {
    if (!modalBundle) return [];
    const q = tableSearch.trim().toLowerCase();
    const list = q
      ? modalBundle.records.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.cvegeo.includes(q) ||
            r.entityName.toLowerCase().includes(q),
        )
      : [...modalBundle.records];

    const mult = sortDir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (sortField === 'name') return a.name.localeCompare(b.name, 'es-MX') * mult;
      const va = a[sortField];
      const vb = b[sortField];
      if (va === null && vb === null) return a.cvegeo.localeCompare(b.cvegeo);
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va - vb) * mult;
    });
    return list;
  }, [modalBundle, tableSearch, sortField, sortDir]);

  const toggleSort = (field: TableSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    if (!modalBundle) return;
    const headers = [
      'CVEGEO',
      'Territorio',
      'Entidad',
      `${modalBundle.indicator.code}_${modalBundle.yearFrom}`,
      `${modalBundle.indicator.code}_${modalBundle.yearTo}`,
      'Cambio_Absoluto',
      'Cambio_Porcentual',
      'TMAC_Anual_Pct',
      `Densidad_${modalBundle.yearFrom}_hab_km2`,
      `Densidad_${modalBundle.yearTo}_hab_km2`,
      'Cambio_Densidad_hab_km2',
      'Compatibilidad_Territorial',
      'Observacion_Compatibilidad',
    ];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = modalBundle.records.map((r) => [
      `="${r.cvegeo}"`,
      r.name,
      r.entityName,
      r.valFrom ?? '',
      r.valTo ?? '',
      r.absChange ?? '',
      r.pctChange ?? '',
      r.tmacPct ?? '',
      r.densityFrom ?? '',
      r.densityTo ?? '',
      r.densityAbsChange ?? '',
      r.compatibility.status,
      r.compatibility.reason,
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GeoSOCIAL_Historico_${modalBundle.indicator.code}_${modalBundle.yearFrom}_${modalBundle.yearTo}_${scopeMode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!historicalManifest || !modalBundle) {
    return (
      <div className="p-6 text-sm text-slate-600">
        Cargando series históricas oficiales INEGI (1990–2025)...
      </div>
    );
  }

  const ind = modalBundle.indicator;
  const comp = modalBundle.indicatorComparability;

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      {/* 1. Barra de configuración del comparador dual */}
      <div className="rounded-md border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="cmp-hist-from" className="block text-[11px] font-medium text-slate-700">
              Año inicial (Mapa A)
            </label>
            <select
              id="cmp-hist-from"
              value={historicalYearFrom}
              onChange={(e) =>
                setHistoricalYearFrom(Number(e.target.value) as HistoricalEditionYear)
              }
              className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
            >
              {historicalManifest.editions.slice(0, -1).map((ed) => (
                <option key={ed.year} value={ed.year}>
                  {ed.year} · {ed.type === 'encuesta' ? 'Encuesta' : ed.type === 'conteo' ? 'Conteo' : 'Censo'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cmp-hist-to" className="block text-[11px] font-medium text-slate-700">
              Año final (Mapa B)
            </label>
            <select
              id="cmp-hist-to"
              value={historicalYearTo}
              onChange={(e) =>
                setHistoricalYearTo(Number(e.target.value) as HistoricalEditionYear)
              }
              className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
            >
              {historicalManifest.editions.slice(1).map((ed) => (
                <option key={ed.year} value={ed.year}>
                  {ed.year} · {ed.type === 'encuesta' ? 'Encuesta' : ed.type === 'conteo' ? 'Conteo' : 'Censo'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cmp-hist-ind" className="block text-[11px] font-medium text-slate-700">
              Indicador oficial INEGI
            </label>
            <select
              id="cmp-hist-ind"
              value={indicatorCode}
              onChange={(e) => setIndicatorCode(e.target.value)}
              className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {historicalManifest.indicators.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} — {item.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cmp-hist-metric" className="block text-[11px] font-medium text-slate-700">
              Métrica de cambio (Mapa C)
            </label>
            <select
              id="cmp-hist-metric"
              value={effectiveMetric}
              onChange={(e) => setHistoricalChangeMetric(e.target.value as HistoricalChangeMetric)}
              className="mt-1 w-full min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="tmac" disabled={!comp.allowedMetrics.includes('tmac')}>
                TMAC (% anual)
              </option>
              <option value="pct" disabled={!comp.allowedMetrics.includes('pct')}>
                Cambio porcentual (%)
              </option>
              <option value="abs" disabled={!comp.allowedMetrics.includes('abs')}>
                Cambio absoluto ({ind.unit === '%' ? 'pp' : ind.unit})
              </option>
              <option value="density_abs" disabled={!comp.allowedMetrics.includes('density_abs')}>
                Δ Densidad (hab./km²)
              </option>
              <option value="density_pct" disabled={!comp.allowedMetrics.includes('density_pct')}>
                Δ % Densidad
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="cmp-hist-scope" className="block text-[11px] font-medium text-slate-700">
              Ámbito cartográfico
            </label>
            <div className="mt-1 flex gap-1.5">
              <select
                id="cmp-hist-scope"
                value={scopeMode === 'entidad' ? 'entidad' : `mun:${selectedEntForMun}`}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'entidad') {
                    setScopeMode('entidad');
                  } else {
                    const entCode = v.slice(4);
                    setSelectedEntForMun(entCode);
                    setScopeMode('municipio');
                  }
                }}
                className="min-w-0 flex-1 min-h-9 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                <option value="entidad">Nacional (32 entidades)</option>
                <optgroup label="Municipios por entidad">
                  {FEDERAL_ENTITIES.map((ent) => (
                    <option key={ent.cveEnt} value={`mun:${ent.cveEnt}`}>
                      Mun. · {ent.shortName} ({ent.cveEnt})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
        </div>

        {/* Avisos metodológicos y barra de exportación */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 tabular-nums">
            <span>
              Periodo: <strong className="text-slate-900">{modalBundle.yearFrom}–{modalBundle.yearTo}</strong>{' '}
              ({modalBundle.elapsedYears.toFixed(2)} años exactos)
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Compatibles:{' '}
              <strong className="text-sci-green-800">
                {modalBundle.compatibleCount.toLocaleString('es-MX')}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Excluidos:{' '}
              <strong
                className={
                  modalBundle.incompatibleRecords.length > 0 ? 'text-amber-800' : 'text-slate-600'
                }
              >
                {modalBundle.incompatibleRecords.length.toLocaleString('es-MX')}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-8 items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-petrol-900 hover:bg-petrol-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar evolución CSV</span>
          </button>
        </div>

        {comp.status !== 'comparable' && (
          <div
            className={`flex items-start gap-2 rounded border px-3 py-2 text-[11px] leading-snug ${
              comp.status === 'no_comparable'
                ? 'border-rose-300 bg-rose-50 text-rose-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            {comp.status === 'no_comparable' ? (
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            )}
            <span>
              <strong>
                {comp.status === 'no_comparable'
                  ? 'Bloqueo metodológico:'
                  : 'Nota de comparabilidad:'}
              </strong>{' '}
              {comp.reason}
            </span>
          </div>
        )}
      </div>

      {/* 2. Tres mapas sincronizados: Año A | Año B | Mapa de Cambio Divergente */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <SyncMapCanvas
          title={`Año inicial · ${modalBundle.yearFrom} (${modalBundle.editionFrom.type === 'encuesta' ? 'Encuesta' : modalBundle.editionFrom.type === 'conteo' ? 'Conteo' : 'Censo'})`}
          subtitle={`${ind.shortLabel} · Escala unificada ${modalBundle.yearFrom}–${modalBundle.yearTo}`}
          polygons={projectedPolygons}
          colorByCvegeo={colorMapA}
          hoveredCvegeo={hoveredCvegeo}
          onHoverCvegeo={setHoveredCvegeo}
          legendSwatches={seqSwatches}
        />
        <SyncMapCanvas
          title={`Año final · ${modalBundle.yearTo} (${modalBundle.editionTo.type === 'encuesta' ? 'Encuesta' : modalBundle.editionTo.type === 'conteo' ? 'Conteo' : 'Censo'})`}
          subtitle={`${ind.shortLabel} · Escala unificada ${modalBundle.yearFrom}–${modalBundle.yearTo}`}
          polygons={projectedPolygons}
          colorByCvegeo={colorMapB}
          hoveredCvegeo={hoveredCvegeo}
          onHoverCvegeo={setHoveredCvegeo}
          legendSwatches={seqSwatches}
        />
        <SyncMapCanvas
          title={`Cambio territorial (${modalBundle.yearFrom} → ${modalBundle.yearTo})`}
          subtitle="Rampa divergente centrada en 0 · Tramado gris = no comparable"
          polygons={projectedPolygons}
          colorByCvegeo={colorMapChange}
          hatchedCvegeos={modalBundle.incompatibleCvegeos}
          hoveredCvegeo={hoveredCvegeo}
          onHoverCvegeo={setHoveredCvegeo}
          blockedMessage={comp.status === 'no_comparable' ? comp.reason : null}
          legendSwatches={divSwatches}
        />
      </div>

      {/* Barra de lectura sincronizada al pasar el cursor */}
      <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 tabular-nums">
        {hoveredRec ? (
          <>
            <div className="font-semibold text-slate-900">
              <span className="font-mono text-petrol-800 mr-1.5">{hoveredRec.cvegeo}</span>
              {hoveredRec.name}
            </div>
            {hoveredRec.compatibility.comparable && comp.status !== 'no_comparable' ? (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span>
                  {modalBundle.yearFrom}: <strong>{fmtCell(hoveredRec.valFrom, ind.unit, ind.isRate)}</strong>
                </span>
                <span>
                  {modalBundle.yearTo}: <strong>{fmtCell(hoveredRec.valTo, ind.unit, ind.isRate)}</strong>
                </span>
                <span
                  className={
                    (hoveredRec.absChange ?? 0) > 0
                      ? 'text-petrol-900 font-semibold'
                      : (hoveredRec.absChange ?? 0) < 0
                        ? 'text-rose-800 font-semibold'
                        : 'text-slate-600'
                  }
                >
                  Δ {fmtDeltaCell(hoveredRec.absChange, ind.unit === '%' ? ' pp' : '', ind.isRate ? 2 : 0)}
                  {hoveredRec.pctChange !== null ? ` (${fmtDeltaCell(hoveredRec.pctChange, '%')})` : ''}
                </span>
                {hoveredRec.tmacPct !== null && (
                  <span>
                    TMAC: <strong>{fmtDeltaCell(hoveredRec.tmacPct, '%')}</strong>
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{hoveredRec.compatibility.reason}</span>
              </div>
            )}
          </>
        ) : (
          <span className="text-[11px] text-slate-500">
            Pase el cursor sobre cualquiera de los tres mapas para inspeccionar sincrónicamente los valores de {modalBundle.yearFrom}, {modalBundle.yearTo} y su variación.
          </span>
        )}
      </div>

      {/* 3. Tablas de evolución histórica y Control de compatibilidad territorial */}
      <div className="rounded-md border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 bg-slate-50/75">
          <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('tabla')}
              className={`rounded px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'tabla'
                  ? 'bg-white text-petrol-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tabla de evolución histórica ({sortedRows.length.toLocaleString('es-MX')})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compatibilidad')}
              className={`rounded px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'compatibilidad'
                  ? 'bg-white text-amber-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Control de compatibilidad ({modalBundle.incompatibleRecords.length})
            </button>
          </div>

          {activeTab === 'tabla' && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Buscar territorio o CVEGEO..."
                className="w-full min-h-8 rounded border border-slate-300 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
              />
            </div>
          )}
        </div>

        {activeTab === 'tabla' ? (
          <div className="max-h-80 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-mono">CVEGEO</th>
                  <th className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      Territorio <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('valFrom')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      {modalBundle.yearFrom} <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('valTo')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      {modalBundle.yearTo} <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('absChange')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      Δ Abs. <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('pctChange')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      Δ % <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('tmacPct')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      TMAC % <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-mono">
                    <button
                      type="button"
                      onClick={() => toggleSort('densityAbsChange')}
                      className="inline-flex items-center gap-1 hover:text-petrol-900 cursor-pointer"
                    >
                      Δ Dens. <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2">Compatibilidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {sortedRows.slice(0, 250).map((row) => (
                  <tr
                    key={row.cvegeo}
                    onMouseEnter={() => setHoveredCvegeo(row.cvegeo)}
                    onMouseLeave={() => setHoveredCvegeo(null)}
                    onClick={() => {
                      selectTerritoryByCvegeo(row.cvegeo);
                      setActiveModal(null);
                    }}
                    className={`hover:bg-petrol-50/50 cursor-pointer ${
                      !row.compatibility.comparable ? 'bg-amber-50/35' : ''
                    }`}
                  >
                    <td className="px-3 py-1.5 font-mono text-[11px] text-slate-600">{row.cvegeo}</td>
                    <td className="px-3 py-1.5 font-medium text-slate-900 max-w-[200px] truncate">
                      {row.name}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-700">
                      {fmtCell(row.valFrom, ind.unit, ind.isRate)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold text-slate-900">
                      {fmtCell(row.valTo, ind.unit, ind.isRate)}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-mono ${
                        row.absChange === null
                          ? 'text-slate-400'
                          : row.absChange > 0
                            ? 'text-petrol-900 font-semibold'
                            : row.absChange < 0
                              ? 'text-rose-800 font-semibold'
                              : 'text-slate-600'
                      }`}
                    >
                      {fmtDeltaCell(row.absChange, ind.unit === '%' ? ' pp' : '', ind.isRate ? 2 : 0)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-700">
                      {fmtDeltaCell(row.pctChange, '%')}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-mono font-semibold ${
                        row.tmacPct === null
                          ? 'text-slate-400'
                          : row.tmacPct > 0
                            ? 'text-petrol-900'
                            : row.tmacPct < 0
                              ? 'text-rose-800'
                              : 'text-slate-600'
                      }`}
                    >
                      {fmtDeltaCell(row.tmacPct, '%')}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-700">
                      {fmtDeltaCell(row.densityAbsChange, '', 1)}
                    </td>
                    <td className="px-3 py-1.5 text-[10.5px]">
                      {row.compatibility.comparable ? (
                        <span className="text-sci-green-800 font-medium">Compatible</span>
                      ) : (
                        <span
                          className="text-amber-800 font-semibold"
                          title={row.compatibility.reason}
                        >
                          {row.compatibility.status.replace('_', ' ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-3.5 space-y-2.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              Los municipios creados, segregados, suprimidos o con modificación de límites entre{' '}
              <strong>{modalBundle.yearFrom}</strong> y <strong>{modalBundle.yearTo}</strong> se
              excluyen automáticamente del cálculo de crecimiento, TMAC y densidad, y se representan
              con tramado diagonal gris en el mapa de cambio.
            </p>
            {modalBundle.incompatibleRecords.length === 0 ? (
              <div className="rounded border border-sci-green-200 bg-sci-green-50/70 px-3 py-3 text-xs text-sci-green-900">
                Todas las unidades territoriales del ámbito seleccionado presentan compatibilidad
                geográfica entre {modalBundle.yearFrom} y {modalBundle.yearTo}.
              </div>
            ) : (
              <div className="max-h-72 overflow-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-mono">CVEGEO</th>
                      <th className="px-3 py-2">Municipio</th>
                      <th className="px-3 py-2">Estado</th>
                      <th className="px-3 py-2">Motivo de exclusión (INEGI)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {modalBundle.incompatibleRecords.map((rec) => (
                      <tr key={rec.cvegeo} className="hover:bg-slate-50">
                        <td className="px-3 py-1.5 font-mono text-[11px] text-slate-700">
                          {rec.cvegeo}
                        </td>
                        <td className="px-3 py-1.5 font-medium text-slate-900">{rec.name}</td>
                        <td className="px-3 py-1.5 text-[11px] font-semibold text-amber-800">
                          {rec.compatibility.status.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-1.5 text-[11px] text-slate-600">
                          {rec.compatibility.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
