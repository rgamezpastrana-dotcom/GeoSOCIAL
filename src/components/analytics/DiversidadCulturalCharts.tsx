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
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Info,
  Layers,
  MapPin,
  Users,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import {
  INPI_AFRO_TYPOLOGY_ORDER,
  INPI_INDIGENA_TYPOLOGY_ORDER,
} from '../../services/data';

interface Props {
  state: GeoSocialState;
}

type SocioTab = 'directo_grupo' | 'tipologia_inpi';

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

export const DiversidadCulturalCharts: React.FC<Props> = ({ state }) => {
  const {
    activeDiversidadUnit,
    diversidadNacEnt,
    diversidadManifest,
    activeIndicator,
    setIndicatorCode,
    setActiveModal,
  } = state;

  const [socioTab, setSocioTab] = useState<SocioTab>('directo_grupo');
  const [typologyKind, setTypologyKind] = useState<'indigena' | 'afromexicana'>('indigena');

  const isMuniFocused = Boolean(activeDiversidadUnit && activeDiversidadUnit.cvegeo.length === 5);

  // Direct group-specific socioeconomic indicators (INEGI Censo 2020 Etnicidad) exist at National & State level
  const stateDirectUnit = useMemo(() => {
    if (!activeDiversidadUnit || !diversidadNacEnt) return null;
    if (activeDiversidadUnit.cvegeo.length <= 2) return activeDiversidadUnit;
    return diversidadNacEnt.units[activeDiversidadUnit.cveEnt] ?? diversidadNacEnt.units['00'] ?? null;
  }, [activeDiversidadUnit, diversidadNacEnt]);

  const isAutoInsufficient = Boolean(
    activeDiversidadUnit?.autoIndCobertura.toLowerCase().includes('muestra insuficiente'),
  );

  const pueblosChartData = useMemo(() => {
    if (!activeDiversidadUnit) return [];
    const source =
      activeDiversidadUnit.topPueblos.length > 0
        ? activeDiversidadUnit.topPueblos
        : activeDiversidadUnit.cvegeo === '00' && diversidadManifest
          ? diversidadManifest.pueblosNacional.slice(0, 10)
          : [];
    return source.slice(0, 8).map((p) => ({
      pueblo: p.pueblo.length > 20 ? `${p.pueblo.slice(0, 19)}…` : p.pueblo,
      fullName: p.pueblo,
      lengua: p.lengua,
      pHogInd: p.pHogInd,
    }));
  }, [activeDiversidadUnit, diversidadManifest]);

  const directComparisonData = useMemo(() => {
    if (!stateDirectUnit) return [];
    const rows: Array<{
      metric: string;
      total: number | null;
      hli: number | null;
      afro: number | null;
    }> = [
      {
        metric: 'Analfabetismo 15+',
        total: stateDirectUnit.ctxPctAnalf,
        hli: stateDirectUnit.hliEduc?.pctAnalf ?? null,
        afro: stateDirectUnit.afroEduc?.pctAnalf ?? null,
      },
      {
        metric: 'PEA (12+ años)',
        total: stateDirectUnit.ctxPctPea,
        hli: stateDirectUnit.hliEcon?.pctPea ?? null,
        afro: stateDirectUnit.afroEcon?.pctPea ?? null,
      },
      {
        metric: 'Ocupación (% PEA)',
        total: stateDirectUnit.ctxPctOcup,
        hli: stateDirectUnit.hliEcon?.pctOcupDePea ?? null,
        afro: stateDirectUnit.afroEcon?.pctOcupDePea ?? null,
      },
    ];
    return rows;
  }, [stateDirectUnit]);

  const typologyRows = useMemo(() => {
    if (!diversidadManifest) return [];
    return typologyKind === 'indigena'
      ? diversidadManifest.typologyAggregatesIndigena
      : diversidadManifest.typologyAggregatesAfromexicana;
  }, [diversidadManifest, typologyKind]);

  if (!activeDiversidadUnit || !diversidadManifest) {
    return (
      <div className="p-4 text-xs text-slate-500">
        Cargando indicadores oficiales INPI 2020 e INEGI Diversidad Cultural...
      </div>
    );
  }

  const indTypologyColor =
    INPI_INDIGENA_TYPOLOGY_ORDER.find((t) => t.code === activeDiversidadUnit.tipoMunIndCode)?.color ??
    '#94a3b8';
  const afroTypologyColor =
    INPI_AFRO_TYPOLOGY_ORDER.find((t) => t.code === activeDiversidadUnit.tipoMunAfroCode)?.color ??
    '#94a3b8';

  const hasEic25 =
    activeDiversidadUnit.eic25PctAutoInd !== null ||
    activeDiversidadUnit.eic25PctHli !== null ||
    activeDiversidadUnit.eic25PctAfro !== null;

  return (
    <div className="space-y-4">
      {/* Header & Territorial Identity */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-[#0f4c5c]" />
              <span className="truncate">
                Perfil de diversidad cultural · CVEGEO{' '}
                <span className="font-mono text-slate-700">{activeDiversidadUnit.cvegeo}</span>
              </span>
            </div>
            <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900">
              {activeDiversidadUnit.name}
              {activeDiversidadUnit.entityName && activeDiversidadUnit.cvegeo.length === 5
                ? `, ${activeDiversidadUnit.entityName}`
                : ''}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Población total 2020:{' '}
              <span className="font-mono text-slate-700">{fmtInt(activeDiversidadUnit.pobTotal)}</span>
              {' · '}
              Población 3+ años:{' '}
              <span className="font-mono text-slate-700">{fmtInt(activeDiversidadUnit.pob3ymas)}</span>
            </p>
          </div>
          <Users className="h-4 w-4 shrink-0 text-slate-400" />
        </div>

        {/* Official INPI Municipal Typologies (only when municipal) */}
        {isMuniFocused && (
          <div className="mt-3 grid grid-cols-1 gap-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Tipología INPI indígena:</span>
              <span className="flex items-center gap-1.5 font-medium text-slate-900">
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: indTypologyColor }}
                />
                {activeDiversidadUnit.tipoMunIndLabel ?? 'N/D'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Tipología INPI afromexicana:</span>
              <span className="flex items-center gap-1.5 font-medium text-slate-900">
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: afroTypologyColor }}
                />
                {activeDiversidadUnit.tipoMunAfroLabel ?? 'N/D'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Explicit 4-Concept Separation Card (Strict Methodological Distinction) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Distinción conceptual oficial (2020)
            </h4>
            <p className="text-[11px] text-slate-500">
              Cuatro definiciones analíticas distintas — nunca equivalentes entre sí
            </p>
          </div>
          <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
        </div>

        <div className="mt-3 space-y-2">
          {/* 1. Criterio Lingüístico: Hablantes de lengua indígena 3+ */}
          <button
            type="button"
            onClick={() => setIndicatorCode('INPI_PCT_HLI')}
            className={`w-full rounded-md border p-2.5 text-left transition-colors ${
              activeIndicator.code === 'INPI_PCT_HLI' || activeIndicator.code === 'INPI_P3YM_HLI'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                1. Hablantes de lengua indígena (criterio lingüístico)
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#0f4c5c]">
                {fmtPct(activeDiversidadUnit.pctHli)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-slate-500">
              <span>
                Universo: 3+ años · INEGI Censo 2020:{' '}
                <strong className="font-mono text-slate-700">
                  {fmtInt(activeDiversidadUnit.p3ymHli)}
                </strong>{' '}
                hab.
              </span>
              <span>
                Monolingües: <strong className="font-mono text-slate-700">{fmtPct(activeDiversidadUnit.pctMonolingueDeHli)}</strong>
              </span>
            </div>
          </button>

          {/* 2. Criterio de Hogar Indígena (INPI / INEGI) */}
          <button
            type="button"
            onClick={() => setIndicatorCode('INPI_PCT_PHOG_IND')}
            className={`w-full rounded-md border p-2.5 text-left transition-colors ${
              activeIndicator.code === 'INPI_PCT_PHOG_IND' ||
              activeIndicator.code === 'INPI_PHOG_IND' ||
              activeIndicator.code === 'INPI_TIPOMUN_IND'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                2. Población indígena en hogares (criterio de hogar)
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#0f4c5c]">
                {fmtPct(activeDiversidadUnit.pctPHogInd)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-slate-500">
              <span>
                Universo: población total · INPI/INEGI 2020:{' '}
                <strong className="font-mono text-slate-700">
                  {fmtInt(activeDiversidadUnit.pHogInd)}
                </strong>{' '}
                hab.
              </span>
              <span>Incluye menores y no hablantes en hogar indígena</span>
            </div>
          </button>

          {/* 3. Criterio de Autoadscripción Indígena (Muestra Censal 2020 · IC 90%) */}
          <button
            type="button"
            onClick={() => setIndicatorCode('INPI_PCT_AUTO_IND')}
            className={`w-full rounded-md border p-2.5 text-left transition-colors ${
              activeIndicator.code === 'INPI_PCT_AUTO_IND' ||
              activeIndicator.code === 'INPI_AUTO_IND'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                3. Autoadscripción indígena (identidad cultural)
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#0f4c5c]">
                {isAutoInsufficient ? 'MI' : fmtPct(activeDiversidadUnit.pctAutoInd)}
              </span>
            </div>
            {isAutoInsufficient ? (
              <div className="mt-1 flex items-start gap-1 text-[10px] text-amber-800">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>
                  Muestra insuficiente (MI) en Cuestionario Ampliado 2020. No se imputa 0.
                </span>
              </div>
            ) : (
              <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span>
                    Universo: 3+ años · Muestra 2020:{' '}
                    <strong className="font-mono text-slate-700">
                      {fmtInt(activeDiversidadUnit.autoInd)}
                    </strong>{' '}
                    hab.
                  </span>
                  <span className="font-mono text-slate-600">
                    {activeDiversidadUnit.autoIndCobertura}
                  </span>
                </div>
                {activeDiversidadUnit.autoIndIcInf !== null &&
                  activeDiversidadUnit.autoIndIcSup !== null && (
                    <div className="font-mono text-[10px] text-slate-500">
                      IC 90%: [{fmtInt(activeDiversidadUnit.autoIndIcInf)} –{' '}
                      {fmtInt(activeDiversidadUnit.autoIndIcSup)}] · CV:{' '}
                      {fmtNum(activeDiversidadUnit.autoIndCv, 2)}%
                    </div>
                  )}
              </div>
            )}
          </button>

          {/* 4. Población Afromexicana o Afrodescendiente */}
          <button
            type="button"
            onClick={() => setIndicatorCode('INPI_PCT_POB_AFRO')}
            className={`w-full rounded-md border p-2.5 text-left transition-colors ${
              activeIndicator.code === 'INPI_PCT_POB_AFRO' ||
              activeIndicator.code === 'INPI_POB_AFRO' ||
              activeIndicator.code === 'INPI_TIPOMUN_AFRO'
                ? 'border-[#0f4c5c] bg-[#0f4c5c]/5'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-900">
                4. Población afromexicana o afrodescendiente
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#7c3aed]">
                {fmtPct(activeDiversidadUnit.pctPobAfro)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-slate-500">
              <span>
                Universo: población total · Censo 2020:{' '}
                <strong className="font-mono text-slate-700">
                  {fmtInt(activeDiversidadUnit.pobAfro)}
                </strong>{' '}
                hab.
              </span>
              <span>Autoadscripción censal universal</span>
            </div>
          </button>
        </div>

        <p className="mt-2.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
          <span>
            Cada criterio utiliza un universo poblacional e instrumento censal diferente (Básico vs.
            Muestra Ampliada). No deben sumarse ni interpretarse como sinónimos.
          </span>
        </p>
      </div>

      {/* Pueblos Indígenas (Catálogo INALI · INPI 2020) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Pueblos indígenas en hogares (INPI · INALI)
            </h4>
            <p className="text-[11px] text-slate-500">
              {fmtInt(activeDiversidadUnit.numPueblos)} pueblos registrados
              {activeDiversidadUnit.puebloDominante
                ? ` · Principal: ${activeDiversidadUnit.puebloDominante}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIndicatorCode('INPI_NUM_PUEBLOS')}
            className="text-[11px] font-medium text-[#0f4c5c] hover:underline"
          >
            Mapear #
          </button>
        </div>

        {pueblosChartData.length > 0 ? (
          <div className="mt-3 h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={pueblosChartData}
                layout="vertical"
                margin={{ top: 2, right: 16, left: 2, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickFormatter={(v) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1_000
                        ? `${Math.round(v / 1_000)}k`
                        : `${v}`
                  }
                />
                <YAxis
                  type="category"
                  dataKey="pueblo"
                  width={112}
                  tick={{ fontSize: 10, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(val: unknown) => [fmtInt(typeof val === 'number' ? val : null), 'Población en hogares']}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as { fullName?: string; lengua?: string } | undefined;
                    return row ? `${row.fullName} (Lengua: ${row.lengua})` : '';
                  }}
                  contentStyle={{
                    fontSize: '11px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                  }}
                />
                <Bar dataKey="pHogInd" radius={[0, 3, 3, 0]} barSize={14}>
                  {pueblosChartData.map((entry, idx) => (
                    <Cell key={entry.fullName} fill={idx === 0 ? '#0f4c5c' : '#2a7b88'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            No se registraron agrupaciones de pueblos indígenas con población en hogares en este territorio.
          </p>
        )}
      </div>

      {/* Condiciones Educativas, Económicas y de Vivienda */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900">
            Condiciones educativas, económicas y de vivienda
          </h4>
        </div>

        <div className="mt-2 flex items-center gap-1 border-b border-slate-200 pb-1.5">
          <button
            type="button"
            onClick={() => setSocioTab('directo_grupo')}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              socioTab === 'directo_grupo'
                ? 'bg-[#0f4c5c] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Directo por grupo (Estatal/Nac.)
          </button>
          <button
            type="button"
            onClick={() => setSocioTab('tipologia_inpi')}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              socioTab === 'tipologia_inpi'
                ? 'bg-[#0f4c5c] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Brechas por tipología INPI
          </button>
        </div>

        {socioTab === 'directo_grupo' && stateDirectUnit && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Referencia directa INEGI 2020:{' '}
                <strong className="text-slate-800">{stateDirectUnit.name}</strong>
              </span>
              {isMuniFocused && <span className="text-[10px]">Desglose estatal</span>}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[10px] font-medium uppercase text-slate-500">
                    <th className="py-1.5 pr-2">Indicador</th>
                    <th className="py-1.5 px-1.5 text-right">Total</th>
                    <th className="py-1.5 px-1.5 text-right text-[#0f4c5c]">HLI</th>
                    <th className="py-1.5 pl-1.5 text-right text-[#7c3aed]">Afro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {directComparisonData.map((r) => (
                    <tr key={r.metric}>
                      <td className="py-1.5 pr-2 font-sans text-slate-700">{r.metric}</td>
                      <td className="py-1.5 px-1.5 text-right text-slate-600">{fmtPct(r.total, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-semibold text-slate-900">
                        {fmtPct(r.hli, 1)}
                      </td>
                      <td className="py-1.5 pl-1.5 text-right font-semibold text-slate-900">
                        {fmtPct(r.afro, 1)}
                      </td>
                    </tr>
                  ))}
                  {stateDirectUnit.hliEduc && (
                    <tr>
                      <td className="py-1.5 pr-2 font-sans text-slate-700">
                        Analfabetismo mujeres 15+
                      </td>
                      <td className="py-1.5 px-1.5 text-right text-slate-400">—</td>
                      <td className="py-1.5 px-1.5 text-right font-semibold text-rose-700">
                        {fmtPct(stateDirectUnit.hliEduc.pctAnalfF, 1)}
                      </td>
                      <td className="py-1.5 pl-1.5 text-right font-semibold text-slate-900">
                        {fmtPct(stateDirectUnit.afroEduc?.pctAnalfF, 1)}
                      </td>
                    </tr>
                  )}
                  {stateDirectUnit.hliEduc && (
                    <tr>
                      <td className="py-1.5 pr-2 font-sans text-slate-700">
                        Analfabetismo hombres 15+
                      </td>
                      <td className="py-1.5 px-1.5 text-right text-slate-400">—</td>
                      <td className="py-1.5 px-1.5 text-right font-semibold text-slate-900">
                        {fmtPct(stateDirectUnit.hliEduc.pctAnalfM, 1)}
                      </td>
                      <td className="py-1.5 pl-1.5 text-right font-semibold text-slate-900">
                        {fmtPct(stateDirectUnit.afroEduc?.pctAnalfM, 1)}
                      </td>
                    </tr>
                  )}
                  {stateDirectUnit.hogIndCensal && (
                    <tr>
                      <td className="py-1.5 pr-2 font-sans text-slate-700">Hogares ampliados</td>
                      <td className="py-1.5 px-1.5 text-right text-slate-400">—</td>
                      <td className="py-1.5 px-1.5 text-right text-slate-800">
                        {fmtPct(stateDirectUnit.hogIndCensal.pctAmpliado, 1)}
                      </td>
                      <td className="py-1.5 pl-1.5 text-right text-slate-800">
                        {fmtPct(stateDirectUnit.hogAfroCensal?.pctAmpliado, 1)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Active Territory Housing & Education Context (ITER 2020) */}
            <div className="border-t border-slate-100 pt-2.5">
              <div className="text-[11px] font-medium text-slate-700">
                Contexto educativo y de vivienda del territorio ({activeDiversidadUnit.name})
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setIndicatorCode('CTX_GRAPROES')}
                  className="rounded border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-[#0f4c5c]"
                >
                  <div className="text-[10px] text-slate-500">Escolaridad promedio</div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {fmtNum(activeDiversidadUnit.ctxGraproes, 2)} años
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIndicatorCode('CTX_PCT_PISO_TIERRA')}
                  className="rounded border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-[#0f4c5c]"
                >
                  <div className="text-[10px] text-slate-500">Piso de tierra</div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {fmtPct(activeDiversidadUnit.ctxPctPisoTierra)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIndicatorCode('CTX_PCT_SIN_AGUA')}
                  className="rounded border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-[#0f4c5c]"
                >
                  <div className="text-[10px] text-slate-500">Sin agua entubada</div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {fmtPct(activeDiversidadUnit.ctxPctSinAgua)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIndicatorCode('CTX_PCT_SIN_DRENAJE')}
                  className="rounded border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-[#0f4c5c]"
                >
                  <div className="text-[10px] text-slate-500">Sin drenaje</div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {fmtPct(activeDiversidadUnit.ctxPctSinDrenaje)}
                  </div>
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-slate-500">
                Indicadores de vivienda corresponden al total del territorio (ITER 2020), no
                desagregados por pertenencia étnica a nivel municipal.
              </p>
            </div>
          </div>
        )}

        {socioTab === 'tipologia_inpi' && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Tasas ponderadas (Σ num / Σ den · 2,469 mun.)
              </span>
              <div className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setTypologyKind('indigena')}
                  className={`rounded px-1.5 py-0.5 font-medium ${
                    typologyKind === 'indigena' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Indígena
                </button>
                <button
                  type="button"
                  onClick={() => setTypologyKind('afromexicana')}
                  className={`rounded px-1.5 py-0.5 font-medium ${
                    typologyKind === 'afromexicana'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Afro
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-1.5 pr-1">Tipología INPI</th>
                    <th className="py-1.5 px-1 text-right">Mun.</th>
                    <th className="py-1.5 px-1 text-right">Analf.</th>
                    <th className="py-1.5 px-1 text-right">P.Tierra</th>
                    <th className="py-1.5 pl-1 text-right">S/Dren.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {typologyRows.map((row) => (
                    <tr key={row.code}>
                      <td className="py-1.5 pr-1 font-sans text-slate-700">
                        {row.label.replace('Municipio ', '').replace('con ', '')}
                      </td>
                      <td className="py-1.5 px-1 text-right text-slate-500">
                        {fmtInt(row.municipalityCount)}
                      </td>
                      <td className="py-1.5 px-1 text-right font-semibold text-slate-900">
                        {fmtPct(row.pctAnalf, 1)}
                      </td>
                      <td className="py-1.5 px-1 text-right text-slate-800">
                        {fmtPct(row.pctPisoTierra, 1)}
                      </td>
                      <td className="py-1.5 pl-1 text-right text-slate-800">
                        {fmtPct(row.pctSinDrenaje, 1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* EIC 2025 Probabilistic Survey Update */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Layers className="h-3.5 w-3.5 text-[#0f4c5c]" />
            <span>Actualización EIC 2025 (INEGI)</span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">Encuesta · IC 90%</span>
        </div>

        {activeDiversidadUnit.eic25Status === 'muestra_insuficiente' ? (
          <p className="mt-2 text-[11px] text-amber-800">
            MI — Muestra insuficiente en EIC 2025 para este municipio.
          </p>
        ) : hasEic25 ? (
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_PCT_AUTO_IND')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Autoadsc. ind.</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeDiversidadUnit.eic25PctAutoInd)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_PCT_HLI')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Hablantes 3+</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeDiversidadUnit.eic25PctHli)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIndicatorCode('EIC25_PCT_AFRO')}
              className="rounded border border-slate-200 bg-white p-2 text-left hover:border-[#0f4c5c]"
            >
              <div className="text-[10px] text-slate-500">Afromexicana</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {fmtPct(activeDiversidadUnit.eic25PctAfro)}
              </div>
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            Seleccione una entidad o municipio para consultar las estimaciones EIC 2025 (IC 90%).
          </p>
        )}

        <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
          <span>
            EIC 2025 corresponde a estimaciones por encuesta probabilística (IC 90%); conserve la
            separación frente a los conteos censales 2020.
          </span>
        </p>
      </div>

      {/* Comparative Modal Trigger */}
      <button
        type="button"
        onClick={() => setActiveModal('comparador-diversidad')}
        className="flex w-full items-center justify-between rounded-lg border border-[#0f4c5c] bg-[#0f4c5c] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#0b3a47]"
      >
        <span className="flex items-center gap-2">
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Explorador de 72 pueblos INALI, brechas y tabla
        </span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
