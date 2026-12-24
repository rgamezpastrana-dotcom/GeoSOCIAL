import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Info,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { FEDERAL_ENTITIES } from '../../config';
import { extractFeatureKey } from '../../services/cartography';
import {
  CONAPO_AVAILABLE_YEARS,
  CONEVAL_AVAILABLE_YEARS,
  OFFICIAL_GRADE_CATEGORIES,
  computeGradeTransitionMatrix,
  computeVerifiedTemporalDelta,
  evaluateMarginacionTemporalComparability,
  formatOfficialGradeCode,
  getOfficialGradeColor,
  loadMarginacionEdition,
  type LoadedMarginacionEdition,
  type MarginacionSourceId,
} from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { CensusRecord, TerritorialGeoFeature } from '../../types';

interface ComparativeMarginacionPanelProps {
  state: GeoSocialState;
}

type ComparisonPresetId = 'conapo_temporal' | 'conapo_vs_coneval_2020' | 'coneval_temporal';

const CONAPO_COMPARE_INDICATORS: Array<{ code: string; label: string; isGrade?: boolean }> = [
  { code: 'CONAPO_GM', label: 'Grado de marginación oficial (5 categorías)', isGrade: true },
  { code: 'CONAPO_ANALF', label: 'Analfabetismo 15+ (% · Δ pp)' },
  { code: 'CONAPO_SBASC', label: 'Sin educación básica 15+ (% · Δ pp)' },
  { code: 'CONAPO_OVSDE', label: 'Sin drenaje ni excusado (% · Δ pp)' },
  { code: 'CONAPO_OVSEE', label: 'Sin energía eléctrica (% · Δ pp)' },
  { code: 'CONAPO_OVSAE', label: 'Sin agua entubada (% · Δ pp)' },
  { code: 'CONAPO_OVPT', label: 'Piso de tierra (% · Δ pp)' },
  { code: 'CONAPO_VHAC', label: 'Hacinamiento en viviendas (% · Δ pp)' },
  { code: 'CONAPO_IMN', label: 'Índice de marginación norm. IMN (bloqueo Δ)' },
];

const CONEVAL_COMPARE_INDICATORS: Array<{ code: string; label: string; isGrade?: boolean }> = [
  { code: 'CONEVAL_GRS', label: 'Grado de rezago social oficial (5 categorías)', isGrade: true },
  { code: 'IRS_ANALF', label: 'Analfabetismo 15+ (% · Δ pp)' },
  { code: 'IRS_NO_ESC_6A14', label: 'Inasistencia escolar 6–14 años (% · Δ pp)' },
  { code: 'IRS_EB_INC', label: 'Educación básica incompleta 15+ (% · Δ pp)' },
  { code: 'IRS_SIN_SS', label: 'Sin derechohabiencia a salud (% · Δ pp)' },
  { code: 'IRS_PISO_TIERRA', label: 'Viviendas con piso de tierra (% · Δ pp)' },
  { code: 'IRS_SIN_SAN', label: 'Sin excusado/sanitario (% · Δ pp)' },
  { code: 'IRS_SIN_AGUA', label: 'Sin agua entubada red pública (% · Δ pp)' },
  { code: 'IRS_SIN_DREN', label: 'Sin drenaje (% · Δ pp)' },
  { code: 'IRS_SIN_ELEC', label: 'Sin energía eléctrica (% · Δ pp)' },
  { code: 'IRS_SIN_LAV', label: 'Sin lavadora (% · Δ pp)' },
  { code: 'IRS_SIN_REF', label: 'Sin refrigerador (% · Δ pp)' },
  { code: 'CONEVAL_IRS', label: 'Índice de rezago social IRS (bloqueo Δ)' },
];

const SEQUENTIAL_DEPRIVATION_RAMP = ['#f1f5f9', '#fed7aa', '#fb923c', '#ea580c', '#9a3412'];

function getDeprivationBinColor(value: number | null | undefined, maxVal: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '#e2e8f0';
  const denom = Math.max(1, maxVal);
  const ratio = Math.max(0, Math.min(1, value / denom));
  const idx = Math.min(SEQUENTIAL_DEPRIVATION_RAMP.length - 1, Math.floor(ratio * SEQUENTIAL_DEPRIVATION_RAMP.length));
  return SEQUENTIAL_DEPRIVATION_RAMP[idx];
}

function getTransitionColor(stepDelta: number | null | undefined): string {
  if (typeof stepDelta !== 'number' || !Number.isFinite(stepDelta)) return '#e2e8f0';
  if (stepDelta <= -2) return '#047857';
  if (stepDelta === -1) return '#34d399';
  if (stepDelta === 0) return '#cbd5e1';
  if (stepDelta === 1) return '#fb923c';
  return '#b91c1c';
}

function getDeltaPpColor(delta: number | null | undefined): string {
  if (typeof delta !== 'number' || !Number.isFinite(delta)) return '#e2e8f0';
  if (delta <= -5) return '#047857';
  if (delta < -0.5) return '#34d399';
  if (delta <= 0.5) return '#e2e8f0';
  if (delta < 5) return '#fb923c';
  return '#b91c1c';
}

interface ProjectedPolygon {
  cvegeo: string;
  name: string;
  rings: Array<Array<[number, number]>>;
  bbox: [number, number, number, number];
}

function projectGeoJsonFeatures(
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

interface MiniChoroplethCanvasProps {
  title: string;
  subtitle: string;
  polygons: ProjectedPolygon[];
  colorByCvegeo: Record<string, string>;
  hoveredCvegeo: string | null;
  onHoverCvegeo: (cvegeo: string | null) => void;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  blockedMessage?: string | null;
}

const CANVAS_W = 420;
const CANVAS_H = 300;

function MiniChoroplethCanvas({
  title,
  subtitle,
  polygons,
  colorByCvegeo,
  hoveredCvegeo,
  onHoverCvegeo,
  canvasRef: externalRef,
  blockedMessage,
}: MiniChoroplethCanvasProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = externalRef ?? internalRef;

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

    if (blockedMessage) {
      ctx.fillStyle = '#fef2f2';
      ctx.fillRect(16, 16, CANVAS_W - 32, CANVAS_H - 32);
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(16, 16, CANVAS_W - 32, CANVAS_H - 32);
      ctx.fillStyle = '#991b1b';
      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Diferencia aritmética bloqueada metodológicamente', CANVAS_W / 2, CANVAS_H / 2 - 10);
      ctx.fillStyle = '#7f1d1d';
      ctx.font = '11px "IBM Plex Sans", sans-serif';
      ctx.fillText('Seleccione grados oficiales o un indicador porcentual comparable.', CANVAS_W / 2, CANVAS_H / 2 + 12);
      ctx.restore();
      return;
    }

    for (const poly of polygons) {
      const fill = colorByCvegeo[poly.cvegeo] ?? '#e2e8f0';
      ctx.beginPath();
      for (const ring of poly.rings) {
        if (ring.length < 3) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let i = 1; i < ring.length; i += 1) {
          ctx.lineTo(ring[i][0], ring[i][1]);
        }
        ctx.closePath();
      }
      ctx.fillStyle = fill;
      ctx.fill('evenodd');
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = polygons.length > 60 ? 0.5 : 0.9;
      ctx.stroke();
    }

    if (hoveredCvegeo) {
      const target = polygons.find((p) => p.cvegeo === hoveredCvegeo);
      if (target) {
        ctx.beginPath();
        for (const ring of target.rings) {
          if (ring.length < 3) continue;
          ctx.moveTo(ring[0][0], ring[0][1]);
          for (let i = 1; i < ring.length; i += 1) {
            ctx.lineTo(ring[i][0], ring[i][1]);
          }
          ctx.closePath();
        }
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [polygons, colorByCvegeo, hoveredCvegeo, blockedMessage, canvasRef]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (blockedMessage || polygons.length === 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
      const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;

      for (let i = polygons.length - 1; i >= 0; i -= 1) {
        const p = polygons[i];
        if (x < p.bbox[0] || x > p.bbox[2] || y < p.bbox[1] || y > p.bbox[3]) continue;
        for (const ring of p.rings) {
          if (pointInRing(x, y, ring)) {
            if (hoveredCvegeo !== p.cvegeo) onHoverCvegeo(p.cvegeo);
            return;
          }
        }
      }
      if (hoveredCvegeo !== null) onHoverCvegeo(null);
    },
    [polygons, blockedMessage, hoveredCvegeo, onHoverCvegeo],
  );

  return (
    <div className="flex flex-col rounded-md border border-slate-200 bg-white overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50/80 px-3 py-2">
        <div className="text-xs font-bold text-slate-900 truncate">{title}</div>
        <div className="text-[10.5px] text-slate-500 truncate">{subtitle}</div>
      </div>
      <div className="relative bg-slate-50">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => onHoverCvegeo(null)}
          className="block w-full h-auto aspect-[420/300] cursor-crosshair"
        />
      </div>
    </div>
  );
}

export function ComparativeMarginacionPanel({ state }: ComparativeMarginacionPanelProps) {
  const { cartographyLayers, filter, setCveEnt, setLevel } = state;

  const [preset, setPreset] = useState<ComparisonPresetId>('conapo_temporal');
  const [mapLevel, setMapLevel] = useState<'entidad' | 'municipio'>(
    filter.level === 'municipio' && filter.cveEnt ? 'municipio' : 'entidad',
  );
  const [yearA, setYearA] = useState<number>(2020);
  const [yearB, setYearB] = useState<number>(2025);
  const [indicatorCode, setIndicatorCode] = useState<string>('CONAPO_GM');

  const [editionA, setEditionA] = useState<LoadedMarginacionEdition | null>(null);
  const [editionB, setEditionB] = useState<LoadedMarginacionEdition | null>(null);
  const [loading, setLoading] = useState(false);
  const [hoveredCvegeo, setHoveredCvegeo] = useState<string | null>(null);

  const canvasARef = useRef<HTMLCanvasElement | null>(null);
  const canvasBRef = useRef<HTMLCanvasElement | null>(null);
  const canvasCRef = useRef<HTMLCanvasElement | null>(null);

  // Sync valid defaults when switching preset
  const handlePresetChange = (next: ComparisonPresetId) => {
    setPreset(next);
    if (next === 'conapo_temporal') {
      setYearA(2020);
      setYearB(2025);
      setIndicatorCode('CONAPO_GM');
    } else if (next === 'conapo_vs_coneval_2020') {
      setYearA(2020);
      setYearB(2020);
      setIndicatorCode('CONAPO_GM');
    } else {
      setYearA(2010);
      setYearB(2020);
      setIndicatorCode('CONEVAL_GRS');
    }
  };

  // Load official editions for side A and side B
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const reqA: Promise<LoadedMarginacionEdition> =
      preset === 'conapo_temporal'
        ? loadMarginacionEdition('conapo', yearA)
        : preset === 'conapo_vs_coneval_2020'
          ? loadMarginacionEdition('conapo', 2020)
          : loadMarginacionEdition('coneval', yearA);
    const reqB: Promise<LoadedMarginacionEdition> =
      preset === 'conapo_temporal'
        ? loadMarginacionEdition('conapo', yearB)
        : preset === 'conapo_vs_coneval_2020'
          ? loadMarginacionEdition('coneval', 2020)
          : loadMarginacionEdition('coneval', yearB);

    Promise.all([reqA, reqB])
      .then(([a, b]) => {
        if (!cancelled) {
          setEditionA(a);
          setEditionB(b);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEditionA(null);
          setEditionB(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [preset, yearA, yearB]);

  // Trigger municipal geometry load if user switches to municipal view and picks an entity
  const handleEntityChange = (nextCveEnt: string) => {
    setCveEnt(nextCveEnt);
    if (nextCveEnt && mapLevel === 'municipio') {
      setLevel('municipio');
    }
  };

  const activeFeatures = useMemo(() => {
    if (mapLevel === 'entidad') {
      return cartographyLayers.entidad?.geojson.features ?? [];
    }
    const munFeatures = cartographyLayers.municipio?.geojson.features ?? [];
    if (!filter.cveEnt) return [];
    return munFeatures.filter((f) => {
      const k = extractFeatureKey(f.properties, 'municipio');
      return k.cvegeo.startsWith(filter.cveEnt);
    });
  }, [mapLevel, cartographyLayers.entidad, cartographyLayers.municipio, filter.cveEnt]);

  const projectedPolygons = useMemo(
    () => projectGeoJsonFeatures(activeFeatures, mapLevel, CANVAS_W, CANVAS_H),
    [activeFeatures, mapLevel],
  );

  const recordsA = useMemo(() => {
    const raw = editionA?.tabularByLevel[mapLevel]?.records ?? [];
    return mapLevel === 'municipio' && filter.cveEnt
      ? raw.filter((r) => r.cveEnt === filter.cveEnt)
      : raw;
  }, [editionA, mapLevel, filter.cveEnt]);

  const recordsB = useMemo(() => {
    const raw = editionB?.tabularByLevel[mapLevel]?.records ?? [];
    return mapLevel === 'municipio' && filter.cveEnt
      ? raw.filter((r) => r.cveEnt === filter.cveEnt)
      : raw;
  }, [editionB, mapLevel, filter.cveEnt]);

  const mapA = useMemo(() => {
    const m: Record<string, CensusRecord> = {};
    for (const r of recordsA) m[r.cvegeo] = r;
    return m;
  }, [recordsA]);

  const mapB = useMemo(() => {
    const m: Record<string, CensusRecord> = {};
    for (const r of recordsB) m[r.cvegeo] = r;
    return m;
  }, [recordsB]);

  const isGradeMode =
    preset === 'conapo_vs_coneval_2020' ||
    indicatorCode === 'CONAPO_GM' ||
    indicatorCode === 'CONEVAL_GRS';

  const sourceForVerdict: MarginacionSourceId =
    preset === 'coneval_temporal' ? 'coneval' : 'conapo';

  const comparabilityVerdict = useMemo(() => {
    if (preset === 'conapo_vs_coneval_2020') return null;
    return evaluateMarginacionTemporalComparability(
      sourceForVerdict,
      indicatorCode,
      yearA,
      yearB,
    );
  }, [preset, sourceForVerdict, indicatorCode, yearA, yearB]);

  const gradeTransition = useMemo(() => {
    if (!isGradeMode || recordsA.length === 0 || recordsB.length === 0) return null;
    const codeA: 'CONAPO_GM' | 'CONEVAL_GRS' =
      preset === 'coneval_temporal' ? 'CONEVAL_GRS' : 'CONAPO_GM';
    const codeB: 'CONAPO_GM' | 'CONEVAL_GRS' =
      preset === 'conapo_temporal' ? 'CONAPO_GM' : 'CONEVAL_GRS';
    return computeGradeTransitionMatrix(recordsA, recordsB, codeA, codeB);
  }, [isGradeMode, recordsA, recordsB, preset]);

  const verifiedDelta = useMemo(() => {
    if (isGradeMode) return null;
    return computeVerifiedTemporalDelta(
      recordsA,
      recordsB,
      sourceForVerdict,
      indicatorCode,
      yearA,
      yearB,
    );
  }, [isGradeMode, recordsA, recordsB, sourceForVerdict, indicatorCode, yearA, yearB]);

  // Colors for Map A, Map B, Map C
  const { colorsA, colorsB, colorsC, maxContinuousVal } = useMemo(() => {
    const cA: Record<string, string> = {};
    const cB: Record<string, string> = {};
    const cC: Record<string, string> = {};

    if (isGradeMode) {
      const codeA = preset === 'coneval_temporal' ? 'CONEVAL_GRS' : 'CONAPO_GM';
      const codeB = preset === 'conapo_temporal' ? 'CONAPO_GM' : 'CONEVAL_GRS';
      for (const r of recordsA) {
        cA[r.cvegeo] = getOfficialGradeColor(r.values[codeA]);
      }
      for (const r of recordsB) {
        cB[r.cvegeo] = getOfficialGradeColor(r.values[codeB]);
      }
      if (gradeTransition) {
        for (const u of gradeTransition.units) {
          cC[u.cvegeo] = getTransitionColor(u.stepDelta);
        }
      }
      return { colorsA: cA, colorsB: cB, colorsC: cC, maxContinuousVal: 100 };
    }

    let maxV = 1;
    for (const r of [...recordsA, ...recordsB]) {
      const v = r.values[indicatorCode];
      if (typeof v === 'number' && Number.isFinite(v) && v > maxV) maxV = v;
    }
    for (const r of recordsA) {
      cA[r.cvegeo] = getDeprivationBinColor(r.values[indicatorCode], maxV);
    }
    for (const r of recordsB) {
      cB[r.cvegeo] = getDeprivationBinColor(r.values[indicatorCode], maxV);
    }
    if (verifiedDelta && verifiedDelta.verdict.allowsNumericDelta) {
      for (const u of verifiedDelta.units) {
        cC[u.cvegeo] = getDeltaPpColor(u.delta);
      }
    }
    return { colorsA: cA, colorsB: cB, colorsC: cC, maxContinuousVal: maxV };
  }, [isGradeMode, preset, recordsA, recordsB, indicatorCode, gradeTransition, verifiedDelta]);

  const titleA =
    preset === 'conapo_temporal'
      ? `CONAPO ${yearA}`
      : preset === 'conapo_vs_coneval_2020'
        ? 'CONAPO 2020 · Grado de marginación'
        : `CONEVAL IRS ${yearA}`;
  const titleB =
    preset === 'conapo_temporal'
      ? `CONAPO ${yearB}`
      : preset === 'conapo_vs_coneval_2020'
        ? 'CONEVAL 2020 · Grado de rezago social'
        : `CONEVAL IRS ${yearB}`;
  const titleC =
    preset === 'conapo_vs_coneval_2020'
      ? 'Concordancia / divergencia (CONEVAL − CONAPO)'
      : isGradeMode
        ? `Transición de grado (${yearA} → ${yearB})`
        : `Cambio verificado Δ pp (${yearA} → ${yearB})`;

  const hoveredInfo = useMemo(() => {
    if (!hoveredCvegeo) return null;
    const recA = mapA[hoveredCvegeo];
    const recB = mapB[hoveredCvegeo];
    const poly = projectedPolygons.find((p) => p.cvegeo === hoveredCvegeo);
    const name = recB?.name ?? recA?.name ?? poly?.name ?? hoveredCvegeo;
    if (isGradeMode) {
      const codeA = preset === 'coneval_temporal' ? 'CONEVAL_GRS' : 'CONAPO_GM';
      const codeB = preset === 'conapo_temporal' ? 'CONAPO_GM' : 'CONEVAL_GRS';
      const gA = recA ? formatOfficialGradeCode(recA.values[codeA]) : 'Sin dato';
      const gB = recB ? formatOfficialGradeCode(recB.values[codeB]) : 'Sin dato';
      const tr = gradeTransition?.byCvegeo[hoveredCvegeo];
      return {
        cvegeo: hoveredCvegeo,
        name,
        valA: gA,
        valB: gB,
        valC: tr
          ? tr.stepDelta === 0
            ? 'Sin cambio / Coincide'
            : tr.stepDelta < 0
              ? `${tr.stepDelta} grado(s) (menor)`
              : `+${tr.stepDelta} grado(s) (mayor)`
          : 'Sin par directo',
      };
    }
    const vA = recA?.values[indicatorCode];
    const vB = recB?.values[indicatorCode];
    const d = verifiedDelta?.byCvegeo[hoveredCvegeo];
    return {
      cvegeo: hoveredCvegeo,
      name,
      valA: typeof vA === 'number' ? `${vA.toFixed(2)}%` : 'N/D',
      valB: typeof vB === 'number' ? `${vB.toFixed(2)}%` : 'N/D',
      valC: d ? `${d.delta > 0 ? '+' : ''}${d.delta.toFixed(2)} pp` : 'Bloqueado / N/D',
    };
  }, [hoveredCvegeo, mapA, mapB, projectedPolygons, isGradeMode, preset, gradeTransition, indicatorCode, verifiedDelta]);

  // Download publication-ready 3-map comparative PNG sheet
  const handleDownloadComparativePng = () => {
    const cA = canvasARef.current;
    const cB = canvasBRef.current;
    const cC = canvasCRef.current;
    if (!cA || !cB || !cC) return;

    const outW = 1380;
    const outH = 540;
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    // Header
    ctx.fillStyle = '#0e4d64';
    ctx.fillRect(0, 0, outW, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px "IBM Plex Sans", sans-serif';
    ctx.fillText('GeoSOCIAL México · Lámina Cartográfica Comparativa — Marginación y Rezago Social', 24, 30);
    ctx.font = '400 12px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#d1e9f0';
    const scopeText =
      mapLevel === 'entidad'
        ? 'Ámbito: República Mexicana (32 entidades federativas)'
        : `Ámbito municipal: ${FEDERAL_ENTITIES.find((e) => e.cveEnt === filter.cveEnt)?.name ?? filter.cveEnt}`;
    ctx.fillText(`${titleA} vs. ${titleB}  |  ${scopeText}`, 24, 50);

    const panels = [
      { canvas: cA, title: titleA, x: 24 },
      { canvas: cB, title: titleB, x: 472 },
      { canvas: cC, title: titleC, x: 920 },
    ];
    for (const p of panels) {
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 13px "IBM Plex Sans", sans-serif';
      ctx.fillText(p.title, p.x, 92);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x, 102, 436, 312);
      ctx.drawImage(p.canvas, p.x + 1, 103, 434, 310);
    }

    // Legend bar
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(24, 432, outW - 48, 56);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(24, 432, outW - 48, 56);
    ctx.fillStyle = '#334155';
    ctx.font = '600 11px "IBM Plex Sans", sans-serif';
    ctx.fillText(
      isGradeMode
        ? 'Categorías oficiales (sin recálculo por cuantiles):'
        : 'Escala porcentual (Mapas A y B) y cambio en puntos porcentuales Δ pp (Mapa C):',
      38,
      454,
    );

    if (isGradeMode) {
      let lx = 38;
      for (const cat of OFFICIAL_GRADE_CATEGORIES) {
        ctx.fillStyle = cat.color;
        ctx.fillRect(lx, 464, 14, 14);
        ctx.fillStyle = '#0f172a';
        ctx.font = '500 11px "IBM Plex Sans", sans-serif';
        ctx.fillText(cat.label, lx + 20, 475);
        lx += 110;
      }
      ctx.fillStyle = '#047857';
      ctx.fillRect(660, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Mejora / menor grado', 680, 475);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(835, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Mismo grado / coincide', 855, 475);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(1020, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Empeora / mayor grado', 1040, 475);
    } else {
      ctx.fillStyle = '#047857';
      ctx.fillRect(38, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Reducción fuerte (≤ -5 pp)', 58, 475);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(230, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Reducción (-5 a -0.5 pp)', 250, 475);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(420, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Estable (±0.5 pp)', 440, 475);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(570, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Aumento (+0.5 a +5 pp)', 590, 475);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(755, 464, 14, 14);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Aumento fuerte (≥ +5 pp)', 775, 475);
    }

    // Footer attribution
    ctx.fillStyle = '#64748b';
    ctx.font = '400 10.5px "IBM Plex Sans", sans-serif';
    ctx.fillText(
      'Fuentes oficiales: CONAPO (Índices de Marginación 2010–2025) · CONEVAL (Índice de Rezago Social 2000–2020) · Marco Geoestadístico INEGI.',
      24,
      516,
    );

    const anchor = document.createElement('a');
    anchor.href = out.toDataURL('image/png');
    anchor.download = `geosocial_comparativo_${preset}_${yearA}_${yearB}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const indicatorOptions =
    preset === 'coneval_temporal' ? CONEVAL_COMPARE_INDICATORS : CONAPO_COMPARE_INDICATORS;
  const yearOptions =
    preset === 'coneval_temporal' ? [...CONEVAL_AVAILABLE_YEARS] : [...CONAPO_AVAILABLE_YEARS];

  const isDeltaBlocked =
    !isGradeMode &&
    Boolean(comparabilityVerdict && !comparabilityVerdict.allowsNumericDelta);

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Control Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Modo de comparación cartográfica"
            className="flex flex-wrap gap-1.5"
          >
            {[
              { id: 'conapo_temporal' as const, label: 'CONAPO (2010–2025)' },
              { id: 'conapo_vs_coneval_2020' as const, label: 'CONAPO vs CONEVAL (2020)' },
              { id: 'coneval_temporal' as const, label: 'CONEVAL IRS (2000–2020)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handlePresetChange(tab.id)}
                aria-pressed={preset === tab.id}
                className={`min-h-8 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  preset === tab.id
                    ? 'bg-petrol-800 text-white shadow-2xs'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-petrol-50 hover:text-petrol-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadComparativePng}
            disabled={projectedPolygons.length === 0 || loading}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-sci-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sci-green-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar lámina comparativa PNG
          </button>
        </div>

        <div className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Territorial Level */}
          <div>
            <label className="block text-[11px] font-medium text-slate-700">Nivel territorial</label>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMapLevel('entidad')}
                className={`rounded py-1 font-medium cursor-pointer ${
                  mapLevel === 'entidad' ? 'bg-white text-petrol-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Entidades (32)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapLevel('municipio');
                  if (!filter.cveEnt) {
                    setCveEnt('20');
                    setLevel('municipio');
                  } else {
                    setLevel('municipio');
                  }
                }}
                className={`rounded py-1 font-medium cursor-pointer ${
                  mapLevel === 'municipio' ? 'bg-white text-petrol-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Municipios
              </button>
            </div>
          </div>

          {/* Entity Selector for Municipal Mode */}
          <div>
            <label htmlFor="cmp-entidad" className="block text-[11px] font-medium text-slate-700">
              Entidad federativa {mapLevel === 'entidad' ? '(vista nacional)' : '(ámbito municipal)'}
            </label>
            <select
              id="cmp-entidad"
              disabled={mapLevel === 'entidad'}
              value={filter.cveEnt}
              onChange={(e) => handleEntityChange(e.target.value)}
              className="mt-1 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">Seleccione entidad...</option>
              {FEDERAL_ENTITIES.map((ent) => (
                <option key={ent.cveEnt} value={ent.cveEnt}>
                  {ent.cveEnt} — {ent.name}
                </option>
              ))}
            </select>
          </div>

          {/* Years (for temporal presets) */}
          {preset !== 'conapo_vs_coneval_2020' ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cmp-year-a" className="block text-[11px] font-medium text-slate-700">
                  Año A (base)
                </label>
                <select
                  id="cmp-year-a"
                  value={yearA}
                  onChange={(e) => setYearA(Number(e.target.value))}
                  className="mt-1 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cmp-year-b" className="block text-[11px] font-medium text-slate-700">
                  Año B (destino)
                </label>
                <select
                  id="cmp-year-b"
                  value={yearB}
                  onChange={(e) => setYearB(Number(e.target.value))}
                  className="mt-1 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="rounded border border-petrol-800/20 bg-petrol-50/45 px-2.5 py-1.5 text-[11px] text-petrol-950 flex items-center">
              Comparación transversal exacta del año 2020 (2,469 municipios y 32 entidades).
            </div>
          )}

          {/* Indicator selector */}
          <div>
            <label htmlFor="cmp-indicator" className="block text-[11px] font-medium text-slate-700">
              Indicador comparado
            </label>
            <select
              id="cmp-indicator"
              disabled={preset === 'conapo_vs_coneval_2020'}
              value={indicatorCode}
              onChange={(e) => setIndicatorCode(e.target.value)}
              className="mt-1 w-full min-h-8 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 disabled:bg-slate-100"
            >
              {preset === 'conapo_vs_coneval_2020' ? (
                <option value="CONAPO_GM">Grados oficiales (CONAPO GM vs CONEVAL GRS)</option>
              ) : (
                indicatorOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </section>

      {/* Methodological Comparability Banner */}
      {comparabilityVerdict && (
        <div
          className={`rounded-md border px-4 py-3 text-xs space-y-1 ${
            comparabilityVerdict.status === 'no_comparable'
              ? 'border-rose-300 bg-rose-50 text-rose-950'
              : comparabilityVerdict.status === 'comparable_con_cautela'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-sci-green-700/30 bg-sci-green-50 text-sci-green-950'
          }`}
        >
          <div className="flex items-start gap-2 font-semibold">
            {comparabilityVerdict.status === 'no_comparable' ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            ) : comparabilityVerdict.status === 'comparable_con_cautela' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sci-green-700" />
            )}
            <span>{comparabilityVerdict.headline}</span>
          </div>
          <p className="text-[11px] leading-relaxed pl-6">{comparabilityVerdict.reason}</p>
        </div>
      )}

      {/* Synchronized Hover Readout Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs">
        {hoveredInfo ? (
          <>
            <div className="font-semibold text-slate-900">
              <span className="font-mono text-petrol-800 mr-1.5">{hoveredInfo.cvegeo}</span>
              {hoveredInfo.name}
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums">
              <span>
                <strong className="font-sans text-slate-500">{titleA}:</strong> {hoveredInfo.valA}
              </span>
              <span>
                <strong className="font-sans text-slate-500">{titleB}:</strong> {hoveredInfo.valB}
              </span>
              <span className="font-semibold text-petrol-900">
                <strong className="font-sans text-slate-500">Dif.:</strong> {hoveredInfo.valC}
              </span>
            </div>
          </>
        ) : (
          <span className="text-slate-500 text-[11px]">
            Desplace el cursor sobre cualquier unidad territorial en cualquiera de los tres mapas
            para inspeccionar simultáneamente los valores oficiales de ambas ediciones.
          </span>
        )}
      </div>

      {/* 3 Synchronized Choropleth Maps */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-16 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-petrol-800" />
          <span>Cargando ediciones oficiales de CONAPO / CONEVAL...</span>
        </div>
      ) : projectedPolygons.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
          Cargando geometrías oficiales del Marco Geoestadístico INEGI para el nivel seleccionado...
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <MiniChoroplethCanvas
            title={titleA}
            subtitle={isGradeMode ? '5 categorías oficiales (sin cuantiles)' : `${indicatorCode} (máx. ${maxContinuousVal.toFixed(1)}%)`}
            polygons={projectedPolygons}
            colorByCvegeo={colorsA}
            hoveredCvegeo={hoveredCvegeo}
            onHoverCvegeo={setHoveredCvegeo}
            canvasRef={canvasARef}
          />
          <MiniChoroplethCanvas
            title={titleB}
            subtitle={isGradeMode ? '5 categorías oficiales (sin cuantiles)' : `${indicatorCode} (máx. ${maxContinuousVal.toFixed(1)}%)`}
            polygons={projectedPolygons}
            colorByCvegeo={colorsB}
            hoveredCvegeo={hoveredCvegeo}
            onHoverCvegeo={setHoveredCvegeo}
            canvasRef={canvasBRef}
          />
          <MiniChoroplethCanvas
            title={titleC}
            subtitle={
              isGradeMode
                ? 'Verde = menor grado · Gris = coincide · Rojo = mayor grado'
                : 'Verde = reduce carencia · Rojo = aumenta carencia (Δ pp)'
            }
            polygons={projectedPolygons}
            colorByCvegeo={colorsC}
            hoveredCvegeo={hoveredCvegeo}
            onHoverCvegeo={setHoveredCvegeo}
            canvasRef={canvasCRef}
            blockedMessage={isDeltaBlocked ? 'Bloqueado metodológicamente' : null}
          />
        </div>
      )}

      {/* Legends & 5x5 Matrix Summary */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Official Legends */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">
            Simbología oficial aplicada a los mapas comparativos
          </h3>
          {isGradeMode ? (
            <div className="space-y-2.5 text-xs">
              <div>
                <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                  Mapas A y B — Grados oficiales (5 categorías sin recálculo por cuantiles)
                </div>
                <div className="flex flex-wrap gap-2">
                  {OFFICIAL_GRADE_CATEGORIES.map((cat) => (
                    <span
                      key={cat.value}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800"
                    >
                      <span
                        className="h-3 w-3 rounded-xs shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.label}
                    </span>
                  ))}
                </div>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                  Mapa C — {preset === 'conapo_vs_coneval_2020' ? 'Concordancia institucional' : 'Transición de grado'}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  {[
                    ['#047857', '−2 o más grados'],
                    ['#34d399', '−1 grado (menor)'],
                    ['#cbd5e1', 'Mismo grado'],
                    ['#fb923c', '+1 grado (mayor)'],
                    ['#b91c1c', '+2 o más grados'],
                  ].map(([col, lbl]) => (
                    <span
                      key={lbl}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5"
                    >
                      <span className="h-3 w-3 rounded-xs shrink-0" style={{ backgroundColor: col }} />
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-[11px] text-slate-700">
              <div>
                Mapas A y B muestran la incidencia porcentual con escala compartida (0% a{' '}
                {maxContinuousVal.toFixed(1)}%).
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  ['#047857', '≤ −5 pp (reducción fuerte)'],
                  ['#34d399', '−5 a −0.5 pp'],
                  ['#e2e8f0', '±0.5 pp (estable)'],
                  ['#fb923c', '+0.5 a +5 pp'],
                  ['#b91c1c', '≥ +5 pp (aumento fuerte)'],
                ].map(([col, lbl]) => (
                  <span
                    key={lbl}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5"
                  >
                    <span className="h-3 w-3 rounded-xs shrink-0" style={{ backgroundColor: col }} />
                    {lbl}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Matrix or Verified Delta Table */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
          {isGradeMode && gradeTransition ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  Matriz 5×5 ({titleA} filas → {titleB} columnas)
                </h3>
                <span className="font-mono text-xs font-semibold text-petrol-900 tabular-nums">
                  Coincidencia: {gradeTransition.exactAgreementPct.toFixed(1)}% (n=
                  {gradeTransition.matchedUnits.toLocaleString('es-MX')})
                </span>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-center font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-2 py-1.5 text-left font-sans font-semibold">Base \ Dest.</th>
                      {OFFICIAL_GRADE_CATEGORIES.map((c) => (
                        <th key={c.value} className="px-1.5 py-1.5 font-sans font-semibold">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gradeTransition.matrix.map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td className="px-2 py-1 text-left font-sans font-medium text-slate-800 bg-slate-50/70">
                          {OFFICIAL_GRADE_CATEGORIES[rIdx].label}
                        </td>
                        {row.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-1.5 py-1 ${
                              val === 0
                                ? 'text-slate-300'
                                : rIdx === cIdx
                                  ? 'bg-petrol-50 font-bold text-petrol-950'
                                  : cIdx < rIdx
                                    ? 'bg-emerald-50 font-semibold text-emerald-900'
                                    : 'bg-rose-50 font-semibold text-rose-900'
                            }`}
                          >
                            {val > 0 ? val.toLocaleString('es-MX') : '·'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : verifiedDelta && verifiedDelta.verdict.allowsNumericDelta ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  Resumen de cambio verificado ({yearA} → {yearB})
                </h3>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  n = {verifiedDelta.matchedUnits.toLocaleString('es-MX')} unidades
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded border border-slate-200 bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">Media Δ pp</div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {verifiedDelta.meanDelta !== null
                      ? `${verifiedDelta.meanDelta > 0 ? '+' : ''}${verifiedDelta.meanDelta.toFixed(2)}`
                      : 'N/D'}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">Mediana Δ pp</div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {verifiedDelta.medianDelta !== null
                      ? `${verifiedDelta.medianDelta > 0 ? '+' : ''}${verifiedDelta.medianDelta.toFixed(2)}`
                      : 'N/D'}
                  </div>
                </div>
                <div className="rounded border border-emerald-200 bg-emerald-50 p-2">
                  <div className="text-[10px] text-emerald-800">Reducen carencia</div>
                  <div className="font-mono text-sm font-bold text-emerald-900 tabular-nums">
                    {verifiedDelta.improvedCount.toLocaleString('es-MX')}
                  </div>
                </div>
                <div className="rounded border border-rose-200 bg-rose-50 p-2">
                  <div className="text-[10px] text-rose-800">Aumentan carencia</div>
                  <div className="font-mono text-sm font-bold text-rose-900 tabular-nums">
                    {verifiedDelta.worsenedCount.toLocaleString('es-MX')}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-600">
              Seleccione grados oficiales o un indicador de carencia porcentual comparable para
              desplegar la tabla de transición o cambio verificado.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
