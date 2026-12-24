import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Layers,
  Lock,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  evaluateIndicatorComparability,
  type HistoricalChangeRecord,
  type HistoricalEditionYear,
  type HistoricalSeriesPoint,
} from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface AnalisisHistoricoChartsProps {
  state: GeoSocialState;
}

function fmtMetricVal(value: number | null | undefined, unit: string, isRate: boolean): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/D';
  if (unit === '%') return `${value.toFixed(2)}%`;
  if (isRate) return value.toFixed(2);
  return Math.round(value).toLocaleString('es-MX');
}

function fmtSigned(
  value: number | null | undefined,
  suffix: string,
  decimals = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/D';
  const sign = value > 0 ? '+' : '';
  const body =
    decimals === 0
      ? Math.round(value).toLocaleString('es-MX')
      : value.toFixed(decimals);
  return `${sign}${body}${suffix}`;
}

function fmtCompactNumber(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(v / 1_000).toFixed(0)}k`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

const EDUCATION_HOUSING_CODES = [
  'PCT_ANALF',
  'GRAPROES',
  'TVIVPARHAB',
  'PROM_OCUP',
  'PCT_PISOTI',
  'PCT_AGUA',
  'PCT_DREN',
  'PCT_ELEC',
];

export function AnalisisHistoricoCharts({ state }: AnalisisHistoricoChartsProps) {
  const {
    historicalManifest,
    historicalComparisonBundle,
    selectedUnitHistoricalSeries,
    historicalYearFrom,
    historicalYearTo,
    historicalChangeMetric,
    selectedCvegeo,
    filter,
    selectTerritoryByCvegeo,
    setIndicatorCode,
    ensureAllHistoricalMuniYears,
    setActiveModal,
  } = state;

  const [hoveredYear, setHoveredYear] = useState<HistoricalEditionYear | null>(null);

  // Ensure all 8 municipal year files are loaded when focusing a specific municipality for full 1990–2025 curves
  useEffect(() => {
    const isMunTarget = Boolean(
      (selectedCvegeo && selectedCvegeo.length === 5) || (filter.cveEnt && filter.cveMun),
    );
    if (isMunTarget) {
      void ensureAllHistoricalMuniYears();
    }
  }, [selectedCvegeo, filter.cveEnt, filter.cveMun, ensureAllHistoricalMuniYears]);

  // Resolve the currently focused HistoricalChangeRecord (selected unit, active state, or Nacional 00)
  const focusedRecord = useMemo<HistoricalChangeRecord | null>(() => {
    if (!historicalComparisonBundle) return null;
    if (selectedCvegeo && historicalComparisonBundle.recordsByCvegeo[selectedCvegeo]) {
      return historicalComparisonBundle.recordsByCvegeo[selectedCvegeo];
    }
    if (filter.cveEnt && historicalComparisonBundle.recordsByCvegeo[filter.cveEnt]) {
      return historicalComparisonBundle.recordsByCvegeo[filter.cveEnt];
    }
    return historicalComparisonBundle.nationalRecord;
  }, [historicalComparisonBundle, selectedCvegeo, filter.cveEnt]);

  // Top growing & declining strictly compatible units
  const { topGrowing, topDeclining, maxDivergingAbs } = useMemo(() => {
    if (!historicalComparisonBundle || historicalChangeMetric === 'level_to') {
      return { topGrowing: [], topDeclining: [], maxDivergingAbs: 1 };
    }
    const valid = historicalComparisonBundle.records.filter(
      (r) =>
        r.compatibility.comparable &&
        r.activeValue !== null &&
        Number.isFinite(r.activeValue),
    );
    const sortedDesc = [...valid].sort(
      (a, b) => (b.activeValue ?? 0) - (a.activeValue ?? 0),
    );
    const sortedAsc = [...valid].sort(
      (a, b) => (a.activeValue ?? 0) - (b.activeValue ?? 0),
    );
    const growing = sortedDesc.filter((r) => (r.activeValue ?? 0) > 0).slice(0, 6);
    const declining = sortedAsc.filter((r) => (r.activeValue ?? 0) < 0).slice(0, 6);

    // If all compatible territories grew (common at state level), show slowest-growing as contrast
    const bottomList =
      declining.length > 0
        ? declining
        : sortedAsc.filter((r) => !growing.some((g) => g.cvegeo === r.cvegeo)).slice(0, 5);

    const maxAbs = Math.max(
      0.01,
      ...growing.map((r) => Math.abs(r.activeValue ?? 0)),
      ...bottomList.map((r) => Math.abs(r.activeValue ?? 0)),
    );
    return { topGrowing: growing, topDeclining: bottomList, maxDivergingAbs: maxAbs };
  }, [historicalComparisonBundle, historicalChangeMetric]);

  if (!historicalComparisonBundle || !historicalManifest) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        Cargando series oficiales INEGI (1990–2025) y matriz de compatibilidad territorial...
      </div>
    );
  }

  const bundle = historicalComparisonBundle;
  const ind = bundle.indicator;
  const comp = bundle.indicatorComparability;
  const target = focusedRecord ?? bundle.nationalRecord;
  const targetName = target
    ? `${target.name}${target.cvegeo !== '00' ? ` (${target.cvegeo})` : ' (Nacional · 00)'}`
    : 'Estados Unidos Mexicanos (00)';

  const isBlockedTerritory = Boolean(target && !target.compatibility.comparable);
  const isBlockedIndicator = comp.status === 'no_comparable';
  const metricSuffix =
    historicalChangeMetric === 'tmac'
      ? '% anual'
      : historicalChangeMetric === 'pct' || historicalChangeMetric === 'density_pct'
        ? '%'
        : historicalChangeMetric === 'density_abs'
          ? ' hab./km²'
          : ind.unit === '%'
            ? ' pp'
            : '';

  // SVG time series geometry
  const validSeriesPoints = selectedUnitHistoricalSeries.filter(
    (p): p is HistoricalSeriesPoint & { value: number } =>
      p.value !== null && Number.isFinite(p.value),
  );
  const svgW = 330;
  const svgH = 156;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const yearsList = historicalManifest.years;
  const minYr = yearsList[0];
  const maxYr = yearsList[yearsList.length - 1];
  const xForYear = (yr: number) => padL + ((yr - minYr) / Math.max(1, maxYr - minYr)) * plotW;

  const yVals = validSeriesPoints.map((p) => p.value);
  const rawMinY = yVals.length > 0 ? Math.min(...yVals) : 0;
  const rawMaxY = yVals.length > 0 ? Math.max(...yVals) : 100;
  const ySpan = Math.max(1e-6, rawMaxY - rawMinY);
  const minY = ind.unit === '%' ? Math.max(0, rawMinY - ySpan * 0.12) : Math.max(0, rawMinY - ySpan * 0.1);
  const maxY = rawMaxY + ySpan * 0.14;
  const yForVal = (v: number) => padT + plotH - ((v - minY) / Math.max(1e-6, maxY - minY)) * plotH;

  const linePath = validSeriesPoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xForYear(pt.year).toFixed(1)} ${yForVal(pt.value).toFixed(1)}`)
    .join(' ');

  const hoveredPoint = hoveredYear
    ? selectedUnitHistoricalSeries.find((p) => p.year === hoveredYear) ?? null
    : null;

  // Age & sex structure comparison for focused territory
  const mA = target?.metricsFrom ?? null;
  const mB = target?.metricsTo ?? null;
  const ageGroupComp = evaluateIndicatorComparability(
    historicalManifest.indicators.find((i) => i.code === 'PCT_POB0_14') ?? ind,
    bundle.yearFrom,
    bundle.yearTo,
    historicalManifest,
  );
  const canCompareAgeGroups =
    !isBlockedTerritory && ageGroupComp.status !== 'no_comparable' && mA && mB;
  const canCompareSex = !isBlockedTerritory && mA && mB && mA.POBMAS !== null && mB.POBMAS !== null;

  const ageRows = [
    { code: 'PCT_POB0_14', label: '0–14 años', vA: mA?.PCT_POB0_14 ?? null, vB: mB?.PCT_POB0_14 ?? null },
    { code: 'PCT_POB15_64', label: '15–64 años', vA: mA?.PCT_POB15_64 ?? null, vB: mB?.PCT_POB15_64 ?? null },
    { code: 'PCT_POB65_MAS', label: '65+ años', vA: mA?.PCT_POB65_MAS ?? null, vB: mB?.PCT_POB65_MAS ?? null },
  ];

  // Education, housing & services scorecard
  const eduHousingRows = EDUCATION_HOUSING_CODES.map((code) => {
    const spec = historicalManifest.indicators.find((i) => i.code === code);
    if (!spec) return null;
    const ev = evaluateIndicatorComparability(spec, bundle.yearFrom, bundle.yearTo, historicalManifest);
    const vA = mA ? (mA[code] ?? null) : null;
    const vB = mB ? (mB[code] ?? null) : null;
    const comparable = !isBlockedTerritory && ev.status !== 'no_comparable' && vA !== null && vB !== null;
    const delta = comparable ? Number((vB - vA).toFixed(spec.isRate ? 2 : 0)) : null;
    const pctDelta = comparable && !spec.isRate && vA > 0 ? Number((((vB - vA) / vA) * 100).toFixed(1)) : null;
    return { spec, ev, vA, vB, comparable, delta, pctDelta };
  }).filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="space-y-4">
      {/* 1. Encabezado del territorio enfocado y KPIs de cambio temporal */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-petrol-800">
              Análisis histórico · {bundle.yearFrom} → {bundle.yearTo} ({bundle.elapsedYears.toFixed(1)} años)
            </div>
            <h3 className="text-xs font-bold text-slate-900 truncate" title={targetName}>
              {targetName}
            </h3>
            <div className="text-[10.5px] text-slate-500 truncate">
              {ind.shortLabel} ({ind.code}) · {ind.unit}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('mapa-comparativo-historico')}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-petrol-800/35 bg-petrol-50 px-2 py-1 text-[10.5px] font-semibold text-petrol-900 hover:bg-petrol-100 cursor-pointer"
          >
            <Layers className="h-3 w-3" />
            <span>2 Mapas</span>
          </button>
        </div>

        {/* Alertas de comparabilidad metodológica o territorial */}
        {isBlockedIndicator && (
          <div className="flex items-start gap-2 rounded border border-rose-300 bg-rose-50 px-2.5 py-2 text-[10.5px] text-rose-950">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
            <div className="leading-snug">
              <strong>Indicador no comparable entre {bundle.yearFrom} y {bundle.yearTo}:</strong>{' '}
              {comp.reason}
            </div>
          </div>
        )}

        {isBlockedTerritory && target && (
          <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-2 text-[10.5px] text-amber-950">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <div className="leading-snug">
              <strong>Comparación bloqueada por cambio territorial:</strong>{' '}
              {target.compatibility.reason}
            </div>
          </div>
        )}

        {!isBlockedIndicator && comp.status === 'comparable_con_nota' && (
          <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50/75 px-2.5 py-1.5 text-[10px] text-amber-950">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-700" />
            <span className="leading-snug">{comp.reason}</span>
          </div>
        )}

        {/* Matriz KPI 2x3 */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">
              {bundle.yearFrom} ({bundle.editionFrom.type === 'encuesta' ? 'Enc.' : bundle.editionFrom.type === 'conteo' ? 'Cont.' : 'Censo'})
            </div>
            <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
              {fmtMetricVal(target?.valFrom, ind.unit, ind.isRate)}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">
              {bundle.yearTo} ({bundle.editionTo.type === 'encuesta' ? 'Enc.' : bundle.editionTo.type === 'conteo' ? 'Cont.' : 'Censo'})
            </div>
            <div className="font-mono text-xs font-bold text-petrol-900 tabular-nums">
              {fmtMetricVal(target?.valTo, ind.unit, ind.isRate)}
            </div>
          </div>

          <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">Cambio absoluto</div>
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                target?.absChange === null || target?.absChange === undefined
                  ? 'text-slate-400'
                  : target.absChange > 0
                    ? 'text-petrol-900'
                    : target.absChange < 0
                      ? 'text-rose-800'
                      : 'text-slate-700'
              }`}
            >
              {isBlockedIndicator || isBlockedTerritory
                ? 'Bloqueado'
                : fmtSigned(
                    target?.absChange,
                    ind.unit === '%' ? ' pp' : '',
                    ind.isRate ? 2 : 0,
                  )}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">Cambio porcentual</div>
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                target?.pctChange === null || target?.pctChange === undefined
                  ? 'text-slate-400'
                  : target.pctChange > 0
                    ? 'text-petrol-900'
                    : target.pctChange < 0
                      ? 'text-rose-800'
                      : 'text-slate-700'
              }`}
            >
              {isBlockedIndicator || isBlockedTerritory
                ? 'Bloqueado'
                : fmtSigned(target?.pctChange, '%', 2)}
            </div>
          </div>

          <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">TMAC (% anual)</div>
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                target?.tmacPct === null || target?.tmacPct === undefined
                  ? 'text-slate-400'
                  : target.tmacPct > 0
                    ? 'text-petrol-900'
                    : target.tmacPct < 0
                      ? 'text-rose-800'
                      : 'text-slate-700'
              }`}
            >
              {!ind.supportsTmac
                ? 'N/A (tasa)'
                : isBlockedIndicator || isBlockedTerritory
                  ? 'Bloqueado'
                  : fmtSigned(target?.tmacPct, '%', 2)}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">Δ Densidad (hab./km²)</div>
            <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
              {isBlockedTerritory
                ? 'Bloqueado'
                : target?.densityAbsChange !== null && target?.densityAbsChange !== undefined
                  ? fmtSigned(target.densityAbsChange, '', 2)
                  : 'N/D'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Serie temporal oficial 1990–2025 */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-petrol-800" />
              <span>Serie temporal oficial (1990–2025)</span>
            </h4>
            <p className="text-[10px] text-slate-500">
              {ind.shortLabel} · {targetName}
            </p>
          </div>
          {hoveredPoint && (
            <div className="text-right font-mono text-[10px] tabular-nums">
              <div className="font-semibold text-petrol-900">{hoveredPoint.year}</div>
              <div className="text-slate-700">
                {fmtMetricVal(hoveredPoint.value, ind.unit, ind.isRate)}
              </div>
            </div>
          )}
        </div>

        {validSeriesPoints.length >= 2 ? (
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto overflow-visible"
            role="img"
            aria-label={`Serie temporal 1990 a 2025 de ${ind.shortLabel} para ${targetName}`}
          >
            {/* Shaded active comparison interval [yearFrom, yearTo] */}
            <rect
              x={xForYear(bundle.yearFrom)}
              y={padT}
              width={Math.max(2, xForYear(bundle.yearTo) - xForYear(bundle.yearFrom))}
              height={plotH}
              fill="#0e4d64"
              fillOpacity={0.08}
            />

            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = minY + (maxY - minY) * frac;
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeWidth={0.8}
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 font-mono text-[8.5px]"
                  >
                    {ind.unit === '%' ? `${val.toFixed(0)}%` : fmtCompactNumber(val)}
                  </text>
                </g>
              );
            })}

            {/* Connecting line */}
            <path
              d={linePath}
              fill="none"
              stroke="#0e4d64"
              strokeWidth={2}
              strokeLinejoin="round"
            />

            {/* Data points: Circles for Censo/Conteo, Hollow Amber Diamonds for Encuesta Intercensal */}
            {selectedUnitHistoricalSeries.map((pt) => {
              const cx = xForYear(pt.year);
              const isBoundary = pt.year === bundle.yearFrom || pt.year === bundle.yearTo;
              const isSurvey = pt.type === 'encuesta';
              return (
                <g key={pt.year}>
                  <text
                    x={cx}
                    y={svgH - 6}
                    textAnchor="middle"
                    className={`font-mono text-[8.5px] ${
                      isBoundary ? 'fill-petrol-900 font-bold' : 'fill-slate-500'
                    }`}
                  >
                    {String(pt.year).slice(2)}
                  </text>
                  {pt.value !== null && Number.isFinite(pt.value) && (
                    <g
                      onMouseEnter={() => setHoveredYear(pt.year)}
                      onMouseLeave={() => setHoveredYear(null)}
                      className="cursor-pointer"
                    >
                      {isSurvey ? (
                        <polygon
                          points={`${cx},${yForVal(pt.value) - 4.5} ${cx + 4.5},${yForVal(pt.value)} ${cx},${yForVal(pt.value) + 4.5} ${cx - 4.5},${yForVal(pt.value)}`}
                          fill="#ffffff"
                          stroke="#d97706"
                          strokeWidth={isBoundary ? 2.2 : 1.6}
                        />
                      ) : (
                        <circle
                          cx={cx}
                          cy={yForVal(pt.value)}
                          r={isBoundary ? 4.2 : 3.2}
                          fill={isBoundary ? '#0f4c5c' : '#0e4d64'}
                          stroke="#ffffff"
                          strokeWidth={1.3}
                        />
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500">
            Menos de dos cortes oficiales disponibles para trazar la serie de {ind.shortLabel} en este territorio.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[9.5px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-petrol-800" />
            Censo / Conteo (1990–2020)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rotate-45 border border-amber-600 bg-white" />
            Encuesta Intercensal (2015, 2025)
          </span>
        </div>
      </div>

      {/* 3. Gráfico divergente de crecimiento y decrecimiento */}
      {historicalChangeMetric !== 'level_to' && !isBlockedIndicator && (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900">
                Crecimiento y decrecimiento territorial
              </h4>
              <p className="text-[10px] text-slate-500">
                Unidades estrictamente compatibles ({bundle.compatibleCount.toLocaleString('es-MX')}) · {bundle.yearFrom}–{bundle.yearTo}
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums">
              <span className="text-petrol-900 font-semibold">+{bundle.growingCount}</span>
              <span className="text-slate-400">/{bundle.stableCount}/</span>
              <span className="text-rose-800 font-semibold">−{bundle.decliningCount}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            {topGrowing.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-petrol-900">
                  <ArrowUpRight className="h-3 w-3" />
                  <span>Mayor incremento ({metricSuffix.trim() || ind.unit})</span>
                </div>
                {topGrowing.map((rec) => {
                  const val = rec.activeValue ?? 0;
                  const pctW = Math.max(4, (Math.abs(val) / maxDivergingAbs) * 100);
                  return (
                    <button
                      key={rec.cvegeo}
                      type="button"
                      onClick={() => selectTerritoryByCvegeo(rec.cvegeo)}
                      className="w-full text-left group cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="truncate text-slate-700 group-hover:text-petrol-900 group-hover:underline">
                          {rec.name}
                        </span>
                        <span className="font-mono font-semibold text-petrol-900 tabular-nums shrink-0">
                          {fmtSigned(val, metricSuffix, historicalChangeMetric === 'abs' && !ind.isRate ? 0 : 2)}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-petrol-700 transition-all"
                          style={{ width: `${pctW}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {topDeclining.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-rose-800">
                  <ArrowDownRight className="h-3 w-3" />
                  <span>
                    {(topDeclining[0]?.activeValue ?? 0) < 0
                      ? 'Mayor decrecimiento'
                      : 'Menor ritmo de crecimiento'}
                  </span>
                </div>
                {topDeclining.map((rec) => {
                  const val = rec.activeValue ?? 0;
                  const isNeg = val < 0;
                  const pctW = Math.max(4, (Math.abs(val) / maxDivergingAbs) * 100);
                  return (
                    <button
                      key={rec.cvegeo}
                      type="button"
                      onClick={() => selectTerritoryByCvegeo(rec.cvegeo)}
                      className="w-full text-left group cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="truncate text-slate-700 group-hover:text-petrol-900 group-hover:underline">
                          {rec.name}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums shrink-0 ${
                            isNeg ? 'text-rose-800' : 'text-slate-600'
                          }`}
                        >
                          {fmtSigned(val, metricSuffix, historicalChangeMetric === 'abs' && !ind.isRate ? 0 : 2)}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            isNeg ? 'bg-rose-700' : 'bg-slate-400'
                          }`}
                          style={{ width: `${pctW}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Cambios en la estructura por edad y sexo */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div>
          <h4 className="text-xs font-bold text-slate-900">
            Estructura por edad y sexo ({bundle.yearFrom} vs. {bundle.yearTo})
          </h4>
          <p className="text-[10px] text-slate-500">{targetName}</p>
        </div>

        {/* Sexo */}
        {canCompareSex && mA && mB ? (
          <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[9.5px] text-slate-500">Hombres</div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums">
                {fmtCompactNumber(mB.POBMAS ?? 0)}
              </div>
              <div className="font-mono text-[9.5px] text-petrol-800 tabular-nums">
                {mA.POBMAS && mB.POBMAS
                  ? fmtSigned(((mB.POBMAS - mA.POBMAS) / mA.POBMAS) * 100, '%', 1)
                  : 'N/D'}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[9.5px] text-slate-500">Mujeres</div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums">
                {fmtCompactNumber(mB.POBFEM ?? 0)}
              </div>
              <div className="font-mono text-[9.5px] text-petrol-800 tabular-nums">
                {mA.POBFEM && mB.POBFEM
                  ? fmtSigned(((mB.POBFEM - mA.POBFEM) / mA.POBFEM) * 100, '%', 1)
                  : 'N/D'}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[9.5px] text-slate-500">Rel. H/M</div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums">
                {mB.REL_H_M !== null ? mB.REL_H_M.toFixed(1) : 'N/D'}
              </div>
              <div className="font-mono text-[9.5px] text-slate-600 tabular-nums">
                {mA.REL_H_M !== null && mB.REL_H_M !== null
                  ? fmtSigned(mB.REL_H_M - mA.REL_H_M, '', 1)
                  : 'N/D'}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-[10.5px] text-slate-500">
            Sin comparación directa de sexo para este territorio y periodo.
          </div>
        )}

        {/* Grandes grupos de edad */}
        {canCompareAgeGroups ? (
          <div className="space-y-2 pt-1 border-t border-slate-100">
            {ageRows.map((row) => {
              const deltaPp =
                row.vA !== null && row.vB !== null ? Number((row.vB - row.vA).toFixed(2)) : null;
              return (
                <button
                  key={row.code}
                  type="button"
                  onClick={() => setIndicatorCode(row.code)}
                  className="w-full text-left space-y-1 cursor-pointer group"
                >
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-medium text-slate-700 group-hover:text-petrol-900">
                      {row.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {row.vA !== null ? `${row.vA.toFixed(1)}%` : 'N/D'} →{' '}
                      <strong>{row.vB !== null ? `${row.vB.toFixed(1)}%` : 'N/D'}</strong>{' '}
                      {deltaPp !== null && (
                        <span
                          className={
                            deltaPp > 0
                              ? 'text-petrol-800'
                              : deltaPp < 0
                                ? 'text-rose-700'
                                : 'text-slate-500'
                          }
                        >
                          ({fmtSigned(deltaPp, ' pp', 1)})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    <div className="h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-slate-400"
                        style={{ width: `${Math.min(100, row.vA ?? 0)}%` }}
                      />
                    </div>
                    <div className="h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-petrol-700"
                        style={{ width: `${Math.min(100, row.vB ?? 0)}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
              <div className="rounded border border-slate-200 bg-slate-50/70 px-2 py-1">
                <span className="text-slate-500">Razón dependencia: </span>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {mA?.RAZON_DEP?.toFixed(1) ?? 'N/D'} → {mB?.RAZON_DEP?.toFixed(1) ?? 'N/D'}
                </span>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50/70 px-2 py-1">
                <span className="text-slate-500">Índ. envejecimiento: </span>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {mA?.IND_ENVEJ?.toFixed(1) ?? 'N/D'} → {mB?.IND_ENVEJ?.toFixed(1) ?? 'N/D'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] text-slate-600 leading-snug">
            <strong>Grupos de edad (0–14, 15–64, 65+):</strong>{' '}
            {isBlockedTerritory
              ? 'Bloqueado por modificación territorial.'
              : ageGroupComp.reason}
          </div>
        )}
      </div>

      {/* 5. Cambios en educación, vivienda y servicios */}
      <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900">
            Educación, vivienda y servicios ({bundle.yearFrom} → {bundle.yearTo})
          </h4>
          <p className="text-[10px] text-slate-500">
            Se bloquean automáticamente indicadores con cambio conceptual entre cortes.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {eduHousingRows.map(({ spec, ev, vA, vB, comparable, delta, pctDelta }) => (
            <button
              key={spec.code}
              type="button"
              onClick={() => setIndicatorCode(spec.code)}
              title={comparable ? `Ver ${spec.label} en el mapa` : ev.reason}
              className="flex w-full items-center justify-between gap-2 py-1.5 text-left hover:bg-slate-50 px-1 rounded cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-800 truncate">
                  {spec.shortLabel}
                </div>
                <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                  {fmtMetricVal(vA, spec.unit, spec.isRate)} →{' '}
                  {fmtMetricVal(vB, spec.unit, spec.isRate)}
                </div>
              </div>
              <div className="shrink-0 text-right font-mono text-[10.5px] tabular-nums">
                {comparable && delta !== null ? (
                  <span
                    className={`font-semibold ${
                      delta > 0
                        ? 'text-petrol-900'
                        : delta < 0
                          ? 'text-rose-800'
                          : 'text-slate-600'
                    }`}
                  >
                    {fmtSigned(
                      delta,
                      spec.unit === '%' ? ' pp' : '',
                      spec.isRate ? 2 : 0,
                    )}
                    {pctDelta !== null ? ` (${fmtSigned(pctDelta, '%', 1)})` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-amber-800">
                    <Lock className="h-2.5 w-2.5" />
                    No comparable
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
