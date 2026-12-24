import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Compass,
  Globe2,
  Info,
  Layers,
  MapPin,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import {
  IIM_OFFICIAL_GRADE_ORDER,
  MIGRACION_IIM_YEARS,
  getIimGradeColor,
  type MigracionCausesProfile,
  type MigracionIimYear,
} from '../../services/data';

interface Props {
  state: GeoSocialState;
}

type CausesTab = 'interna' | 'emigracion_intl' | 'retorno_intl';

function fmtInt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return Math.round(v).toLocaleString('es-MX');
}

function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return `${v.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return v.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function buildCausesRows(
  profile: MigracionCausesProfile | null | undefined,
): Array<{ name: string; pct: number; fill: string }> {
  if (!profile) return [];
  const candidates: Array<{ name: string; val: number | null | undefined; fill: string }> = [
    { name: 'Trabajo / laboral', val: profile.laboralPct, fill: '#0f4c5c' },
    { name: 'Familiar / reunificación', val: profile.familiarPct, fill: '#2a7b88' },
    { name: 'Estudios', val: profile.estudiosPct, fill: '#4f9da6' },
    { name: 'Inseguridad / violencia', val: profile.inseguridadPct, fill: '#b91c1c' },
    { name: 'Deportación / regreso forzado', val: profile.deportacionPct, fill: '#c2410c' },
    { name: 'Desastres naturales', val: profile.desastresPct, fill: '#d97706' },
    { name: 'Otra causa / N.E.', val: profile.otraPct, fill: '#64748b' },
  ];
  return candidates
    .filter((c) => typeof c.val === 'number' && Number.isFinite(c.val) && c.val > 0)
    .map((c) => ({ name: c.name, pct: Number((c.val as number).toFixed(2)), fill: c.fill }))
    .sort((a, b) => b.pct - a.pct);
}

export const MigracionConapoCharts: React.FC<Props> = ({ state }) => {
  const {
    activeMigracionUnit,
    migracionNacEnt,
    migracionManifest,
    migracionYear,
    setMigracionYear,
    filteredRecords,
    activeIndicator,
    setIndicatorCode,
    setActiveModal,
    filter,
  } = state;

  const [causesTab, setCausesTab] = useState<CausesTab>('interna');

  // If a municipality is active, resolve its parent state for state-only INEGI migration tabulados
  const stateReferenceUnit = useMemo(() => {
    if (!activeMigracionUnit || !migracionNacEnt) return null;
    if (activeMigracionUnit.cvegeo.length <= 2) return activeMigracionUnit;
    return migracionNacEnt.units[activeMigracionUnit.cveEnt] ?? migracionNacEnt.units['00'] ?? null;
  }, [activeMigracionUnit, migracionNacEnt]);

  const isMuniFocused = Boolean(activeMigracionUnit && activeMigracionUnit.cvegeo.length === 5);

  const activeGradeForYear = useMemo(() => {
    if (!activeMigracionUnit) return { grade: null, code: null, dp2: null, rank: null };
    if (migracionYear === 2000) {
      return {
        grade: activeMigracionUnit.gim2000,
        code: activeMigracionUnit.gim2000Code,
        dp2: activeMigracionUnit.iim2000,
        rank: activeMigracionUnit.lugar2000,
      };
    }
    if (migracionYear === 2010) {
      return {
        grade: activeMigracionUnit.gim2010,
        code: activeMigracionUnit.gim2010Code,
        dp2: activeMigracionUnit.iim2010,
        rank: activeMigracionUnit.lugar2010,
      };
    }
    return {
      grade: activeMigracionUnit.gim2020,
      code: activeMigracionUnit.gim2020Code,
      dp2: activeMigracionUnit.iim2020,
      rank: activeMigracionUnit.lugar2020,
    };
  }, [activeMigracionUnit, migracionYear]);

  const iimComponentsData = useMemo(() => {
    if (!activeMigracionUnit) return [];
    return [
      {
        code: 'VIV_REM',
        label: 'Reciben remesas',
        value: activeMigracionUnit.vivRem ?? 0,
        raw: activeMigracionUnit.vivRem,
        fill: '#0f4c5c',
      },
      {
        code: 'VIV_EMIG',
        label: 'Emigrantes a EUA',
        value: activeMigracionUnit.vivEmig ?? 0,
        raw: activeMigracionUnit.vivEmig,
        fill: '#2b6cb0',
      },
      {
        code: 'VIV_RET',
        label: 'Migrantes de retorno',
        value: activeMigracionUnit.vivRet ?? 0,
        raw: activeMigracionUnit.vivRet,
        fill: '#d97706',
      },
      {
        code: 'VIV_CIRC',
        label: 'Migrantes circulares',
        value: activeMigracionUnit.vivCirc ?? 0,
        raw: activeMigracionUnit.vivCirc,
        fill: '#64748b',
      },
    ];
  }, [activeMigracionUnit]);

  const scopeGradeDist = useMemo(() => {
    const counts = new Map<number, number>();
    for (const g of IIM_OFFICIAL_GRADE_ORDER) counts.set(g.code, 0);
    let totalValid = 0;
    for (const rec of filteredRecords) {
      const v = rec.values.IIM_GIM;
      if (typeof v === 'number' && Number.isFinite(v)) {
        const k = Math.round(v);
        counts.set(k, (counts.get(k) ?? 0) + 1);
        totalValid += 1;
      }
    }
    return {
      totalValid,
      rows: IIM_OFFICIAL_GRADE_ORDER.map((g) => {
        const count = counts.get(g.code) ?? 0;
        return {
          ...g,
          count,
          pct: totalValid > 0 ? (count / totalValid) * 100 : 0,
        };
      }),
    };
  }, [filteredRecords]);

  const activeCausesRows = useMemo(() => {
    if (!stateReferenceUnit) return [];
    if (causesTab === 'interna') return buildCausesRows(stateReferenceUnit.causasMigracion);
    if (causesTab === 'emigracion_intl') {
      return buildCausesRows(stateReferenceUnit.causasEmigracionIntl);
    }
    return buildCausesRows(stateReferenceUnit.causasRetornoIntl);
  }, [stateReferenceUnit, causesTab]);

  if (!activeMigracionUnit || !migracionManifest) {
    return (
      <div className="p-4 text-xs text-slate-500">
        Cargando bases oficiales CONAPO IIM (2000–2020) e INEGI Migración...
      </div>
    );
  }

  const gradeColor = getIimGradeColor(activeGradeForYear.code);
  const timelineRows: Array<{
    year: MigracionIimYear;
    grade: string | null;
    code: number | null;
    dp2: number | null;
    rank: number | null;
  }> = [
    {
      year: 2000,
      grade: activeMigracionUnit.gim2000,
      code: activeMigracionUnit.gim2000Code,
      dp2: activeMigracionUnit.iim2000,
      rank: activeMigracionUnit.lugar2000,
    },
    {
      year: 2010,
      grade: activeMigracionUnit.gim2010,
      code: activeMigracionUnit.gim2010Code,
      dp2: activeMigracionUnit.iim2010,
      rank: activeMigracionUnit.lugar2010,
    },
    {
      year: 2020,
      grade: activeMigracionUnit.gim2020,
      code: activeMigracionUnit.gim2020Code,
      dp2: activeMigracionUnit.iim2020,
      rank: activeMigracionUnit.lugar2020,
    },
  ];

  const hasEic25 =
    activeMigracionUnit.eic25PctHogRemesas !== null ||
    activeMigracionUnit.eic25PctResEua20 !== null ||
    activeMigracionUnit.eic25PctResOtroEnt20 !== null;

  return (
    <div className="space-y-4">
      {/* Header & Territorial Identity */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-[#0f4c5c]" />
              <span className="truncate">
                Perfil migratorio · CVEGEO{' '}
                <span className="font-mono text-slate-700">{activeMigracionUnit.cvegeo}</span>
              </span>
            </div>
            <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900">
              {activeMigracionUnit.name}
              {activeMigracionUnit.entityName && activeMigracionUnit.cvegeo.length === 5
                ? `, ${activeMigracionUnit.entityName}`
                : ''}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Población 2020: <span className="font-mono text-slate-700">{fmtInt(activeMigracionUnit.pobTot2020)}</span>
              {' · '}
              Viviendas: <span className="font-mono text-slate-700">{fmtInt(activeMigracionUnit.vivTot)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {MIGRACION_IIM_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setMigracionYear(yr)}
                className={`rounded px-2 py-1 text-[11px] font-mono font-medium transition-colors ${
                  migracionYear === yr
                    ? 'bg-[#0f4c5c] text-white'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>

        {/* Official CONAPO IIM Hero Metric */}
        {activeMigracionUnit.cvegeo !== '00' ? (
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Grado IIM {migracionYear}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: gradeColor }}
                />
                <span className="text-xs font-semibold text-slate-900">
                  {activeGradeForYear.grade ?? 'N/D'}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Índice DP2
              </div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtNum(activeGradeForYear.dp2, 3)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Lugar nacional
              </div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {activeGradeForYear.rank !== null
                  ? `#${fmtInt(activeGradeForYear.rank)}`
                  : 'N/D'}
                <span className="ml-1 font-sans text-[10px] font-normal text-slate-400">
                  /{isMuniFocused ? '2,469' : '32'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Remesas (2020)
              </div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.vivRem)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Emigrantes EUA
              </div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.vivEmig)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Retorno (2020)
              </div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.vivRet)}
              </div>
            </div>
          </div>
        )}

        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
          Método DP2 (CONAPO): un valor numérico menor en el índice DP2 corresponde a una{' '}
          <strong className="font-medium text-slate-700">mayor intensidad migratoria</strong>. Los 6
          grados oficiales (Nulo a Muy alto) se conservan íntegros.
        </p>
      </div>

      {/* 4 Official CONAPO IIM 2020 Components */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Componentes del IIM México–EUA (CONAPO 2020)
            </h4>
            <p className="text-[11px] text-slate-500">
              Porcentaje de viviendas particulares habitadas por dimensión migratoria
            </p>
          </div>
          <Globe2 className="h-4 w-4 shrink-0 text-slate-400" />
        </div>

        <div className="mt-3 h-40 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={iimComponentsData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 10, fill: '#64748b' }}
                tickFormatter={(v) => `${v}%`}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={118}
                tick={{ fontSize: 10, fill: '#334155' }}
              />
              <Tooltip
                formatter={(val: unknown) => [fmtPct(typeof val === 'number' ? val : null), 'Viviendas']}
                contentStyle={{
                  fontSize: '11px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                }}
              />
              <Bar dataKey="value" radius={[0, 3, 3, 0]} barSize={16}>
                {iimComponentsData.map((entry) => (
                  <Cell key={entry.code} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5">
          {iimComponentsData.map((item) => {
            const active = activeIndicator.code === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setIndicatorCode(item.code)}
                className={`flex items-center justify-between rounded border px-2 py-1.5 text-left text-[11px] transition-colors ${
                  active
                    ? 'border-[#0f4c5c] bg-[#0f4c5c]/5 text-[#0f4c5c] font-medium'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate pr-1">{item.label}</span>
                <span className="font-mono tabular-nums font-semibold">
                  {fmtPct(item.raw)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Longitudinal IIM Trajectory 2000 -> 2010 -> 2020 */}
      {activeMigracionUnit.cvegeo !== '00' && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">
              Evolución del Grado IIM (2000 · 2010 · 2020)
            </h4>
            <span className="text-[10px] font-mono text-slate-500">Serie DP2 CONAPO</span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {timelineRows.map((row) => (
              <button
                key={row.year}
                type="button"
                onClick={() => setMigracionYear(row.year)}
                className={`rounded-md border p-2 text-left transition-colors ${
                  migracionYear === row.year
                    ? 'border-[#0f4c5c] bg-slate-50'
                    : 'border-slate-200 hover:bg-slate-50/70'
                }`}
              >
                <div className="font-mono text-[11px] font-semibold text-slate-500">{row.year}</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: getIimGradeColor(row.code) }}
                  />
                  <span className="truncate text-xs font-semibold text-slate-900">
                    {row.grade ?? 'N/D'}
                  </span>
                </div>
                <div className="mt-1 text-[10px] font-mono tabular-nums text-slate-500">
                  DP2: {fmtNum(row.dp2, 2)} · #{row.rank ?? '—'}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* INEGI Internal & International Migration Flows + Causes */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Migración interna, internacional y de retorno (INEGI 2020)
            </h4>
            <p className="text-[11px] text-slate-500">
              Censo de Población y Vivienda 2020 · Cuestionario Básico y Ampliado
            </p>
          </div>
          <Compass className="h-4 w-4 shrink-0 text-slate-400" />
        </div>

        {/* Municipal & State ITER migration metrics */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIndicatorCode('PCT_PNACOE')}
            className={`rounded border p-2 text-left transition-colors ${
              activeIndicator.code === 'PCT_PNACOE'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80'
            }`}
          >
            <div className="text-[10px] text-slate-500">Nacidos en otra entidad</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
              {fmtPct(activeMigracionUnit.pctNacOtroEnt)}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setIndicatorCode('PCT_PRESOE15')}
            className={`rounded border p-2 text-left transition-colors ${
              activeIndicator.code === 'PCT_PRESOE15'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80'
            }`}
          >
            <div className="text-[10px] text-slate-500">Residencia en otra entidad (2015)</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
              {fmtPct(activeMigracionUnit.pctResOtroEnt15)}
            </div>
          </button>
        </div>

        {/* State / National Tabulados de Migración (Saldo neto, internacional, retorno, causas) */}
        {stateReferenceUnit && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-700">
                Flujos estatales (2015–2020): {stateReferenceUnit.name}
              </span>
              {isMuniFocused && (
                <span className="text-[10px] text-slate-500">
                  Cobertura estatal · Tabulados INEGI
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded border border-slate-100 bg-slate-50/70 p-2">
                <div className="text-[10px] text-slate-500">Saldo neto migratorio interno</div>
                <div
                  className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                    (stateReferenceUnit.saldoNeto15_20 ?? 0) > 0
                      ? 'text-emerald-700'
                      : (stateReferenceUnit.saldoNeto15_20 ?? 0) < 0
                        ? 'text-rose-700'
                        : 'text-slate-800'
                  }`}
                >
                  {stateReferenceUnit.saldoNeto15_20 !== null &&
                  stateReferenceUnit.saldoNeto15_20 !== undefined
                    ? `${stateReferenceUnit.saldoNeto15_20 > 0 ? '+' : ''}${fmtInt(stateReferenceUnit.saldoNeto15_20)}`
                    : 'N/D'}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  Tasa neta: {fmtPct(stateReferenceUnit.tasaNetaMigInt)}
                </div>
              </div>
              <div className="rounded border border-slate-100 bg-slate-50/70 p-2">
                <div className="text-[10px] text-slate-500">Migrantes internacionales 15–20</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                  {fmtInt(stateReferenceUnit.migInternacionales)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  Retorno: {fmtPct(stateReferenceUnit.pctRetornoIntl)} ·{' '}
                  {fmtInt(stateReferenceUnit.retornadosIntl)} pers.
                </div>
              </div>
            </div>

            {/* Causes Chart Tabs */}
            <div className="mt-3">
              <div className="flex items-center gap-1 border-b border-slate-200 pb-1.5 text-[11px]">
                {(
                  [
                    { id: 'interna', label: 'Causas interna' },
                    { id: 'emigracion_intl', label: 'Emigración intl.' },
                    { id: 'retorno_intl', label: 'Causas retorno' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCausesTab(tab.id)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      causesTab === tab.id
                        ? 'bg-[#0f4c5c] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeCausesRows.length > 0 ? (
                <div className="mt-2 h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeCausesRows}
                      layout="vertical"
                      margin={{ top: 2, right: 16, left: 2, bottom: 2 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        tickFormatter={(v) => `${v}%`}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={126}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val: unknown) => [fmtPct(typeof val === 'number' ? val : null), 'Proporción']}
                        contentStyle={{
                          fontSize: '11px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                        }}
                      />
                      <Bar dataKey="pct" radius={[0, 3, 3, 0]} barSize={14}>
                        {activeCausesRows.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500">
                  Sin distribución de causas disponible para esta selección.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scope Distribution of Official IIM Grades */}
      {scopeGradeDist.totalValid > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">
              Distribución oficial de grados IIM ({migracionYear})
            </h4>
            <span className="font-mono text-[10px] text-slate-500">
              n = {fmtInt(scopeGradeDist.totalValid)}{' '}
              {filter.level === 'municipio' ? 'mun.' : 'ent.'}
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {scopeGradeDist.rows.map((row) => (
              <div key={row.code} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    {row.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {fmtInt(row.count)}{' '}
                    <span className="text-slate-400">({row.pct.toFixed(1)}%)</span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(row.pct, row.count > 0 ? 1.5 : 0)}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EIC 2025 Probabilistic Survey Update */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Layers className="h-3.5 w-3.5 text-[#0f4c5c]" />
            <span>Actualización EIC 2025 (INEGI)</span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">Encuesta · IC 90%</span>
        </div>

        {activeMigracionUnit.eic25Status === 'muestra_insuficiente' ? (
          <p className="mt-2 text-[11px] text-amber-800">
            MI — Muestra insuficiente en la Encuesta Intercensal 2025 para reportar estimaciones
            puntuales en este territorio.
          </p>
        ) : hasEic25 ? (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_HOG_REMESAS')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Hogares con remesas</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.eic25PctHogRemesas)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_RES_EUA20')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Residía en EUA (2020)</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.eic25PctResEua20)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_RES_OE20')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Residía otra ent. (2020)</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.eic25PctResOtroEnt20)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_DESP_INSEG')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Migración por inseguridad</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeMigracionUnit.eic25PctDespInseg)}
              </div>
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            Estimaciones estatales y municipales EIC 2025 disponibles al seleccionar entidad o municipio.
          </p>
        )}

        <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
          <span>
            La EIC 2025 es una encuesta probabilística (IC 90%); sus porcentajes no sustituyen ni
            equivalen a los conteos censales del IIM 2020.
          </span>
        </p>
      </div>

      {/* Comparative Modal Trigger */}
      <button
        type="button"
        onClick={() => setActiveModal('comparador-migracion')}
        className="flex w-full items-center justify-between rounded-lg border border-[#0f4c5c] bg-[#0f4c5c] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#0b3a47]"
      >
        <span className="flex items-center gap-2">
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Comparador migratorio, matriz 2000–2020 y tabla
        </span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
