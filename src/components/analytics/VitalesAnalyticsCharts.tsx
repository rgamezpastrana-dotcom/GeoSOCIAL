import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Calendar,
  HeartPulse,
  Info,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import {
  VITALES_AGE_LABELS,
  VITALES_CAUSE_CODES,
  VITALES_GEO_BASIS_LABELS,
  VITALES_SEX_LABELS,
  VITALES_TIME_BASIS_LABELS,
  VITALES_YEARS,
  evaluateVitalRateStability,
  type VitalesAgeFilter,
  type VitalesGeoBasis,
  type VitalesSexFilter,
  type VitalesTimeBasis,
  type VitalesYear,
} from '../../services/data';

interface Props {
  state: GeoSocialState;
}

type SeriesChartMode = 'tasas' | 'volumenes' | 'nupcialidad';

const AGE_BAND_LABELS = [
  '<1 año',
  '1–4',
  '5–14',
  '15–24',
  '25–34',
  '35–44',
  '45–54',
  '55–64',
  '65–74',
  '75+ años',
];

function fmtInt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return Math.round(v).toLocaleString('es-MX');
}

function fmtDec(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return v.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtSigned(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function safeRate(num: number, den: number | null, mult: number): number | null {
  if (den === null || den <= 0) return null;
  return Number(((num / den) * mult).toFixed(2));
}

export const VitalesAnalyticsCharts: React.FC<Props> = ({ state }) => {
  const {
    activeVitalesUnit,
    activeVitalesStability,
    vitalesYear,
    setVitalesYear,
    vitalesGeoBasis,
    setVitalesGeoBasis,
    vitalesTimeBasis,
    setVitalesTimeBasis,
    vitalesSex,
    setVitalesSex,
    vitalesAgeGroup,
    setVitalesAgeGroup,
    vitalesManifest,
    vitalesNacEnt,
    vitalesMunSeries,
    activeIndicator,
    setIndicatorCode,
    setActiveModal,
  } = state;

  const [seriesMode, setSeriesMode] = useState<SeriesChartMode>('tasas');

  // Build 2019–2025 time series for active unit (National, State, OR any of the 2,475 Municipalities)
  const timeSeriesRows = useMemo(() => {
    if (!activeVitalesUnit) return [];
    if (activeVitalesUnit.level === 'nacional' || activeVitalesUnit.level === 'entidad') {
      const entUnit = vitalesNacEnt?.units[activeVitalesUnit.cvegeo];
      if (!entUnit) return [];
      return VITALES_YEARS.map((yr) => {
        const yData = entUnit.years[String(yr)];
        if (!yData) {
          return {
            year: String(yr),
            pob: null,
            nacRes: null,
            defRes: null,
            nacOcurYr: null,
            defOcurYr: null,
            matRes: null,
            divRes: null,
            tbn: null,
            tbm: null,
            tcn: null,
          };
        }
        const nacForRate = vitalesTimeBasis === 'ocurrencia' ? yData.nacOcurYrRes : yData.nacRes;
        const defForRate = vitalesTimeBasis === 'ocurrencia' ? yData.defOcurYrRes : yData.defRes;
        const tbn = safeRate(nacForRate, yData.pob, 1000);
        const tbm = safeRate(defForRate, yData.pob, 1000);
        const tcn =
          tbn !== null && tbm !== null ? Number((tbn - tbm).toFixed(2)) : null;
        return {
          year: String(yr),
          pob: yData.pob,
          nacRes: yData.nacRes,
          defRes: yData.defRes,
          nacOcurYr: yData.nacOcurYrRes,
          defOcurYr: yData.defOcurYrRes,
          matRes: yData.matRes,
          divRes: yData.divRes,
          tbn,
          tbm,
          tcn,
        };
      });
    }

    // Municipality series from vitalesMunSeries:
    // series[cvegeo][yearIdx] = [nacRes, defRes, matRes, divRes, pob, nacOcurYrRes, defOcurYrRes]
    const munByYear = vitalesMunSeries?.series[activeVitalesUnit.cvegeo];
    if (!munByYear) return [];
    return VITALES_YEARS.map((yr, idx) => {
      const yrRow = munByYear[idx];
      const nacRes = yrRow?.[0] ?? null;
      const defRes = yrRow?.[1] ?? null;
      const matRes = yrRow?.[2] ?? null;
      const divRes = yrRow?.[3] ?? null;
      const pob = yrRow?.[4] ?? null;
      const nacOcurYr = yrRow?.[5] ?? null;
      const defOcurYr = yrRow?.[6] ?? null;
      const nacForRate = vitalesTimeBasis === 'ocurrencia' ? nacOcurYr : nacRes;
      const defForRate = vitalesTimeBasis === 'ocurrencia' ? defOcurYr : defRes;
      const tbn = nacForRate !== null ? safeRate(nacForRate, pob, 1000) : null;
      const tbm = defForRate !== null ? safeRate(defForRate, pob, 1000) : null;
      const tcn = tbn !== null && tbm !== null ? Number((tbn - tbm).toFixed(2)) : null;
      return {
        year: String(yr),
        pob,
        nacRes,
        defRes,
        nacOcurYr,
        defOcurYr,
        matRes,
        divRes,
        tbn,
        tbm,
        tcn,
      };
    });
  }, [activeVitalesUnit, vitalesNacEnt, vitalesMunSeries, vitalesTimeBasis]);

  // Age x Sex mortality distribution (10 official bands)
  const ageSexData = useMemo(() => {
    if (!activeVitalesUnit) return [];
    return AGE_BAND_LABELS.map((band, idx) => ({
      band,
      hombres: activeVitalesUnit.defAgeH[idx] ?? 0,
      mujeres: activeVitalesUnit.defAgeM[idx] ?? 0,
      total: activeVitalesUnit.defAgeT[idx] ?? 0,
    }));
  }, [activeVitalesUnit]);

  // Leading causes of mortality (rates per 100,000 inhabitants + Poisson stability per cause)
  const causesData = useMemo(() => {
    if (!activeVitalesUnit) return [];
    const hasSexCauses = Boolean(activeVitalesUnit.causesH && activeVitalesUnit.causesM);
    const causeArr =
      vitalesSex === 'hombres' && activeVitalesUnit.causesH
        ? activeVitalesUnit.causesH
        : vitalesSex === 'mujeres' && activeVitalesUnit.causesM
          ? activeVitalesUnit.causesM
          : activeVitalesUnit.causesT;
    const denom =
      vitalesSex === 'hombres' && hasSexCauses
        ? activeVitalesUnit.hom
        : vitalesSex === 'mujeres' && hasSexCauses
          ? activeVitalesUnit.muj
          : activeVitalesUnit.pob;
    const totalDeathsForShare =
      vitalesSex === 'hombres' && hasSexCauses
        ? activeVitalesUnit.defResH
        : vitalesSex === 'mujeres' && hasSexCauses
          ? activeVitalesUnit.defResM
          : activeVitalesUnit.defRes;

    const catalogByIdx = new Map(
      (vitalesManifest?.causeCatalog ?? []).map((entry, idx) => [idx, entry]),
    );

    return VITALES_CAUSE_CODES.map((c) => {
      const count = causeArr[c.causeIdx] ?? 0;
      const rate100k = safeRate(count, denom, 100000);
      const pctOfDeaths =
        totalDeathsForShare > 0 ? Number(((count / totalDeathsForShare) * 100).toFixed(1)) : 0;
      const stability = evaluateVitalRateStability(count, denom);
      const meta = catalogByIdx.get(c.causeIdx);
      return {
        code: c.indicatorCode,
        shortLabel: meta?.shortLabel ?? c.shortLabel,
        label: meta?.label ?? c.label,
        icd10: meta?.icd10 ?? c.icd10,
        count,
        rate100k,
        pctOfDeaths,
        stability,
      };
    }).sort((a, b) => (b.rate100k ?? -1) - (a.rate100k ?? -1));
  }, [activeVitalesUnit, vitalesSex, vitalesManifest]);

  // Core derived metrics for active unit
  const coreMetrics = useMemo(() => {
    if (!activeVitalesUnit) return null;
    const u = activeVitalesUnit;
    const nacBase = vitalesTimeBasis === 'ocurrencia' ? u.nacOcurYrRes : u.nacRes;
    const defBase = vitalesTimeBasis === 'ocurrencia' ? u.defOcurYrRes : u.defRes;
    const crecNat = nacBase - defBase;
    const tbn = safeRate(nacBase, u.pob, 1000);
    const tbm = safeRate(defBase, u.pob, 1000);
    const tbmH = safeRate(
      vitalesTimeBasis === 'ocurrencia' ? u.defOcurYrResH : u.defResH,
      u.hom,
      1000,
    );
    const tbmM = safeRate(
      vitalesTimeBasis === 'ocurrencia' ? u.defOcurYrResM : u.defResM,
      u.muj,
      1000,
    );
    const tcn = safeRate(crecNat, u.pob, 1000);
    const infDeaths = u.defAgeT[0] ?? 0;
    const tmi = nacBase > 0 ? safeRate(infDeaths, nacBase, 1000) : null;
    const tMat = safeRate(u.matRes, u.pob, 1000);
    const tDiv = safeRate(u.divRes, u.pob, 1000);
    const divPor100Mat = u.matRes > 0 ? Number(((u.divRes / u.matRes) * 100).toFixed(1)) : null;
    const pctExtempNac = u.nacRes > 0 ? Number(((u.nacExtemp / u.nacRes) * 100).toFixed(1)) : null;
    const pctMadreU20 = u.nacRes > 0 ? Number(((u.nacMadreU20 / u.nacRes) * 100).toFixed(1)) : null;
    const ratioOcurResNac = u.nacRes > 0 ? Number((u.nacOcur / u.nacRes).toFixed(2)) : null;
    const ratioOcurResDef = u.defRes > 0 ? Number((u.defOcur / u.defRes).toFixed(2)) : null;

    const def0_14 = (u.defAgeT[0] ?? 0) + (u.defAgeT[1] ?? 0) + (u.defAgeT[2] ?? 0);
    const def15_64 =
      (u.defAgeT[3] ?? 0) +
      (u.defAgeT[4] ?? 0) +
      (u.defAgeT[5] ?? 0) +
      (u.defAgeT[6] ?? 0) +
      (u.defAgeT[7] ?? 0);
    const def65p = (u.defAgeT[8] ?? 0) + (u.defAgeT[9] ?? 0);

    return {
      nacBase,
      defBase,
      crecNat,
      tbn,
      tbm,
      tbmH,
      tbmM,
      tcn,
      infDeaths,
      tmi,
      tMat,
      tDiv,
      divPor100Mat,
      pctExtempNac,
      pctMadreU20,
      ratioOcurResNac,
      ratioOcurResDef,
      def0_14,
      def15_64,
      def65p,
      tasa0_14: safeRate(def0_14, u.p0_14, 1000),
      tasa15_64: safeRate(def15_64, u.p15_64, 1000),
      tasa65p: safeRate(def65p, u.p65p, 1000),
    };
  }, [activeVitalesUnit, vitalesTimeBasis]);

  if (!activeVitalesUnit || !coreMetrics) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-600">
        Cargando registros oficiales de estadísticas vitales INEGI (ENR, EDR, EMAT y ED 2019–2025) y
        denominadores poblacionales CONAPO...
      </div>
    );
  }

  const isMunicipality = activeVitalesUnit.level === 'municipio';
  const showSexCauseFallbackNote = isMunicipality && vitalesSex !== 'total';

  return (
    <div className="space-y-3">
      {/* Territorial Header & Module Controls */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-petrol-800">
              Estadísticas vitales y dinámica poblacional · INEGI + CONAPO
            </div>
            <h3 className="mt-0.5 text-sm font-bold text-slate-900">
              {activeVitalesUnit.name}
              {activeVitalesUnit.level === 'municipio' && (
                <span className="ml-1.5 font-normal text-slate-500">
                  ({activeVitalesUnit.entityName})
                </span>
              )}
            </h3>
            <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              CVEGEO <span className="font-mono font-semibold text-slate-800">{activeVitalesUnit.cvegeo}</span>
              {' · '}
              Pob. media {vitalesYear} (CONAPO):{' '}
              <span className="font-mono font-semibold text-slate-900">
                {fmtInt(activeVitalesUnit.pob)}
              </span>{' '}
              hab.
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveModal('comparador-vitales')}
            className="inline-flex items-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Comparar y tabla
          </button>
        </div>

        {/* Year Switcher (2019–2025) */}
        <div className="mt-2.5 border-t border-slate-100 pt-2.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" /> Año estadístico
            </span>
            {vitalesYear === 2025 && (
              <span className="text-amber-700 font-medium normal-case">
                2025: definitivo en registro · preliminar por ocurrencia
              </span>
            )}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-1">
            {VITALES_YEARS.map((yr: VitalesYear) => (
              <button
                key={yr}
                type="button"
                onClick={() => setVitalesYear(yr)}
                className={`rounded border py-1 text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  vitalesYear === yr
                    ? 'border-petrol-800 bg-petrol-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-petrol-800/50 hover:bg-white'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>

        {/* Analytical Dimension Selectors (Geo basis, Time basis, Sex, Age) */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Criterio territorial
            </label>
            <select
              value={vitalesGeoBasis}
              onChange={(e) => setVitalesGeoBasis(e.target.value as VitalesGeoBasis)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              {(Object.keys(VITALES_GEO_BASIS_LABELS) as VitalesGeoBasis[]).map((k) => (
                <option key={k} value={k}>
                  {VITALES_GEO_BASIS_LABELS[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Criterio temporal
            </label>
            <select
              value={vitalesTimeBasis}
              onChange={(e) => setVitalesTimeBasis(e.target.value as VitalesTimeBasis)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              {(Object.keys(VITALES_TIME_BASIS_LABELS) as VitalesTimeBasis[]).map((k) => (
                <option key={k} value={k}>
                  {VITALES_TIME_BASIS_LABELS[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Sexo
            </label>
            <select
              value={vitalesSex}
              onChange={(e) => setVitalesSex(e.target.value as VitalesSexFilter)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              {(Object.keys(VITALES_SEX_LABELS) as VitalesSexFilter[]).map((k) => (
                <option key={k} value={k}>
                  {VITALES_SEX_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Grupo de edad (mortalidad)
            </label>
            <select
              value={vitalesAgeGroup}
              onChange={(e) => setVitalesAgeGroup(e.target.value as VitalesAgeFilter)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              {(Object.keys(VITALES_AGE_LABELS) as VitalesAgeFilter[]).map((k) => (
                <option key={k} value={k}>
                  {VITALES_AGE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Statistical Stability Evaluation Banner (Small-Population Variance Warning) */}
      {activeVitalesStability && (
        <div
          className={`rounded border p-2.5 text-[11px] ${activeVitalesStability.bgClass} ${activeVitalesStability.borderClass}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold">
              {activeVitalesStability.tier === 'stable' ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    activeVitalesStability.tier === 'unstable'
                      ? 'text-red-700'
                      : 'text-amber-700'
                  }`}
                />
              )}
              <span className={activeVitalesStability.textClass}>
                Control de estabilidad estadística: {activeVitalesStability.label}
              </span>
            </div>
            <span
              className={`font-mono text-[10px] font-semibold tabular-nums shrink-0 ${activeVitalesStability.textClass}`}
            >
              {activeVitalesStability.rsePercent !== null
                ? `RSE ${activeVitalesStability.rsePercent.toFixed(1)}%`
                : 'RSE N/D'}
            </span>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-slate-700">
            Indicador activo (<span className="font-mono font-semibold">{activeIndicator.code}</span>):{' '}
            <span className="font-mono font-semibold tabular-nums">
              {fmtInt(activeVitalesStability.events)}
            </span>{' '}
            eventos sobre población media de{' '}
            <span className="font-mono font-semibold tabular-nums">
              {fmtInt(activeVitalesStability.population)}
            </span>{' '}
            hab. {activeVitalesStability.recommendation}
          </p>
        </div>
      )}

      {/* Geo-basis methodological alert when not on residence habitual */}
      {vitalesGeoBasis !== 'residencia' && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
          <div className="flex items-start gap-1.5">
            <Building2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-700" />
            <div>
              <span className="font-semibold">
                Criterio activo: {VITALES_GEO_BASIS_LABELS[vitalesGeoBasis].shortLabel}.
              </span>{' '}
              Los conteos absolutos reflejan el municipio de{' '}
              {vitalesGeoBasis === 'ocurrencia' ? 'ocurrencia del hecho' : 'registro civil'}, donde
              se concentran hospitales y oficialías regionales. Para evitar sesgos numerador/denominador,
              todas las tasas (‰ y por 100 mil hab.) se mantienen estrictamente por{' '}
              <strong>residencia habitual</strong>.
            </div>
          </div>
        </div>
      )}

      {/* Core Vital Rates & Volumes KPI Grid (click any card to map it) */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
            Dinámica vital ({vitalesYear} · {vitalesTimeBasis === 'ocurrencia' ? 'Año de ocurrencia' : 'Año de registro'})
          </h4>
          <span className="text-[10px] text-slate-500">Clic para mapear</span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          {/* TCN */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_TCN')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_TCN'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Crecimiento natural (TCN)</div>
            <div
              className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                coreMetrics.tcn !== null && coreMetrics.tcn < 0
                  ? 'text-red-700'
                  : 'text-emerald-800'
              }`}
            >
              {fmtSigned(coreMetrics.tcn)} <span className="text-[10px] font-normal">‰</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              Saldo: <span className="font-mono font-semibold">{fmtSigned(coreMetrics.crecNat, 0)}</span> hab.
            </div>
          </button>

          {/* TBN */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_TBN')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_TBN'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Natalidad (TBN)</div>
            <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
              {fmtDec(coreMetrics.tbn)} <span className="text-[10px] font-normal text-slate-500">‰</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              Nacimientos: <span className="font-mono font-semibold">{fmtInt(coreMetrics.nacBase)}</span>
            </div>
          </button>

          {/* TBM */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_TBM')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_TBM'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Mortalidad general (TBM)</div>
            <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
              {fmtDec(coreMetrics.tbm)} <span className="text-[10px] font-normal text-slate-500">‰</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              Defunciones: <span className="font-mono font-semibold">{fmtInt(coreMetrics.defBase)}</span>
            </div>
          </button>

          {/* TMI */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_TMI')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_TMI'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Mortalidad infantil (TMI)</div>
            <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
              {fmtDec(coreMetrics.tmi)}{' '}
              <span className="text-[10px] font-normal text-slate-500">‰ NV</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              &lt;1 año: <span className="font-mono font-semibold">{fmtInt(coreMetrics.infDeaths)}</span> def.
            </div>
          </button>

          {/* Matrimonios */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_TASA_MAT')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_TASA_MAT' || activeIndicator.code === 'VIT_MAT'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Nupcialidad (Matrimonios)</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {fmtDec(coreMetrics.tMat)} <span className="text-[10px] font-normal text-slate-500">‰</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              Total: <span className="font-mono font-semibold">{fmtInt(activeVitalesUnit.matRes)}</span>
            </div>
          </button>

          {/* Divorcios */}
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_DIV_X100_MAT')}
            className={`rounded border p-2 text-left transition-colors cursor-pointer ${
              activeIndicator.code === 'VIT_DIV_X100_MAT' || activeIndicator.code === 'VIT_TASA_DIV'
                ? 'border-petrol-800 bg-petrol-50/60'
                : 'border-slate-200 hover:border-petrol-800/40'
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500">Divorcios / 100 mat.</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {fmtDec(coreMetrics.divPor100Mat, 1)}{' '}
              <span className="text-[10px] font-normal text-slate-500">c/100</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
              Divorcios: <span className="font-mono font-semibold">{fmtInt(activeVitalesUnit.divRes)}</span> ({fmtDec(coreMetrics.tDiv)}‰)
            </div>
          </button>
        </div>

        {/* Sex mortality differential & birth timeliness micro-strip */}
        <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 text-[10px] tabular-nums">
          <div className="rounded bg-slate-50 px-2 py-1">
            <div className="text-slate-500">TBM H / M (‰)</div>
            <div className="font-mono font-semibold text-slate-800">
              {fmtDec(coreMetrics.tbmH)} / {fmtDec(coreMetrics.tbmM)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_PCT_EXTEMP_NAC')}
            className="rounded bg-slate-50 px-2 py-1 text-left hover:bg-petrol-50/50 cursor-pointer"
          >
            <div className="text-slate-500">Nac. extemp.</div>
            <div className="font-mono font-semibold text-slate-800">
              {coreMetrics.pctExtempNac !== null ? `${coreMetrics.pctExtempNac.toFixed(1)}%` : 'N/D'}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setIndicatorCode('VIT_PCT_MADRE_U20')}
            className="rounded bg-slate-50 px-2 py-1 text-left hover:bg-petrol-50/50 cursor-pointer"
          >
            <div className="text-slate-500">Madre &lt;20 años</div>
            <div className="font-mono font-semibold text-slate-800">
              {coreMetrics.pctMadreU20 !== null ? `${coreMetrics.pctMadreU20.toFixed(1)}%` : 'N/D'}
            </div>
          </button>
        </div>
      </div>

      {/* 2019–2025 Time Series Chart */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-800">
            <Activity className="h-3.5 w-3.5 text-petrol-800" />
            Serie temporal oficial 2019–2025
          </h4>
          <div className="flex rounded border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
            {(
              [
                ['tasas', 'Tasas (‰)'],
                ['volumenes', 'Reg. vs Ocur.'],
                ['nupcialidad', 'Mat./Div.'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSeriesMode(id)}
                className={`rounded-xs px-2 py-0.5 font-semibold cursor-pointer ${
                  seriesMode === id
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {seriesMode === 'tasas' ? (
              <LineChart data={timeSeriesRows} margin={{ top: 8, right: 8, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                <ReferenceLine y={0} stroke="#64748b" strokeDasharray="2 2" />
                <Tooltip
                  contentStyle={{
                    fontSize: '11px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value, name) => [
                    typeof value === 'number' ? `${value.toFixed(2)} ‰` : String(value ?? 'N/D'),
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Line
                  type="monotone"
                  dataKey="tbn"
                  name="Natalidad (TBN)"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="tbm"
                  name="Mortalidad (TBM)"
                  stroke="#b91c1c"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="tcn"
                  name="Crec. natural (TCN)"
                  stroke="#0e4d64"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            ) : seriesMode === 'volumenes' ? (
              <LineChart data={timeSeriesRows} margin={{ top: 8, right: 8, left: -4, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#475569' }}
                  tickFormatter={(v: number) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1000
                        ? `${Math.round(v / 1000)}k`
                        : String(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '11px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value, name) => [
                    typeof value === 'number' ? fmtInt(value) : String(value ?? 'N/D'),
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Line
                  type="monotone"
                  dataKey="nacRes"
                  name="Nac. (año reg.)"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="nacOcurYr"
                  name="Nac. (año ocur.)"
                  stroke="#14b8a6"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="defRes"
                  name="Def. (año reg.)"
                  stroke="#b91c1c"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="defOcurYr"
                  name="Def. (año ocur.)"
                  stroke="#f97316"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={{ r: 2 }}
                />
              </LineChart>
            ) : (
              <BarChart data={timeSeriesRows} margin={{ top: 8, right: 8, left: -4, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#475569' }}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '11px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value, name) => [
                    typeof value === 'number' ? fmtInt(value) : String(value ?? 'N/D'),
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Bar dataKey="matRes" name="Matrimonios" fill="#0e4d64" radius={[2, 2, 0, 0]} />
                <Bar dataKey="divRes" name="Divorcios" fill="#d97706" radius={[2, 2, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          {seriesMode === 'volumenes'
            ? 'La brecha entre año de registro y año de ocurrencia refleja registros extemporáneos (notable en nacimientos 2020 por cierres de pandemia y en 2025 aún en consolidación de ocurrencia).'
            : seriesMode === 'tasas'
              ? 'Tasas anuales por 1,000 habitantes (residencia habitual / población media CONAPO). El repunte de mortalidad 2020–2021 corresponde al impacto de COVID-19.'
              : 'Matrimonios (EMAT) y divorcios (ED) oficiales del INEGI según entidad/municipio de residencia habitual.'}
        </p>
      </div>

      {/* Territorial & Temporal Basis Reconciliation Table */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <h4 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-800">
          <Scale className="h-3.5 w-3.5 text-petrol-800" />
          Residencia habitual vs. Ocurrencia vs. Registro ({vitalesYear})
        </h4>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-[10.5px] tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[10px] text-slate-500">
                <th className="py-1 pr-2 font-semibold">Hecho vital</th>
                <th className="py-1 px-1.5 text-right font-semibold text-petrol-900">Residencia</th>
                <th className="py-1 px-1.5 text-right font-semibold">Ocurrencia</th>
                <th className="py-1 px-1.5 text-right font-semibold">Registro</th>
                <th className="py-1 pl-1.5 text-right font-semibold">Año ocur.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-1.5 pr-2 font-medium text-slate-800">Nacimientos</td>
                <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-petrol-900">
                  {fmtInt(activeVitalesUnit.nacRes)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.nacOcur)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.nacReg)}
                </td>
                <td className="py-1.5 pl-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.nacOcurYrRes)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-2 font-medium text-slate-800">Defunciones</td>
                <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-petrol-900">
                  {fmtInt(activeVitalesUnit.defRes)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.defOcur)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.defReg)}
                </td>
                <td className="py-1.5 pl-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.defOcurYrRes)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-2 font-medium text-slate-800">Matrimonios</td>
                <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-petrol-900">
                  {fmtInt(activeVitalesUnit.matRes)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-400">—</td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.matReg)}
                </td>
                <td className="py-1.5 pl-1.5 text-right font-mono text-slate-400">—</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-2 font-medium text-slate-800">Divorcios</td>
                <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-petrol-900">
                  {fmtInt(activeVitalesUnit.divRes)}
                </td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-400">—</td>
                <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                  {fmtInt(activeVitalesUnit.divReg)}
                </td>
                <td className="py-1.5 pl-1.5 text-right font-mono text-slate-400">—</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-slate-600 tabular-nums">
          <span>
            Razón Ocurrencia/Residencia (Def.):{' '}
            <button
              type="button"
              onClick={() => setIndicatorCode('VIT_RAZON_OCUR_RES_DEF')}
              className="font-mono font-semibold text-petrol-800 underline decoration-dotted cursor-pointer"
            >
              {coreMetrics.ratioOcurResDef !== null ? `${coreMetrics.ratioOcurResDef.toFixed(2)}×` : 'N/D'}
            </button>
          </span>
          <span>
            Nac. oportunos / extemp.:{' '}
            <span className="font-mono font-semibold text-slate-800">
              {fmtInt(activeVitalesUnit.nacSameYr)} / {fmtInt(activeVitalesUnit.nacExtemp)}
            </span>
          </span>
        </div>
      </div>

      {/* Defunciones por Grupo de Edad y Sexo */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-800">
            <Users className="h-3.5 w-3.5 text-petrol-800" />
            Defunciones por grupo de edad y sexo ({vitalesYear})
          </h4>
          <span className="font-mono text-[10px] text-slate-600 tabular-nums">
            H: {fmtInt(activeVitalesUnit.defResH)} · M: {fmtInt(activeVitalesUnit.defResM)}
          </span>
        </div>

        <div className="mt-2 h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={ageSexData}
              layout="vertical"
              margin={{ top: 4, right: 12, left: 6, bottom: 2 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 10, fill: '#475569' }}
                tickFormatter={(v: number) =>
                  v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                }
              />
              <YAxis
                type="category"
                dataKey="band"
                width={52}
                tick={{ fontSize: 10, fill: '#334155' }}
              />
              <Tooltip
                contentStyle={{
                  fontSize: '11px',
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                }}
                formatter={(value, name) => [
                  typeof value === 'number' ? fmtInt(value) : String(value ?? 'N/D'),
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '10px' }} />
              <Bar dataKey="hombres" name="Hombres" fill="#0e4d64" radius={[0, 2, 2, 0]} />
              <Bar dataKey="mujeres" name="Mujeres" fill="#c2410c" radius={[0, 2, 2, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Specific mortality rates by broad CONAPO-compatible age strata */}
        <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 text-[10px] tabular-nums">
          <button
            type="button"
            onClick={() => {
              setVitalesAgeGroup('00_14');
              setIndicatorCode('VIT_TBM');
            }}
            className="rounded border border-slate-200 bg-slate-50 p-1.5 text-left hover:border-petrol-800/50 cursor-pointer"
          >
            <div className="text-slate-500">0–14 años</div>
            <div className="font-mono font-bold text-slate-900">
              {fmtDec(coreMetrics.tasa0_14)} ‰
            </div>
            <div className="text-[9.5px] text-slate-500">{fmtInt(coreMetrics.def0_14)} def.</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setVitalesAgeGroup('15_64');
              setIndicatorCode('VIT_TBM');
            }}
            className="rounded border border-slate-200 bg-slate-50 p-1.5 text-left hover:border-petrol-800/50 cursor-pointer"
          >
            <div className="text-slate-500">15–64 años</div>
            <div className="font-mono font-bold text-slate-900">
              {fmtDec(coreMetrics.tasa15_64)} ‰
            </div>
            <div className="text-[9.5px] text-slate-500">{fmtInt(coreMetrics.def15_64)} def.</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setVitalesAgeGroup('65_mas');
              setIndicatorCode('VIT_TBM');
            }}
            className="rounded border border-slate-200 bg-slate-50 p-1.5 text-left hover:border-petrol-800/50 cursor-pointer"
          >
            <div className="text-slate-500">65+ años</div>
            <div className="font-mono font-bold text-slate-900">
              {fmtDec(coreMetrics.tasa65p)} ‰
            </div>
            <div className="text-[9.5px] text-slate-500">{fmtInt(coreMetrics.def65p)} def.</div>
          </button>
        </div>
      </div>

      {/* Principales Causas de Mortalidad (CIE-10 · tasas por 100,000 hab.) */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h4 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-800">
            <HeartPulse className="h-3.5 w-3.5 text-red-700" />
            Principales causas de mortalidad (por 100,000 hab.)
          </h4>
          <span className="text-[10px] text-slate-500">CIE-10 · Clic para mapear</span>
        </div>

        {showSexCauseFallbackNote && (
          <div className="mt-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-600">
            A escala municipal las tasas por causa se presentan para población total; el desglose
            por sexo en causas específicas está disponible a escala estatal y nacional.
          </div>
        )}

        <div className="mt-2 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={causesData.slice(0, 8)}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 4, bottom: 2 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: '#475569' }} />
              <YAxis
                type="category"
                dataKey="shortLabel"
                width={98}
                tick={{ fontSize: 9.5, fill: '#334155' }}
              />
              <Tooltip
                contentStyle={{
                  fontSize: '11px',
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                }}
                formatter={(value) => [
                  typeof value === 'number' ? `${value.toFixed(2)} por 100 mil hab.` : String(value ?? 'N/D'),
                  'Tasa específica',
                ]}
              />
              <Bar dataKey="rate100k" name="Tasa por 100 mil" radius={[0, 2, 2, 0]}>
                {causesData.slice(0, 8).map((row) => (
                  <Cell
                    key={row.code}
                    fill={activeIndicator.code === row.code ? '#991b1b' : '#0e4d64'}
                    className="cursor-pointer"
                    onClick={() => setIndicatorCode(row.code)}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Full 13-cause table with per-cause Poisson stability check */}
        <div className="mt-2 max-h-56 overflow-y-auto border-t border-slate-100 pt-1.5">
          <table className="w-full border-collapse text-[10.5px] tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[9.5px] text-slate-500">
                <th className="py-1 pr-1.5 font-semibold">Causa (CIE-10)</th>
                <th className="py-1 px-1 text-right font-semibold">Def.</th>
                <th className="py-1 px-1 text-right font-semibold">/100 mil</th>
                <th className="py-1 pl-1 text-right font-semibold">Estab.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {causesData.map((row) => {
                const selected = activeIndicator.code === row.code;
                return (
                  <tr
                    key={row.code}
                    onClick={() => setIndicatorCode(row.code)}
                    className={`cursor-pointer transition-colors ${
                      selected ? 'bg-petrol-50/70 font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-1 pr-1.5 text-slate-800">
                      <div>{row.shortLabel}</div>
                      <div className="font-mono text-[9px] text-slate-400">{row.icd10}</div>
                    </td>
                    <td className="py-1 px-1 text-right font-mono text-slate-700">
                      {fmtInt(row.count)}
                    </td>
                    <td className="py-1 px-1 text-right font-mono font-semibold text-slate-900">
                      {fmtDec(row.rate100k)}
                    </td>
                    <td className="py-1 pl-1 text-right">
                      <span
                        className={`inline-block rounded-xs px-1 py-0.5 font-mono text-[9px] font-semibold ${row.stability.bgClass} ${row.stability.textClass}`}
                        title={`RSE Poisson: ${row.stability.rsePercent !== null ? `${row.stability.rsePercent.toFixed(1)}%` : 'N/D'} — ${row.stability.recommendation}`}
                      >
                        {row.stability.shortLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Nupcialidad & Divorcialidad Breakdown */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
          Matrimonios (EMAT) y Divorcios (ED) · {vitalesYear}
        </h4>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
          <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
            <div className="text-[10px] font-semibold text-slate-500">Matrimonios registrados</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {fmtInt(activeVitalesUnit.matRes)}
            </div>
            <div className="mt-1 space-y-0.5 text-[10px] text-slate-600">
              <div>Por oficialía (reg.): {fmtInt(activeVitalesUnit.matReg)}</div>
              <div>Mismo sexo: {fmtInt(activeVitalesUnit.matMismoSexo)}</div>
              {activeVitalesUnit.matEdadProm !== null && (
                <div>Edad prom. contrayentes: {activeVitalesUnit.matEdadProm.toFixed(1)} años</div>
              )}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
            <div className="text-[10px] font-semibold text-slate-500">Divorcios registrados</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {fmtInt(activeVitalesUnit.divRes)}
            </div>
            <div className="mt-1 space-y-0.5 text-[10px] text-slate-600">
              <div>Judiciales: {fmtInt(activeVitalesUnit.divJud)}</div>
              <div>Administrativos: {fmtInt(activeVitalesUnit.divAdm)}</div>
              <div>
                Relación Div/Mat:{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {coreMetrics.divPor100Mat !== null ? `${coreMetrics.divPor100Mat.toFixed(1)}` : 'N/D'}
                </span>{' '}
                / 100
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Institutional Provenance & Methodological Note */}
      <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-[10px] leading-relaxed text-slate-600">
        <div className="flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-petrol-800" />
          <div>
            <strong className="text-slate-800">Fuentes oficiales:</strong> INEGI — Estadísticas de
            Nacimientos Registrados (ENR), Defunciones Registradas (EDR), Matrimonios (EMAT) y
            Divorcios (ED), 2019–2025. Denominadores poblacionales a mitad de año: CONAPO
            (Reconstrucción y Proyecciones Municipales 1990–2040). Tasas generales expresadas por
            1,000 hab. (TMI por 1,000 nacimientos vivos) y causas CIE-10 por 100,000 hab., siempre
            sobre municipio de residencia habitual.
          </div>
        </div>
      </div>
    </div>
  );
};
