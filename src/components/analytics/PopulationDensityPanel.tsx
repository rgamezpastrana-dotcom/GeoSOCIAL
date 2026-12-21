import { AlertTriangle, Layers, TrendingUp } from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface PopulationDensityPanelProps {
  state: GeoSocialState;
}

function fmtNum(val: number | null, maxDecimals = 2): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  return val.toLocaleString('es-MX', {
    minimumFractionDigits: Math.abs(val) < 10 && maxDecimals > 0 ? Math.min(2, maxDecimals) : 0,
    maximumFractionDigits: maxDecimals,
  });
}

function fmtSigned(val: number | null, suffix = '', maxDecimals = 2): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toLocaleString('es-MX', {
    minimumFractionDigits: 1,
    maximumFractionDigits: maxDecimals,
  })}${suffix}`;
}

export function PopulationDensityPanel({ state }: PopulationDensityPanelProps) {
  const {
    indicatorCode,
    selectModuleIndicator,
    densityAnalysis,
    availableDensityYears,
    densityCompareFromYear,
    setDensityCompareFromYear,
    densityCompareToYear,
    setDensityCompareToYear,
    setColorRampId,
    colorRampId,
    temporalDiagnostics,
    setCartographicEditionMode,
  } = state;

  const {
    targetIsPointWithoutPolygon,
    targetExcludedByTemporalMismatch,
    targetTemporalExclusionReason,
    targetAreaKm2,
    targetAreaHa,
    targetDensityKm2,
    targetDensityHa,
    targetChangeAbsKm2,
    targetChangePct,
    scopeValidPolygonUnits,
    scopeExcludedPointOrNoAreaUnits,
    scopeExcludedTemporalMismatchUnits,
    isPartialTerritorialCoverage,
    partialCoverageNotice,
    activeCartographicEditionLabel,
    regionalAccumulatedPopulation,
    regionalTotalAreaKm2,
    regionalTotalAreaHa,
    regionalDensityKm2,
    regionalDensityHa,
    simpleUnweightedMeanDensityKm2,
    regionalChangeAbsKm2,
    regionalChangePct,
    regionalComparableUnitsCount,
    benchmarks,
    densityTiers,
    histogram,
    targetTimeSeries,
    regionalTimeSeries,
  } = densityAnalysis;

  const activeSeries =
    targetTimeSeries.some((p) => p.densityKm2 !== null) ? targetTimeSeries : regionalTimeSeries;
  const seriesHasData = activeSeries.some((p) => p.densityKm2 !== null);

  const handleFromYearChange = (nextFrom: number) => {
    setDensityCompareFromYear(nextFrom);
    if (nextFrom >= densityCompareToYear) {
      const higher = availableDensityYears.find((y) => y > nextFrom);
      if (higher) setDensityCompareToYear(higher);
    }
  };

  const handleToYearChange = (nextTo: number) => {
    setDensityCompareToYear(nextTo);
    if (nextTo <= densityCompareFromYear) {
      const lower = [...availableDensityYears].reverse().find((y) => y < nextTo);
      if (lower) setDensityCompareFromYear(lower);
    }
  };

  const maxBenchmarkDensity = Math.max(
    1,
    ...benchmarks.map((b) => (b.densityKm2 !== null ? b.densityKm2 : 0)),
  );
  const maxHistCount = Math.max(1, ...histogram.map((b) => b.count));

  // Prepare SVG time-series coordinates
  const svgW = 300;
  const svgH = 122;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const allPlotVals = activeSeries.flatMap((p) =>
    [p.densityKm2, p.stateDensityKm2, p.nationalDensityKm2].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    ),
  );
  const yMax = allPlotVals.length > 0 ? Math.max(...allPlotVals) * 1.12 : 100;
  const yMin = 0;

  const getX = (idx: number) =>
    activeSeries.length <= 1
      ? padL + plotW / 2
      : padL + (idx / (activeSeries.length - 1)) * plotW;
  const getY = (val: number) => {
    const ratio = yMax > yMin ? (val - yMin) / (yMax - yMin) : 0;
    return padT + plotH - ratio * plotH;
  };

  const buildPath = (getter: (p: (typeof activeSeries)[number]) => number | null) => {
    const pts: string[] = [];
    activeSeries.forEach((pt, idx) => {
      const val = getter(pt);
      if (val !== null && Number.isFinite(val)) {
        pts.push(`${pts.length === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(val).toFixed(1)}`);
      }
    });
    return pts.join(' ');
  };

  const targetPath = buildPath((p) => p.densityKm2);
  const statePath = buildPath((p) => p.stateDensityKm2);
  const nationalPath = buildPath((p) => p.nationalDensityKm2);

  return (
    <section className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-petrol-800 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">
              Densidad de población y superficie territorial
            </h4>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-500">
            Superficie geodésica elipsoidal WGS84 sobre polígonos originales sin simplificar ({activeCartographicEditionLabel}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            selectModuleIndicator('CALC_DENS_POB', 'demografia', 'absolute');
            if (colorRampId !== 'density-amber-crimson' && colorRampId !== 'petroleum-blue') {
              setColorRampId('density-amber-crimson');
            }
          }}
          className="shrink-0 rounded border border-petrol-800/30 bg-petrol-50 px-2 py-1 text-[10px] font-semibold text-petrol-900 hover:bg-petrol-100 cursor-pointer"
        >
          Ver mapa
        </button>
      </div>

      {/* Explicit guard notice for temporal delimitation mismatch on active unit */}
      {targetExcludedByTemporalMismatch && (
        <div className="rounded border border-amber-300/80 bg-amber-50/80 px-2.5 py-2 text-[10px] text-amber-950 space-y-1.5">
          <div className="flex items-start gap-1.5 leading-snug">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Densidad municipal protegida (N/D):</strong>{' '}
              {targetTemporalExclusionReason ??
                'La delimitación territorial cambió respecto a 2020; no se divide población 2020 entre una superficie municipal modificada.'}
            </span>
          </div>
          {!temporalDiagnostics.isTemporallyAligned && (
            <button
              type="button"
              onClick={() => setCartographicEditionMode('source_matched')}
              className="rounded border border-amber-700/35 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
            >
              Cambiar a Marco Geoestadístico {temporalDiagnostics.statisticalSourceYear} (coherencia 1:1)
            </button>
          )}
        </div>
      )}

      {/* Explicit partial territorial coverage banner when subset of municipalities is excluded */}
      {isPartialTerritorialCoverage && (
        <div className="rounded border border-amber-300/80 bg-amber-50/75 px-2.5 py-2 text-[10px] text-amber-950 space-y-1.5">
          <div className="flex items-start gap-1.5 leading-snug">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <div>
              <div className="font-bold uppercase tracking-wide text-[9.5px] text-amber-900">
                Cobertura territorial parcial ({scopeValidPolygonUnits.toLocaleString('es-MX')} compatibles ·{' '}
                {scopeExcludedTemporalMismatchUnits.toLocaleString('es-MX')} excluidos)
              </div>
              <p className="mt-0.5 text-amber-950/90">
                {partialCoverageNotice ??
                  'La densidad regional se calculó únicamente sobre municipios con correspondencia territorial exacta. La densidad estatal de referencia se calcula con población y superficie estatal oficial íntegra.'}
              </p>
            </div>
          </div>
          {!temporalDiagnostics.isTemporallyAligned && (
            <button
              type="button"
              onClick={() => setCartographicEditionMode('source_matched')}
              className="rounded border border-amber-700/35 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
            >
              Usar cartografía {temporalDiagnostics.statisticalSourceYear} (cobertura 100%)
            </button>
          )}
        </div>
      )}

      {/* Explicit guard notice for point-only rural localities */}
      {(targetIsPointWithoutPolygon || scopeExcludedPointOrNoAreaUnits > 0) && (
        <div className="flex items-start gap-1.5 rounded border border-amber-300/70 bg-amber-50/75 px-2.5 py-2 text-[10px] text-amber-950 leading-snug">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            {targetIsPointWithoutPolygon
              ? 'Localidad representada únicamente mediante punto geográfico sin polígono oficial: la superficie y la densidad poblacional se mantienen como N/D por rigor metodológico.'
              : `${scopeExcludedPointOrNoAreaUnits.toLocaleString('es-MX')} unidades del ámbito activo no poseen polígono territorial válido (p. ej. localidades rurales puntuales) y se excluyen del cálculo de densidad.`}
          </span>
        </div>
      )}

      {/* 6 Permanent Surface & Population Density Indicator Cards */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_DENS_POB', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_DENS_POB'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">Densidad (hab./km²)</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-petrol-900 tabular-nums">
            {fmtNum(targetDensityKm2, 2)}
          </div>
          <div className="text-[9px] text-slate-500">CALC_DENS_POB</div>
        </button>

        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_DENS_POB_HA', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_DENS_POB_HA'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">Densidad (hab./ha)</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-petrol-900 tabular-nums">
            {fmtNum(targetDensityHa, 3)}
          </div>
          <div className="text-[9px] text-slate-500">CALC_DENS_POB_HA</div>
        </button>

        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_SUP_KM2', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_SUP_KM2'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">Superficie territorial</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
            {targetAreaKm2 !== null ? `${fmtNum(targetAreaKm2, 2)} km²` : 'N/D'}
          </div>
          <div className="text-[9px] text-slate-500">CALC_SUP_KM2</div>
        </button>

        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_SUP_HA', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_SUP_HA'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">Superficie en hectáreas</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
            {targetAreaHa !== null ? `${fmtNum(targetAreaHa, 0)} ha` : 'N/D'}
          </div>
          <div className="text-[9px] text-slate-500">CALC_SUP_HA</div>
        </button>

        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_DENS_CAMBIO_ABS', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_DENS_CAMBIO_ABS'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">
            Cambio abs. ({densityCompareFromYear}→{densityCompareToYear})
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              targetChangeAbsKm2 === null
                ? 'text-slate-400'
                : targetChangeAbsKm2 >= 0
                  ? 'text-sci-green-800'
                  : 'text-rose-700'
            }`}
          >
            {fmtSigned(targetChangeAbsKm2, ' hab/km²', 2)}
          </div>
          <div className="text-[9px] text-slate-500">CALC_DENS_CAMBIO_ABS</div>
        </button>

        <button
          type="button"
          onClick={() => selectModuleIndicator('CALC_DENS_CAMBIO_PCT', 'demografia', 'absolute')}
          className={`rounded border p-2 text-left transition-colors cursor-pointer ${
            indicatorCode === 'CALC_DENS_CAMBIO_PCT'
              ? 'border-petrol-800 bg-petrol-50/75'
              : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
          }`}
        >
          <div className="text-[10px] text-slate-500">
            Cambio % ({densityCompareFromYear}→{densityCompareToYear})
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              targetChangePct === null
                ? 'text-slate-400'
                : targetChangePct >= 0
                  ? 'text-sci-green-800'
                  : 'text-rose-700'
            }`}
          >
            {fmtSigned(targetChangePct, '%', 1)}
          </div>
          <div className="text-[9px] text-slate-500">CALC_DENS_CAMBIO_PCT</div>
        </button>
      </div>

      {/* Regional Weighted Density vs Simple Arithmetic Mean (Multi-unit scope) */}
      {scopeValidPolygonUnits > 1 && regionalDensityKm2 !== null && (
        <div className="rounded border border-petrol-800/20 bg-petrol-50/45 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-petrol-900">
            <span>
              Agregación regional ({scopeValidPolygonUnits.toLocaleString('es-MX')} unidades
              {isPartialTerritorialCoverage ? ' · cobertura parcial' : ''})
            </span>
            <span className="font-mono text-[9px] font-normal text-petrol-800">
              Σ POBTOT / Σ Superficie
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <div className="text-[10px] text-slate-600">Densidad regional oficial</div>
              <div className="font-mono font-bold text-petrol-900 tabular-nums">
                {fmtNum(regionalDensityKm2, 2)} hab./km²
              </div>
              <div className="font-mono text-[9px] text-slate-500 tabular-nums">
                {fmtNum(regionalDensityHa, 3)} hab./ha
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-600">Media simple (referencia)</div>
              <div className="font-mono font-semibold text-slate-700 tabular-nums">
                {fmtNum(simpleUnweightedMeanDensityKm2, 2)} hab./km²
              </div>
              <div className="font-mono text-[9px] text-slate-500 tabular-nums">
                {regionalChangePct !== null
                  ? `Δ ${densityCompareFromYear}→${densityCompareToYear}: ${fmtSigned(regionalChangePct, '%', 1)} (${regionalComparableUnitsCount} comp.)`
                  : 'Promedio no ponderado'}
              </div>
            </div>
          </div>
          <div className="border-t border-petrol-800/15 pt-1 text-[9px] text-slate-600 tabular-nums">
            Pob. acumulada:{' '}
            <strong>{regionalAccumulatedPopulation?.toLocaleString('es-MX') ?? 'N/D'}</strong> hab. ·
            Sup. total:{' '}
            <strong>{fmtNum(regionalTotalAreaKm2, 1)} km²</strong> (
            {fmtNum(regionalTotalAreaHa, 0)} ha)
            {regionalChangeAbsKm2 !== null
              ? ` · Δ regional: ${fmtSigned(regionalChangeAbsKm2, ' hab./km²', 2)}`
              : ''}
          </div>
        </div>
      )}

      {/* State and National Benchmark Comparison */}
      {benchmarks.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-semibold text-slate-800">Comparación estatal y nacional</span>
            <span className="font-mono text-[9px] text-slate-500">hab./km² · hab./ha</span>
          </div>
          <div className="space-y-1.5">
            {benchmarks.map((item) => {
              const widthPct =
                item.densityKm2 !== null && maxBenchmarkDensity > 0
                  ? Math.max(2, (item.densityKm2 / maxBenchmarkDensity) * 100)
                  : 0;
              const barColor =
                item.id === 'target'
                  ? '#b83232'
                  : item.id === 'regional'
                    ? '#0e4d64'
                    : item.id === 'state'
                      ? '#1b7a56'
                      : '#64748b';
              return (
                <div key={item.id} className="space-y-0.5 text-[10px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-slate-700">{item.label}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {item.densityKm2 !== null ? `${fmtNum(item.densityKm2, 1)} hab/km²` : 'N/D'}
                      {item.densityHa !== null ? (
                        <span className="text-slate-500 font-normal">
                          {' '}
                          ({fmtNum(item.densityHa, 2)}/ha)
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-xs bg-slate-100">
                    <div
                      className="h-full"
                      style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Time Series (2000 · 2005 · 2010 · 2020) + Comparable Year Selectors */}
      <div className="space-y-2 border-t border-slate-100 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-800">
            <TrendingUp className="h-3.5 w-3.5 text-petrol-800" />
            <span>Serie temporal oficial (INEGI)</span>
          </div>
          <div className="flex items-center gap-1 text-[10px]">
            <label htmlFor="density-from-year" className="sr-only">
              Año base de densidad
            </label>
            <select
              id="density-from-year"
              value={densityCompareFromYear}
              onChange={(e) => handleFromYearChange(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-800"
            >
              {availableDensityYears.slice(0, -1).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <span className="text-slate-400">→</span>
            <label htmlFor="density-to-year" className="sr-only">
              Año final de densidad
            </label>
            <select
              id="density-to-year"
              value={densityCompareToYear}
              onChange={(e) => handleToYearChange(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-800"
            >
              {availableDensityYears.slice(1).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {seriesHasData ? (
          <>
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto rounded border border-slate-200/80 bg-slate-50/50"
              role="img"
              aria-label="Serie temporal de densidad poblacional oficial INEGI 2000 a 2020"
            >
              {/* Horizontal grid lines */}
              {[0, 0.5, 1].map((frac) => {
                const y = padT + plotH * (1 - frac);
                const labelVal = yMin + (yMax - yMin) * frac;
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 4}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="8"
                      fill="#64748b"
                      fontFamily="monospace"
                    >
                      {labelVal >= 1000
                        ? `${(labelVal / 1000).toFixed(1)}k`
                        : labelVal.toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {/* National reference curve */}
              {nationalPath && (
                <path
                  d={nationalPath}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                />
              )}
              {/* State reference curve */}
              {statePath && (
                <path
                  d={statePath}
                  fill="none"
                  stroke="#1b7a56"
                  strokeWidth="1.6"
                  strokeDasharray="5 2"
                />
              )}
              {/* Active territory curve */}
              {targetPath && (
                <path d={targetPath} fill="none" stroke="#0e4d64" strokeWidth="2.4" />
              )}

              {/* Data points & Year labels */}
              {activeSeries.map((pt, idx) => {
                const x = getX(idx);
                return (
                  <g key={pt.year}>
                    {pt.densityKm2 !== null && (
                      <circle
                        cx={x}
                        cy={getY(pt.densityKm2)}
                        r="3.2"
                        fill="#0e4d64"
                        stroke="#ffffff"
                        strokeWidth="1.2"
                      />
                    )}
                    <text
                      x={x}
                      y={svgH - 6}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="600"
                      fill="#334155"
                      fontFamily="monospace"
                    >
                      {pt.year}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap items-center gap-3 text-[9px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-[#0e4d64] inline-block" /> Territorio activo
              </span>
              {statePath && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 bg-[#1b7a56] inline-block" /> Estatal
                </span>
              )}
              {nationalPath && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 bg-[#94a3b8] inline-block" /> Nacional
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[10px] tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1 font-medium">Año</th>
                    <th className="py-1 font-medium text-right">Población</th>
                    <th className="py-1 font-medium text-right">hab./km²</th>
                    <th className="py-1 font-medium text-right">Δ ant.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {activeSeries.map((pt) => (
                    <tr key={pt.year}>
                      <td className="py-1 font-semibold text-slate-800">{pt.year}</td>
                      <td className="py-1 text-right text-slate-700">
                        {pt.population !== null ? pt.population.toLocaleString('es-MX') : 'N/D'}
                      </td>
                      <td className="py-1 text-right font-semibold text-petrol-900">
                        {fmtNum(pt.densityKm2, 2)}
                      </td>
                      <td className="py-1 text-right text-slate-600">
                        {pt.changePctFromPrev !== null
                          ? fmtSigned(pt.changePctFromPrev, '%', 1)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-[10px] text-slate-500">
            Serie histórica no disponible para esta unidad territorial (p. ej. localidad puntual o
            municipio creado después de los censos anteriores).
          </p>
        )}
      </div>

      {/* Classification of Units by Density Tiers */}
      {scopeValidPolygonUnits > 1 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-semibold text-slate-800">Clasificación por rango de densidad</span>
            <span className="font-mono text-[9px] text-slate-500">
              {scopeValidPolygonUnits} unidades válidas
            </span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-xs bg-slate-100">
            {densityTiers.map((item) => (
              <div
                key={item.tier.id}
                style={{
                  width: `${item.unitSharePct}%`,
                  backgroundColor: item.tier.color,
                }}
                title={`${item.tier.label} (${item.tier.rangeLabel}): ${item.unitCount} unidades (${item.unitSharePct.toFixed(1)}%)`}
              />
            ))}
          </div>
          <div className="space-y-1">
            {densityTiers.map((item) => (
              <div
                key={item.tier.id}
                className="flex items-center justify-between gap-2 text-[10px] tabular-nums"
              >
                <span className="inline-flex items-center gap-1.5 text-slate-700 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0 border border-black/10"
                    style={{ backgroundColor: item.tier.color }}
                  />
                  <span className="font-medium">{item.tier.label}</span>
                  <span className="text-slate-400 font-mono text-[9px]">
                    ({item.tier.rangeLabel})
                  </span>
                </span>
                <span className="font-mono text-slate-800 shrink-0">
                  {item.unitCount} · {item.populationSharePct.toFixed(1)}% pob.
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Density Distribution Histogram */}
      {histogram.length > 0 && scopeValidPolygonUnits > 1 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-semibold text-slate-800">Histograma de densidad (hab./km²)</span>
            <span className="font-mono text-[9px] text-slate-500">Escala demográfica</span>
          </div>
          <div className="flex items-end gap-1 h-20 pt-2">
            {histogram.map((bucket) => {
              const heightPct = maxHistCount > 0 ? (bucket.count / maxHistCount) * 100 : 0;
              return (
                <div
                  key={bucket.label}
                  className="flex flex-1 flex-col items-center justify-end h-full min-w-0"
                  title={`${bucket.label} hab./km²: ${bucket.count} unidades (${bucket.sharePct.toFixed(1)}%)`}
                >
                  <span className="font-mono text-[8px] text-slate-500 tabular-nums mb-0.5">
                    {bucket.count > 0 ? bucket.count : ''}
                  </span>
                  <div className="w-full flex items-end justify-center flex-1 bg-slate-100/70 rounded-t-xs overflow-hidden">
                    <div
                      className="w-full rounded-t-xs transition-all"
                      style={{
                        height: `${bucket.count > 0 ? Math.max(8, heightPct) : 0}%`,
                        backgroundColor: '#d1493f',
                      }}
                    />
                  </div>
                  <span className="mt-1 font-mono text-[8px] text-slate-600 truncate w-full text-center">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
