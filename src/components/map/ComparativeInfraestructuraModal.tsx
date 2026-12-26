import { useMemo, useState } from 'react';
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
import { Download, Search, ShieldAlert, X } from 'lucide-react';
import { FEDERAL_ENTITIES } from '../../config';
import { INFRA_STRAIGHT_LINE_DISCLAIMER, type InfraUnitRecord } from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface ComparativeInfraestructuraModalProps {
  state: GeoSocialState;
  onClose: () => void;
}

type ModalTab = 'comparador' | 'entidades' | 'municipios';
type SortField =
  | 'name'
  | 'pob'
  | 'saludTot'
  | 'saludX10k'
  | 'escTot'
  | 'escX1k'
  | 'ceUe'
  | 'cePo'
  | 'distHospKm'
  | 'covSalud5';

const COMPARE_COLORS = ['#0e4d64', '#b91c1c', '#1d4ed8', '#b45309'];

function fmtInt(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return Math.round(v).toLocaleString('es-MX');
}

function fmtDec(v: number | null | undefined, d = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtPct(v: number | null | undefined, d = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return `${fmtDec(v, d)}%`;
}

function fmtCeInt(u: InfraUnitRecord, v: number | null | undefined): string {
  if (typeof v === 'number' && Number.isFinite(v)) return fmtInt(v);
  return u.ceStatus === 'confidential' ? 'Confidencial (*)' : 'N/D';
}

function fmtCeDec(u: InfraUnitRecord, v: number | null | undefined, d = 1): string {
  if (typeof v === 'number' && Number.isFinite(v)) return fmtDec(v, d);
  return u.ceStatus === 'confidential' ? 'Confidencial (*)' : 'N/D';
}

export function ComparativeInfraestructuraModal({
  state,
  onClose,
}: ComparativeInfraestructuraModalProps) {
  const { infraNacEnt, infraMun, activeInfraUnit, selectTerritoryByCvegeo } = state;

  const [tab, setTab] = useState<ModalTab>('comparador');
  const [compareIds, setCompareIds] = useState<string[]>(() => {
    const init: string[] = [];
    if (activeInfraUnit && activeInfraUnit.cvegeo !== '00') {
      init.push(activeInfraUnit.cvegeo);
    }
    init.push('00');
    return init.slice(0, 4);
  });
  const [compareQuery, setCompareQuery] = useState('');
  const [munEntityFilter, setMunEntityFilter] = useState<string>(
    activeInfraUnit && activeInfraUnit.cveEnt !== '00' ? activeInfraUnit.cveEnt : '',
  );
  const [munSearch, setMunSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('ceUe');
  const [sortAsc, setSortAsc] = useState(false);

  const allUnitsMap = useMemo(() => {
    const m = new Map<string, InfraUnitRecord>();
    if (infraNacEnt) {
      for (const u of Object.values(infraNacEnt.units)) m.set(u.cvegeo, u);
    }
    if (infraMun) {
      for (const u of Object.values(infraMun.units)) m.set(u.cvegeo, u);
    }
    return m;
  }, [infraNacEnt, infraMun]);

  const compareUnits = useMemo(
    () =>
      compareIds
        .map((id) => allUnitsMap.get(id))
        .filter((u): u is InfraUnitRecord => Boolean(u)),
    [compareIds, allUnitsMap],
  );

  const compareSuggestions = useMemo(() => {
    const q = compareQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: InfraUnitRecord[] = [];
    for (const u of allUnitsMap.values()) {
      if (compareIds.includes(u.cvegeo)) continue;
      if (
        u.name.toLowerCase().includes(q) ||
        u.entityName.toLowerCase().includes(q) ||
        u.cvegeo.includes(q)
      ) {
        results.push(u);
        if (results.length >= 12) break;
      }
    }
    return results;
  }, [compareQuery, allUnitsMap, compareIds]);

  const entityRows = useMemo(() => {
    if (!infraNacEnt) return [];
    const rows: InfraUnitRecord[] = [];
    for (let i = 1; i <= 32; i++) {
      const k = String(i).padStart(2, '0');
      const u = infraNacEnt.units[k];
      if (u) rows.push(u);
    }
    return rows.sort((a, b) => (b.saludX10k ?? -1) - (a.saludX10k ?? -1));
  }, [infraNacEnt]);

  const municipalityRows = useMemo(() => {
    if (!infraMun) return [];
    const q = munSearch.trim().toLowerCase();
    const list = Object.values(infraMun.units).filter((u) => {
      if (munEntityFilter && u.cveEnt !== munEntityFilter) return false;
      if (q && !u.name.toLowerCase().includes(q) && !u.cvegeo.includes(q)) return false;
      return true;
    });

    const getVal = (u: InfraUnitRecord, f: SortField): number | string => {
      switch (f) {
        case 'name':
          return u.name;
        case 'pob':
          return u.pob ?? -1;
        case 'saludTot':
          return u.saludTot;
        case 'saludX10k':
          return u.saludX10k ?? -1;
        case 'escTot':
          return u.escTot;
        case 'escX1k':
          return u.escX1k ?? -1;
        case 'ceUe':
          return u.ceUe ?? -1;
        case 'cePo':
          return u.cePo ?? -1;
        case 'distHospKm':
          return u.distHospKm ?? 9999;
        case 'covSalud5':
          return u.covSalud?.[2] ?? -1;
      }
    };

    return list.sort((a, b) => {
      const va = getVal(a, sortField);
      const vb = getVal(b, sortField);
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortAsc ? va.localeCompare(vb, 'es') : vb.localeCompare(va, 'es');
      }
      return sortAsc ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
  }, [infraMun, munEntityFilter, munSearch, sortField, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'name' || field === 'distHospKm');
    }
  };

  const handleExportCsv = () => {
    const rows = tab === 'entidades' ? entityRows : municipalityRows;
    const headers = [
      'CVEGEO',
      'ENTIDAD',
      'NOMBRE',
      'POB_2020',
      'HOSPITALES_CLUES',
      'CLINICAS_CLUES',
      'SALUD_TOTAL_CLUES',
      'SALUD_X_10K_HAB',
      'ESCUELAS_SEP',
      'ESCUELAS_SEP_PUBLICAS',
      'ESCUELAS_SEP_PRIVADAS',
      'ESCUELAS_SEP_SOST_NO_ESP',
      'ESCUELAS_X_1K_HAB',
      'DENUE_COMERCIO',
      'DENUE_INDUSTRIA',
      'DENUE_SERVICIOS',
      'CE2024_ESTADO',
      'CE2024_UE',
      'CE2024_PERSONAL_OCUPADO',
      'CE2024_VACB_MDP',
      'DIST_MEDIA_HOSP_KM_LINEA_RECTA',
      'DIST_MEDIA_SALUD_KM_LINEA_RECTA',
      'DIST_MEDIA_ESC_KM_LINEA_RECTA',
      'COB_SALUD_5KM_PCT',
      'COB_HOSP_15KM_PCT',
      'COB_ESC_3KM_PCT',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((u) =>
        [
          `"${u.cvegeo}"`,
          `"${u.entityName.replace(/"/g, '""')}"`,
          `"${u.name.replace(/"/g, '""')}"`,
          u.pob ?? '',
          u.hosp,
          u.clin,
          u.saludTot,
          u.saludX10k ?? '',
          u.escTot,
          u.escPub,
          u.escPriv,
          u.escSostNoEsp ?? 0,
          u.escX1k ?? '',
          u.denCom,
          u.denInd,
          u.denServ,
          u.ceStatus ?? 'ok',
          u.ceUe ?? '',
          u.cePo ?? '',
          u.ceVacb ?? '',
          u.distHospKm ?? '',
          u.distSaludKm ?? '',
          u.distEscKm ?? '',
          u.covSalud?.[2] ?? '',
          u.covHosp?.[2] ?? '',
          u.covEsc?.[1] ?? '',
        ].join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geosocial_infraestructura_${tab}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const compareChartData = useMemo(() => {
    const metrics = [
      { key: 'Salud / 10k hab.', get: (u: InfraUnitRecord) => u.saludX10k },
      { key: 'Escuelas / 1k hab.', get: (u: InfraUnitRecord) => u.escX1k },
      { key: 'Dist. hospital (km)', get: (u: InfraUnitRecord) => u.distHospKm },
      { key: 'Dist. salud (km)', get: (u: InfraUnitRecord) => u.distSaludKm },
    ];
    return metrics.map((m) => {
      const row: Record<string, string | number | null> = { metric: m.key };
      compareUnits.forEach((u, idx) => {
        const val = m.get(u);
        row[`u${idx}`] = typeof val === 'number' && Number.isFinite(val) ? Number(val.toFixed(2)) : null;
      });
      return row;
    });
  }, [compareUnits]);

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5">
      <div className="flex h-[min(88vh,820px)] w-full max-w-6xl flex-col overflow-hidden rounded-md border border-slate-300 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Infraestructura, servicios y actividad económica — Comparador y tabla territorial
            </h2>
            <p className="text-[11px] text-slate-600">
              Fuentes oficiales: CLUES 2026-11 · SEP CCT (corte abierto 2018-02) · DENUE 11/2026 · Censos Económicos 2024 (ref. 2023) · ITER 2020
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar comparador de infraestructura"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 bg-white">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'comparador', label: 'Comparador territorial (hasta 4)' },
                { id: 'entidades', label: 'Entidades federativas (32)' },
                {
                  id: 'municipios',
                  label: `Tabla municipal (${Object.keys(infraMun?.units ?? {}).length.toLocaleString('es-MX')})`,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  tab === item.id
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab !== 'comparador' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-petrol-800" />
              Exportar CSV (UTF-8)
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{INFRA_STRAIGHT_LINE_DISCLAIMER}</span>
          </div>

          {tab === 'comparador' && (
            <div className="space-y-4">
              {/* Unit picker */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={compareQuery}
                    onChange={(e) => setCompareQuery(e.target.value)}
                    placeholder="Agregar entidad o municipio (nombre o CVEGEO)..."
                    disabled={compareIds.length >= 4}
                    className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-petrol-800 focus:outline-none disabled:bg-slate-50"
                  />
                  {compareSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded border border-slate-300 bg-white shadow-md">
                      {compareSuggestions.map((s) => (
                        <button
                          key={s.cvegeo}
                          type="button"
                          onClick={() => {
                            setCompareIds((prev) => [...prev, s.cvegeo].slice(0, 4));
                            setCompareQuery('');
                          }}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="truncate font-medium text-slate-900">
                            {s.name}
                            {s.cvegeo.length === 5 ? `, ${s.entityName}` : ''}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">{s.cvegeo}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {compareUnits.map((u, idx) => (
                    <span
                      key={u.cvegeo}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-800"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: COMPARE_COLORS[idx] }}
                      />
                      <span>
                        {u.name}
                        {u.cvegeo.length === 5 ? ` (${u.entityName.slice(0, 4)}.)` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCompareIds((prev) => prev.filter((id) => id !== u.cvegeo))
                        }
                        className="text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Comparative chart */}
              {compareUnits.length > 0 && (
                <div className="rounded border border-slate-200 bg-white p-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Comparativa de tasas y distancias medias en línea recta
                  </h3>
                  <div className="mt-2 h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={compareChartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#334155' }} />
                        <YAxis tick={{ fontSize: 10.5, fill: '#475569' }} />
                        <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '4px' }} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        {compareUnits.map((u, idx) => (
                          <Bar
                            key={u.cvegeo}
                            dataKey={`u${idx}`}
                            name={u.name}
                            fill={COMPARE_COLORS[idx]}
                            radius={[2, 2, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Side-by-side table */}
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-700">
                      <th className="px-3 py-2">Indicador</th>
                      {compareUnits.map((u) => (
                        <th key={u.cvegeo} className="px-3 py-2 text-right">
                          {u.name} ({u.cvegeo})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {[
                      { label: 'Población base (ITER 2020)', fn: (u: InfraUnitRecord) => fmtInt(u.pob) },
                      { label: 'Hospitales CLUES', fn: (u: InfraUnitRecord) => fmtInt(u.hosp) },
                      { label: 'Clínicas y CS CLUES', fn: (u: InfraUnitRecord) => fmtInt(u.clin) },
                      { label: 'Unidades salud / 10,000 hab.', fn: (u: InfraUnitRecord) => fmtDec(u.saludX10k, 2) },
                      { label: 'Escuelas activas SEP (CCT)', fn: (u: InfraUnitRecord) => fmtInt(u.escTot) },
                      { label: 'Escuelas / 1,000 hab.', fn: (u: InfraUnitRecord) => fmtDec(u.escX1k, 2) },
                      { label: 'Unidades económicas (CE 2024)', fn: (u: InfraUnitRecord) => fmtCeInt(u, u.ceUe) },
                      { label: 'Personal ocupado (CE 2024)', fn: (u: InfraUnitRecord) => fmtCeInt(u, u.cePo) },
                      { label: 'Valor agregado VACB (MDP)', fn: (u: InfraUnitRecord) => fmtCeDec(u, u.ceVacb, 1) },
                      { label: 'Comercio / Industria / Servicios (DENUE)', fn: (u: InfraUnitRecord) => `${fmtInt(u.denCom)} / ${fmtInt(u.denInd)} / ${fmtInt(u.denServ)}` },
                      { label: 'Dist. media hospital (km línea recta)', fn: (u: InfraUnitRecord) => fmtDec(u.distHospKm, 2) },
                      { label: 'Dist. media salud (km línea recta)', fn: (u: InfraUnitRecord) => fmtDec(u.distSaludKm, 2) },
                      { label: 'Dist. media escuela (km línea recta)', fn: (u: InfraUnitRecord) => fmtDec(u.distEscKm, 2) },
                      { label: 'Cobertura salud ≤ 5 km (%)', fn: (u: InfraUnitRecord) => fmtPct(u.covSalud?.[2], 1) },
                      { label: 'Cobertura hospital ≤ 15 km (%)', fn: (u: InfraUnitRecord) => fmtPct(u.covHosp?.[2], 1) },
                      { label: 'Cobertura escuela ≤ 3 km (%)', fn: (u: InfraUnitRecord) => fmtPct(u.covEsc?.[1], 1) },
                    ].map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-3 py-1.5 font-sans text-slate-700">{row.label}</td>
                        {compareUnits.map((u) => (
                          <td key={u.cvegeo} className="px-3 py-1.5 text-right text-slate-900">
                            {row.fn(u)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'entidades' && (
            <div className="space-y-4">
              <div className="rounded border border-slate-200 bg-white p-3">
                <h3 className="text-xs font-semibold text-slate-900">
                  Unidades de salud por cada 10,000 habitantes — 32 entidades federativas
                </h3>
                <div className="mt-2 h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={entityRows} margin={{ top: 6, right: 12, left: -12, bottom: 48 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="name"
                        interval={0}
                        angle={-45}
                        textAnchor="end"
                        tick={{ fontSize: 9.5, fill: '#334155' }}
                      />
                      <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                      <Tooltip
                        formatter={(val) => `${Number(val ?? 0).toFixed(2)} / 10,000 hab.`}
                        contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
                      />
                      <Bar dataKey="saludX10k" name="Salud / 10,000 hab." fill="#0f766e" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-700">
                      <th className="px-2.5 py-2">Entidad</th>
                      <th className="px-2.5 py-2 text-right">Hosp.</th>
                      <th className="px-2.5 py-2 text-right">Salud/10k</th>
                      <th className="px-2.5 py-2 text-right">Escuelas</th>
                      <th className="px-2.5 py-2 text-right">Esc./1k</th>
                      <th className="px-2.5 py-2 text-right">UE (CE 2024)</th>
                      <th className="px-2.5 py-2 text-right">Dist. Hosp (km)</th>
                      <th className="px-2.5 py-2 text-right">Cob. Salud ≤5km</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {entityRows.map((u) => (
                      <tr
                        key={u.cvegeo}
                        onClick={() => {
                          selectTerritoryByCvegeo(u.cvegeo);
                          onClose();
                        }}
                        className="hover:bg-petrol-50/50 cursor-pointer"
                      >
                        <td className="px-2.5 py-1.5 font-sans font-medium text-slate-900">
                          {u.cvegeo} · {u.name}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{fmtInt(u.hosp)}</td>
                        <td className="px-2.5 py-1.5 text-right font-semibold text-teal-800">
                          {fmtDec(u.saludX10k, 2)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{fmtInt(u.escTot)}</td>
                        <td className="px-2.5 py-1.5 text-right font-semibold text-blue-800">
                          {fmtDec(u.escX1k, 2)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{fmtCeInt(u, u.ceUe)}</td>
                        <td className="px-2.5 py-1.5 text-right">{fmtDec(u.distHospKm, 1)}</td>
                        <td className="px-2.5 py-1.5 text-right">
                          {fmtPct(u.covSalud?.[2], 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'municipios' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar municipios por entidad federativa"
                  value={munEntityFilter}
                  onChange={(e) => setMunEntityFilter(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="">Todas las entidades (32)</option>
                  {FEDERAL_ENTITIES.map((ent) => (
                    <option key={ent.cveEnt} value={ent.cveEnt}>
                      {ent.cveEnt} · {ent.name}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={munSearch}
                    onChange={(e) => setMunSearch(e.target.value)}
                    placeholder="Buscar municipio o CVEGEO..."
                    className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900"
                  />
                </div>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  {municipalityRows.length.toLocaleString('es-MX')} municipios
                </span>
              </div>

              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[10.5px] font-semibold text-slate-700">
                      {(
                        [
                          { f: 'name', lbl: 'Municipio', align: 'left' },
                          { f: 'pob', lbl: 'Pob. 2020', align: 'right' },
                          { f: 'saludTot', lbl: 'Salud', align: 'right' },
                          { f: 'saludX10k', lbl: 'Salud/10k', align: 'right' },
                          { f: 'escTot', lbl: 'Escuelas', align: 'right' },
                          { f: 'escX1k', lbl: 'Esc./1k', align: 'right' },
                          { f: 'ceUe', lbl: 'UE (CE 2024)', align: 'right' },
                          { f: 'cePo', lbl: 'Pers. Ocup.', align: 'right' },
                          { f: 'distHospKm', lbl: 'Dist. Hosp km', align: 'right' },
                          { f: 'covSalud5', lbl: 'Cob. ≤5km', align: 'right' },
                        ] as const
                      ).map((col) => (
                        <th
                          key={col.f}
                          onClick={() => handleSort(col.f)}
                          className={`px-2 py-2 cursor-pointer select-none hover:bg-slate-100 ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.lbl}
                          {sortField === col.f ? (sortAsc ? ' ↑' : ' ↓') : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {municipalityRows.slice(0, 250).map((u) => (
                      <tr
                        key={u.cvegeo}
                        onClick={() => {
                          selectTerritoryByCvegeo(u.cvegeo);
                          onClose();
                        }}
                        className="hover:bg-petrol-50/50 cursor-pointer"
                      >
                        <td className="px-2 py-1.5 font-sans text-slate-900">
                          <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                            {u.cvegeo}
                          </span>
                          <span className="font-medium">{u.name}</span>
                          {!munEntityFilter && (
                            <span className="ml-1 text-[10px] text-slate-500">
                              ({u.entityName})
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right">{fmtInt(u.pob)}</td>
                        <td className="px-2 py-1.5 text-right">{fmtInt(u.saludTot)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold text-teal-800">
                          {fmtDec(u.saludX10k, 1)}
                        </td>
                        <td className="px-2 py-1.5 text-right">{fmtInt(u.escTot)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold text-blue-800">
                          {fmtDec(u.escX1k, 2)}
                        </td>
                        <td className="px-2 py-1.5 text-right">{fmtCeInt(u, u.ceUe)}</td>
                        <td className="px-2 py-1.5 text-right">{fmtCeInt(u, u.cePo)}</td>
                        <td className="px-2 py-1.5 text-right">{fmtDec(u.distHospKm, 1)}</td>
                        <td className="px-2 py-1.5 text-right">{fmtPct(u.covSalud?.[2], 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {municipalityRows.length > 250 && (
                  <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
                    Mostrando primeros 250 municipios ordenados (filtra por entidad o exporta CSV
                    para obtener los {municipalityRows.length.toLocaleString('es-MX')} registros).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
