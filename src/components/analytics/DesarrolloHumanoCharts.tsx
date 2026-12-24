import { useEffect, useMemo, useState } from 'react';
import {
  IDH_AVAILABLE_YEARS,
  classifyIdhOfficialCategory,
  loadIdhManifest,
  loadIdhTemporalSeries,
  type IdhManifest,
  type IdhTemporalSeriesResult,
} from '../../services/data';
import { formatIndicatorValue } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { CensusRecord, CensusTerritorialScope } from '../../types';

interface DesarrolloHumanoChartsProps {
  state: GeoSocialState;
}

const DIMENSION_SPECS = [
  { code: 'IDH', label: 'IDH global', shortLabel: 'IDH', color: '#0e4d64' },
  { code: 'IDH_SALUD', label: 'Salud (SS)', shortLabel: 'Salud', color: '#047857' },
  { code: 'IDH_EDUC', label: 'Educación (SE)', shortLabel: 'Educación', color: '#2563eb' },
  { code: 'IDH_INGRESO', label: 'Ingreso (SI)', shortLabel: 'Ingreso', color: '#b45309' },
] as const;

function fmtIdx(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return v.toFixed(3);
}

function fmtDelta(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(3)}`;
}

function fmtMxn(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return `$${v.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtYears(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return `${v.toFixed(2)} años`;
}

export function DesarrolloHumanoCharts({ state }: DesarrolloHumanoChartsProps) {
  const {
    activeIdhYear,
    setIdhYear,
    activeIndicator,
    indicatorCode,
    effectiveFormat,
    selectModuleIndicator,
    filteredRecords,
    idhRegionalSummary,
    idhCategoryDistribution,
    ranking,
    nationalRecord,
    selectedRecord,
    selectTerritoryByCvegeo,
    scopeLabel,
    filter,
    activeSourceTabularDatasets,
  } = state;

  const [temporalSeries, setTemporalSeries] = useState<IdhTemporalSeriesResult | null>(null);
  const [temporalLoading, setTemporalLoading] = useState(false);
  const [manifest, setManifest] = useState<IdhManifest | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadIdhManifest()
      .then((m) => {
        if (!cancelled) setManifest(m);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Determine the unit to display in the Dimensional Profile:
  // 1) Explicitly selected unit on the map or picker
  // 2) If a single state is filtered at entidad level, that state
  // 3) Otherwise, national reference record
  const profileRecord: CensusRecord | null = useMemo(() => {
    if (selectedRecord) return selectedRecord;
    if (filter.level === 'entidad' && filter.cveEnt) {
      return (
        activeSourceTabularDatasets.entidad?.records.find((r) => r.cvegeo === filter.cveEnt) ??
        nationalRecord
      );
    }
    return nationalRecord;
  }, [selectedRecord, filter.level, filter.cveEnt, activeSourceTabularDatasets.entidad, nationalRecord]);

  const profileLevel: CensusTerritorialScope = profileRecord?.level ?? 'nacional';

  // State reference for municipal profile comparison
  const stateReferenceRecord: CensusRecord | null = useMemo(() => {
    const cveEnt = profileRecord?.cveEnt || filter.cveEnt || '';
    if (!cveEnt || cveEnt === '00' || profileLevel === 'entidad' || profileLevel === 'nacional') {
      return null;
    }
    return activeSourceTabularDatasets.entidad?.records.find((r) => r.cvegeo === cveEnt) ?? null;
  }, [profileRecord, filter.cveEnt, profileLevel, activeSourceTabularDatasets.entidad]);

  // Sorted options for quick municipality/state profile picker
  const pickerRecords = useMemo(() => {
    return [...filteredRecords]
      .filter((r) => r.values['IDH'] !== null && r.values['IDH'] !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name, 'es-MX'));
  }, [filteredRecords]);

  // Load comparable 2010–2015–2020 series for active profile target
  useEffect(() => {
    let cancelled = false;
    const targetCvegeo = profileRecord?.cvegeo ?? '00';
    const targetLevel: CensusTerritorialScope = profileRecord?.level ?? 'nacional';

    setTemporalLoading(true);
    loadIdhTemporalSeries(targetCvegeo, targetLevel)
      .then((res) => {
        if (!cancelled) setTemporalSeries(res);
      })
      .catch(() => {
        if (!cancelled) setTemporalSeries(null);
      })
      .finally(() => {
        if (!cancelled) setTemporalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profileRecord?.cvegeo, profileRecord?.level]);

  const profileCat = classifyIdhOfficialCategory(profileRecord?.values['IDH']);
  const isOfficialCategoryMode = activeIndicator.format === 'categorical_idh';

  // Quick-switch indicators tailored to selected year
  const quickIndicators = useMemo(() => {
    const base = [
      { code: 'IDH', label: 'IDH' },
      { code: 'IDH_CAT', label: 'Categoría' },
      { code: 'IDH_SALUD', label: 'Salud' },
      { code: 'IDH_EDUC', label: 'Educación' },
      { code: 'IDH_INGRESO', label: 'Ingreso' },
    ];
    if (activeIdhYear === 2020) {
      base.push({ code: 'IDG', label: 'IDG (Género)' });
    }
    return base;
  }, [activeIdhYear]);

  // Radar triangle geometry for 3 core IDH dimensions (Salud, Educación, Ingreso)
  const radarData = useMemo(() => {
    if (!profileRecord) return null;
    const cx = 110;
    const cy = 96;
    const radius = 68;
    // Angles: top (-90° = Salud), bottom-right (30° = Educación), bottom-left (150° = Ingreso)
    const axes = [
      { code: 'IDH_SALUD', label: 'Salud', angleDeg: -90, labelDx: 0, labelDy: -10, anchor: 'middle' as const },
      { code: 'IDH_EDUC', label: 'Educación', angleDeg: 30, labelDx: 10, labelDy: 10, anchor: 'start' as const },
      { code: 'IDH_INGRESO', label: 'Ingreso', angleDeg: 150, labelDx: -10, labelDy: 10, anchor: 'end' as const },
    ];

    const pointAt = (val: number, angleDeg: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      const rad = (angleDeg * Math.PI) / 180;
      return {
        x: cx + Math.cos(rad) * radius * clamped,
        y: cy + Math.sin(rad) * radius * clamped,
      };
    };

    const toPolygon = (rec: CensusRecord | null) => {
      if (!rec) return null;
      const vals = axes.map((a) => rec.values[a.code]);
      if (vals.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return null;
      return axes
        .map((a, idx) => {
          const p = pointAt(vals[idx] as number, a.angleDeg);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
    };

    return {
      cx,
      cy,
      radius,
      axes,
      pointAt,
      unitPoly: toPolygon(profileRecord),
      statePoly: toPolygon(stateReferenceRecord),
      natPoly: toPolygon(nationalRecord),
    };
  }, [profileRecord, stateReferenceRecord, nationalRecord]);

  // Ordered UNDP categories from Muy alto (4) down to Bajo (1)
  const orderedCategories = useMemo(
    () => [...idhCategoryDistribution].sort((a, b) => b.code - a.code),
    [idhCategoryDistribution],
  );

  const { highestRanking, lowestRanking } = useMemo(() => {
    const valid = ranking.filter(
      (item): item is typeof item & { value: number } =>
        typeof item.value === 'number' && Number.isFinite(item.value),
    );
    const desc = [...valid].sort((a, b) => b.value - a.value);
    const asc = [...valid].sort((a, b) => a.value - b.value);
    return {
      highestRanking: desc.slice(0, 6),
      lowestRanking: asc.slice(0, 5),
    };
  }, [ranking]);

  const hasGenderData =
    activeIdhYear === 2020 &&
    profileRecord !== null &&
    (profileRecord.values['IDG'] !== null ||
      profileRecord.values['IDG_EMPOD_M'] !== null ||
      profileRecord.values['IDG_LAB_M'] !== null);

  return (
    <div className="space-y-3.5">
      {/* ================================================================= */}
      {/* 1. HEADER + YEAR SELECTOR + QUICK DIMENSION SWITCH + KPI SUMMARY  */}
      {/* ================================================================= */}
      <section className="rounded-md border border-slate-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-petrol-800">
              Desarrollo humano y desigualdad · PNUD México
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={scopeLabel}>
              {scopeLabel}
            </div>
          </div>

          <div
            role="group"
            aria-label="Año del Informe de Desarrollo Humano Municipal PNUD"
            className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5"
          >
            {IDH_AVAILABLE_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setIdhYear(yr)}
                aria-pressed={activeIdhYear === yr}
                className={`rounded-xs px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeIdhYear === yr
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>

        {/* Quick dimension / indicator selector */}
        <div className="mt-2.5 grid grid-cols-3 gap-1">
          {quickIndicators.map((item) => {
            const active = indicatorCode === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => selectModuleIndicator(item.code, 'desarrollo_humano', 'absolute')}
                className={`min-h-7 rounded border px-1.5 py-1 text-[11px] font-medium whitespace-nowrap truncate transition-colors cursor-pointer ${
                  active
                    ? 'border-petrol-800 bg-petrol-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50 hover:text-petrol-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Regional summary KPIs — strictly population-weighted, NEVER summing indices */}
        {idhRegionalSummary && !isOfficialCategoryMode && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded border border-petrol-800/20 bg-petrol-50/40 p-2">
              <div className="text-[10px] font-medium text-petrol-900">
                Promedio ponderado (Pob.)
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {formatIndicatorValue(idhRegionalSummary.weightedMean, effectiveFormat)}
              </div>
              <div className="text-[9.5px] text-slate-600">
                Σ(índice·Pob) / Σ Pob · Sin suma
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
              <div className="text-[10px] font-medium text-slate-600">
                Mediana / Media simple
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {formatIndicatorValue(idhRegionalSummary.median, effectiveFormat)}
              </div>
              <div className="text-[9.5px] text-slate-500 tabular-nums">
                Media simple: {formatIndicatorValue(idhRegionalSummary.unweightedMean, effectiveFormat)}
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-2">
              <div className="text-[10px] text-slate-500">Rango territorial</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {formatIndicatorValue(idhRegionalSummary.min, effectiveFormat)} –{' '}
                {formatIndicatorValue(idhRegionalSummary.max, effectiveFormat)}
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-2">
              <div className="text-[10px] text-slate-500">Cobertura en ámbito</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {idhRegionalSummary.validCount.toLocaleString('es-MX')} /{' '}
                {idhRegionalSummary.totalUnits.toLocaleString('es-MX')} uds.
              </div>
            </div>
          </div>
        )}

        <p className="mt-2 text-[10px] leading-snug text-slate-500">
          Regla PNUD: los valores estatales y regionales se calculan únicamente como promedio
          ponderado por población y estadísticos de distribución; nunca mediante suma de índices
          municipales.
        </p>
      </section>

      {/* ================================================================= */}
      {/* 2. PERFIL DIMENSIONAL DEL MUNICIPIO / ENTIDAD SELECCIONADA        */}
      {/* ================================================================= */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-900">
              Perfil dimensional de desarrollo humano
            </h4>
            <p className="text-[10px] text-slate-500">
              Comparación de dimensiones PNUD de la unidad seleccionada ({activeIdhYear})
            </p>
          </div>
          {profileCat && (
            <span
              className="shrink-0 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                borderColor: `${profileCat.color}55`,
                backgroundColor: `${profileCat.color}14`,
                color: profileCat.color,
              }}
            >
              <span
                className="h-2 w-2 rounded-xs shrink-0"
                style={{ backgroundColor: profileCat.color }}
              />
              {profileCat.label}
            </span>
          )}
        </div>

        {/* Inline territory quick-picker so user can inspect any municipality/state profile */}
        {pickerRecords.length > 1 && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="idh-profile-picker"
              className="text-[10px] font-medium text-slate-600 shrink-0"
            >
              Perfil:
            </label>
            <select
              id="idh-profile-picker"
              value={selectedRecord?.cvegeo ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  selectTerritoryByCvegeo(val);
                } else {
                  state.setSelectedCvegeo(null);
                }
              }}
              className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
            >
              <option value="">
                Referencia nacional ({nationalRecord?.name ?? 'Estados Unidos Mexicanos'})
              </option>
              {pickerRecords.map((rec) => (
                <option key={rec.cvegeo} value={rec.cvegeo}>
                  {rec.name}
                  {rec.entityName && filter.level === 'municipio' ? ` (${rec.entityName})` : ''} ·{' '}
                  {fmtIdx(rec.values['IDH'])}
                </option>
              ))}
            </select>
          </div>
        )}

        {profileRecord ? (
          <>
            {/* Selected Unit Header */}
            <div className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {profileRecord.name}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    CVEGEO {profileRecord.cvegeo}
                    {profileRecord.entityName && profileLevel === 'municipio'
                      ? ` · ${profileRecord.entityName}`
                      : ''}
                    {profileRecord.values['IDH_POB']
                      ? ` · Pob. ref.: ${Math.round(profileRecord.values['IDH_POB']).toLocaleString('es-MX')}`
                      : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[9.5px] text-slate-500">IDH {activeIdhYear}</div>
                  <div className="font-mono text-base font-bold text-petrol-900 tabular-nums">
                    {fmtIdx(profileRecord.values['IDH'])}
                  </div>
                </div>
              </div>

              {profileRecord.oaxacaDistrict && (
                <div className="mt-1.5 border-t border-slate-200/80 pt-1.5 text-[10px] leading-snug text-amber-900">
                  Nota metodológica PNUD: para Oaxaca, el IDH y sus subíndices se publican a nivel
                  de distrito ({profileRecord.oaxacaDistrict.code} ·{' '}
                  {profileRecord.oaxacaDistrict.name}, Región {profileRecord.oaxacaDistrict.region}
                  ). El IDG 2020 y el ICFM corresponden al municipio individual.
                </div>
              )}
            </div>

            {/* Crisp SVG Dimensional Triangle Radar (Salud, Educación, Ingreso) */}
            {radarData && radarData.unitPoly && (
              <div className="rounded border border-slate-200/80 bg-slate-50/40 p-2">
                <div className="flex items-center justify-between text-[10px] text-slate-600 mb-1">
                  <span className="font-semibold text-slate-800">
                    Equilibrio dimensional (0.000 – 1.000)
                  </span>
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-petrol-800" />
                      Unidad
                    </span>
                    {radarData.statePoly && (
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-xs bg-emerald-700" />
                        Entidad
                      </span>
                    )}
                    {radarData.natPoly && profileLevel !== 'nacional' && (
                      <span className="inline-flex items-center gap-1">
                        <span className="h-0.5 w-2.5 bg-slate-500" />
                        Nacional
                      </span>
                    )}
                  </div>
                </div>

                <svg
                  viewBox="0 0 220 176"
                  className="mx-auto block h-40 w-full max-w-[240px]"
                  role="img"
                  aria-label={`Perfil dimensional IDH de ${profileRecord.name}`}
                >
                  {/* Concentric reference rings at 0.25, 0.55 (Medio), 0.70 (Alto), 0.80 (Muy alto), 1.00 */}
                  {[0.25, 0.55, 0.7, 0.8, 1.0].map((lvl) => {
                    const pts = radarData.axes
                      .map((a) => {
                        const p = radarData.pointAt(lvl, a.angleDeg);
                        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polygon
                        key={lvl}
                        points={pts}
                        fill="none"
                        stroke={lvl === 0.7 || lvl === 0.8 ? '#cbd5e1' : '#e2e8f0'}
                        strokeWidth={lvl === 1 ? 1 : 0.75}
                        strokeDasharray={lvl === 1 ? undefined : '2 2'}
                      />
                    );
                  })}

                  {/* Axis spokes */}
                  {radarData.axes.map((a) => {
                    const end = radarData.pointAt(1, a.angleDeg);
                    return (
                      <line
                        key={a.code}
                        x1={radarData.cx}
                        y1={radarData.cy}
                        x2={end.x}
                        y2={end.y}
                        stroke="#cbd5e1"
                        strokeWidth={0.8}
                      />
                    );
                  })}

                  {/* National reference polygon */}
                  {radarData.natPoly && profileLevel !== 'nacional' && (
                    <polygon
                      points={radarData.natPoly}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={1.3}
                      strokeDasharray="3 2"
                    />
                  )}

                  {/* State reference polygon */}
                  {radarData.statePoly && (
                    <polygon
                      points={radarData.statePoly}
                      fill="#04785718"
                      stroke="#047857"
                      strokeWidth={1.3}
                    />
                  )}

                  {/* Selected unit polygon */}
                  <polygon
                    points={radarData.unitPoly}
                    fill="#0e4d642e"
                    stroke="#0e4d64"
                    strokeWidth={2}
                  />

                  {/* Vertices & axis labels */}
                  {radarData.axes.map((a) => {
                    const val = profileRecord.values[a.code];
                    const end = radarData.pointAt(1, a.angleDeg);
                    const vp =
                      typeof val === 'number' ? radarData.pointAt(val, a.angleDeg) : null;
                    return (
                      <g key={a.code}>
                        {vp && (
                          <circle
                            cx={vp.x}
                            cy={vp.y}
                            r={3}
                            fill="#0e4d64"
                            stroke="#ffffff"
                            strokeWidth={1}
                          />
                        )}
                        <text
                          x={end.x + a.labelDx}
                          y={end.y + a.labelDy}
                          textAnchor={a.anchor}
                          fontSize="9.5"
                          fontWeight="600"
                          fill="#334155"
                        >
                          {a.label} ({fmtIdx(val)})
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {/* Dimensional Comparison Bars (Unit vs State vs National) */}
            <div className="space-y-1.5">
              {DIMENSION_SPECS.map((dim) => {
                const uVal = profileRecord.values[dim.code];
                const sVal = stateReferenceRecord?.values[dim.code] ?? null;
                const nVal =
                  profileLevel !== 'nacional' ? (nationalRecord?.values[dim.code] ?? null) : null;
                const isSelectedInd = indicatorCode === dim.code;
                const diffNat =
                  typeof uVal === 'number' && typeof nVal === 'number' ? uVal - nVal : null;

                return (
                  <button
                    key={dim.code}
                    type="button"
                    onClick={() => selectModuleIndicator(dim.code, 'desarrollo_humano', 'absolute')}
                    className={`block w-full rounded border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      isSelectedInd
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-200/80 bg-white hover:border-petrol-800/40 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-800">{dim.label}</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {fmtIdx(uVal)}
                        {diffNat !== null && (
                          <span
                            className={`ml-1.5 text-[10px] font-medium ${
                              diffNat >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            ({fmtDelta(diffNat)} vs. nac.)
                          </span>
                        )}
                      </span>
                    </div>

                    {/* Track with national & state markers */}
                    <div className="relative mt-1.5 h-2.5 w-full rounded-xs bg-slate-100">
                      <div
                        className="h-full rounded-xs transition-all"
                        style={{
                          width: `${typeof uVal === 'number' ? Math.max(2, Math.min(100, uVal * 100)) : 0}%`,
                          backgroundColor: dim.color,
                        }}
                      />
                      {typeof sVal === 'number' && (
                        <span
                          title={`Entidad (${stateReferenceRecord?.name}): ${fmtIdx(sVal)}`}
                          className="absolute top-0 bottom-0 w-0.5 bg-emerald-700"
                          style={{ left: `${Math.min(100, Math.max(0, sVal * 100))}%` }}
                        />
                      )}
                      {typeof nVal === 'number' && (
                        <span
                          title={`Nacional: ${fmtIdx(nVal)}`}
                          className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-700"
                          style={{ left: `${Math.min(100, Math.max(0, nVal * 100))}%` }}
                        />
                      )}
                    </div>

                    {(sVal !== null || nVal !== null) && (
                      <div className="mt-1 flex items-center justify-between text-[9.5px] font-mono text-slate-500 tabular-nums">
                        <span>{sVal !== null ? `Entidad: ${fmtIdx(sVal)}` : ''}</span>
                        <span>{nVal !== null ? `Nacional: ${fmtIdx(nVal)}` : ''}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Gender Inequality (IDG 2020) Women vs Men breakdown */}
            {hasGenderData && (
              <div className="rounded border border-slate-200 bg-slate-50/50 p-2.5 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-900">
                      Desigualdad de género (IDG 2020)
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      Escala 0–1 (menor valor indica menor desigualdad)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectModuleIndicator('IDG', 'desarrollo_humano', 'absolute')}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-bold text-rose-800 hover:border-petrol-800 cursor-pointer tabular-nums"
                    title="Representar IDG en el mapa"
                  >
                    {fmtIdx(profileRecord.values['IDG'])}
                  </button>
                </div>

                {/* Women vs Men paired bars */}
                {[
                  {
                    label: 'Empoderamiento',
                    mCode: 'IDG_EMPOD_M',
                    hCode: 'IDG_EMPOD_H',
                    mVal: profileRecord.values['IDG_EMPOD_M'],
                    hVal: profileRecord.values['IDG_EMPOD_H'],
                  },
                  {
                    label: 'Mercado laboral',
                    mCode: 'IDG_LAB_M',
                    hCode: 'IDG_LAB_H',
                    mVal: profileRecord.values['IDG_LAB_M'],
                    hVal: profileRecord.values['IDG_LAB_H'],
                  },
                ].map((pair) => (
                  <div key={pair.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-medium text-slate-700">{pair.label}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        M: {fmtIdx(pair.mVal)} · H: {fmtIdx(pair.hVal)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          selectModuleIndicator(pair.mCode, 'desarrollo_humano', 'absolute')
                        }
                        className="text-left cursor-pointer"
                        title={`Mapear ${pair.label} (Mujeres)`}
                      >
                        <div className="h-2 w-full rounded-xs bg-slate-200/80 overflow-hidden">
                          <div
                            className="h-full bg-teal-700"
                            style={{
                              width: `${typeof pair.mVal === 'number' ? Math.min(100, pair.mVal * 100) : 0}%`,
                            }}
                          />
                        </div>
                        <div className="mt-0.5 text-[9px] text-teal-800 font-medium">Mujeres</div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          selectModuleIndicator(pair.hCode, 'desarrollo_humano', 'absolute')
                        }
                        className="text-left cursor-pointer"
                        title={`Mapear ${pair.label} (Hombres)`}
                      >
                        <div className="h-2 w-full rounded-xs bg-slate-200/80 overflow-hidden">
                          <div
                            className="h-full bg-petrol-800"
                            style={{
                              width: `${typeof pair.hVal === 'number' ? Math.min(100, pair.hVal * 100) : 0}%`,
                            }}
                          />
                        </div>
                        <div className="mt-0.5 text-[9px] text-petrol-900 font-medium">Hombres</div>
                      </button>
                    </div>
                  </div>
                ))}

                {typeof profileRecord.values['IDG_SREP_M'] === 'number' && (
                  <button
                    type="button"
                    onClick={() =>
                      selectModuleIndicator('IDG_SREP_M', 'desarrollo_humano', 'absolute')
                    }
                    className="flex w-full items-center justify-between border-t border-slate-200 pt-1.5 text-[10px] hover:text-petrol-800 cursor-pointer"
                  >
                    <span className="font-medium text-slate-700">
                      Salud reproductiva (Mujeres)
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {fmtIdx(profileRecord.values['IDG_SREP_M'])}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Complementary PNUD indicators */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Indicadores complementarios PNUD
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  {
                    code: 'IDH_ICTPC',
                    label: 'Ingreso per cápita',
                    value: fmtMxn(profileRecord.values['IDH_ICTPC']),
                    sub: 'MXN / mes',
                  },
                  {
                    code: 'IDH_APE',
                    label: 'Escolaridad promedio',
                    value: fmtYears(profileRecord.values['IDH_APE']),
                    sub: 'Pob. 25+ años',
                  },
                  {
                    code: 'IDH_AEE',
                    label: 'Escolaridad esperada',
                    value: fmtYears(profileRecord.values['IDH_AEE']),
                    sub: 'Pob. 6–24 años',
                  },
                  ...(activeIdhYear === 2020
                    ? [
                        {
                          code: 'ICFM',
                          label: 'Capacidades (ICFM)',
                          value: fmtIdx(profileRecord.values['ICFM']),
                          sub: 'Corte 2018 (0–1)',
                        },
                      ]
                    : []),
                ].map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => selectModuleIndicator(item.code, 'desarrollo_humano', 'absolute')}
                    className={`rounded border p-2 text-left transition-colors cursor-pointer ${
                      indicatorCode === item.code
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[10px] text-slate-500 truncate">{item.label}</div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {item.value}
                    </div>
                    <div className="text-[9.5px] text-slate-500">{item.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="text-[11px] text-slate-500">
            Seleccione una entidad o municipio en el mapa para inspeccionar su perfil dimensional.
          </p>
        )}
      </section>

      {/* ================================================================= */}
      {/* 3. CLASIFICACIÓN OFICIAL PNUD (4 CATEGORÍAS FIJAS)                */}
      {/* ================================================================= */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Clasificación oficial de desarrollo humano ({activeIdhYear})
            </h4>
            <p className="text-[10px] text-slate-500">
              4 categorías fijas PNUD (sin recálculo por cuantiles)
            </p>
          </div>
          <button
            type="button"
            onClick={() => selectModuleIndicator('IDH_CAT', 'desarrollo_humano', 'absolute')}
            className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
              indicatorCode === 'IDH_CAT'
                ? 'border-petrol-800 bg-petrol-800 text-white'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-petrol-50'
            }`}
          >
            Ver en mapa
          </button>
        </div>

        {/* Stacked proportional bar by units */}
        <div className="flex h-3 w-full overflow-hidden rounded-xs bg-slate-100">
          {orderedCategories.map((cat) => (
            <div
              key={cat.code}
              style={{ width: `${cat.unitsPct}%`, backgroundColor: cat.color }}
              title={`${cat.label} (${cat.rangeLabel}): ${cat.units} unidades (${cat.unitsPct.toFixed(1)}%)`}
            />
          ))}
        </div>

        <div className="space-y-1.5">
          {orderedCategories.map((cat) => (
            <div
              key={cat.code}
              className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-[11px]"
            >
              <span
                className="h-2.5 w-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-semibold text-slate-800">{cat.label}</span>
                  <span className="font-mono text-[9.5px] text-slate-500">{cat.rangeLabel}</span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-xs bg-slate-100">
                  <div
                    className="h-full"
                    style={{ width: `${cat.unitsPct}%`, backgroundColor: cat.color }}
                  />
                </div>
              </div>
              <div className="text-right font-mono text-[10px] tabular-nums shrink-0">
                <div className="font-semibold text-slate-900">
                  {cat.units.toLocaleString('es-MX')} uds. ({cat.unitsPct.toFixed(1)}%)
                </div>
                <div className="text-[9.5px] text-slate-500">
                  Pob.: {cat.populationPct.toFixed(1)}%
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 4. EVOLUCIÓN TEMPORAL HOMOLOGADA (2010 → 2015 → 2020)             */}
      {/* ================================================================= */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Análisis temporal homologado (2010–2020)
            </h4>
            <p className="text-[10px] text-slate-500 truncate">
              {temporalSeries?.name ?? profileRecord?.name ?? 'Estados Unidos Mexicanos'}
            </p>
          </div>
          {temporalSeries?.category2010 && temporalSeries?.category2020 && (
            <span className="font-mono text-[10px] font-medium text-petrol-900 shrink-0">
              {temporalSeries.category2010} → {temporalSeries.category2020}
            </span>
          )}
        </div>

        {temporalLoading ? (
          <div className="py-4 text-center text-[11px] text-slate-500">
            Cargando serie comparable 2010–2015–2020…
          </div>
        ) : temporalSeries ? (
          <>
            {(() => {
              const pts = temporalSeries.points;
              const allVals = pts.flatMap((p) =>
                [p.idh, p.salud, p.educacion, p.ingreso].filter(
                  (v): v is number => typeof v === 'number' && Number.isFinite(v),
                ),
              );
              const rawMin = allVals.length > 0 ? Math.min(...allVals) : 0.3;
              const rawMax = allVals.length > 0 ? Math.max(...allVals) : 0.95;
              const yMin = Math.max(0, Math.floor((rawMin - 0.05) * 20) / 20);
              const yMax = Math.min(1, Math.ceil((rawMax + 0.04) * 20) / 20);
              const ySpan = Math.max(0.1, yMax - yMin);

              const W = 280;
              const H = 132;
              const padL = 32;
              const padR = 16;
              const padT = 12;
              const padB = 22;
              const plotW = W - padL - padR;
              const plotH = H - padT - padB;

              const xPos = (idx: number) => padL + (idx / 2) * plotW;
              const yPos = (val: number) => padT + ((yMax - val) / ySpan) * plotH;

              const seriesDefs = [
                { key: 'idh' as const, label: 'IDH', color: '#0e4d64', width: 2.3 },
                { key: 'salud' as const, label: 'Salud', color: '#047857', width: 1.5 },
                { key: 'educacion' as const, label: 'Educación', color: '#2563eb', width: 1.5 },
                { key: 'ingreso' as const, label: 'Ingreso', color: '#b45309', width: 1.5 },
              ];

              const yTicks = [yMin, yMin + ySpan / 2, yMax];

              return (
                <div>
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="w-full h-36"
                    role="img"
                    aria-label="Evolución 2010–2020 del IDH y sus dimensiones"
                  >
                    {yTicks.map((t) => (
                      <g key={t}>
                        <line
                          x1={padL}
                          y1={yPos(t)}
                          x2={W - padR}
                          y2={yPos(t)}
                          stroke="#e2e8f0"
                          strokeDasharray="2 2"
                        />
                        <text
                          x={padL - 4}
                          y={yPos(t) + 3}
                          textAnchor="end"
                          fontSize="8.5"
                          fill="#64748b"
                          fontFamily="monospace"
                        >
                          {t.toFixed(2)}
                        </text>
                      </g>
                    ))}

                    {pts.map((p, idx) => (
                      <text
                        key={p.year}
                        x={xPos(idx)}
                        y={H - 6}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight={p.year === activeIdhYear ? '700' : '500'}
                        fill={p.year === activeIdhYear ? '#0e4d64' : '#475569'}
                        fontFamily="monospace"
                      >
                        {p.year}
                      </text>
                    ))}

                    {seriesDefs.map((s) => {
                      const validPts = pts
                        .map((p, idx) => ({ idx, val: p[s.key] }))
                        .filter((d): d is { idx: number; val: number } => d.val !== null);
                      if (validPts.length < 2) return null;
                      const pathD = validPts
                        .map(
                          (d, i) =>
                            `${i === 0 ? 'M' : 'L'} ${xPos(d.idx).toFixed(1)} ${yPos(d.val).toFixed(1)}`,
                        )
                        .join(' ');
                      return (
                        <g key={s.key}>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={s.width}
                          />
                          {validPts.map((d) => (
                            <circle
                              key={`${s.key}-${d.idx}`}
                              cx={xPos(d.idx)}
                              cy={yPos(d.val)}
                              r={s.key === 'idh' ? 3 : 2.3}
                              fill={s.color}
                              stroke="#ffffff"
                              strokeWidth={0.9}
                            />
                          ))}
                        </g>
                      );
                    })}
                  </svg>

                  {/* Compact Legend + Δ 2010–2020 */}
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {[
                      { label: 'IDH', delta: temporalSeries.deltaIdh2010_2020, color: '#0e4d64' },
                      { label: 'Salud', delta: temporalSeries.deltaSalud2010_2020, color: '#047857' },
                      { label: 'Educación', delta: temporalSeries.deltaEduc2010_2020, color: '#2563eb' },
                      { label: 'Ingreso', delta: temporalSeries.deltaIngreso2010_2020, color: '#b45309' },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between rounded border border-slate-200/80 bg-slate-50/70 px-2 py-1 text-[10px]"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <span
                            className="h-2 w-2 rounded-xs shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          {row.label}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            row.delta === null
                              ? 'text-slate-400'
                              : row.delta >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {fmtDelta(row.delta)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="border-t border-slate-100 pt-2 text-[10px] leading-snug text-slate-500">
              Serie 2010–2020 metodológicamente homologada por el PNUD para IDH y sus tres
              subíndices. El IDG municipal se publica únicamente para 2020
              {manifest?.nationalIdgSeries
                ? ` (referencia nacional oficial IDG: 2010=${fmtIdx(manifest.nationalIdgSeries['2010'])}, 2015=${fmtIdx(manifest.nationalIdgSeries['2015'])}, 2020=${fmtIdx(manifest.nationalIdgSeries['2020'])})`
                : ''}
              .
            </div>
          </>
        ) : (
          <p className="text-[11px] text-slate-500">
            No se dispone de serie temporal comparable para esta unidad territorial.
          </p>
        )}
      </section>

      {/* ================================================================= */}
      {/* 5. COMPARACIÓN TERRITORIAL (TOP 6 MAYOR / TOP 5 MENOR)            */}
      {/* ================================================================= */}
      {highestRanking.length > 0 && !isOfficialCategoryMode && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              Comparación territorial · {activeIndicator.shortLabel}
            </h4>
            <p className="text-[10px] text-slate-500">
              Haga clic en cualquier unidad para seleccionarla en el mapa y actualizar su perfil
            </p>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
              Valores más altos
            </div>
            {highestRanking.map((item) => {
              const maxRef = Math.max(1e-6, highestRanking[0]?.value ?? 1);
              const wPct = Math.min(100, Math.max(4, (item.value / maxRef) * 100));
              const isSelected = selectedRecord?.cvegeo === item.cvegeo;
              return (
                <button
                  key={`hi-${item.cvegeo}`}
                  type="button"
                  onClick={() => selectTerritoryByCvegeo(item.cvegeo)}
                  className={`block w-full rounded border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-petrol-800 bg-petrol-50/70'
                      : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-slate-800">
                      {item.name}
                      {item.entityName && filter.level === 'municipio' ? (
                        <span className="ml-1 text-[10px] font-normal text-slate-500">
                          ({item.entityName})
                        </span>
                      ) : null}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatIndicatorValue(item.value, effectiveFormat)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-petrol-800"
                      style={{ width: `${wPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {lowestRanking.length > 0 && (
            <div className="space-y-1 border-t border-slate-100 pt-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-800">
                Valores más bajos
              </div>
              {lowestRanking.map((item) => {
                const maxRef = Math.max(1e-6, highestRanking[0]?.value ?? 1);
                const wPct = Math.min(100, Math.max(4, (item.value / maxRef) * 100));
                const isSelected = selectedRecord?.cvegeo === item.cvegeo;
                return (
                  <button
                    key={`lo-${item.cvegeo}`}
                    type="button"
                    onClick={() => selectTerritoryByCvegeo(item.cvegeo)}
                    className={`block w-full rounded border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-slate-800">
                        {item.name}
                        {item.entityName && filter.level === 'municipio' ? (
                          <span className="ml-1 text-[10px] font-normal text-slate-500">
                            ({item.entityName})
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatIndicatorValue(item.value, effectiveFormat)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-amber-600"
                        style={{ width: `${wPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
