import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpDown, Download, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface ComparativeDistribucionModalProps {
  state: GeoSocialState;
  onClose: () => void;
}

type SortKey = 'name' | 'popA' | 'popB' | 'deltaPct' | 'densA' | 'habPctA';

export function ComparativeDistribucionModal({
  state,
  onClose,
}: ComparativeDistribucionModalProps) {
  const { distribucionBundle, distribucionLayerId, setDistribucionLayerId } = state;

  const layersWithBaselines = useMemo(() => {
    if (!distribucionBundle) return [];
    return distribucionBundle.manifest.layers.filter(
      (l) => (distribucionBundle.stateBaselines.byLayer[l.id]?.length ?? 0) > 0,
    );
  }, [distribucionBundle]);

  const defaultLayerA =
    layersWithBaselines.find((l) => l.id === distribucionLayerId)?.id ??
    layersWithBaselines[0]?.id ??
    '';

  const defaultLayerB =
    layersWithBaselines.find((l) => l.id === 'ghspop_r2023a_2025_30ss' && l.id !== defaultLayerA)
      ?.id ??
    layersWithBaselines.find((l) => l.id !== defaultLayerA)?.id ??
    defaultLayerA;

  const [layerAId, setLayerAId] = useState<string>(defaultLayerA);
  const [layerBId, setLayerBId] = useState<string>(defaultLayerB);
  const [sortKey, setSortKey] = useState<SortKey>('popA');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const layerA = layersWithBaselines.find((l) => l.id === layerAId) ?? layersWithBaselines[0];
  const layerB = layersWithBaselines.find((l) => l.id === layerBId) ?? layersWithBaselines[0];

  const rows = useMemo(() => {
    if (!distribucionBundle || !layerA || !layerB) return [];
    const listA = distribucionBundle.stateBaselines.byLayer[layerA.id] ?? [];
    const listB = distribucionBundle.stateBaselines.byLayer[layerB.id] ?? [];
    const mapB = new Map(listB.map((r) => [r.cvegeo, r]));

    const combined = listA.map((a) => {
      const b = mapB.get(a.cvegeo);
      const popA = a.estimatedPopulation;
      const popB = b?.estimatedPopulation ?? 0;
      const deltaAbs = popB - popA;
      const deltaPct = popA > 0 ? ((popB - popA) / popA) * 100 : 0;
      return {
        cvegeo: a.cvegeo,
        name: a.name,
        areaKm2: a.areaKm2,
        popA,
        popB,
        deltaAbs,
        deltaPct,
        densA: a.densityPerKm2,
        densB: b?.densityPerKm2 ?? 0,
        habPctA: a.inhabitedAreaPct,
        habPctB: b?.inhabitedAreaPct ?? 0,
      };
    });

    combined.sort((x, y) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'name') return x.name.localeCompare(y.name, 'es') * mul;
      return ((x[sortKey] as number) - (y[sortKey] as number)) * mul;
    });
    return combined;
  }, [distribucionBundle, layerA, layerB, sortKey, sortDir]);

  const topChartRows = useMemo(() => {
    return [...rows]
      .sort((a, b) => b.popA - a.popA)
      .slice(0, 12)
      .map((r) => ({
        entidad: r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name,
        fullName: r.name,
        capaA: Math.round(r.popA),
        capaB: Math.round(r.popB),
      }));
  }, [rows]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    if (!layerA || !layerB || rows.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      '# GeoSOCIAL México — Comparador estatal de distribución poblacional modelada (WorldPop / GHS-POP)',
      `# Capa A,${esc(`${layerA.provider} · ${layerA.productLabel} (${layerA.year}, ${layerA.unitLabel})`)}`,
      `# Capa B,${esc(`${layerB.provider} · ${layerB.productLabel} (${layerB.year}, ${layerB.unitLabel})`)}`,
      '# Aviso,"Estimaciones poblacionales modeladas con ponderación fraccional de píxeles; no equivalen a conteos censales directos del INEGI."',
      '',
      'CVE_ENT,Entidad,Superficie_km2,Pob_Est_A,Densidad_A_hab_km2,Sup_Habitada_A_pct,Pob_Est_B,Densidad_B_hab_km2,Sup_Habitada_B_pct,Diferencia_Abs_B_vs_A,Diferencia_Pct_B_vs_A',
      ...rows.map((r) =>
        [
          esc(r.cvegeo),
          esc(r.name),
          r.areaKm2.toFixed(2),
          Math.round(r.popA),
          r.densA.toFixed(2),
          r.habPctA.toFixed(2),
          Math.round(r.popB),
          r.densB.toFixed(2),
          r.habPctB.toFixed(2),
          Math.round(r.deltaAbs),
          r.deltaPct.toFixed(2),
        ].join(','),
      ),
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + header], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geosocial_comparador_distribucion_${layerA.id}_vs_${layerB.id}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  if (!distribucionBundle || !layerA || !layerB) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Comparador estatal de distribución espacial de la población"
    >
      <div className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-petrol-950 px-4 py-3 text-white">
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate">
              Comparador estatal — Distribución espacial de la población (WorldPop · GHS-POP)
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              Estadísticas zonales exactas por entidad federativa con ponderación fraccional de píxeles
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar comparador"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/20 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="panel-scroll flex-1 overflow-y-auto p-4 space-y-4">
          {/* Disclaimer */}
          <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Estimaciones poblacionales modeladas:</strong> los valores comparan cuadrículas demográficas oficiales de WorldPop y Copernicus GHS-POP (no constituyen conteos censales directos del INEGI).
            </span>
          </div>

          {/* Layer A vs Layer B selectors */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-petrol-900">Capa base (A)</label>
                <button
                  type="button"
                  onClick={() => setDistribucionLayerId(layerA.id)}
                  className="text-[10px] font-semibold text-petrol-800 hover:underline cursor-pointer"
                >
                  Activar en mapa
                </button>
              </div>
              <select
                value={layerA.id}
                onChange={(e) => setLayerAId(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {layersWithBaselines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.provider} · {l.productLabel} ({l.year}) — {l.unitLabel}
                  </option>
                ))}
              </select>
              <div className="text-[10px] text-slate-600 font-mono tabular-nums">
                Nacional: {Math.round(layerA.nationalSummary.estimatedPopulation).toLocaleString('es-MX')} hab. ·{' '}
                {layerA.nationalSummary.densityPerKm2.toFixed(1)} hab./km² ·{' '}
                {layerA.nationalSummary.inhabitedAreaPct.toFixed(1)}% hab.
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-sci-green-800">Capa de contraste (B)</label>
                <button
                  type="button"
                  onClick={() => setDistribucionLayerId(layerB.id)}
                  className="text-[10px] font-semibold text-sci-green-800 hover:underline cursor-pointer"
                >
                  Activar en mapa
                </button>
              </div>
              <select
                value={layerB.id}
                onChange={(e) => setLayerBId(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {layersWithBaselines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.provider} · {l.productLabel} ({l.year}) — {l.unitLabel}
                  </option>
                ))}
              </select>
              <div className="text-[10px] text-slate-600 font-mono tabular-nums">
                Nacional: {Math.round(layerB.nationalSummary.estimatedPopulation).toLocaleString('es-MX')} hab. ·{' '}
                {layerB.nationalSummary.densityPerKm2.toFixed(1)} hab./km² ·{' '}
                {layerB.nationalSummary.inhabitedAreaPct.toFixed(1)}% hab.
              </div>
            </div>
          </div>

          {/* Chart: Top 12 states comparison */}
          <div className="rounded-md border border-slate-200 bg-white p-3">
            <h3 className="text-xs font-bold text-slate-900 mb-2">
              Comparación de población estimada modelada — 12 entidades más pobladas
            </h3>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topChartRows} margin={{ top: 8, right: 12, left: 8, bottom: 26 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="entidad"
                    tick={{ fontSize: 10, fill: '#334155' }}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#475569' }}
                    tickFormatter={(v) => `${(Number(v) / 1e6).toFixed(1)}M`}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      `${Number(val).toLocaleString('es-MX')} hab.`,
                      name === 'capaA'
                        ? `A: ${layerA.provider} ${layerA.year}`
                        : `B: ${layerB.provider} ${layerB.year}`,
                    ]}
                    contentStyle={{ fontSize: '11px', borderColor: '#cbd5e1', borderRadius: '6px' }}
                  />
                  <Legend
                    formatter={(value) =>
                      value === 'capaA'
                        ? `A: ${layerA.provider} ${layerA.year}`
                        : `B: ${layerB.provider} ${layerB.year}`
                    }
                    wrapperStyle={{ fontSize: '11px' }}
                  />
                  <Bar dataKey="capaA" fill="#0e4d64" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="capaB" fill="#0f766e" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Full 32-state sortable table */}
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Entidad federativa</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('popA')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Pob. est. A</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('densA')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Dens. A</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('habPctA')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Hab. A (%)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('popB')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Pob. est. B</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('deltaPct')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-petrol-900"
                    >
                      <span>Dif. B vs A (%)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {rows.map((r) => (
                  <tr key={r.cvegeo} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-sans font-medium text-slate-900">
                      <span className="mr-1.5 font-mono text-[10px] text-slate-400">{r.cvegeo}</span>
                      {r.name}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-slate-900">
                      {Math.round(r.popA).toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-slate-700">
                      {r.densA.toFixed(1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-sci-green-800">
                      {r.habPctA.toFixed(1)}%
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-slate-900">
                      {Math.round(r.popB).toLocaleString('es-MX')}
                    </td>
                    <td
                      className={`px-2.5 py-1.5 text-right font-semibold ${
                        r.deltaPct > 0.5
                          ? 'text-sci-green-700'
                          : r.deltaPct < -0.5
                            ? 'text-amber-800'
                            : 'text-slate-600'
                      }`}
                    >
                      {r.deltaPct >= 0 ? '+' : ''}
                      {r.deltaPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
