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
  AlertTriangle,
  Download,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import {
  VITALES_CAUSE_CODES,
  VITALES_YEARS,
  evaluateVitalRateStability,
  normalizeEntityToActiveUnit,
  normalizeMunToActiveUnit,
  type RateStabilityTier,
  type VitalesActiveUnitView,
  type VitalesYear,
} from '../../services/data';
import { FEDERAL_ENTITIES_BY_CODE } from '../../config';

interface Props {
  state: GeoSocialState;
}

type ModalTab = 'comparador' | 'entidades' | 'municipios';
type CompareSeriesMetric = 'tcn' | 'tbn' | 'tbm';
type StateMetricKey =
  | 'tcn'
  | 'tbn'
  | 'tbm'
  | 'tmi'
  | 'divPor100Mat'
  | 'corazon100k'
  | 'diabetes100k'
  | 'homicidio100k'
  | 'covid100k';

type MunSortKey = 'pob' | 'nac' | 'def' | 'tbn' | 'tbm' | 'tcn' | 'tmi' | 'rse';

const COMPARE_COLORS = ['#0e4d64', '#b91c1c', '#0f766e', '#d97706'];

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

function computeUnitSummary(u: VitalesActiveUnitView, timeBasis: 'registro' | 'ocurrencia') {
  const nac = timeBasis === 'ocurrencia' ? u.nacOcurYrRes : u.nacRes;
  const def = timeBasis === 'ocurrencia' ? u.defOcurYrRes : u.defRes;
  const crecNat = nac - def;
  const tbn = safeRate(nac, u.pob, 1000);
  const tbm = safeRate(def, u.pob, 1000);
  const tcn = safeRate(crecNat, u.pob, 1000);
  const inf = u.defAgeT[0] ?? 0;
  const tmi = nac > 0 ? safeRate(inf, nac, 1000) : null;
  const divPor100Mat = u.matRes > 0 ? Number(((u.divRes / u.matRes) * 100).toFixed(1)) : null;
  const ratioOcurResDef = u.defRes > 0 ? Number((u.defOcur / u.defRes).toFixed(2)) : null;
  const stability = evaluateVitalRateStability(def, u.pob);

  // Leading cause
  let topCauseIdx = 0;
  let topCauseCnt = -1;
  for (let i = 0; i < u.causesT.length; i += 1) {
    if ((u.causesT[i] ?? 0) > topCauseCnt) {
      topCauseCnt = u.causesT[i] ?? 0;
      topCauseIdx = i;
    }
  }
  const topCauseMeta = VITALES_CAUSE_CODES[topCauseIdx];
  const topCauseRate100k = safeRate(Math.max(0, topCauseCnt), u.pob, 100000);

  return {
    nac,
    def,
    crecNat,
    tbn,
    tbm,
    tcn,
    tmi,
    divPor100Mat,
    ratioOcurResDef,
    stability,
    topCauseLabel: topCauseMeta?.shortLabel ?? 'N/D',
    topCauseRate100k,
    corazon100k: safeRate(u.causesT[0] ?? 0, u.pob, 100000),
    diabetes100k: safeRate(u.causesT[1] ?? 0, u.pob, 100000),
    homicidio100k: safeRate(u.causesT[7] ?? 0, u.pob, 100000),
    covid100k: safeRate(u.causesT[8] ?? 0, u.pob, 100000),
  };
}

const STATE_METRIC_OPTIONS: Array<{ key: StateMetricKey; label: string; unit: string }> = [
  { key: 'tcn', label: 'Tasa de crecimiento natural (TCN)', unit: 'por 1,000 hab.' },
  { key: 'tbn', label: 'Tasa bruta de natalidad (TBN)', unit: 'por 1,000 hab.' },
  { key: 'tbm', label: 'Tasa bruta de mortalidad (TBM)', unit: 'por 1,000 hab.' },
  { key: 'tmi', label: 'Tasa de mortalidad infantil (TMI)', unit: 'por 1,000 NV' },
  { key: 'divPor100Mat', label: 'Divorcios por cada 100 matrimonios', unit: 'c/100 mat.' },
  { key: 'corazon100k', label: 'Mortalidad por enf. del corazón', unit: 'por 100 mil hab.' },
  { key: 'diabetes100k', label: 'Mortalidad por diabetes mellitus', unit: 'por 100 mil hab.' },
  { key: 'homicidio100k', label: 'Mortalidad por agresiones (homicidios)', unit: 'por 100 mil hab.' },
  { key: 'covid100k', label: 'Mortalidad por COVID-19', unit: 'por 100 mil hab.' },
];

export const ComparativeVitalesModal: React.FC<Props> = ({ state }) => {
  const {
    vitalesYear,
    setVitalesYear,
    vitalesTimeBasis,
    vitalesNacEnt,
    vitalesMunByYear,
    vitalesMunSeries,
    activeVitalesUnit,
    setSelectedCvegeo,
    setActiveModal,
  } = state;

  const [tab, setTab] = useState<ModalTab>('comparador');

  // Tab 1: Territorial comparator (up to 4 units)
  const initialCompareIds = useMemo(() => {
    const ids: string[] = [];
    if (activeVitalesUnit && activeVitalesUnit.cvegeo !== '00') {
      ids.push(activeVitalesUnit.cvegeo);
    }
    ids.push('00');
    if (ids.length < 2) ids.push('09');
    return ids.slice(0, 4);
  }, [activeVitalesUnit]);

  const [compareIds, setCompareIds] = useState<string[]>(initialCompareIds);
  const [compareSearch, setCompareSearch] = useState('');
  const [compareMetric, setCompareMetric] = useState<CompareSeriesMetric>('tcn');

  // Tab 2: States
  const [stateMetric, setStateMetric] = useState<StateMetricKey>('tcn');

  // Tab 3: Municipalities table
  const [munSearch, setMunSearch] = useState('');
  const [munEntityFilter, setMunEntityFilter] = useState('');
  const [munStabilityFilter, setMunStabilityFilter] = useState<'all' | RateStabilityTier>('all');
  const [munSortKey, setMunSortKey] = useState<MunSortKey>('tcn');
  const [munSortDir, setMunSortDir] = useState<'asc' | 'desc'>('desc');
  const [munPage, setMunPage] = useState(0);

  const munBundle = vitalesMunByYear[vitalesYear] ?? null;

  // Search index across national, states, and municipalities for adding comparison units
  const unitSearchResults = useMemo(() => {
    const q = compareSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{ cvegeo: string; label: string; sub: string }> = [];
    if (vitalesNacEnt) {
      for (const [cve, unit] of Object.entries(vitalesNacEnt.units)) {
        if (compareIds.includes(cve)) continue;
        if (unit.name.toLowerCase().includes(q) || cve.includes(q)) {
          results.push({
            cvegeo: cve,
            label: unit.name,
            sub: cve === '00' ? 'Nacional' : `Entidad · ${cve}`,
          });
        }
      }
    }
    if (munBundle) {
      for (const [cve, rec] of Object.entries(munBundle.units)) {
        if (compareIds.includes(cve)) continue;
        if (
          rec.n.toLowerCase().includes(q) ||
          rec.e.toLowerCase().includes(q) ||
          cve.includes(q)
        ) {
          results.push({
            cvegeo: cve,
            label: rec.n,
            sub: `${rec.e} · ${cve}`,
          });
          if (results.length >= 25) break;
        }
      }
    }
    return results.slice(0, 18);
  }, [compareSearch, vitalesNacEnt, munBundle, compareIds]);

  const comparedUnits = useMemo(() => {
    return compareIds
      .map((cve) => {
        if (cve.length === 5 && munBundle?.units[cve]) {
          const view = normalizeMunToActiveUnit(cve, munBundle.units[cve], vitalesYear);
          return { view, summary: computeUnitSummary(view, vitalesTimeBasis) };
        }
        if (vitalesNacEnt?.units[cve]) {
          const view = normalizeEntityToActiveUnit(vitalesNacEnt.units[cve], vitalesYear);
          if (!view) return null;
          return { view, summary: computeUnitSummary(view, vitalesTimeBasis) };
        }
        return null;
      })
      .filter((x): x is { view: VitalesActiveUnitView; summary: ReturnType<typeof computeUnitSummary> } => x !== null);
  }, [compareIds, munBundle, vitalesNacEnt, vitalesYear, vitalesTimeBasis]);

  // Multi-unit 2019–2025 comparison chart data
  const compareSeriesChartData = useMemo(() => {
    return VITALES_YEARS.map((yr, yrIdx) => {
      const row: Record<string, string | number | null> = { year: String(yr) };
      for (const item of comparedUnits) {
        const cve = item.view.cvegeo;
        let tbn: number | null = null;
        let tbm: number | null = null;
        if (cve.length <= 2 && vitalesNacEnt?.units[cve]) {
          const yData = vitalesNacEnt.units[cve].years[String(yr)];
          if (yData) {
            const nac = vitalesTimeBasis === 'ocurrencia' ? yData.nacOcurYrRes : yData.nacRes;
            const def = vitalesTimeBasis === 'ocurrencia' ? yData.defOcurYrRes : yData.defRes;
            tbn = safeRate(nac, yData.pob, 1000);
            tbm = safeRate(def, yData.pob, 1000);
          }
        } else if (cve.length === 5 && vitalesMunSeries?.series[cve]) {
          const yrRow = vitalesMunSeries.series[cve][yrIdx];
          const pob = yrRow?.[4] ?? null;
          const nac = (vitalesTimeBasis === 'ocurrencia' ? yrRow?.[5] : yrRow?.[0]) ?? null;
          const def = (vitalesTimeBasis === 'ocurrencia' ? yrRow?.[6] : yrRow?.[1]) ?? null;
          if (nac !== null) tbn = safeRate(nac, pob, 1000);
          if (def !== null) tbm = safeRate(def, pob, 1000);
        }
        const tcn = tbn !== null && tbm !== null ? Number((tbn - tbm).toFixed(2)) : null;
        row[cve] = compareMetric === 'tbn' ? tbn : compareMetric === 'tbm' ? tbm : tcn;
      }
      return row;
    });
  }, [comparedUnits, vitalesNacEnt, vitalesMunSeries, vitalesTimeBasis, compareMetric]);

  // Tab 2: All 32 states data
  const statesRows = useMemo(() => {
    if (!vitalesNacEnt) return { rows: [], nationalRef: null as number | null };
    const nacUnit = vitalesNacEnt.units['00']
      ? normalizeEntityToActiveUnit(vitalesNacEnt.units['00'], vitalesYear)
      : null;
    const nacSummary = nacUnit ? computeUnitSummary(nacUnit, vitalesTimeBasis) : null;
    const rows = Object.entries(vitalesNacEnt.units)
      .filter(([cve]) => cve !== '00')
      .map(([cve, ent]) => {
        const view = normalizeEntityToActiveUnit(ent, vitalesYear);
        if (!view) return null;
        const summary = computeUnitSummary(view, vitalesTimeBasis);
        return {
          cvegeo: cve,
          name: view.name,
          pob: view.pob,
          ...summary,
          activeVal: summary[stateMetric],
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => (b.activeVal ?? -9999) - (a.activeVal ?? -9999));

    return { rows, nationalRef: nacSummary ? nacSummary[stateMetric] : null };
  }, [vitalesNacEnt, vitalesYear, vitalesTimeBasis, stateMetric]);

  // Tab 3: Full municipal dataset with stability tier summary & filtering
  const municipalAllRows = useMemo(() => {
    if (!munBundle) return [];
    return Object.entries(munBundle.units).map(([cve, rec]) => {
      const view = normalizeMunToActiveUnit(cve, rec, vitalesYear);
      const summary = computeUnitSummary(view, vitalesTimeBasis);
      return {
        cvegeo: cve,
        cveEnt: cve.slice(0, 2),
        name: view.name,
        entityName: view.entityName,
        pob: view.pob,
        matRes: view.matRes,
        divRes: view.divRes,
        ...summary,
      };
    });
  }, [munBundle, vitalesYear, vitalesTimeBasis]);

  const stabilityCounts = useMemo(() => {
    let stable = 0;
    let moderate = 0;
    let unstable = 0;
    for (const r of municipalAllRows) {
      if (r.stability.tier === 'stable') stable += 1;
      else if (r.stability.tier === 'moderate') moderate += 1;
      else unstable += 1;
    }
    return { stable, moderate, unstable, total: municipalAllRows.length };
  }, [municipalAllRows]);

  const filteredMunRows = useMemo(() => {
    const q = munSearch.trim().toLowerCase();
    const list = municipalAllRows.filter((r) => {
      if (munEntityFilter && r.cveEnt !== munEntityFilter) return false;
      if (munStabilityFilter !== 'all' && r.stability.tier !== munStabilityFilter) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !(r.entityName ?? '').toLowerCase().includes(q) &&
        !r.cvegeo.includes(q)
      ) {
        return false;
      }
      return true;
    });

    const dir = munSortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const getVal = (row: (typeof list)[number]): number => {
        if (munSortKey === 'pob') return row.pob ?? -1;
        if (munSortKey === 'nac') return row.nac;
        if (munSortKey === 'def') return row.def;
        if (munSortKey === 'tbn') return row.tbn ?? -999;
        if (munSortKey === 'tbm') return row.tbm ?? -999;
        if (munSortKey === 'tcn') return row.tcn ?? -999;
        if (munSortKey === 'tmi') return row.tmi ?? -999;
        return row.stability.rsePercent ?? 9999;
      };
      return (getVal(a) - getVal(b)) * dir;
    });
  }, [
    municipalAllRows,
    munSearch,
    munEntityFilter,
    munStabilityFilter,
    munSortKey,
    munSortDir,
  ]);

  const PAGE_SIZE = 50;
  const pageCount = Math.max(1, Math.ceil(filteredMunRows.length / PAGE_SIZE));
  const safePage = Math.min(munPage, pageCount - 1);
  const pageRows = filteredMunRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const handleSortToggle = (key: MunSortKey) => {
    if (munSortKey === key) {
      setMunSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setMunSortKey(key);
      setMunSortDir('desc');
    }
    setMunPage(0);
  };

  const handleExportCsv = () => {
    const header = [
      'CVEGEO',
      'Municipio',
      'Entidad',
      'Anio',
      'Criterio_Temporal',
      'Poblacion_Media_CONAPO',
      'Nacimientos_Residencia',
      'Defunciones_Residencia',
      'Crecimiento_Natural',
      'TBN_por_1000',
      'TBM_por_1000',
      'TCN_por_1000',
      'TMI_por_1000NV',
      'Matrimonios_Residencia',
      'Divorcios_Residencia',
      'Divorcios_por_100_Mat',
      'Razon_Ocurrencia_Residencia_Def',
      'RSE_Poisson_Pct',
      'Estabilidad_Estadistica',
    ];
    const lines = [header.join(',')];
    for (const r of filteredMunRows) {
      const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
      lines.push(
        [
          `"${r.cvegeo}"`,
          esc(r.name),
          esc(r.entityName ?? ''),
          vitalesYear,
          vitalesTimeBasis,
          r.pob ?? '',
          r.nac,
          r.def,
          r.crecNat,
          r.tbn ?? '',
          r.tbm ?? '',
          r.tcn ?? '',
          r.tmi ?? '',
          r.matRes,
          r.divRes,
          r.divPor100Mat ?? '',
          r.ratioOcurResDef ?? '',
          r.stability.rsePercent !== null ? r.stability.rsePercent.toFixed(1) : '',
          esc(r.stability.label),
        ].join(','),
      );
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GeoSOCIAL_Estadisticas_Vitales_${vitalesYear}_${vitalesTimeBasis}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stateMetricMeta =
    STATE_METRIC_OPTIONS.find((m) => m.key === stateMetric) ?? STATE_METRIC_OPTIONS[0];

  return (
    <div className="space-y-4">
      {/* Top Bar: Tabs & Year Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['comparador', 'Comparador territorial (hasta 4)'],
              ['entidades', 'Entidades federativas (32)'],
              ['municipios', `Tabla municipal completa (${stabilityCounts.total.toLocaleString('es-MX')})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === id
                  ? 'border-petrol-800 bg-petrol-800 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-semibold text-slate-600">Año:</span>
          {VITALES_YEARS.map((yr: VitalesYear) => (
            <button
              key={yr}
              type="button"
              onClick={() => setVitalesYear(yr)}
              className={`rounded border px-2 py-1 text-[11px] font-semibold tabular-nums cursor-pointer ${
                vitalesYear === yr
                  ? 'border-petrol-800 bg-petrol-800 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Multi-Unit Territorial Comparator */}
      {tab === 'comparador' && (
        <div className="space-y-4">
          <div className="rounded border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Unidades seleccionadas ({compareIds.length}/4)
              </div>
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={compareSearch}
                  onChange={(e) => setCompareSearch(e.target.value)}
                  disabled={compareIds.length >= 4}
                  placeholder={
                    compareIds.length >= 4
                      ? 'Máximo 4 unidades activas'
                      : 'Agregar entidad o municipio (nombre o CVEGEO)...'
                  }
                  className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-petrol-800 focus:outline-none disabled:bg-slate-100"
                />
                {unitSearchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded border border-slate-300 bg-white shadow-lg">
                    {unitSearchResults.map((item) => (
                      <button
                        key={item.cvegeo}
                        type="button"
                        onClick={() => {
                          if (compareIds.length < 4 && !compareIds.includes(item.cvegeo)) {
                            setCompareIds((prev) => [...prev, item.cvegeo]);
                          }
                          setCompareSearch('');
                        }}
                        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs hover:bg-petrol-50 cursor-pointer"
                      >
                        <span className="font-medium text-slate-800">{item.label}</span>
                        <span className="text-[10px] text-slate-500">{item.sub}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {comparedUnits.map((item, idx) => (
                <div
                  key={item.view.cvegeo}
                  className="inline-flex items-center gap-2 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                  />
                  <span className="font-semibold text-slate-800">{item.view.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">{item.view.cvegeo}</span>
                  {compareIds.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCompareIds((prev) => prev.filter((id) => id !== item.view.cvegeo))
                      }
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                      aria-label={`Quitar ${item.view.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {compareIds.length < 4 && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Plus className="h-3 w-3" /> Usa el buscador para añadir otro territorio
                </span>
              )}
            </div>
          </div>

          {/* Multi-year comparative line chart */}
          <div className="rounded border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Evolución comparada 2019–2025 (tasas por 1,000 hab. · residencia habitual)
              </h4>
              <div className="flex gap-1">
                {(
                  [
                    ['tcn', 'Crec. natural (TCN)'],
                    ['tbn', 'Natalidad (TBN)'],
                    ['tbm', 'Mortalidad (TBM)'],
                  ] as const
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCompareMetric(m)}
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                      compareMetric === m
                        ? 'border-petrol-800 bg-petrol-800 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={compareSeriesChartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  {compareMetric === 'tcn' && (
                    <ReferenceLine y={0} stroke="#64748b" strokeDasharray="3 3" />
                  )}
                  <Tooltip
                    formatter={(value, name) => [
                      typeof value === 'number' ? `${value.toFixed(2)} ‰` : String(value ?? 'N/D'),
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {comparedUnits.map((item, idx) => (
                    <Line
                      key={item.view.cvegeo}
                      type="monotone"
                      dataKey={item.view.cvegeo}
                      name={`${item.view.name} (${item.view.cvegeo})`}
                      stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                      strokeWidth={2.2}
                      dot={{ r: 3.5 }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Comparative KPI Matrix */}
          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-600">
                  <th className="px-3 py-2 font-semibold">Indicador ({vitalesYear})</th>
                  {comparedUnits.map((u) => (
                    <th key={u.view.cvegeo} className="px-3 py-2 text-right font-semibold text-slate-900">
                      <div>{u.view.name}</div>
                      <div className="font-mono text-[10px] font-normal text-slate-500">
                        {u.view.cvegeo}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Población media (CONAPO)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {fmtInt(u.view.pob)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Nacimientos (residencia)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {fmtInt(u.summary.nac)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Tasa bruta de natalidad (‰)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono font-semibold">
                      {fmtDec(u.summary.tbn)} ‰
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Defunciones (residencia)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {fmtInt(u.summary.def)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Tasa bruta de mortalidad (‰)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono font-semibold">
                      {fmtDec(u.summary.tbm)} ‰
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Tasa crecimiento natural (‰)</td>
                  {comparedUnits.map((u) => (
                    <td
                      key={u.view.cvegeo}
                      className={`px-3 py-1.5 text-right font-mono font-bold ${
                        (u.summary.tcn ?? 0) < 0 ? 'text-red-700' : 'text-emerald-800'
                      }`}
                    >
                      {fmtSigned(u.summary.tcn)} ‰
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Mortalidad infantil (‰ NV)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {fmtDec(u.summary.tmi)} ‰
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Principal causa de muerte (/100 mil)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right">
                      <div className="font-medium text-slate-800">{u.summary.topCauseLabel}</div>
                      <div className="font-mono text-[10.5px] text-slate-600">
                        {fmtDec(u.summary.topCauseRate100k)} /100k
                      </div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Divorcios por 100 matrimonios</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {fmtDec(u.summary.divPor100Mat, 1)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Razón Ocurrencia/Residencia (Def.)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right font-mono">
                      {u.summary.ratioOcurResDef !== null ? `${u.summary.ratioOcurResDef.toFixed(2)}×` : 'N/D'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-1.5 font-medium text-slate-700">Estabilidad estadística (RSE Poisson)</td>
                  {comparedUnits.map((u) => (
                    <td key={u.view.cvegeo} className="px-3 py-1.5 text-right">
                      <span
                        className={`inline-block rounded-xs px-1.5 py-0.5 text-[10.5px] font-semibold ${u.summary.stability.bgClass} ${u.summary.stability.textClass}`}
                      >
                        {u.summary.stability.shortLabel}
                        {u.summary.stability.rsePercent !== null
                          ? ` (${u.summary.stability.rsePercent.toFixed(1)}%)`
                          : ''}
                      </span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: All 32 Federal Entities */}
      {tab === 'entidades' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Comparativa nacional por entidad federativa · {vitalesYear}
              </h4>
              <p className="text-[11px] text-slate-500">
                Unidad: {stateMetricMeta.unit} · Residencia habitual sobre población media CONAPO
              </p>
            </div>
            <select
              value={stateMetric}
              onChange={(e) => setStateMetric(e.target.value as StateMetricKey)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              {STATE_METRIC_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[460px] w-full rounded border border-slate-200 bg-white p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={statesRows.rows}
                layout="vertical"
                margin={{ top: 6, right: 24, left: 20, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fontSize: 10, fill: '#1e293b' }}
                />
                {statesRows.nationalRef !== null && (
                  <ReferenceLine
                    x={statesRows.nationalRef}
                    stroke="#b91c1c"
                    strokeDasharray="4 2"
                    label={{
                      value: `Nacional: ${statesRows.nationalRef.toFixed(2)}`,
                      position: 'top',
                      fontSize: 10,
                      fill: '#b91c1c',
                    }}
                  />
                )}
                <Tooltip
                  formatter={(v) => [
                    typeof v === 'number' ? `${v.toFixed(2)} ${stateMetricMeta.unit}` : String(v ?? 'N/D'),
                    stateMetricMeta.label,
                  ]}
                />
                <Bar dataKey="activeVal" name={stateMetricMeta.label} radius={[0, 2, 2, 0]}>
                  {statesRows.rows.map((row) => (
                    <Cell
                      key={row.cvegeo}
                      fill={
                        stateMetric === 'tcn' && (row.activeVal ?? 0) < 0
                          ? '#b91c1c'
                          : '#0e4d64'
                      }
                      className="cursor-pointer"
                      onClick={() => {
                        setSelectedCvegeo(row.cvegeo);
                        setActiveModal(null);
                      }}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* TAB 3: Full Municipal Table (2,475 municipalities) with Stability Filter & CSV Export */}
      {tab === 'municipios' && (
        <div className="space-y-3">
          {/* Small-population statistical stability audit strip */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setMunStabilityFilter((f) => (f === 'stable' ? 'all' : 'stable'));
                setMunPage(0);
              }}
              className={`rounded border p-2.5 text-left transition-colors cursor-pointer ${
                munStabilityFilter === 'stable'
                  ? 'border-emerald-700 bg-emerald-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" /> Tasas estadísticamente estables
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                {fmtInt(stabilityCounts.stable)} municipios
              </div>
              <div className="text-[10px] text-slate-500">≥ 10,000 hab. y ≥ 20 defunciones</div>
            </button>

            <button
              type="button"
              onClick={() => {
                setMunStabilityFilter((f) => (f === 'moderate' ? 'all' : 'moderate'));
                setMunPage(0);
              }}
              className={`rounded border p-2.5 text-left transition-colors cursor-pointer ${
                munStabilityFilter === 'moderate'
                  ? 'border-amber-700 bg-amber-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" /> Precaución estadística
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                {fmtInt(stabilityCounts.moderate)} municipios
              </div>
              <div className="text-[10px] text-slate-500">2,500–9,999 hab. o 10–19 eventos</div>
            </button>

            <button
              type="button"
              onClick={() => {
                setMunStabilityFilter((f) => (f === 'unstable' ? 'all' : 'unstable'));
                setMunPage(0);
              }}
              className={`rounded border p-2.5 text-left transition-colors cursor-pointer ${
                munStabilityFilter === 'unstable'
                  ? 'border-red-700 bg-red-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-800">
                <AlertTriangle className="h-3.5 w-3.5" /> Alta inestabilidad (pob. pequeña)
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                {fmtInt(stabilityCounts.unstable)} municipios
              </div>
              <div className="text-[10px] text-slate-500">&lt; 2,500 hab. o &lt; 10 eventos (RSE &gt;31%)</div>
            </button>
          </div>

          {/* Filters & Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={munSearch}
                  onChange={(e) => {
                    setMunSearch(e.target.value);
                    setMunPage(0);
                  }}
                  placeholder="Buscar municipio o CVEGEO..."
                  className="w-56 rounded border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-petrol-800 focus:outline-none"
                />
              </div>

              <select
                value={munEntityFilter}
                onChange={(e) => {
                  setMunEntityFilter(e.target.value);
                  setMunPage(0);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
              >
                <option value="">Todas las entidades (32)</option>
                {Object.values(FEDERAL_ENTITIES_BY_CODE)
                  .sort((a, b) => a.cveEnt.localeCompare(b.cveEnt))
                  .map((ent) => (
                    <option key={ent.cveEnt} value={ent.cveEnt}>
                      {ent.cveEnt} · {ent.name}
                    </option>
                  ))}
              </select>

              <select
                value={munStabilityFilter}
                onChange={(e) => {
                  setMunStabilityFilter(e.target.value as 'all' | RateStabilityTier);
                  setMunPage(0);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
              >
                <option value="all">Toda estabilidad</option>
                <option value="stable">Solo estables</option>
                <option value="moderate">Solo precaución</option>
                <option value="unstable">Solo alta inestabilidad</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-petrol-800 bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-petrol-900 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV ({fmtInt(filteredMunRows.length)})
            </button>
          </div>

          {/* Paginated Table */}
          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full border-collapse text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[10.5px] text-slate-600">
                  <th className="px-2.5 py-2 font-semibold">CVEGEO / Municipio</th>
                  <th className="px-2 py-2 font-semibold">Entidad</th>
                  {(
                    [
                      ['pob', 'Pob. CONAPO'],
                      ['nac', 'Nac.'],
                      ['def', 'Def.'],
                      ['tbn', 'TBN ‰'],
                      ['tbm', 'TBM ‰'],
                      ['tcn', 'TCN ‰'],
                      ['tmi', 'TMI ‰'],
                      ['rse', 'RSE %'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <th key={k} className="px-2 py-2 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSortToggle(k)}
                        className="inline-flex items-center gap-0.5 hover:text-petrol-900 cursor-pointer"
                      >
                        {lbl}
                        {munSortKey === k ? (munSortDir === 'desc' ? ' ↓' : ' ↑') : ''}
                      </button>
                    </th>
                  ))}
                  <th className="px-2.5 py-2 text-right font-semibold">Estabilidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((row) => (
                  <tr
                    key={row.cvegeo}
                    onClick={() => {
                      setSelectedCvegeo(row.cvegeo);
                      setActiveModal(null);
                    }}
                    className="hover:bg-petrol-50/50 cursor-pointer"
                  >
                    <td className="px-2.5 py-1.5">
                      <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                        {row.cvegeo}
                      </span>
                      <span className="font-medium text-slate-900">{row.name}</span>
                    </td>
                    <td className="px-2 py-1.5 text-slate-600">{row.entityName}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtInt(row.pob)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtInt(row.nac)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtInt(row.def)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtDec(row.tbn)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtDec(row.tbm)}</td>
                    <td
                      className={`px-2 py-1.5 text-right font-mono font-semibold ${
                        (row.tcn ?? 0) < 0 ? 'text-red-700' : 'text-emerald-800'
                      }`}
                    >
                      {fmtSigned(row.tcn)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtDec(row.tmi)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-600">
                      {row.stability.rsePercent !== null
                        ? `${row.stability.rsePercent.toFixed(1)}%`
                        : 'N/D'}
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <span
                        className={`inline-block rounded-xs px-1.5 py-0.5 text-[10px] font-semibold ${row.stability.bgClass} ${row.stability.textClass}`}
                      >
                        {row.stability.shortLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Mostrando {fmtInt(safePage * PAGE_SIZE + 1)}–
              {fmtInt(Math.min((safePage + 1) * PAGE_SIZE, filteredMunRows.length))} de{' '}
              {fmtInt(filteredMunRows.length)} municipios
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setMunPage((p) => Math.max(0, p - 1))}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>
              <span className="font-mono text-[11px]">
                {safePage + 1} / {pageCount}
              </span>
              <button
                type="button"
                disabled={safePage >= pageCount - 1}
                onClick={() => setMunPage((p) => Math.min(pageCount - 1, p + 1))}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Siguiente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
