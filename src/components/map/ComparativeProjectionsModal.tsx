import { useEffect, useMemo, useState } from 'react';
import {
  buildMunicipalProjectionSummaries,
  extractUnitPyramid,
  getProjectionPhase,
  getProjectionPhaseShortLabel,
  PROJECTIONS_MAX_YEAR,
  PROJECTIONS_MIN_YEAR,
  PROJECTIONS_RECONSTRUCTED_CUTOFF,
} from '../../services/data/conapoProjectionsLoader';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface ComparativeProjectionsModalProps {
  state: GeoSocialState;
}

type ModalTab = 'municipios' | 'piramides' | 'contraste' | 'tabla';
type SortKey =
  | 'pobActive'
  | 'pob1990'
  | 'pob2020'
  | 'pob2040'
  | 'growthPct'
  | 'growthTmac'
  | 'densityActive';

const LINE_COLORS = ['#0e4d64', '#b45309', '#1b7a56', '#7c2d12', '#334155'];
const DEFAULT_SAMPLE_MUNIS = ['02004', '09007', '14039', '19039'];

function formatCompact(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toLocaleString('es-MX', { maximumFractionDigits: 0 });
}

function formatSigned(val: number | null, suffix = '', digits = 1): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  return `${val > 0 ? '+' : ''}${val.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

export function ComparativeProjectionsModal({ state }: ComparativeProjectionsModalProps) {
  const {
    projectionsManifest,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsMunPobSeries,
    projectionsStatePyramidsByEnt,
    ensureProjectionStatePyramids,
    projectionYear,
    setProjectionYear,
    projectionGrowthFromYear,
    setProjectionGrowthFromYear,
    projectionGrowthToYear,
    setProjectionGrowthToYear,
    projectionFocusUnit,
    selectedUnitProjectionSeries,
    selectedUnitCensusVsProjection,
    ensureAllHistoricalMuniYears,
    historicalMuniByYear,
    areaKm2Lookup,
    setSelectedCvegeo,
    setActiveModal,
  } = state;

  const [activeTab, setActiveTab] = useState<ModalTab>('municipios');
  const [chartScale, setChartScale] = useState<'absolute' | 'index1990' | 'index2020'>('index1990');
  const [searchMuniQuery, setSearchMuniQuery] = useState('');
  const [selectedMunis, setSelectedMunis] = useState<string[]>(() => {
    const initial: string[] = [];
    if (projectionFocusUnit.level === 'municipio' && projectionFocusUnit.cvegeo.length === 5) {
      initial.push(projectionFocusUnit.cvegeo);
    }
    for (const c of DEFAULT_SAMPLE_MUNIS) {
      if (!initial.includes(c) && initial.length < 4) initial.push(c);
    }
    return initial;
  });

  // Table state
  const [tableEntityFilter, setTableEntityFilter] = useState<string>('');
  const [tableSearch, setTableSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('growthPct');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [loadingMuniCensus, setLoadingMuniCensus] = useState(false);

  // Lazily ensure pyramid state files for the first two selected municipalities
  useEffect(() => {
    const targets = selectedMunis.slice(0, 2);
    for (const cve of targets) {
      if (cve.length === 5) {
        void ensureProjectionStatePyramids(cve.slice(0, 2));
      }
    }
  }, [selectedMunis, ensureProjectionStatePyramids]);

  // Also ensure pyramid for focused municipality when viewing Pyramids tab
  useEffect(() => {
    if (projectionFocusUnit.level === 'municipio' && projectionFocusUnit.cvegeo.length === 5) {
      void ensureProjectionStatePyramids(projectionFocusUnit.cvegeo.slice(0, 2));
    }
  }, [projectionFocusUnit, ensureProjectionStatePyramids]);

  const areaRecordsForBuilder = useMemo(() => {
    const map: Record<string, { areaKm2: number }> = {};
    for (const [k, v] of Object.entries(areaKm2Lookup)) {
      if (typeof v === 'number' && v > 0) map[k] = { areaKm2: v };
    }
    return map;
  }, [areaKm2Lookup]);

  const allMunSummaries = useMemo(() => {
    if (!projectionsNacEnt || !projectionsMunIndex || !projectionsMunPobSeries) return [];
    return buildMunicipalProjectionSummaries({
      activeYear: projectionYear,
      growthFromYear: projectionGrowthFromYear,
      growthToYear: projectionGrowthToYear,
      nacEnt: projectionsNacEnt,
      munIndex: projectionsMunIndex,
      munPobSeries: projectionsMunPobSeries,
      municipalityAreasKm2: areaRecordsForBuilder,
    });
  }, [
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsMunPobSeries,
    areaRecordsForBuilder,
  ]);

  const summaryByCve = useMemo(() => {
    const map = new Map<string, (typeof allMunSummaries)[number]>();
    for (const s of allMunSummaries) map.set(s.cvegeo, s);
    return map;
  }, [allMunSummaries]);

  const selectedSummaries = useMemo(
    () =>
      selectedMunis
        .map((cve) => summaryByCve.get(cve))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [selectedMunis, summaryByCve],
  );

  const searchCandidates = useMemo(() => {
    const q = searchMuniQuery.trim().toLowerCase();
    if (!q) return [];
    return allMunSummaries
      .filter(
        (m) =>
          !selectedMunis.includes(m.cvegeo) &&
          (m.name.toLowerCase().includes(q) ||
            m.entityName.toLowerCase().includes(q) ||
            m.cvegeo.includes(q)),
      )
      .slice(0, 12);
  }, [searchMuniQuery, allMunSummaries, selectedMunis]);

  const entityOptions = useMemo(() => {
    if (!projectionsNacEnt) return [];
    return Object.entries(projectionsNacEnt.units)
      .filter(([code]) => code !== '00')
      .map(([code, u]) => ({ code, name: u.name }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [projectionsNacEnt]);

  const filteredTableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = allMunSummaries.filter((row) => {
      if (tableEntityFilter && row.cveEnt !== tableEntityFilter) return false;
      if (q) {
        return (
          row.name.toLowerCase().includes(q) ||
          row.entityName.toLowerCase().includes(q) ||
          row.cvegeo.includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const an = av === null ? -Infinity : av;
      const bn = bv === null ? -Infinity : bv;
      return sortDir === 'desc' ? bn - an : an - bn;
    });
    return list;
  }, [allMunSummaries, tableEntityFilter, tableSearch, sortKey, sortDir]);

  const handleToggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleAddMuni = (cvegeo: string) => {
    if (selectedMunis.length >= 5 || selectedMunis.includes(cvegeo)) return;
    setSelectedMunis((prev) => [...prev, cvegeo]);
    setSearchMuniQuery('');
  };

  const handleRemoveMuni = (cvegeo: string) => {
    setSelectedMunis((prev) => prev.filter((c) => c !== cvegeo));
  };

  const handleExportCsv = () => {
    const header = [
      'CVEGEO',
      'CVE_ENT',
      'ENTIDAD',
      'MUNICIPIO',
      'ESTATUS_CONAPO',
      'ANIO_CAMBIO',
      'SUPERFICIE_KM2',
      'POB_1990_RECONSTRUIDA',
      'POB_2019_RECONSTRUIDA',
      'POB_2020_PROYECTADA',
      `POB_${projectionYear}_${getProjectionPhase(projectionYear).toUpperCase()}`,
      'POB_2040_PROYECTADA',
      `CREC_ABS_${projectionGrowthFromYear}_${projectionGrowthToYear}`,
      `CREC_PCT_${projectionGrowthFromYear}_${projectionGrowthToYear}`,
      `TMAC_PCT_${projectionGrowthFromYear}_${projectionGrowthToYear}`,
      `DENSIDAD_${projectionYear}_HAB_KM2`,
    ];
    const lines = [header.join(',')];
    for (const r of filteredTableRows) {
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      lines.push(
        [
          esc(r.cvegeo),
          esc(r.cveEnt),
          esc(r.entityName),
          esc(r.name),
          esc(r.estMunLabel),
          r.anioCambio || '',
          r.areaKm2 !== null ? r.areaKm2.toFixed(2) : '',
          r.pob1990,
          r.series[29] ?? '',
          r.pob2020,
          r.pobActive,
          r.pob2040,
          r.growthAbs,
          r.growthPct !== null ? r.growthPct.toFixed(2) : '',
          r.growthTmac !== null ? r.growthTmac.toFixed(3) : '',
          r.densityActive !== null ? r.densityActive.toFixed(2) : '',
        ].join(','),
      );
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GeoSOCIAL_CONAPO_Proyecciones_1990_2040_${projectionYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasFullMuniCensusLoaded =
    projectionFocusUnit.level !== 'municipio' ||
    [1990, 2000, 2010, 2015, 2020, 2025].every((y) => Boolean(historicalMuniByYear[y as 1990]));

  const handleLoadMuniCensus = async () => {
    setLoadingMuniCensus(true);
    try {
      await ensureAllHistoricalMuniYears();
    } finally {
      setLoadingMuniCensus(false);
    }
  };

  if (!projectionsNacEnt || !projectionsMunIndex || !projectionsMunPobSeries) {
    return (
      <div className="p-6 text-sm text-slate-600">
        Cargando conjunto oficial CONAPO 1990–2040...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-slate-900">
      {/* Top Disclosure + Global Year / Growth Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="space-y-0.5 text-xs">
          <div className="font-semibold text-slate-900">
            CONAPO · Reconstrucción (1990–2019) y Proyecciones Municipales (2020–2040)
          </div>
          <div className="text-[11px] text-slate-600">
            Cifras oficiales a mitad de año (1 de julio, SGCONAPO 2024). Las proyecciones 2020–2040
            no son conteos censales observados del INEGI.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-600">Año activo:</span>
            <input
              type="range"
              min={PROJECTIONS_MIN_YEAR}
              max={PROJECTIONS_MAX_YEAR}
              step={1}
              value={projectionYear}
              onChange={(e) => setProjectionYear(Number(e.target.value))}
              className="w-28 accent-[#0e4d64]"
            />
            <span
              className={`font-mono font-bold tabular-nums ${
                projectionYear > PROJECTIONS_RECONSTRUCTED_CUTOFF
                  ? 'text-amber-800'
                  : 'text-petrol-900'
              }`}
            >
              {projectionYear}
            </span>
          </label>

          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-slate-600">Periodo Δ:</span>
            <select
              value={projectionGrowthFromYear}
              onChange={(e) => setProjectionGrowthFromYear(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]"
            >
              {[1990, 1995, 2000, 2005, 2010, 2015, 2019, 2020, 2025, 2030, 2035].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span>→</span>
            <select
              value={projectionGrowthToYear}
              onChange={(e) => setProjectionGrowthToYear(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]"
            >
              {[1995, 2000, 2005, 2010, 2015, 2020, 2025, 2030, 2035, 2040].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'municipios', label: 'Comparación entre municipios' },
            { id: 'piramides', label: 'Pirámides en el tiempo (1990 · Activo · 2040)' },
            { id: 'contraste', label: 'Censal vs. Estimada vs. Proyectada' },
            { id: 'tabla', label: `Tabla municipal (${allMunSummaries.length.toLocaleString('es-MX')})` },
          ] as Array<{ id: ModalTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'border-petrol-800 bg-petrol-800 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: MULTI-MUNICIPALITY COMPARATOR                              */}
      {/* ================================================================= */}
      {activeTab === 'municipios' && (
        <div className="space-y-4">
          {/* Selector bar */}
          <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                Municipios seleccionados para comparar ({selectedSummaries.length}/5)
              </div>
              <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                {(
                  [
                    { id: 'index1990', label: 'Índice 1990 = 100' },
                    { id: 'index2020', label: 'Índice 2020 = 100' },
                    { id: 'absolute', label: 'Habitantes' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChartScale(opt.id)}
                    className={`rounded-xs px-2 py-0.5 font-medium cursor-pointer ${
                      chartScale === opt.id
                        ? 'bg-petrol-800 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedSummaries.map((m, idx) => (
                <div
                  key={m.cvegeo}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                >
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                  />
                  <span className="font-mono text-[10px] text-slate-500">{m.cvegeo}</span>
                  <span className="font-medium text-slate-900">{m.name}</span>
                  <span className="text-[10px] text-slate-500">({m.entityName})</span>
                  {selectedSummaries.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMuni(m.cvegeo)}
                      className="ml-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                      title="Quitar municipio"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            {selectedMunis.length < 5 && (
              <div className="relative max-w-md">
                <input
                  type="text"
                  value={searchMuniQuery}
                  onChange={(e) => setSearchMuniQuery(e.target.value)}
                  placeholder="Agregar municipio por nombre, entidad o clave CVEGEO (ej. 04013, Mérida, León)..."
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-petrol-800 focus:outline-none"
                />
                {searchCandidates.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded border border-slate-300 bg-white shadow-sm">
                    {searchCandidates.map((cand) => (
                      <button
                        key={cand.cvegeo}
                        type="button"
                        onClick={() => handleAddMuni(cand.cvegeo)}
                        className="flex w-full items-center justify-between border-b border-slate-100 px-2.5 py-1.5 text-left text-xs hover:bg-petrol-50 cursor-pointer"
                      >
                        <span>
                          <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                            {cand.cvegeo}
                          </span>
                          <span className="font-medium text-slate-900">{cand.name}</span>
                          <span className="ml-1 text-[11px] text-slate-500">
                            · {cand.entityName}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {formatCompact(cand.pobActive)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Multi-Municipality Trajectory SVG Chart */}
          {selectedSummaries.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  Trayectorias municipales 1990–2040 (
                  {chartScale === 'absolute'
                    ? 'Habitantes a mitad de año'
                    : chartScale === 'index1990'
                      ? 'Índice base 1990 = 100'
                      : 'Índice base 2020 = 100'}
                  )
                </span>
                <span className="text-[11px] text-slate-500">
                  Línea continua: reconstruida (1990–2019) · Punteada: proyectada (2020–2040)
                </span>
              </div>

              {(() => {
                const W = 760;
                const H = 230;
                const padL = 56;
                const padR = 20;
                const padT = 18;
                const padB = 28;
                const plotW = W - padL - padR;
                const plotH = H - padT - padB;

                const transformSeries = (s: number[]) => {
                  if (chartScale === 'absolute') return s;
                  const base = chartScale === 'index1990' ? s[0] : s[30];
                  return s.map((v) => (base > 0 ? (v / base) * 100 : 0));
                };

                const transformed = selectedSummaries.map((m) => ({
                  muni: m,
                  vals: transformSeries(m.series),
                }));
                const allV = transformed.flatMap((t) => t.vals);
                const minV = Math.min(...allV) * 0.94;
                const maxV = Math.max(...allV) * 1.05;
                const spanV = Math.max(1e-6, maxV - minV);
                const xForYr = (yr: number) =>
                  padL + ((yr - PROJECTIONS_MIN_YEAR) / 50) * plotW;
                const yForV = (v: number) => padT + plotH - ((v - minV) / spanV) * plotH;
                const splitX = xForYr(2019.5);

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
                    {/* Shaded projection region */}
                    <rect
                      x={splitX}
                      y={padT}
                      width={W - padR - splitX}
                      height={plotH}
                      fill="#fef3c7"
                      fillOpacity="0.45"
                    />

                    {/* Horizontal grid */}
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const y = padT + plotH * (1 - t);
                      const val = minV + spanV * t;
                      return (
                        <g key={t}>
                          <line
                            x1={padL}
                            x2={W - padR}
                            y1={y}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth="0.8"
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fontSize="9.5"
                            fill="#64748b"
                            className="font-mono"
                          >
                            {chartScale === 'absolute' ? formatCompact(val) : val.toFixed(0)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Base 100 reference line */}
                    {chartScale !== 'absolute' && 100 >= minV && 100 <= maxV && (
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={yForV(100)}
                        y2={yForV(100)}
                        stroke="#94a3b8"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* 2019 | 2020 phase divider */}
                    <line
                      x1={splitX}
                      x2={splitX}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="#b45309"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={splitX - 6}
                      y={padT + 11}
                      textAnchor="end"
                      fontSize="9"
                      fill="#0e4d64"
                      fontWeight="600"
                    >
                      Reconstrucción 1990–2019
                    </text>
                    <text
                      x={splitX + 6}
                      y={padT + 11}
                      textAnchor="start"
                      fontSize="9"
                      fill="#92400e"
                      fontWeight="600"
                    >
                      Proyección 2020–2040
                    </text>

                    {/* Active year vertical cursor */}
                    <line
                      x1={xForYr(projectionYear)}
                      x2={xForYr(projectionYear)}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="#0f172a"
                      strokeOpacity="0.25"
                      strokeWidth="1.2"
                    />

                    {/* Municipality trajectories */}
                    {transformed.map((item, idx) => {
                      const color = LINE_COLORS[idx % LINE_COLORS.length];
                      const reconPath = item.vals
                        .slice(0, 30)
                        .map((v, i) => `${i === 0 ? 'M' : 'L'}${xForYr(1990 + i).toFixed(1)},${yForV(v).toFixed(1)}`)
                        .join(' ');
                      const projPath = item.vals
                        .slice(29)
                        .map((v, i) => `${i === 0 ? 'M' : 'L'}${xForYr(2019 + i).toFixed(1)},${yForV(v).toFixed(1)}`)
                        .join(' ');
                      const activeV = item.vals[projectionYear - 1990];

                      return (
                        <g key={item.muni.cvegeo}>
                          <path
                            d={reconPath}
                            fill="none"
                            stroke={color}
                            strokeWidth="2.2"
                            strokeLinejoin="round"
                          />
                          <path
                            d={projPath}
                            fill="none"
                            stroke={color}
                            strokeWidth="2.2"
                            strokeDasharray="6 3"
                            strokeLinejoin="round"
                          />
                          {activeV !== undefined && (
                            <circle
                              cx={xForYr(projectionYear)}
                              cy={yForV(activeV)}
                              r="3.8"
                              fill={color}
                              stroke="#ffffff"
                              strokeWidth="1.2"
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* X ticks */}
                    {[1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025, 2030, 2035, 2040].map((yr) => (
                      <text
                        key={yr}
                        x={xForYr(yr)}
                        y={H - 8}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill={yr >= 2020 ? '#92400e' : '#475569'}
                        className="font-mono"
                      >
                        {yr}
                      </text>
                    ))}
                  </svg>
                );
              })()}
            </div>
          )}

          {/* Side-by-side comparison metrics table */}
          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-600">
                  <th className="px-3 py-2 font-semibold">Municipio</th>
                  <th className="px-2.5 py-2 text-right font-semibold">1990 (Rec.)</th>
                  <th className="px-2.5 py-2 text-right font-semibold">2020 (Proy.)</th>
                  <th className="px-2.5 py-2 text-right font-semibold">
                    {projectionYear} ({getProjectionPhaseShortLabel(projectionYear).slice(0, 4)}.)
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold">2040 (Proy.)</th>
                  <th className="px-2.5 py-2 text-right font-semibold">
                    Δ % ({projectionGrowthFromYear}–{projectionGrowthToYear})
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold">TMAC %</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Dens. {projectionYear}</th>
                  <th className="px-2.5 py-2 font-semibold">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedSummaries.map((m, idx) => (
                  <tr key={m.cvegeo} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                        />
                        <div>
                          <div className="font-semibold text-slate-900">{m.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {m.cvegeo} · {m.entityName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {m.pob1990.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {m.pob2020.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-bold text-slate-900">
                      {m.pobActive.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-amber-900">
                      {m.pob2040.toLocaleString('es-MX')}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono font-semibold ${
                        (m.growthPct ?? 0) >= 0 ? 'text-sci-green-800' : 'text-rose-700'
                      }`}
                    >
                      {formatSigned(m.growthPct, '%', 1)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {formatSigned(m.growthTmac, '%', 2)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {m.densityActive !== null
                        ? `${m.densityActive.toLocaleString('es-MX', { maximumFractionDigits: 1 })}`
                        : 'N/D'}
                    </td>
                    <td className="px-2.5 py-2 text-[11px] text-slate-600">{m.estMunLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Side-by-side Pyramids for the first 2 selected municipalities */}
          {selectedSummaries.length >= 2 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {selectedSummaries.slice(0, 2).map((m) => {
                const pyr = extractUnitPyramid({
                  cvegeo: m.cvegeo,
                  level: 'municipio',
                  year: projectionYear,
                  nacEnt: projectionsNacEnt,
                  statePyramids: projectionsStatePyramidsByEnt[m.cveEnt] ?? null,
                });
                const ordered = [...pyr].reverse();
                const maxPct = Math.max(
                  1e-6,
                  ...ordered.flatMap((r) => [r.malePct, r.femalePct]),
                );
                const isProj = projectionYear > PROJECTIONS_RECONSTRUCTED_CUTOFF;

                return (
                  <div key={m.cvegeo} className="rounded-md border border-slate-200 bg-white p-3">
                    <div className="flex items-baseline justify-between gap-2 mb-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {m.name} ({m.entityName})
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          Pirámide {projectionYear} · {getProjectionPhaseShortLabel(projectionYear)} (% total)
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                        {m.pobActive.toLocaleString('es-MX')} hab.
                      </span>
                    </div>

                    {pyr.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        Cargando pirámide quinquenal de {m.name}...
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {ordered.map((r) => (
                          <div
                            key={r.ageLabel}
                            className="grid grid-cols-[1fr_42px_1fr] items-center gap-1"
                          >
                            <div className="flex h-2.5 justify-end bg-slate-100 rounded-l-xs overflow-hidden">
                              <div
                                style={{
                                  width: `${(r.malePct / maxPct) * 100}%`,
                                  backgroundColor: isProj ? '#1d5b79' : '#0e4d64',
                                }}
                              />
                            </div>
                            <span className="text-center font-mono text-[9.5px] text-slate-700 tabular-nums">
                              {r.ageLabel}
                            </span>
                            <div className="flex h-2.5 justify-start bg-slate-100 rounded-r-xs overflow-hidden">
                              <div
                                style={{
                                  width: `${(r.femalePct / maxPct) * 100}%`,
                                  backgroundColor: isProj ? '#b45309' : '#1b7a56',
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: PYRAMIDS ACROSS TIME (1990 vs ACTIVE vs 2040)              */}
      {/* ================================================================= */}
      {activeTab === 'piramides' && (
        <div className="space-y-3">
          <div className="text-xs text-slate-700">
            Evolución estructural de{' '}
            <span className="font-bold text-slate-900">{projectionFocusUnit.name}</span> (CVEGEO{' '}
            <span className="font-mono">{projectionFocusUnit.cvegeo}</span>) en escala porcentual
            compartida.
          </div>

          {(() => {
            const yearsToShow = [1990, projectionYear, 2040].filter(
              (yr, idx, arr) => arr.indexOf(yr) === idx,
            );
            const entKey =
              projectionFocusUnit.level === 'municipio'
                ? projectionFocusUnit.cvegeo.slice(0, 2)
                : '';
            const statePyr = entKey ? (projectionsStatePyramidsByEnt[entKey] ?? null) : null;
            const pyramids = yearsToShow.map((yr) => ({
              year: yr,
              phase: getProjectionPhase(yr),
              rows: extractUnitPyramid({
                cvegeo: projectionFocusUnit.cvegeo,
                level: projectionFocusUnit.level,
                year: yr,
                nacEnt: projectionsNacEnt,
                statePyramids: statePyr,
              }),
            }));
            const sharedMax = Math.max(
              1e-6,
              ...pyramids.flatMap((p) => p.rows.flatMap((r) => [r.malePct, r.femalePct])),
            );

            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {pyramids.map((p) => {
                  const isProj = p.phase === 'proyectada';
                  const total = p.rows.reduce((a, r) => a + r.total, 0);
                  const pct0_14 =
                    total > 0
                      ? (p.rows.slice(0, 3).reduce((a, r) => a + r.total, 0) / total) * 100
                      : null;
                  const pct15_64 =
                    total > 0
                      ? (p.rows.slice(3, 13).reduce((a, r) => a + r.total, 0) / total) * 100
                      : null;
                  const pct65m =
                    total > 0
                      ? (p.rows.slice(13).reduce((a, r) => a + r.total, 0) / total) * 100
                      : null;

                  return (
                    <div
                      key={p.year}
                      className={`rounded-md border p-3 ${
                        isProj ? 'border-amber-300/80 bg-amber-50/20' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-baseline justify-between mb-2">
                        <div>
                          <div className="font-mono text-sm font-bold text-slate-900">
                            {p.year}
                          </div>
                          <div
                            className={`text-[10px] font-semibold ${
                              isProj ? 'text-amber-800' : 'text-petrol-800'
                            }`}
                          >
                            {getProjectionPhaseShortLabel(p.year)}
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                          {total > 0 ? total.toLocaleString('es-MX') : 'Cargando...'}
                        </div>
                      </div>

                      {p.rows.length > 0 && (
                        <>
                          <div className="space-y-0.5">
                            {[...p.rows].reverse().map((r) => (
                              <div
                                key={r.ageLabel}
                                className="grid grid-cols-[1fr_38px_1fr] items-center gap-1"
                              >
                                <div className="flex h-2.5 justify-end bg-slate-100 rounded-l-xs overflow-hidden">
                                  <div
                                    style={{
                                      width: `${(r.malePct / sharedMax) * 100}%`,
                                      backgroundColor: isProj ? '#1d5b79' : '#0e4d64',
                                    }}
                                  />
                                </div>
                                <span className="text-center font-mono text-[9px] text-slate-600 tabular-nums">
                                  {r.ageLabel}
                                </span>
                                <div className="flex h-2.5 justify-start bg-slate-100 rounded-r-xs overflow-hidden">
                                  <div
                                    style={{
                                      width: `${(r.femalePct / sharedMax) * 100}%`,
                                      backgroundColor: isProj ? '#b45309' : '#1b7a56',
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-slate-200/80 pt-2 text-center font-mono text-[10px] tabular-nums">
                            <div>
                              <div className="text-slate-500">0–14</div>
                              <div className="font-bold text-slate-900">
                                {pct0_14 !== null ? `${pct0_14.toFixed(1)}%` : 'N/D'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">15–64</div>
                              <div className="font-bold text-slate-900">
                                {pct15_64 !== null ? `${pct15_64.toFixed(1)}%` : 'N/D'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">65+</div>
                              <div className="font-bold text-petrol-900">
                                {pct65m !== null ? `${pct65m.toFixed(1)}%` : 'N/D'}
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: CENSUS vs INTERCENSAL vs RECONSTRUCTED & PROJECTED         */}
      {/* ================================================================= */}
      {activeTab === 'contraste' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900">
                Contraste demográfico — {projectionFocusUnit.name} ({projectionFocusUnit.cvegeo})
              </div>
              <p className="text-xs text-slate-600">
                Comparación explícita entre censos y conteos observados (INEGI), encuestas
                intercensales estimadas (EIC 2015 y 2025) y la serie conciliada/proyectada a mitad
                de año (CONAPO 1990–2040).
              </p>
            </div>
            {!hasFullMuniCensusLoaded && (
              <button
                type="button"
                onClick={handleLoadMuniCensus}
                disabled={loadingMuniCensus}
                className="rounded border border-petrol-800 bg-petrol-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-petrol-900 cursor-pointer disabled:opacity-60"
              >
                {loadingMuniCensus
                  ? 'Cargando censos INEGI...'
                  : 'Cargar censos municipales 1990–2025'}
              </button>
            )}
          </div>

          {/* Expanded Contrast SVG */}
          {selectedUnitProjectionSeries.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-3.5">
              {(() => {
                const W = 760;
                const H = 220;
                const padL = 62;
                const padR = 20;
                const padT = 18;
                const padB = 28;
                const plotW = W - padL - padR;
                const plotH = H - padT - padB;

                const vals = [
                  ...selectedUnitProjectionSeries.map((p) => p.population),
                  ...selectedUnitCensusVsProjection
                    .map((p) => p.inegiPopulation)
                    .filter((v): v is number => v !== null),
                ];
                const minV = Math.min(...vals) * 0.94;
                const maxV = Math.max(...vals) * 1.04;
                const spanV = Math.max(1e-6, maxV - minV);
                const xForYr = (yr: number) => padL + ((yr - 1990) / 50) * plotW;
                const yForV = (v: number) => padT + plotH - ((v - minV) / spanV) * plotH;
                const splitX = xForYr(2019.5);

                const reconPath = selectedUnitProjectionSeries
                  .filter((p) => p.year <= 2019)
                  .map((p, i) => `${i === 0 ? 'M' : 'L'}${xForYr(p.year).toFixed(1)},${yForV(p.population).toFixed(1)}`)
                  .join(' ');
                const projPath = selectedUnitProjectionSeries
                  .filter((p) => p.year >= 2019)
                  .map((p, i) => `${i === 0 ? 'M' : 'L'}${xForYr(p.year).toFixed(1)},${yForV(p.population).toFixed(1)}`)
                  .join(' ');

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
                    <rect
                      x={splitX}
                      y={padT}
                      width={W - padR - splitX}
                      height={plotH}
                      fill="#fef3c7"
                      fillOpacity="0.45"
                    />
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const y = padT + plotH * (1 - t);
                      const v = minV + spanV * t;
                      return (
                        <g key={t}>
                          <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#e2e8f0" />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fontSize="9.5"
                            fill="#64748b"
                            className="font-mono"
                          >
                            {formatCompact(v)}
                          </text>
                        </g>
                      );
                    })}
                    <line
                      x1={splitX}
                      x2={splitX}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="#b45309"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                    <path d={reconPath} fill="none" stroke="#0e4d64" strokeWidth="2.4" />
                    <path
                      d={projPath}
                      fill="none"
                      stroke="#b45309"
                      strokeWidth="2.4"
                      strokeDasharray="6 3"
                    />
                    {selectedUnitCensusVsProjection.map((pt) => {
                      if (pt.inegiPopulation === null) return null;
                      const cx = xForYr(pt.year);
                      const cy = yForV(pt.inegiPopulation);
                      return pt.inegiType === 'encuesta' ? (
                        <polygon
                          key={pt.year}
                          points={`${cx},${cy - 5} ${cx + 5},${cy} ${cx},${cy + 5} ${cx - 5},${cy}`}
                          fill="#ffffff"
                          stroke="#047857"
                          strokeWidth="2"
                        >
                          <title>
                            {pt.inegiLabel}: {pt.inegiPopulation.toLocaleString('es-MX')} hab.
                          </title>
                        </polygon>
                      ) : (
                        <circle
                          key={pt.year}
                          cx={cx}
                          cy={cy}
                          r="4"
                          fill="#0f172a"
                          stroke="#ffffff"
                          strokeWidth="1.2"
                        >
                          <title>
                            {pt.inegiLabel}: {pt.inegiPopulation.toLocaleString('es-MX')} hab.
                          </title>
                        </circle>
                      );
                    })}
                    {[1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025, 2030, 2035, 2040].map((yr) => (
                      <text
                        key={yr}
                        x={xForYr(yr)}
                        y={H - 8}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill={yr >= 2020 ? '#92400e' : '#475569'}
                        className="font-mono"
                      >
                        {yr}
                      </text>
                    ))}
                  </svg>
                );
              })()}
            </div>
          )}

          {/* Full Contrast Table */}
          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-600">
                  <th className="px-3 py-2 font-semibold">Año</th>
                  <th className="px-3 py-2 font-semibold">Fuente INEGI</th>
                  <th className="px-3 py-2 font-semibold">Naturaleza INEGI</th>
                  <th className="px-3 py-2 text-right font-semibold">Población INEGI</th>
                  <th className="px-3 py-2 font-semibold">Fase CONAPO</th>
                  <th className="px-3 py-2 text-right font-semibold">CONAPO (1 jul.)</th>
                  <th className="px-3 py-2 text-right font-semibold">Dif. absoluta</th>
                  <th className="px-3 py-2 text-right font-semibold">Dif. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedUnitCensusVsProjection.map((row) => (
                  <tr key={row.year} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold text-slate-900">{row.year}</td>
                    <td className="px-3 py-2 text-slate-800">{row.inegiLabel}</td>
                    <td className="px-3 py-2">
                      {row.inegiType === 'censo'
                        ? 'Censo observado'
                        : row.inegiType === 'conteo'
                          ? 'Conteo observado'
                          : 'Encuesta (estimación muestral)'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                      {row.inegiPopulation !== null
                        ? row.inegiPopulation.toLocaleString('es-MX')
                        : 'N/D'}
                    </td>
                    <td
                      className={`px-3 py-2 font-medium ${
                        row.conapoPhase === 'proyectada' ? 'text-amber-800' : 'text-petrol-800'
                      }`}
                    >
                      {row.conapoPhase === 'proyectada'
                        ? 'Proyectada (2020–2040)'
                        : 'Reconstruida (1990–2019)'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                      {row.conapoPopulation !== null
                        ? row.conapoPopulation.toLocaleString('es-MX')
                        : 'N/D'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700">
                      {row.diffAbs !== null
                        ? `${row.diffAbs > 0 ? '+' : ''}${row.diffAbs.toLocaleString('es-MX')}`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700">
                      {row.diffPct !== null ? formatSigned(row.diffPct, '%', 2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: FULL MUNICIPAL TABLE + CSV EXPORT                          */}
      {/* ================================================================= */}
      {activeTab === 'tabla' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tableEntityFilter}
                onChange={(e) => setTableEntityFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Todas las entidades (32)</option>
                {entityOptions.map((ent) => (
                  <option key={ent.code} value={ent.code}>
                    {ent.code} · {ent.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filtrar municipio o CVEGEO..."
                className="w-56 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <span className="text-xs text-slate-500 tabular-nums">
                {filteredTableRows.length.toLocaleString('es-MX')} municipios
              </span>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded border border-petrol-800 bg-petrol-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-petrol-900 cursor-pointer"
            >
              Exportar CSV ({filteredTableRows.length.toLocaleString('es-MX')})
            </button>
          </div>

          <div className="max-h-[420px] overflow-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                <tr className="text-left text-[11px] text-slate-600">
                  <th className="px-2.5 py-2 font-semibold">CVEGEO</th>
                  <th className="px-2.5 py-2 font-semibold">Municipio / Entidad</th>
                  {(
                    [
                      { key: 'pob1990', label: '1990 (Rec.)' },
                      { key: 'pob2020', label: '2020 (Proy.)' },
                      { key: 'pobActive', label: `${projectionYear}` },
                      { key: 'pob2040', label: '2040 (Proy.)' },
                      {
                        key: 'growthPct',
                        label: `Δ% ${projectionGrowthFromYear}–${projectionGrowthToYear}`,
                      },
                      { key: 'growthTmac', label: 'TMAC %' },
                      { key: 'densityActive', label: `Dens. ${projectionYear}` },
                    ] as Array<{ key: SortKey; label: string }>
                  ).map((col) => (
                    <th key={col.key} className="px-2.5 py-2 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleToggleSort(col.key)}
                        className="inline-flex items-center gap-0.5 hover:text-petrol-900 cursor-pointer"
                      >
                        {col.label}
                        {sortKey === col.key ? (sortDir === 'desc' ? ' ↓' : ' ↑') : ''}
                      </button>
                    </th>
                  ))}
                  <th className="px-2.5 py-2 font-semibold">Mapa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTableRows.slice(0, 120).map((row) => (
                  <tr key={row.cvegeo} className="hover:bg-slate-50">
                    <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
                      {row.cvegeo}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-[10px] text-slate-500">{row.entityName}</div>
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono">
                      {row.pob1990.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono">
                      {row.pob2020.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-slate-900">
                      {row.pobActive.toLocaleString('es-MX')}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono text-amber-900">
                      {row.pob2040.toLocaleString('es-MX')}
                    </td>
                    <td
                      className={`px-2.5 py-1.5 text-right font-mono font-semibold ${
                        (row.growthPct ?? 0) >= 0 ? 'text-sci-green-800' : 'text-rose-700'
                      }`}
                    >
                      {formatSigned(row.growthPct, '%', 1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono">
                      {formatSigned(row.growthTmac, '%', 2)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono">
                      {row.densityActive !== null
                        ? row.densityActive.toLocaleString('es-MX', { maximumFractionDigits: 1 })
                        : 'N/D'}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCvegeo(row.cvegeo);
                          setActiveModal(null);
                        }}
                        className="text-[11px] font-medium text-petrol-800 underline hover:text-petrol-950 cursor-pointer"
                      >
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredTableRows.length > 120 && (
            <p className="text-[11px] text-slate-500">
              Mostrando los primeros 120 registros ordenados. Utilice los filtros o «Exportar CSV»
              para descargar los {filteredTableRows.length.toLocaleString('es-MX')} municipios.
            </p>
          )}
        </div>
      )}

      {/* Official Source Footer */}
      {projectionsManifest && (
        <div className="border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            Fuente oficial: {projectionsManifest.institution} · {projectionsManifest.title} (
            {projectionsManifest.edition}).
          </span>
          <a
            href={projectionsManifest.officialPortalUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-petrol-800 underline hover:text-petrol-950"
          >
            Documento oficial CONAPO
          </a>
        </div>
      )}
    </div>
  );
}
