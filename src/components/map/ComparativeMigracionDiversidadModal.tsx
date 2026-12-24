import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  Globe2,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import {
  IIM_OFFICIAL_GRADE_ORDER,
  INPI_AFRO_TYPOLOGY_ORDER,
  INPI_INDIGENA_TYPOLOGY_ORDER,
  getIimGradeColor,
  type DiversidadUnitRecord,
  type MigracionUnitRecord,
} from '../../services/data';

interface Props {
  mode: 'migracion' | 'diversidad';
  state: GeoSocialState;
  onClose: () => void;
}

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

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escapeCell = (val: string | number | null | undefined) => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ComparativeMigracionDiversidadModal: React.FC<Props> = ({ mode, state, onClose }) => {
  const {
    migracionManifest,
    migracionNacEnt,
    migracionMun,
    migracionYear,
    diversidadManifest,
    diversidadNacEnt,
    diversidadMun,
    selectTerritoryByCvegeo,
  } = state;

  const [migTab, setMigTab] = useState<'comparador' | 'matriz_flujos' | 'tabla'>('comparador');
  const [divTab, setDivTab] = useState<'comparador' | 'pueblos' | 'brechas' | 'tabla'>('comparador');

  const [scopeLevel, setScopeLevel] = useState<'entidad' | 'municipio'>('entidad');
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>(
    mode === 'migracion' ? ['32', '11', '16', '20'] : ['20', '07', '31', '12'],
  );
  const [compareSearch, setCompareSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [transitionPeriod, setTransitionPeriod] = useState<'2010_2020' | '2000_2020'>('2010_2020');
  const [puebloSearch, setPuebloSearch] = useState('');
  const [sortCol, setSortCol] = useState<string>('default');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // All units for active scope level (Migración)
  const migUnits = useMemo<MigracionUnitRecord[]>(() => {
    if (scopeLevel === 'entidad') {
      if (!migracionNacEnt) return [];
      return Object.values(migracionNacEnt.units)
        .filter((u) => u.cvegeo !== '00')
        .sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
    }
    if (!migracionMun) return [];
    return Object.values(migracionMun.units);
  }, [scopeLevel, migracionNacEnt, migracionMun]);

  // All units for active scope level (Diversidad)
  const divUnits = useMemo<DiversidadUnitRecord[]>(() => {
    if (scopeLevel === 'entidad') {
      if (!diversidadNacEnt) return [];
      return Object.values(diversidadNacEnt.units)
        .filter((u) => u.cvegeo !== '00')
        .sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
    }
    if (!diversidadMun) return [];
    return Object.values(diversidadMun.units);
  }, [scopeLevel, diversidadNacEnt, diversidadMun]);

  // Search suggestions for comparator
  const compareSuggestions = useMemo(() => {
    const q = compareSearch.trim().toLowerCase();
    if (!q) return [];
    if (mode === 'migracion') {
      const pool: MigracionUnitRecord[] = [
        ...Object.values(migracionNacEnt?.units ?? {}).filter((u) => u.cvegeo !== '00'),
        ...Object.values(migracionMun?.units ?? {}),
      ];
      return pool
        .filter(
          (u) =>
            u.cvegeo.includes(q) ||
            u.name.toLowerCase().includes(q) ||
            (u.entityName?.toLowerCase().includes(q) ?? false),
        )
        .slice(0, 10)
        .map((u) => ({
          cvegeo: u.cvegeo,
          label: u.entityName && u.cvegeo.length === 5 ? `${u.name}, ${u.entityName}` : u.name,
        }));
    }
    const pool: DiversidadUnitRecord[] = [
      ...Object.values(diversidadNacEnt?.units ?? {}).filter((u) => u.cvegeo !== '00'),
      ...Object.values(diversidadMun?.units ?? {}),
    ];
    return pool
      .filter(
        (u) =>
          u.cvegeo.includes(q) ||
          u.name.toLowerCase().includes(q) ||
          (u.entityName?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 10)
      .map((u) => ({
        cvegeo: u.cvegeo,
        label: u.entityName && u.cvegeo.length === 5 ? `${u.name}, ${u.entityName}` : u.name,
      }));
  }, [compareSearch, mode, migracionNacEnt, migracionMun, diversidadNacEnt, diversidadMun]);

  const toggleCompareId = (cvegeo: string) => {
    setSelectedCompareIds((prev) => {
      if (prev.includes(cvegeo)) return prev.filter((id) => id !== cvegeo);
      if (prev.length >= 4) return [...prev.slice(1), cvegeo];
      return [...prev, cvegeo];
    });
  };

  const comparedMigUnits = useMemo<MigracionUnitRecord[]>(() => {
    return selectedCompareIds
      .map((id) => (id.length === 5 ? migracionMun?.units[id] : migracionNacEnt?.units[id]))
      .filter((u): u is MigracionUnitRecord => Boolean(u));
  }, [selectedCompareIds, migracionMun, migracionNacEnt]);

  const comparedDivUnits = useMemo<DiversidadUnitRecord[]>(() => {
    return selectedCompareIds
      .map((id) => (id.length === 5 ? diversidadMun?.units[id] : diversidadNacEnt?.units[id]))
      .filter((u): u is DiversidadUnitRecord => Boolean(u));
  }, [selectedCompareIds, diversidadMun, diversidadNacEnt]);

  // State net migration chart data (all 32 states)
  const stateNetMigrationChart = useMemo(() => {
    if (!migracionNacEnt) return [];
    return Object.values(migracionNacEnt.units)
      .filter((u) => u.cvegeo !== '00' && u.tasaNetaMigInt !== null && u.tasaNetaMigInt !== undefined)
      .map((u) => ({
        cvegeo: u.cvegeo,
        name: u.name.length > 18 ? `${u.name.slice(0, 17)}…` : u.name,
        fullName: u.name,
        tasa: Number((u.tasaNetaMigInt as number).toFixed(2)),
        saldo: u.saldoNeto15_20 ?? 0,
      }))
      .sort((a, b) => b.tasa - a.tasa);
  }, [migracionNacEnt]);

  // Filtered + sorted Migración table
  const filteredMigTable = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = migUnits.filter((u) => {
      if (gradeFilter !== 'ALL') {
        const g = migracionYear === 2000 ? u.gim2000 : migracionYear === 2010 ? u.gim2010 : u.gim2020;
        if (g !== gradeFilter) return false;
      }
      if (!q) return true;
      return (
        u.cvegeo.includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.entityName?.toLowerCase().includes(q) ?? false)
      );
    });
    const sorted = [...list].sort((a, b) => {
      let va = 0;
      let vb = 0;
      if (sortCol === 'remesas') {
        va = a.vivRem ?? -999;
        vb = b.vivRem ?? -999;
      } else if (sortCol === 'emig') {
        va = a.vivEmig ?? -999;
        vb = b.vivEmig ?? -999;
      } else if (sortCol === 'retorno') {
        va = a.vivRet ?? -999;
        vb = b.vivRet ?? -999;
      } else if (sortCol === 'dp2') {
        va = (migracionYear === 2000 ? a.iim2000 : migracionYear === 2010 ? a.iim2010 : a.iim2020) ?? 9999;
        vb = (migracionYear === 2000 ? b.iim2000 : migracionYear === 2010 ? b.iim2010 : b.iim2020) ?? 9999;
      } else {
        va = (migracionYear === 2000 ? a.lugar2000 : migracionYear === 2010 ? a.lugar2010 : a.lugar2020) ?? 9999;
        vb = (migracionYear === 2000 ? b.lugar2000 : migracionYear === 2010 ? b.lugar2010 : b.lugar2020) ?? 9999;
        return sortAsc ? vb - va : va - vb;
      }
      return sortAsc ? va - vb : vb - va;
    });
    return sorted;
  }, [migUnits, tableSearch, gradeFilter, migracionYear, sortCol, sortAsc]);

  // Filtered + sorted Diversidad table
  const filteredDivTable = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = divUnits.filter((u) => {
      if (gradeFilter !== 'ALL' && scopeLevel === 'municipio') {
        if (String(u.tipoMunIndCode ?? '') !== gradeFilter) return false;
      }
      if (!q) return true;
      return (
        u.cvegeo.includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.entityName?.toLowerCase().includes(q) ?? false) ||
        (u.puebloDominante?.toLowerCase().includes(q) ?? false)
      );
    });
    const sorted = [...list].sort((a, b) => {
      let va = 0;
      let vb = 0;
      if (sortCol === 'hli') {
        va = a.pctHli ?? -1;
        vb = b.pctHli ?? -1;
      } else if (sortCol === 'auto') {
        va = a.pctAutoInd ?? -1;
        vb = b.pctAutoInd ?? -1;
      } else if (sortCol === 'afro') {
        va = a.pctPobAfro ?? -1;
        vb = b.pctPobAfro ?? -1;
      } else if (sortCol === 'pueblos') {
        va = a.numPueblos;
        vb = b.numPueblos;
      } else {
        va = a.pctPHogInd ?? -1;
        vb = b.pctPHogInd ?? -1;
      }
      return sortAsc ? va - vb : vb - va;
    });
    return sorted;
  }, [divUnits, tableSearch, gradeFilter, scopeLevel, sortCol, sortAsc]);

  const filteredPueblos = useMemo(() => {
    const list = diversidadManifest?.pueblosNacional ?? [];
    const q = puebloSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.pueblo.toLowerCase().includes(q) || p.lengua.toLowerCase().includes(q),
    );
  }, [diversidadManifest, puebloSearch]);

  const handleSort = (col: string) => {
    if (sortCol === col) setSortAsc((prev) => !prev);
    else {
      setSortCol(col);
      setSortAsc(false);
    }
  };

  const handleSelectOnMap = (cvegeo: string) => {
    selectTerritoryByCvegeo(cvegeo);
    onClose();
  };

  const handleExportMigCsv = () => {
    const headers = [
      'CVEGEO',
      'Territorio',
      'Entidad',
      `Grado_IIM_${migracionYear}`,
      `IIM_DP2_${migracionYear}`,
      `Lugar_${migracionYear}`,
      'Viv_Remesas_Pct_2020',
      'Viv_Emigrantes_EUA_Pct_2020',
      'Viv_Retorno_Pct_2020',
      'Viv_Circulares_Pct_2020',
      'Nacidos_Otra_Ent_Pct_2020',
      'Residencia_Otra_Ent_2015_Pct',
      'EIC25_Hog_Remesas_Pct',
    ];
    const rows = filteredMigTable.map((u) => [
      u.cvegeo,
      u.name,
      u.entityName ?? u.name,
      migracionYear === 2000 ? u.gim2000 : migracionYear === 2010 ? u.gim2010 : u.gim2020,
      migracionYear === 2000 ? u.iim2000 : migracionYear === 2010 ? u.iim2010 : u.iim2020,
      migracionYear === 2000 ? u.lugar2000 : migracionYear === 2010 ? u.lugar2010 : u.lugar2020,
      u.vivRem,
      u.vivEmig,
      u.vivRet,
      u.vivCirc,
      u.pctNacOtroEnt,
      u.pctResOtroEnt15,
      u.eic25PctHogRemesas,
    ]);
    downloadCsv(`geosocial_migracion_conapo_${scopeLevel}_${migracionYear}.csv`, headers, rows);
  };

  const handleExportDivCsv = () => {
    const headers = [
      'CVEGEO',
      'Territorio',
      'Entidad',
      'Pob_Total_2020',
      'Hablantes_3ymas_Criterio_Linguistico',
      'Pct_Hablantes_3ymas',
      'Pob_Indigena_Hogares_INPI',
      'Pct_Pob_Indigena_Hogares',
      'Tipologia_INPI_Indigena',
      'Autoadscripcion_Indigena_3ymas_Muestra',
      'Pct_Autoadscripcion_Indigena',
      'Cobertura_Muestra_Autoadsc',
      'Pob_Afromexicana_2020',
      'Pct_Pob_Afromexicana',
      'Tipologia_INPI_Afromexicana',
      'Num_Pueblos_INALI',
      'Pueblo_Principal',
    ];
    const rows = filteredDivTable.map((u) => [
      u.cvegeo,
      u.name,
      u.entityName ?? u.name,
      u.pobTotal,
      u.p3ymHli,
      u.pctHli,
      u.pHogInd,
      u.pctPHogInd,
      u.tipoMunIndLabel ?? '',
      u.autoIndCobertura.toLowerCase().includes('muestra insuficiente') ? 'MI' : u.autoInd,
      u.autoIndCobertura.toLowerCase().includes('muestra insuficiente') ? 'MI' : u.pctAutoInd,
      u.autoIndCobertura,
      u.pobAfro,
      u.pctPobAfro,
      u.tipoMunAfroLabel ?? '',
      u.numPueblos,
      u.puebloDominante ?? '',
    ]);
    downloadCsv(`geosocial_diversidad_inpi_2020_${scopeLevel}.csv`, headers, rows);
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            {mode === 'migracion' ? (
              <Globe2 className="h-5 w-5 text-[#0f4c5c]" />
            ) : (
              <Users className="h-5 w-5 text-[#0f4c5c]" />
            )}
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {mode === 'migracion'
                  ? 'Comparador Territorial y Matriz de Intensidad Migratoria (CONAPO · INEGI)'
                  : 'Explorador de Diversidad Cultural, 72 Pueblos INALI y Brechas (INPI · INEGI)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {mode === 'migracion'
                  ? 'Índices de Intensidad Migratoria 2000–2020 (CONAPO) · Tabulados de Migración Censo 2020 · EIC 2025 (IC 90%)'
                  : 'Distinción estricta entre criterio lingüístico (HLI), criterio de hogar (INPI), autoadscripción (Muestra 2020) y población afromexicana'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900"
            aria-label="Cerrar comparador"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2.5">
          <div className="flex items-center gap-1">
            {mode === 'migracion' ? (
              <>
                {(
                  [
                    { id: 'comparador', label: 'Comparador territorial' },
                    { id: 'matriz_flujos', label: 'Matriz 2000–2020 y saldo estatal' },
                    { id: 'tabla', label: 'Tabla completa y descarga CSV' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMigTab(t.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      migTab === t.id
                        ? 'bg-[#0f4c5c] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                {(
                  [
                    { id: 'comparador', label: 'Comparador 4 conceptos' },
                    { id: 'pueblos', label: '72 Pueblos indígenas (INALI)' },
                    { id: 'brechas', label: 'Brechas por tipología INPI' },
                    { id: 'tabla', label: 'Tabla completa y descarga CSV' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDivTab(t.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      divTab === t.id
                        ? 'bg-[#0f4c5c] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </>
            )}
          </div>

          {((mode === 'migracion' && migTab === 'tabla') ||
            (mode === 'diversidad' && divTab === 'tabla')) && (
            <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setScopeLevel('entidad');
                  setGradeFilter('ALL');
                }}
                className={`rounded px-2.5 py-1 font-medium ${
                  scopeLevel === 'entidad' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                32 Entidades
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeLevel('municipio');
                  setGradeFilter('ALL');
                }}
                className={`rounded px-2.5 py-1 font-medium ${
                  scopeLevel === 'municipio' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                2,469 Municipios
              </button>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ================= MIGRACIÓN: COMPARADOR ================= */}
          {mode === 'migracion' && migTab === 'comparador' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full max-w-md">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={compareSearch}
                    onChange={(e) => setCompareSearch(e.target.value)}
                    placeholder="Buscar entidad o municipio por nombre o CVEGEO para comparar (máx. 4)..."
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c5c] focus:outline-none"
                  />
                  {compareSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-9 z-20 max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                      {compareSuggestions.map((s) => (
                        <button
                          key={s.cvegeo}
                          type="button"
                          onClick={() => {
                            toggleCompareId(s.cvegeo);
                            setCompareSearch('');
                          }}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <span className="text-slate-800">{s.label}</span>
                          <span className="font-mono text-[11px] text-slate-500">{s.cvegeo}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {comparedMigUnits.map((u) => (
                    <button
                      key={u.cvegeo}
                      type="button"
                      onClick={() => toggleCompareId(u.cvegeo)}
                      className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      <span className="font-medium">{u.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">{u.cvegeo}</span>
                      <X className="h-3 w-3 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>

              {comparedMigUnits.length > 0 && (
                <>
                  <div className="h-64 w-full rounded-lg border border-slate-200 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-slate-800">
                      Comparativo de dimensiones migratorias (% viviendas 2020 · CONAPO)
                    </div>
                    <ResponsiveContainer width="100%" height="88%">
                      <BarChart
                        data={comparedMigUnits.map((u) => ({
                          name: u.name.length > 18 ? `${u.name.slice(0, 17)}…` : u.name,
                          Remesas: u.vivRem ?? 0,
                          'Emigrantes EUA': u.vivEmig ?? 0,
                          Retorno: u.vivRet ?? 0,
                          Circulares: u.vivCirc ?? 0,
                        }))}
                        margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} />
                        <Tooltip formatter={(val: unknown) => fmtPct(typeof val === 'number' ? val : null)} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="Remesas" fill="#0f4c5c" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Emigrantes EUA" fill="#2b6cb0" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Retorno" fill="#d97706" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Circulares" fill="#64748b" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                          <th className="px-3 py-2">Indicador oficial</th>
                          {comparedMigUnits.map((u) => (
                            <th key={u.cvegeo} className="px-3 py-2 text-right">
                              <div>{u.name}</div>
                              <div className="font-mono text-[10px] font-normal text-slate-400">
                                {u.cvegeo}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Grado IIM 2020 (CONAPO)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right font-sans font-semibold text-slate-900">
                              <span
                                className="mr-1.5 inline-block h-2 w-2 rounded-full"
                                style={{ backgroundColor: getIimGradeColor(u.gim2020Code) }}
                              />
                              {u.gim2020 ?? 'N/D'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Evolución Grado (2000 → 2010 → 2020)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right font-sans text-[11px] text-slate-600">
                              {u.gim2000 ?? '—'} → {u.gim2010 ?? '—'} → {u.gim2020 ?? '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Índice IIM-DP2 2020 (menor = más intenso)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtNum(u.iim2020, 3)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Viviendas con remesas (%)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right font-semibold">{fmtPct(u.vivRem)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Viviendas con emigrantes a EUA (%)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtPct(u.vivEmig)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Viviendas con migrantes de retorno (%)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtPct(u.vivRet)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Nacidos en otra entidad (INEGI 2020 %)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtPct(u.pctNacOtroEnt)}</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">EIC 2025: Hogares con remesas (% · IC 90%)</td>
                          {comparedMigUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right text-slate-600">
                              {fmtPct(u.eic25PctHogRemesas)}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================= MIGRACIÓN: MATRIZ 2000-2020 & SALDO ESTATAL ================= */}
          {mode === 'migracion' && migTab === 'matriz_flujos' && migracionManifest && (
            <div className="space-y-5">
              {/* 6x6 Transition Matrix */}
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Matriz de transición municipal del Grado de Intensidad Migratoria (CONAPO)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Conteo exacto de municipios por cambio de grado oficial (filas = año inicial · columnas = 2020)
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTransitionPeriod('2010_2020')}
                      className={`rounded px-2.5 py-1 font-medium ${
                        transitionPeriod === '2010_2020' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      2010 → 2020
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransitionPeriod('2000_2020')}
                      className={`rounded px-2.5 py-1 font-medium ${
                        transitionPeriod === '2000_2020' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      2000 → 2020
                    </button>
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto">
                  {(() => {
                    const matrix =
                      transitionPeriod === '2010_2020'
                        ? migracionManifest.transition2010To2020
                        : migracionManifest.transition2000To2020;
                    const grades = IIM_OFFICIAL_GRADE_ORDER.map((g) => g.label);
                    return (
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                            <th className="px-3 py-2 text-left">
                              {transitionPeriod === '2010_2020' ? 'Grado 2010 ↓ / 2020 →' : 'Grado 2000 ↓ / 2020 →'}
                            </th>
                            {grades.map((g) => (
                              <th key={g} className="px-2.5 py-2 text-right font-semibold">
                                {g}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {grades.map((rowGrade) => (
                            <tr key={rowGrade}>
                              <td className="px-3 py-2 font-sans font-medium text-slate-800">{rowGrade}</td>
                              {grades.map((colGrade) => {
                                const val = matrix[rowGrade]?.[colGrade] ?? 0;
                                const isDiag = rowGrade === colGrade;
                                return (
                                  <td
                                    key={colGrade}
                                    className={`px-2.5 py-2 text-right ${
                                      isDiag
                                        ? 'bg-[#0f4c5c]/10 font-semibold text-[#0f4c5c]'
                                        : val > 0
                                          ? 'text-slate-700'
                                          : 'text-slate-300'
                                    }`}
                                  >
                                    {val > 0 ? val.toLocaleString('es-MX') : '0'}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </div>

              {/* 32 States Net Internal Migration Balance */}
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="text-xs font-semibold text-slate-900">
                  Tasa neta de migración interna estatal 2015–2020 (INEGI Censo 2020)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Positivo = entidad de atracción neta · Negativo = entidad de expulsión neta (población 5+ años)
                </p>
                <div className="mt-3 h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stateNetMigrationChart}
                      margin={{ top: 8, right: 16, left: 4, bottom: 56 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        interval={0}
                        height={72}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} />
                      <ReferenceLine y={0} stroke="#475569" strokeWidth={1.2} />
                      <Tooltip
                        formatter={(val: unknown, _name, item) => {
                          const row = item?.payload as { saldo?: number } | undefined;
                          return [
                            `${fmtPct(typeof val === 'number' ? val : null)} (Saldo: ${fmtInt(row?.saldo)})`,
                            'Tasa neta 2015–2020',
                          ];
                        }}
                      />
                      <Bar dataKey="tasa" radius={[2, 2, 0, 0]}>
                        {stateNetMigrationChart.map((entry) => (
                          <Cell
                            key={entry.cvegeo}
                            fill={entry.tasa >= 0 ? '#0f766e' : '#be123c'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ================= MIGRACIÓN: TABLA COMPLETA ================= */}
          {mode === 'migracion' && migTab === 'tabla' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Filtrar nombre o CVEGEO..."
                      className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
                    />
                  </div>
                  <select
                    value={gradeFilter}
                    onChange={(e) => setGradeFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="ALL">Todos los grados IIM ({migracionYear})</option>
                    {IIM_OFFICIAL_GRADE_ORDER.map((g) => (
                      <option key={g.code} value={g.label}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500">
                    {filteredMigTable.length.toLocaleString('es-MX')} registros
                  </span>
                  <button
                    type="button"
                    onClick={handleExportMigCsv}
                    className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                      <th className="px-2.5 py-2">CVEGEO</th>
                      <th className="px-2.5 py-2">Territorio</th>
                      <th className="px-2.5 py-2">Grado IIM {migracionYear}</th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('dp2')}
                      >
                        DP2 {migracionYear}
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('remesas')}
                      >
                        Remesas %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('emig')}
                      >
                        Emig. EUA %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('retorno')}
                      >
                        Retorno %
                      </th>
                      <th className="px-2.5 py-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredMigTable.slice(0, 200).map((u) => {
                      const grade =
                        migracionYear === 2000 ? u.gim2000 : migracionYear === 2010 ? u.gim2010 : u.gim2020;
                      const gCode =
                        migracionYear === 2000
                          ? u.gim2000Code
                          : migracionYear === 2010
                            ? u.gim2010Code
                            : u.gim2020Code;
                      const dp2 =
                        migracionYear === 2000 ? u.iim2000 : migracionYear === 2010 ? u.iim2010 : u.iim2020;
                      return (
                        <tr key={u.cvegeo} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5 text-slate-500">{u.cvegeo}</td>
                          <td className="px-2.5 py-1.5 font-sans font-medium text-slate-900">
                            {u.name}
                            {u.entityName && u.cvegeo.length === 5 && (
                              <span className="ml-1 font-normal text-slate-400">· {u.entityName}</span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 font-sans">
                            <span
                              className="mr-1.5 inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: getIimGradeColor(gCode) }}
                            />
                            {grade ?? 'N/D'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">{fmtNum(dp2, 3)}</td>
                          <td className="px-2.5 py-1.5 text-right font-semibold">{fmtPct(u.vivRem)}</td>
                          <td className="px-2.5 py-1.5 text-right">{fmtPct(u.vivEmig)}</td>
                          <td className="px-2.5 py-1.5 text-right">{fmtPct(u.vivRet)}</td>
                          <td className="px-2.5 py-1.5 text-right font-sans">
                            <button
                              type="button"
                              onClick={() => handleSelectOnMap(u.cvegeo)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0f4c5c] hover:underline"
                            >
                              <MapPin className="h-3 w-3" /> Ver
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredMigTable.length > 200 && (
                <p className="text-[11px] text-slate-500">
                  Mostrando los primeros 200 registros de {filteredMigTable.length.toLocaleString('es-MX')}.
                  Utilice el buscador o exporte la tabla completa en CSV.
                </p>
              )}
            </div>
          )}

          {/* ================= DIVERSIDAD: COMPARADOR 4 CONCEPTOS ================= */}
          {mode === 'diversidad' && divTab === 'comparador' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full max-w-md">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={compareSearch}
                    onChange={(e) => setCompareSearch(e.target.value)}
                    placeholder="Buscar entidad o municipio por nombre o CVEGEO (máx. 4)..."
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c5c] focus:outline-none"
                  />
                  {compareSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-9 z-20 max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                      {compareSuggestions.map((s) => (
                        <button
                          key={s.cvegeo}
                          type="button"
                          onClick={() => {
                            toggleCompareId(s.cvegeo);
                            setCompareSearch('');
                          }}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <span className="text-slate-800">{s.label}</span>
                          <span className="font-mono text-[11px] text-slate-500">{s.cvegeo}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {comparedDivUnits.map((u) => (
                    <button
                      key={u.cvegeo}
                      type="button"
                      onClick={() => toggleCompareId(u.cvegeo)}
                      className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      <span className="font-medium">{u.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">{u.cvegeo}</span>
                      <X className="h-3 w-3 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>

              {comparedDivUnits.length > 0 && (
                <>
                  <div className="h-64 w-full rounded-lg border border-slate-200 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-slate-800">
                      Comparativo separado de los 4 criterios poblacionales (%, 2020 — no equivalentes)
                    </div>
                    <ResponsiveContainer width="100%" height="88%">
                      <BarChart
                        data={comparedDivUnits.map((u) => ({
                          name: u.name.length > 18 ? `${u.name.slice(0, 17)}…` : u.name,
                          'Hablantes 3+ (Lingüístico)': u.pctHli ?? 0,
                          'Indígena en hogares (INPI)': u.pctPHogInd ?? 0,
                          'Autoadscripción 3+ (Muestra)': u.pctAutoInd ?? 0,
                          'Afromexicana (Total)': u.pctPobAfro ?? 0,
                        }))}
                        margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} />
                        <Tooltip formatter={(val: unknown) => fmtPct(typeof val === 'number' ? val : null)} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="Hablantes 3+ (Lingüístico)" fill="#0f4c5c" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Indígena en hogares (INPI)" fill="#2a9d8f" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Autoadscripción 3+ (Muestra)" fill="#d97706" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Afromexicana (Total)" fill="#7c3aed" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                          <th className="px-3 py-2">Criterio / indicador oficial (2020)</th>
                          {comparedDivUnits.map((u) => (
                            <th key={u.cvegeo} className="px-3 py-2 text-right">
                              <div>{u.name}</div>
                              <div className="font-mono text-[10px] font-normal text-slate-400">
                                {u.cvegeo}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">1. Hablantes de lengua indígena (3+ · Criterio lingüístico)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">
                              {fmtPct(u.pctHli)} <span className="text-[10px] text-slate-400">({fmtInt(u.p3ymHli)})</span>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">2. Población indígena en hogares (INPI · Total)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right font-semibold">
                              {fmtPct(u.pctPHogInd)} <span className="text-[10px] font-normal text-slate-400">({fmtInt(u.pHogInd)})</span>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">3. Autoadscripción indígena (3+ · Muestra IC 90%)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">
                              {u.autoIndCobertura.toLowerCase().includes('muestra insuficiente')
                                ? 'MI'
                                : `${fmtPct(u.pctAutoInd)} (${fmtInt(u.autoInd)})`}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">4. Población afromexicana o afrodescendiente (Total)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">
                              {fmtPct(u.pctPobAfro)} <span className="text-[10px] text-slate-400">({fmtInt(u.pobAfro)})</span>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Pueblos indígenas registrados (INALI)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">
                              {fmtInt(u.numPueblos)} · <span className="font-sans text-[11px] text-slate-600">{u.puebloDominante ?? '—'}</span>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Escolaridad promedio territorial (ITER 2020)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtNum(u.ctxGraproes, 2)} años</td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-slate-700">Viviendas con piso de tierra (ITER 2020 %)</td>
                          {comparedDivUnits.map((u) => (
                            <td key={u.cvegeo} className="px-3 py-2 text-right">{fmtPct(u.ctxPctPisoTierra)}</td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================= DIVERSIDAD: 72 PUEBLOS INDÍGENAS (INALI) ================= */}
          {mode === 'diversidad' && divTab === 'pueblos' && diversidadManifest && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Catálogo oficial de {diversidadManifest.pueblosCount} Pueblos Indígenas (INPI · INALI 2020)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Población indígena en hogares clasificada por agrupación lingüística (criterio de hogar INPI)
                  </p>
                </div>
                <div className="relative w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={puebloSearch}
                    onChange={(e) => setPuebloSearch(e.target.value)}
                    placeholder="Buscar pueblo o lengua..."
                    className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Pueblo indígena (INPI)</th>
                      <th className="px-3 py-2">Agrupación lingüística (INALI)</th>
                      <th className="px-3 py-2 text-right">Población en hogares (2020)</th>
                      <th className="px-3 py-2 text-right">% del total en hogares indígenas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPueblos.map((p, idx) => {
                      const share =
                        (p.pHogInd / diversidadManifest.nationalConceptualComparison.poblacionIndigenaEnHogares) *
                        100;
                      return (
                        <tr key={`${p.pueblo}-${idx}`} className="hover:bg-slate-50">
                          <td className="px-3 py-1.5 font-mono text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-1.5 font-medium text-slate-900">{p.pueblo}</td>
                          <td className="px-3 py-1.5 text-slate-600">{p.lengua}</td>
                          <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {fmtInt(p.pHogInd)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-600">
                            {share.toFixed(2)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= DIVERSIDAD: BRECHAS POR TIPOLOGÍA INPI ================= */}
          {mode === 'diversidad' && divTab === 'brechas' && diversidadManifest && (
            <div className="space-y-5">
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="text-xs font-semibold text-slate-900">
                  Brechas educativas, económicas y de vivienda por tipología municipal oficial INPI (Indígena · 2020)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Agregación ponderada exacta (Σ numeradores / Σ denominadores ITER 2020) sobre los 2,469 municipios — sin promediar porcentajes.
                </p>

                <div className="mt-3 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={diversidadManifest.typologyAggregatesIndigena.map((r) => ({
                        name: r.label.replace('Municipio ', '').replace('con ', ''),
                        Analfabetismo: r.pctAnalf ?? 0,
                        'Piso de tierra': r.pctPisoTierra ?? 0,
                        'Sin agua entubada': r.pctSinAgua ?? 0,
                        'Sin drenaje': r.pctSinDrenaje ?? 0,
                      }))}
                      margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#334155' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v) => `${v}%`} />
                      <Tooltip formatter={(val: unknown) => fmtPct(typeof val === 'number' ? val : null)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="Analfabetismo" fill="#0f4c5c" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Piso de tierra" fill="#d97706" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Sin agua entubada" fill="#2b6cb0" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Sin drenaje" fill="#be123c" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                        <th className="px-2.5 py-2">Tipología INPI (Indígena)</th>
                        <th className="px-2.5 py-2 text-right">Municipios</th>
                        <th className="px-2.5 py-2 text-right">Pob. Total</th>
                        <th className="px-2.5 py-2 text-right">Escolaridad</th>
                        <th className="px-2.5 py-2 text-right">Analfab.</th>
                        <th className="px-2.5 py-2 text-right">PEA</th>
                        <th className="px-2.5 py-2 text-right">Piso tierra</th>
                        <th className="px-2.5 py-2 text-right">Sin drenaje</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {diversidadManifest.typologyAggregatesIndigena.map((r) => (
                        <tr key={r.code}>
                          <td className="px-2.5 py-2 font-sans font-medium text-slate-900">{r.label}</td>
                          <td className="px-2.5 py-2 text-right">{fmtInt(r.municipalityCount)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtInt(r.pobTotal)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtNum(r.graproes, 2)}</td>
                          <td className="px-2.5 py-2 text-right font-semibold">{fmtPct(r.pctAnalf)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtPct(r.pctPea)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtPct(r.pctPisoTierra)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtPct(r.pctSinDrenaje)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="text-xs font-semibold text-slate-900">
                  Tipología municipal oficial INPI · Presencia Afromexicana (2020)
                </h3>
                <div className="mt-2.5 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                        <th className="px-2.5 py-2">Tipología INPI (Afromexicana)</th>
                        <th className="px-2.5 py-2 text-right">Municipios</th>
                        <th className="px-2.5 py-2 text-right">Pob. Afro</th>
                        <th className="px-2.5 py-2 text-right">Escolaridad</th>
                        <th className="px-2.5 py-2 text-right">Analfab.</th>
                        <th className="px-2.5 py-2 text-right">Piso tierra</th>
                        <th className="px-2.5 py-2 text-right">Sin drenaje</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {diversidadManifest.typologyAggregatesAfromexicana.map((r) => (
                        <tr key={r.code}>
                          <td className="px-2.5 py-2 font-sans font-medium text-slate-900">{r.label}</td>
                          <td className="px-2.5 py-2 text-right">{fmtInt(r.municipalityCount)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtInt(r.pobAfro)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtNum(r.graproes, 2)}</td>
                          <td className="px-2.5 py-2 text-right font-semibold">{fmtPct(r.pctAnalf)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtPct(r.pctPisoTierra)}</td>
                          <td className="px-2.5 py-2 text-right">{fmtPct(r.pctSinDrenaje)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= DIVERSIDAD: TABLA COMPLETA ================= */}
          {mode === 'diversidad' && divTab === 'tabla' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Filtrar nombre, CVEGEO o pueblo..."
                      className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
                    />
                  </div>
                  {scopeLevel === 'municipio' && (
                    <select
                      value={gradeFilter}
                      onChange={(e) => setGradeFilter(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <option value="ALL">Todas las tipologías INPI indígena</option>
                      {INPI_INDIGENA_TYPOLOGY_ORDER.map((t) => (
                        <option key={t.code} value={String(t.code)}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500">
                    {filteredDivTable.length.toLocaleString('es-MX')} registros
                  </span>
                  <button
                    type="button"
                    onClick={handleExportDivCsv}
                    className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                      <th className="px-2.5 py-2">CVEGEO</th>
                      <th className="px-2.5 py-2">Territorio</th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('hli')}
                      >
                        HLI 3+ %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('default')}
                      >
                        Hog. Ind. %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('auto')}
                      >
                        Autoadsc. 3+ %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('afro')}
                      >
                        Afro %
                      </th>
                      <th
                        className="cursor-pointer px-2.5 py-2 text-right hover:text-[#0f4c5c]"
                        onClick={() => handleSort('pueblos')}
                      >
                        Pueblos
                      </th>
                      <th className="px-2.5 py-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredDivTable.slice(0, 200).map((u) => {
                      const isMi = u.autoIndCobertura.toLowerCase().includes('muestra insuficiente');
                      return (
                        <tr key={u.cvegeo} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5 text-slate-500">{u.cvegeo}</td>
                          <td className="px-2.5 py-1.5 font-sans font-medium text-slate-900">
                            {u.name}
                            {u.entityName && u.cvegeo.length === 5 && (
                              <span className="ml-1 font-normal text-slate-400">· {u.entityName}</span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">{fmtPct(u.pctHli)}</td>
                          <td className="px-2.5 py-1.5 text-right font-semibold">{fmtPct(u.pctPHogInd)}</td>
                          <td className={`px-2.5 py-1.5 text-right ${isMi ? 'text-amber-700 font-semibold' : ''}`}>
                            {isMi ? 'MI' : fmtPct(u.pctAutoInd)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">{fmtPct(u.pctPobAfro)}</td>
                          <td className="px-2.5 py-1.5 text-right">{fmtInt(u.numPueblos)}</td>
                          <td className="px-2.5 py-1.5 text-right font-sans">
                            <button
                              type="button"
                              onClick={() => handleSelectOnMap(u.cvegeo)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0f4c5c] hover:underline"
                            >
                              <MapPin className="h-3 w-3" /> Ver
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredDivTable.length > 200 && (
                <p className="text-[11px] text-slate-500">
                  Mostrando los primeros 200 registros de {filteredDivTable.length.toLocaleString('es-MX')}.
                  Utilice el buscador o exporte la tabla completa en CSV.
                </p>
              )}
              {scopeLevel === 'municipio' && (
                <p className="text-[11px] text-slate-500">
                  Nota de confidencialidad y precisión: <strong>MI</strong> indica muestra insuficiente en el
                  Cuestionario Ampliado 2020 (Seybaplaya 04012, Honduras de la Sierra 07125 y La Magdalena
                  Tlaltelulco 29048).
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
