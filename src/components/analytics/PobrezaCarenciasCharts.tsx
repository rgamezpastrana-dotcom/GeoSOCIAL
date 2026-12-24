import { useEffect, useMemo, useState } from 'react';
import {
  POBREZA_AVAILABLE_YEARS,
  POBREZA_CONEVAL_YEARS,
  POBREZA_DENOMINATOR_CODE,
  POBREZA_INCOME_LINE_CODES,
  POBREZA_QUADRANT_CODES,
  POBREZA_SIX_CARENCIAS_CODES,
  type PobrezaTemporalPoint,
  computePobrezaRegionalAggregate,
  loadPobrezaTemporalSeries,
} from '../../services/data';
import { formatIndicatorValue, resolveIndicatorMetric } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface PobrezaCarenciasChartsProps {
  state: GeoSocialState;
}

const QUADRANT_META: Array<{
  code: (typeof POBREZA_QUADRANT_CODES)[number];
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
}> = [
  {
    code: 'POB_EXTREMA',
    label: 'Pobreza extrema',
    shortLabel: 'Extrema',
    color: '#b91c1c',
    bgClass: 'bg-red-700',
  },
  {
    code: 'POB_MODERADA',
    label: 'Pobreza moderada',
    shortLabel: 'Moderada',
    color: '#ea580c',
    bgClass: 'bg-orange-600',
  },
  {
    code: 'POB_VUL_CAR',
    label: 'Vulnerable por carencias',
    shortLabel: 'Vul. carencias',
    color: '#eab308',
    bgClass: 'bg-amber-400',
  },
  {
    code: 'POB_VUL_ING',
    label: 'Vulnerable por ingresos',
    shortLabel: 'Vul. ingresos',
    color: '#3b82f6',
    bgClass: 'bg-blue-500',
  },
  {
    code: 'POB_NO_POB_VUL',
    label: 'No pobre y no vulnerable',
    shortLabel: 'No pobre / no vul.',
    color: '#1b7a56',
    bgClass: 'bg-emerald-700',
  },
];

const CARENCIAS_META: Array<{
  code: (typeof POBREZA_SIX_CARENCIAS_CODES)[number] | (typeof POBREZA_INCOME_LINE_CODES)[number];
  label: string;
  group: 'carencia' | 'ingreso';
}> = [
  { code: 'POB_IC_REZE', label: 'Rezago educativo', group: 'carencia' },
  { code: 'POB_IC_SALUD', label: 'Servicios de salud', group: 'carencia' },
  { code: 'POB_IC_SEGSOC', label: 'Seguridad social', group: 'carencia' },
  { code: 'POB_IC_CV', label: 'Calidad y espacios viv.', group: 'carencia' },
  { code: 'POB_IC_SBV', label: 'Servicios básicos viv.', group: 'carencia' },
  { code: 'POB_IC_ALI', label: 'Alimentación nutritiva', group: 'carencia' },
  { code: 'POB_LPI', label: 'Ingreso < LPI (total)', group: 'ingreso' },
  { code: 'POB_LPEI', label: 'Ingreso < LPEI (extrema)', group: 'ingreso' },
];

function fmtPersons(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  return Math.round(val).toLocaleString('es-MX');
}

function fmtPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  return `${val.toFixed(2)}%`;
}

export function PobrezaCarenciasCharts({ state }: PobrezaCarenciasChartsProps) {
  const {
    activePobrezaYear,
    setPobrezaYear,
    activePobrezaEdition,
    activeIndicator,
    indicatorCode,
    valueMode,
    setValueMode,
    effectiveValueMode,
    effectiveFormat,
    selectModuleIndicator,
    filteredRecords,
    statistics,
    scopeWeightedMetric,
    ranking,
    nationalRecord,
    profileTargetRecord,
    profileTargetLabel,
    scopeLabel,
    filter,
    activeSourceTabularDatasets,
    metricContext,
  } = state;

  const [temporalSeries, setTemporalSeries] = useState<PobrezaTemporalPoint[]>([]);
  const [temporalLoading, setTemporalLoading] = useState(false);

  const isInegiEdition = activePobrezaYear >= 2022;
  const instLabel = isInegiEdition ? 'INEGI' : 'CONEVAL';

  // Reference entity record (when viewing municipalities of a state, or selected unit)
  const stateRefRecord = useMemo(() => {
    const cveEnt = filter.cveEnt || profileTargetRecord?.cveEnt || '';
    if (!cveEnt) return null;
    return activeSourceTabularDatasets.entidad?.records.find((r) => r.cvegeo === cveEnt) ?? null;
  }, [filter.cveEnt, profileTargetRecord, activeSourceTabularDatasets.entidad]);

  // Compute composition either for the specific selected territorial unit OR the exact regional numerator/denominator aggregate
  const activeProfileSource = useMemo(() => {
    if (profileTargetRecord) {
      const popRef = profileTargetRecord.values[POBREZA_DENOMINATOR_CODE] ?? null;
      const getPair = (code: string) => {
        const persons = profileTargetRecord.values[code] ?? null;
        const pct =
          typeof persons === 'number' && typeof popRef === 'number' && popRef > 0
            ? (persons / popRef) * 100
            : null;
        return { persons, pct };
      };
      return {
        label: profileTargetLabel,
        isRegionalAggregate: false,
        popRef,
        getPair,
      };
    }

    const getPair = (code: string) => {
      const agg = computePobrezaRegionalAggregate(filteredRecords, code);
      return {
        persons: agg.validUnitCount > 0 ? agg.numeratorSum : null,
        pct: agg.weightedPercentage,
      };
    };
    const popAgg = computePobrezaRegionalAggregate(filteredRecords, 'POB_POBREZA');
    return {
      label: `Agregado territorial: ${scopeLabel}`,
      isRegionalAggregate: true,
      popRef: popAgg.denominatorSum > 0 ? popAgg.denominatorSum : null,
      getPair,
    };
  }, [profileTargetRecord, profileTargetLabel, filteredRecords, scopeLabel]);

  // Histogram bins for the active indicator across filteredRecords
  const histogramData = useMemo(() => {
    if (!statistics || statistics.validCount < 2 || statistics.min === null || statistics.max === null) {
      return null;
    }
    const vals: number[] = [];
    for (const rec of filteredRecords) {
      const res = resolveIndicatorMetric(rec, activeIndicator, effectiveValueMode, metricContext);
      if (typeof res.value === 'number' && Number.isFinite(res.value)) {
        vals.push(res.value);
      }
    }
    if (vals.length < 2) return null;
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (max <= min) return null;

    const binCount = Math.min(10, Math.max(5, Math.round(Math.sqrt(vals.length))));
    const width = (max - min) / binCount;
    const bins = Array.from({ length: binCount }, (_, idx) => ({
      index: idx,
      from: min + idx * width,
      to: idx === binCount - 1 ? max : min + (idx + 1) * width,
      count: 0,
    }));

    for (const v of vals) {
      const rawIdx = Math.floor((v - min) / width);
      const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
      bins[idx].count += 1;
    }
    const maxCount = Math.max(1, ...bins.map((b) => b.count));
    return { bins, maxCount, min, max, totalValid: vals.length };
  }, [filteredRecords, activeIndicator, effectiveValueMode, metricContext, statistics]);

  // Top 6 and Bottom 5 territorial units for direct comparison
  const topAndBottom = useMemo(() => {
    const valid = ranking.filter(
      (entry): entry is typeof entry & { value: number } =>
        entry.value !== null && Number.isFinite(entry.value),
    );
    if (valid.length === 0) return { top: [], bottom: [], maxVal: 1 };
    const desc = [...valid].sort((a, b) => b.value - a.value);
    const top = desc.slice(0, 6);
    const bottom = desc.length > 6 ? [...desc.slice(-5)].reverse() : [];
    const maxVal = Math.max(1e-6, desc[0]?.value ?? 1);
    return { top, bottom, maxVal };
  }, [ranking]);

  // Load multi-year temporal evolution for selected unit (or national reference)
  const temporalTarget = useMemo(() => {
    if (profileTargetRecord && profileTargetRecord.level === 'municipio') {
      return {
        cvegeo: profileTargetRecord.cvegeo,
        level: 'municipio' as const,
        label: `${profileTargetRecord.name} (${profileTargetRecord.cvegeo})`,
      };
    }
    if (profileTargetRecord && profileTargetRecord.level === 'entidad') {
      return {
        cvegeo: profileTargetRecord.cvegeo,
        level: 'entidad' as const,
        label: profileTargetRecord.name,
      };
    }
    if (stateRefRecord) {
      return {
        cvegeo: stateRefRecord.cvegeo,
        level: 'entidad' as const,
        label: stateRefRecord.name,
      };
    }
    return {
      cvegeo: '00',
      level: 'nacional' as const,
      label: 'Estados Unidos Mexicanos (Nacional)',
    };
  }, [profileTargetRecord, stateRefRecord]);

  useEffect(() => {
    let cancelled = false;
    setTemporalLoading(true);
    void loadPobrezaTemporalSeries(
      temporalTarget.cvegeo,
      temporalTarget.level,
      activeIndicator.code,
    )
      .then((pts) => {
        if (!cancelled) {
          setTemporalSeries(pts);
          setTemporalLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTemporalSeries([]);
          setTemporalLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [temporalTarget.cvegeo, temporalTarget.level, activeIndicator.code]);

  const activeAgg = useMemo(
    () => computePobrezaRegionalAggregate(filteredRecords, activeIndicator.code),
    [filteredRecords, activeIndicator.code],
  );

  const isPercentage = effectiveValueMode === 'percentage';

  return (
    <div className="space-y-4">
      {/* Header card: Source, Year, Absolute/Percentage mode toggle & Regional Numerator/Denominator Guardrail */}
      <div className="rounded-md border border-petrol-800/25 bg-petrol-50/45 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-petrol-950">
              Pobreza y carencias sociales · {instLabel} {activePobrezaYear}
            </div>
            <div className="text-[10.5px] text-slate-600 truncate">
              {activeProfileSource.label}
            </div>
          </div>

          <div
            role="group"
            aria-label="Modo de visualización de pobreza"
            className="inline-flex rounded border border-slate-300 bg-white p-0.5 text-[10.5px]"
          >
            <button
              type="button"
              onClick={() => setValueMode('percentage')}
              aria-pressed={valueMode === 'percentage'}
              className={`rounded px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                valueMode === 'percentage'
                  ? 'bg-petrol-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Porcentaje (%)
            </button>
            <button
              type="button"
              onClick={() => setValueMode('absolute')}
              aria-pressed={valueMode === 'absolute'}
              className={`rounded px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                valueMode === 'absolute'
                  ? 'bg-petrol-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Personas
            </button>
          </div>
        </div>

        {/* Regional Numerator/Denominator KPI strip */}
        {activeAgg.validUnitCount > 0 && (
          <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-white p-2 text-[11px]">
            <div>
              <div className="text-[10px] text-slate-500">
                Agregado regional ({activeIndicator.shortLabel})
              </div>
              <div className="font-mono text-sm font-bold text-petrol-950 tabular-nums">
                {activeIndicator.code === POBREZA_DENOMINATOR_CODE
                  ? `${fmtPersons(activeAgg.numeratorSum)} pers.`
                  : `${fmtPct(activeAgg.weightedPercentage)}`}
              </div>
              <div className="font-mono text-[10px] text-slate-600 tabular-nums">
                {fmtPersons(activeAgg.numeratorSum)} personas
              </div>
            </div>
            <div className="border-l border-slate-100 pl-2">
              <div className="text-[10px] text-slate-500">Denominador poblacional (Σ pob. ref.)</div>
              <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {fmtPersons(activeAgg.denominatorSum)} pers.
              </div>
              <div className="text-[9.5px] text-slate-500 leading-tight mt-0.5">
                {activeAgg.validUnitCount.toLocaleString('es-MX')} u. válidas · cálculo Σ num. / Σ
                den.
              </div>
            </div>
          </div>
        )}

        <p className="text-[10px] leading-snug text-slate-600">
          {activePobrezaEdition?.meta.availabilityNote ??
            (isInegiEdition
              ? `Medición oficial INEGI ${activePobrezaYear} (ENIGH) publicada únicamente a nivel nacional y estatal.`
              : `Medición oficial CONEVAL ${activePobrezaYear} por entidad federativa y municipio.`)}
        </p>
      </div>

      {/* 1. Partición multidimensional (100% stacked bar + breakdown in personas & %) */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900">
            Estructura multidimensional de la población
          </h4>
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
            Pob. ref.: {fmtPersons(activeProfileSource.popRef)}
          </span>
        </div>

        {/* 100% stacked horizontal bar */}
        <div
          className="flex h-4 w-full overflow-hidden rounded bg-slate-100 border border-slate-200"
          role="img"
          aria-label="Distribución porcentual multidimensional de pobreza y vulnerabilidad"
        >
          {QUADRANT_META.map((q) => {
            const pair = activeProfileSource.getPair(q.code);
            const widthPct = pair.pct !== null ? Math.max(0, Math.min(100, pair.pct)) : 0;
            return (
              <button
                key={q.code}
                type="button"
                onClick={() => selectModuleIndicator(q.code, 'pobreza_carencias')}
                title={`${q.label}: ${fmtPct(pair.pct)} (${fmtPersons(pair.persons)} personas) — clic para cartografiar`}
                style={{ width: `${widthPct}%`, backgroundColor: q.color }}
                className="h-full transition-opacity hover:opacity-85 cursor-pointer"
              />
            );
          })}
        </div>

        {/* Summary row for Pobreza total (Extrema + Moderada) + all 5 mutually exclusive quadrants */}
        <div className="space-y-1">
          {(() => {
            const totalPob = activeProfileSource.getPair('POB_POBREZA');
            const isSel = indicatorCode === 'POB_POBREZA';
            return (
              <button
                type="button"
                onClick={() => selectModuleIndicator('POB_POBREZA', 'pobreza_carencias')}
                className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                  isSel
                    ? 'border-petrol-800 bg-petrol-50/70 font-semibold text-petrol-950'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span className="font-semibold">Población en situación de pobreza (total)</span>
                <span className="font-mono tabular-nums text-right">
                  <strong>{fmtPct(totalPob.pct)}</strong>{' '}
                  <span className="text-[10px] text-slate-500">({fmtPersons(totalPob.persons)})</span>
                </span>
              </button>
            );
          })()}

          {QUADRANT_META.map((q) => {
            const pair = activeProfileSource.getPair(q.code);
            const isSel = indicatorCode === q.code;
            return (
              <button
                key={q.code}
                type="button"
                onClick={() => selectModuleIndicator(q.code, 'pobreza_carencias')}
                className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] transition-colors cursor-pointer ${
                  isSel
                    ? 'bg-petrol-50 text-petrol-950 font-semibold ring-1 ring-petrol-800/40'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: q.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{q.label}</span>
                </span>
                <span className="font-mono tabular-nums shrink-0 text-right">
                  <span className="font-semibold">{fmtPct(pair.pct)}</span>{' '}
                  <span className="text-[10px] text-slate-500">({fmtPersons(pair.persons)})</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Perfil de las 6 carencias sociales + Líneas de pobreza por ingresos (LPI / LPEI) */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900">
            6 carencias sociales y líneas de pobreza por ingresos
          </h4>
          <span className="text-[10px] text-slate-500">Clic para mapear</span>
        </div>

        <div className="space-y-2">
          {CARENCIAS_META.map((item) => {
            const pair = activeProfileSource.getPair(item.code);
            const natPersons = nationalRecord?.values[item.code] ?? null;
            const natPop = nationalRecord?.values[POBREZA_DENOMINATOR_CODE] ?? null;
            const natPct =
              typeof natPersons === 'number' && typeof natPop === 'number' && natPop > 0
                ? (natPersons / natPop) * 100
                : null;
            const barWidth = pair.pct !== null ? Math.min(100, Math.max(0, pair.pct)) : 0;
            const natMarker = natPct !== null ? Math.min(100, Math.max(0, natPct)) : null;
            const isSel = indicatorCode === item.code;

            return (
              <button
                key={item.code}
                type="button"
                onClick={() => selectModuleIndicator(item.code, 'pobreza_carencias')}
                className={`block w-full rounded px-2 py-1.5 text-left transition-colors cursor-pointer ${
                  isSel
                    ? 'bg-petrol-50 ring-1 ring-petrol-800/40'
                    : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span
                    className={`truncate ${
                      isSel ? 'font-semibold text-petrol-950' : 'font-medium text-slate-800'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums shrink-0 text-[10.5px]">
                    <strong className="text-slate-900">
                      {isPercentage ? fmtPct(pair.pct) : `${fmtPersons(pair.persons)}`}
                    </strong>{' '}
                    <span className="text-slate-500">
                      ({isPercentage ? fmtPersons(pair.persons) : fmtPct(pair.pct)})
                    </span>
                  </span>
                </div>
                <div className="relative mt-1 h-2 w-full rounded-xs bg-slate-100 overflow-visible">
                  <div
                    className="h-full rounded-xs transition-all"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: item.group === 'ingreso' ? '#0e4d64' : '#c2410c',
                    }}
                  />
                  {natMarker !== null && (
                    <div
                      title={`Referencia nacional (${activePobrezaYear}): ${fmtPct(natPct)}`}
                      style={{ left: `${natMarker}%` }}
                      className="absolute -top-0.5 h-3 w-0.5 bg-slate-900"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[9.5px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#c2410c]" /> Carencias sociales
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#0e4d64]" /> Ingresos (LPI/LPEI)
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-0.5 bg-slate-900" /> Ref. nacional
          </span>
        </div>
      </section>

      {/* 3. Histograma de frecuencias y Diagrama de caja (Boxplot SVG) */}
      {histogramData && statistics && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Distribución territorial: Histograma y diagrama de caja
            </h4>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              n = {histogramData.totalValid.toLocaleString('es-MX')}
            </span>
          </div>

          {/* Histograma SVG */}
          <div>
            <div className="text-[10px] font-medium text-slate-600 mb-1">
              Histograma · {activeIndicator.shortLabel} ({isPercentage ? '%' : 'personas'})
            </div>
            <svg
              viewBox="0 0 320 112"
              className="w-full h-28 overflow-visible"
              role="img"
              aria-label={`Histograma de ${activeIndicator.shortLabel}`}
            >
              {histogramData.bins.map((bin, idx) => {
                const slotW = 304 / histogramData.bins.length;
                const barW = Math.max(4, slotW - 3);
                const x = 8 + idx * slotW + 1.5;
                const barH = Math.max(2, (bin.count / histogramData.maxCount) * 78);
                const y = 88 - barH;
                return (
                  <g key={bin.index}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={1.5}
                      fill="#0e4d64"
                      opacity={0.88}
                    >
                      <title>{`${formatIndicatorValue(bin.from, effectiveFormat)} – ${formatIndicatorValue(bin.to, effectiveFormat)}: ${bin.count} unidades`}</title>
                    </rect>
                    {bin.count > 0 && (
                      <text
                        x={x + barW / 2}
                        y={y - 2}
                        textAnchor="middle"
                        fontSize="7.5"
                        fill="#475569"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {bin.count}
                      </text>
                    )}
                  </g>
                );
              })}
              <line x1={8} y1={88} x2={312} y2={88} stroke="#cbd5e1" strokeWidth={1} />
              <text x={8} y={102} fontSize="8" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                {formatIndicatorValue(histogramData.min, effectiveFormat)}
              </text>
              <text
                x={160}
                y={102}
                textAnchor="middle"
                fontSize="8"
                fill="#0e4d64"
                fontFamily="IBM Plex Mono, monospace"
              >
                Mediana: {formatIndicatorValue(statistics.median, effectiveFormat)}
              </text>
              <text
                x={312}
                y={102}
                textAnchor="end"
                fontSize="8"
                fill="#64748b"
                fontFamily="IBM Plex Mono, monospace"
              >
                {formatIndicatorValue(histogramData.max, effectiveFormat)}
              </text>
            </svg>
          </div>

          {/* Diagrama de caja (Boxplot SVG) */}
          {statistics.min !== null &&
            statistics.max !== null &&
            statistics.p25 !== null &&
            statistics.median !== null &&
            statistics.p75 !== null &&
            statistics.max > statistics.min && (
              <div className="border-t border-slate-100 pt-2">
                <div className="flex items-center justify-between text-[10px] text-slate-600 mb-1">
                  <span className="font-medium">Diagrama de caja (Mín · P25 · P50 · P75 · Máx)</span>
                  {scopeWeightedMetric !== null && isPercentage && (
                    <span className="font-mono text-petrol-800">
                      Agregado pond.: {scopeWeightedMetric.toFixed(2)}%
                    </span>
                  )}
                </div>
                {(() => {
                  const span = statistics.max - statistics.min;
                  const scaleX = (v: number) => 12 + ((v - statistics.min!) / span) * 296;
                  const xMin = scaleX(statistics.min);
                  const xP25 = scaleX(statistics.p25);
                  const xMed = scaleX(statistics.median);
                  const xP75 = scaleX(statistics.p75);
                  const xMax = scaleX(statistics.max);
                  const xWeighted =
                    scopeWeightedMetric !== null && isPercentage
                      ? Math.min(308, Math.max(12, scaleX(scopeWeightedMetric)))
                      : null;

                  return (
                    <svg
                      viewBox="0 0 320 48"
                      className="w-full h-12"
                      role="img"
                      aria-label={`Diagrama de caja de ${activeIndicator.shortLabel}`}
                    >
                      <line x1={xMin} y1={20} x2={xMax} y2={20} stroke="#64748b" strokeWidth={1.5} />
                      <line x1={xMin} y1={13} x2={xMin} y2={27} stroke="#475569" strokeWidth={1.5} />
                      <line x1={xMax} y1={13} x2={xMax} y2={27} stroke="#475569" strokeWidth={1.5} />
                      <rect
                        x={xP25}
                        y={11}
                        width={Math.max(3, xP75 - xP25)}
                        height={18}
                        rx={2}
                        fill="#0e4d64"
                        fillOpacity={0.22}
                        stroke="#0e4d64"
                        strokeWidth={1.5}
                      />
                      <line x1={xMed} y1={10} x2={xMed} y2={30} stroke="#0e4d64" strokeWidth={2.5} />
                      {xWeighted !== null && (
                        <circle cx={xWeighted} cy={20} r={3.5} fill="#c2410c" stroke="#fff" strokeWidth={1}>
                          <title>{`Porcentaje regional ponderado (Σ num / Σ den): ${scopeWeightedMetric?.toFixed(2)}%`}</title>
                        </circle>
                      )}
                      <text x={xP25} y={42} textAnchor="middle" fontSize="7.5" fill="#475569" fontFamily="IBM Plex Mono, monospace">
                        P25: {formatIndicatorValue(statistics.p25, effectiveFormat)}
                      </text>
                      <text x={xP75} y={42} textAnchor="middle" fontSize="7.5" fill="#475569" fontFamily="IBM Plex Mono, monospace">
                        P75: {formatIndicatorValue(statistics.p75, effectiveFormat)}
                      </text>
                    </svg>
                  );
                })()}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-slate-500">
                  <span>Media simple: {formatIndicatorValue(statistics.mean, effectiveFormat)}</span>
                  <span>RIC: {formatIndicatorValue(statistics.iqr, effectiveFormat)}</span>
                  {isPercentage && (
                    <span className="text-[#c2410c] font-medium">● Punto: % regional ponderado</span>
                  )}
                </div>
              </div>
            )}
        </section>
      )}

      {/* 4. Comparación territorial (Gráfico de barras Top / Bottom) */}
      {topAndBottom.top.length > 0 && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Comparación territorial · Mayor y menor incidencia
            </h4>
            <span className="font-mono text-[10px] text-slate-500">
              {isPercentage ? '%' : 'personas'}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-800">
              Valores más altos ({activeIndicator.shortLabel})
            </div>
            {topAndBottom.top.map((entry) => {
              const pctW = Math.max(2, (entry.value / topAndBottom.maxVal) * 100);
              return (
                <div key={entry.cvegeo} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-[10.5px]">
                    <span className="truncate text-slate-800">
                      <span className="font-mono text-[9.5px] text-slate-400 mr-1">
                        {entry.cvegeo}
                      </span>
                      {entry.name}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatIndicatorValue(entry.value, effectiveFormat)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-xs bg-slate-100">
                    <div
                      className="h-full rounded-xs bg-rose-700"
                      style={{ width: `${Math.min(100, pctW)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {topAndBottom.bottom.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                Valores más bajos
              </div>
              {topAndBottom.bottom.map((entry) => {
                const pctW = Math.max(2, (entry.value / topAndBottom.maxVal) * 100);
                return (
                  <div key={entry.cvegeo} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2 text-[10.5px]">
                      <span className="truncate text-slate-800">
                        <span className="font-mono text-[9.5px] text-slate-400 mr-1">
                          {entry.cvegeo}
                        </span>
                        {entry.name}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatIndicatorValue(entry.value, effectiveFormat)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-xs bg-slate-100">
                      <div
                        className="h-full rounded-xs bg-emerald-700"
                        style={{ width: `${Math.min(100, pctW)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 5. Evolución temporal oficial (CONEVAL 2010–2020 · INEGI 2022–2024 solo nacional/estatal) */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-slate-900 truncate">
              Evolución temporal oficial · {temporalTarget.label}
            </h4>
            <p className="text-[10px] text-slate-500">
              {temporalTarget.level === 'municipio'
                ? `Serie municipal CONEVAL (${POBREZA_CONEVAL_YEARS.join(', ')}) · sin medición municipal oficial post-2020`
                : `CONEVAL (2010–2020) e INEGI ENIGH (2022–2024) · ${activeIndicator.shortLabel}`}
            </p>
          </div>
          {temporalLoading && (
            <span className="text-[10px] font-mono text-petrol-800 shrink-0">Cargando...</span>
          )}
        </div>

        {temporalSeries.length > 0 && (
          <div className="space-y-1.5">
            {temporalSeries.map((pt) => {
              const displayVal = isPercentage ? pt.percentage : pt.persons;
              const maxSeriesVal = Math.max(
                1e-6,
                ...temporalSeries.map((x) =>
                  isPercentage ? (x.percentage ?? 0) : (x.persons ?? 0),
                ),
              );
              const barPct =
                displayVal !== null ? Math.max(2, (displayVal / maxSeriesVal) * 100) : 0;
              const isCurrent = pt.year === activePobrezaYear;

              return (
                <button
                  key={pt.year}
                  type="button"
                  onClick={() => {
                    if (
                      temporalTarget.level !== 'municipio' ||
                      POBREZA_CONEVAL_YEARS.includes(pt.year as 2010 | 2015 | 2020)
                    ) {
                      setPobrezaYear(pt.year);
                    }
                  }}
                  className={`block w-full rounded px-2 py-1 text-left transition-colors cursor-pointer ${
                    isCurrent ? 'bg-petrol-50 ring-1 ring-petrol-800/35' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className="font-mono font-semibold text-slate-800">
                      {pt.year}{' '}
                      <span
                        className={`text-[9.5px] font-sans font-medium ${
                          pt.institution === 'INEGI' ? 'text-teal-800' : 'text-slate-500'
                        }`}
                      >
                        ({pt.institution})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[10.5px]">
                      <strong className="text-slate-900">{fmtPct(pt.percentage)}</strong>{' '}
                      <span className="text-slate-500">({fmtPersons(pt.persons)} pers.)</span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded-xs bg-slate-100">
                    <div
                      className="h-full rounded-xs"
                      style={{
                        width: `${Math.min(100, barPct)}%`,
                        backgroundColor: pt.institution === 'INEGI' ? '#0f766e' : '#0e4d64',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {temporalTarget.level !== 'municipio' && (
          <p className="text-[9.5px] leading-snug text-slate-500 border-t border-slate-100 pt-1.5">
            Nota metodológica: las series 2010–2020 corresponden al concentrado estatal CONEVAL
            (MCS-ENIGH/MEC) y las ediciones 2022 y 2024 a la Medición de Pobreza Multidimensional del
            INEGI (ENIGH). En {POBREZA_AVAILABLE_YEARS.join('–')}, cada porcentaje utiliza su
            denominador poblacional oficial compatible.
          </p>
        )}
      </section>
    </div>
  );
}
