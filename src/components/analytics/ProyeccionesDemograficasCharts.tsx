import { useMemo, useState } from 'react';
import {
  extractUnitPyramid,
  getProjectionPhase,
  getProjectionPhaseShortLabel,
  PROJECTIONS_MAX_YEAR,
  PROJECTIONS_MIN_YEAR,
  PROJECTIONS_RECONSTRUCTED_CUTOFF,
} from '../../services/data/conapoProjectionsLoader';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface ProyeccionesDemograficasChartsProps {
  state: GeoSocialState;
}

const PYRAMID_QUICK_YEARS = [1990, 2005, 2019, 2020, 2030, 2040];

function formatCompactPop(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toLocaleString('es-MX', { maximumFractionDigits: 0 });
}

function formatSigned(val: number | null, suffix = '', digits = 1): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

export function ProyeccionesDemograficasCharts({ state }: ProyeccionesDemograficasChartsProps) {
  const {
    projectionsManifest,
    projectionsNacEnt,
    projectionsMunIndex,
    projectionsAnnualMunByYear,
    projectionsStatePyramidsByEnt,
    projectionYear,
    setProjectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionFocusUnit,
    selectedUnitProjectionSeries,
    selectedUnitProjectionPyramid,
    selectedUnitCensusVsProjection,
    indicatorCode,
    selectModuleIndicator,
    setActiveModal,
    areaKm2Lookup,
    ensureAllHistoricalMuniYears,
    historicalMuniByYear,
  } = state;

  const [pyramidMode, setPyramidMode] = useState<'pct' | 'abs'>('pct');
  const [pyramidRefYear, setPyramidRefYear] = useState<number | null>(2020);
  const [seriesMetric, setSeriesMetric] = useState<'population' | 'density' | 'aging'>('population');
  const [loadingMuniCensus, setLoadingMuniCensus] = useState(false);

  const activePhase = getProjectionPhase(projectionYear);
  const isProjected = activePhase === 'proyectada';

  // Active unit tuple & derived summary for active projectionYear
  const activeUnitMetrics = useMemo(() => {
    const yi = Math.max(0, Math.min(50, projectionYear - PROJECTIONS_MIN_YEAR));
    const fromIdx = Math.max(0, Math.min(50, projectionGrowthFromYear - PROJECTIONS_MIN_YEAR));
    const toIdx = Math.max(0, Math.min(50, projectionGrowthToYear - PROJECTIONS_MIN_YEAR));
    const dt = projectionGrowthToYear - projectionGrowthFromYear;

    const areaKm2 =
      areaKm2Lookup[projectionFocusUnit.cvegeo] ??
      (projectionFocusUnit.cvegeo === '00' ? 1960646.7 : null);

    let tuple: (number | null)[] | null = null;
    if (projectionFocusUnit.level === 'nacional' || projectionFocusUnit.level === 'entidad') {
      const key = projectionFocusUnit.level === 'nacional' ? '00' : projectionFocusUnit.cvegeo;
      tuple = projectionsNacEnt?.units[key]?.series[yi] ?? null;
    } else if (projectionFocusUnit.level === 'municipio') {
      tuple = projectionsAnnualMunByYear[projectionYear]?.data[projectionFocusUnit.cvegeo] ?? null;
    }

    const activeSeriesPt = selectedUnitProjectionSeries[yi] ?? null;
    const pobFrom = selectedUnitProjectionSeries[fromIdx]?.population ?? null;
    const pobTo = selectedUnitProjectionSeries[toIdx]?.population ?? null;
    const pob = tuple ? (tuple[0] as number) : (activeSeriesPt?.population ?? null);
    const hom = tuple ? (tuple[1] as number | null) : null;
    const muj = tuple ? (tuple[2] as number | null) : null;
    const p0_14 = tuple ? (tuple[3] as number | null) : null;
    const p15_64 = tuple ? (tuple[4] as number | null) : null;
    const p65m = tuple ? (tuple[6] as number | null) : null;
    const edadMed = tuple ? (tuple[7] as number | null) : null;
    const indEnv65 = tuple ? (tuple[9] as number | null) : null;
    const rhm = tuple ? (tuple[10] as number | null) : null;
    const razDep = tuple ? (tuple[11] as number | null) : null;
    const razDepInf = tuple ? (tuple[12] as number | null) : null;
    const razDepAdu = tuple ? (tuple[13] as number | null) : null;

    const densityKm2 = pob !== null && areaKm2 && areaKm2 > 0 ? pob / areaKm2 : null;
    const growthAbs = pobFrom !== null && pobTo !== null && dt > 0 ? pobTo - pobFrom : null;
    const growthPct =
      pobFrom !== null && pobFrom > 0 && pobTo !== null && dt > 0
        ? ((pobTo - pobFrom) / pobFrom) * 100
        : null;
    const growthTmac =
      pobFrom !== null && pobFrom > 0 && pobTo !== null && pobTo > 0 && dt > 0
        ? (Math.pow(pobTo / pobFrom, 1 / dt) - 1) * 100
        : null;

    const munMeta =
      projectionFocusUnit.level === 'municipio'
        ? projectionsMunIndex?.municipios[projectionFocusUnit.cvegeo] ?? null
        : null;

    return {
      areaKm2,
      pob,
      hom,
      muj,
      malePct: pob && hom !== null ? (hom / pob) * 100 : null,
      femalePct: pob && muj !== null ? (muj / pob) * 100 : null,
      pct0_14: pob && p0_14 !== null ? (p0_14 / pob) * 100 : null,
      pct15_64: pob && p15_64 !== null ? (p15_64 / pob) * 100 : null,
      pct65m: pob && p65m !== null ? (p65m / pob) * 100 : null,
      edadMed,
      indEnv65,
      rhm,
      razDep,
      razDepInf,
      razDepAdu,
      densityKm2,
      growthAbs,
      growthPct,
      growthTmac,
      munMeta,
    };
  }, [
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    projectionFocusUnit,
    projectionsNacEnt,
    projectionsAnnualMunByYear,
    projectionsMunIndex,
    selectedUnitProjectionSeries,
    areaKm2Lookup,
  ]);

  // Reference pyramid overlay for visual comparison (e.g. 1990, 2020 or 2040)
  const referencePyramid = useMemo(() => {
    if (pyramidRefYear === null || pyramidRefYear === projectionYear) return [];
    const entKey =
      projectionFocusUnit.level === 'municipio' ? projectionFocusUnit.cvegeo.slice(0, 2) : '';
    return extractUnitPyramid({
      cvegeo: projectionFocusUnit.cvegeo,
      level: projectionFocusUnit.level,
      year: pyramidRefYear,
      nacEnt: projectionsNacEnt,
      statePyramids: entKey ? (projectionsStatePyramidsByEnt[entKey] ?? null) : null,
    });
  }, [
    pyramidRefYear,
    projectionYear,
    projectionFocusUnit,
    projectionsNacEnt,
    projectionsStatePyramidsByEnt,
  ]);

  const hasAgingSeries =
    selectedUnitProjectionSeries.length > 0 &&
    selectedUnitProjectionSeries.some((pt) => pt.indEnv65 != null && pt.razDep != null);

  const effectiveSeriesMetric =
    seriesMetric === 'aging' && !hasAgingSeries ? 'population' : seriesMetric;

  const isPost2022Excluded =
    projectionFocusUnit.level === 'municipio' &&
    projectionsManifest?.post2022ExcludedCvegeos.includes(projectionFocusUnit.cvegeo);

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

  if (!projectionsNacEnt) {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-3.5 text-xs text-slate-600">
        Cargando base oficial de Reconstrucción y Proyecciones Demográficas CONAPO 1990–2040...
      </section>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* 1. Territorial Header + Reconstructed vs Projected Banner */}
      <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
              Proyecciones demográficas · CONAPO 1990–2040
            </div>
            <div
              className="mt-0.5 text-xs font-bold text-slate-900 truncate"
              title={projectionFocusUnit.name}
            >
              {projectionFocusUnit.name}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 font-mono tabular-nums">
              <span>CVEGEO: {projectionFocusUnit.cvegeo}</span>
              <span>·</span>
              <span>
                {projectionFocusUnit.level === 'nacional'
                  ? 'Ámbito nacional'
                  : projectionFocusUnit.level === 'entidad'
                    ? 'Entidad federativa'
                    : 'Municipio'}
              </span>
              {activeUnitMetrics.areaKm2 && (
                <>
                  <span>·</span>
                  <span>
                    {activeUnitMetrics.areaKm2.toLocaleString('es-MX', {
                      maximumFractionDigits: 1,
                    })}{' '}
                    km²
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div
              className={`font-mono text-base font-bold tabular-nums leading-none ${
                isProjected ? 'text-amber-900' : 'text-petrol-900'
              }`}
            >
              {projectionYear}
            </div>
            <div
              className={`mt-1 text-[10px] font-semibold ${
                isProjected ? 'text-amber-800' : 'text-petrol-800'
              }`}
            >
              {getProjectionPhaseShortLabel(projectionYear)}
            </div>
          </div>
        </div>

        {/* Unmistakable Phase Disclosure Box */}
        <div
          className={`rounded border px-2.5 py-2 text-[10.5px] leading-snug ${
            isProjected
              ? 'border-amber-300 bg-amber-50/75 text-amber-950'
              : 'border-petrol-800/25 bg-petrol-50/60 text-petrol-950'
          }`}
        >
          <div className="font-semibold">
            {isProjected
              ? 'Proyección futura (2020–2040) · Escenario demográfico CONAPO'
              : 'Población reconstruida (1990–2019) · Conciliación Demográfica CONAPO'}
          </div>
          <p className="mt-0.5 text-[10px] opacity-90">
            Cifras a mitad de año (1 de julio) publicadas por SGCONAPO (2024).{' '}
            {isProjected
              ? 'No corresponde a un conteo censal observado del INEGI.'
              : 'Serie conciliada retrospectivamente; puede diferir de los conteos censales directos.'}
          </p>
        </div>

        {/* Municipal territorial reconstruction status (Modificado / Nuevo) */}
        {activeUnitMetrics.munMeta && activeUnitMetrics.munMeta[2] !== 'N' && (
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] text-slate-700 leading-snug">
            <span className="font-semibold text-slate-900">
              Estatus territorial CONAPO:{' '}
              {projectionsMunIndex?.estMunLabels[activeUnitMetrics.munMeta[2]] ??
                activeUnitMetrics.munMeta[2]}
            </span>
            {activeUnitMetrics.munMeta[3] > 0 && (
              <span>
                {' '}
                (cambio territorial registrado en {activeUnitMetrics.munMeta[3]}; serie
                reconstruida hacia atrás con la delimitación municipal 2022).
              </span>
            )}
          </div>
        )}

        {isPost2022Excluded && (
          <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-2 text-[10.5px] text-amber-950 leading-snug">
            Este municipio fue creado después de 2022 y no cuenta con serie independiente en la
            edición CONAPO 2024 (2,475 municipios). Su población está integrada en su municipio de
            origen.
          </div>
        )}
      </section>

      {/* 2. Interactive Demographic KPI Grid */}
      {!isPost2022Excluded && (
        <section className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => selectModuleIndicator('POB_MIT', 'proyecciones_demograficas')}
            className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
              indicatorCode === 'POB_MIT'
                ? 'border-petrol-800 bg-petrol-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-[10px] text-slate-500">
              Población {isProjected ? 'proyectada' : 'reconstruida'} ({projectionYear})
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {activeUnitMetrics.pob !== null
                ? activeUnitMetrics.pob.toLocaleString('es-MX')
                : 'N/D'}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">POB_MIT · 1 jul.</div>
          </button>

          <button
            type="button"
            onClick={() => selectModuleIndicator('DENS_PROY', 'proyecciones_demograficas')}
            className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
              indicatorCode === 'DENS_PROY'
                ? 'border-petrol-800 bg-petrol-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-[10px] text-slate-500">Densidad {projectionYear}</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-sci-green-800 tabular-nums">
              {activeUnitMetrics.densityKm2 !== null
                ? `${activeUnitMetrics.densityKm2.toLocaleString('es-MX', {
                    maximumFractionDigits: 1,
                  })}`
                : 'N/D'}
            </div>
            <div className="text-[10px] text-slate-500 tabular-nums">hab./km² (WGS84 MG)</div>
          </button>

          <button
            type="button"
            onClick={() => selectModuleIndicator('CREC_PCT_PERIODO', 'proyecciones_demograficas')}
            className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
              indicatorCode === 'CREC_PCT_PERIODO' || indicatorCode === 'CREC_TMAC_PERIODO'
                ? 'border-petrol-800 bg-petrol-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-[10px] text-slate-500">
              Crecimiento {projectionGrowthFromYear}–{projectionGrowthToYear}
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                activeUnitMetrics.growthPct === null
                  ? 'text-slate-500'
                  : activeUnitMetrics.growthPct >= 0
                    ? 'text-sci-green-800'
                    : 'text-rose-700'
              }`}
            >
              {formatSigned(activeUnitMetrics.growthPct, '%', 1)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono tabular-nums truncate">
              TMAC: {formatSigned(activeUnitMetrics.growthTmac, '%', 2)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectModuleIndicator('IND_ENV_65', 'proyecciones_demograficas')}
            className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
              indicatorCode === 'IND_ENV_65' || indicatorCode === 'EDAD_MED'
                ? 'border-petrol-800 bg-petrol-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-[10px] text-slate-500">Envejecimiento 65+</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-petrol-900 tabular-nums">
              {activeUnitMetrics.indEnv65 !== null ? activeUnitMetrics.indEnv65.toFixed(1) : 'N/D'}
            </div>
            <div className="text-[10px] text-slate-500 tabular-nums">
              Edad med.:{' '}
              {activeUnitMetrics.edadMed !== null
                ? `${activeUnitMetrics.edadMed.toFixed(1)} a.`
                : 'N/D'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectModuleIndicator('RAZ_DEP', 'proyecciones_demograficas')}
            className={`col-span-2 rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
              indicatorCode === 'RAZ_DEP' ||
              indicatorCode === 'RAZ_DEP_INF' ||
              indicatorCode === 'RAZ_DEP_ADU'
                ? 'border-petrol-800 bg-petrol-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] text-slate-500">
                Razón de dependencia demográfica ({projectionYear})
              </span>
              <span className="font-mono text-xs font-bold text-petrol-900 tabular-nums">
                {activeUnitMetrics.razDep !== null
                  ? `${activeUnitMetrics.razDep.toFixed(1)} dep. / 100 activos`
                  : 'Cargando...'}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-600 font-mono tabular-nums">
              <span>
                Infantil (0–14):{' '}
                {activeUnitMetrics.razDepInf !== null
                  ? activeUnitMetrics.razDepInf.toFixed(1)
                  : 'N/D'}
              </span>
              <span>
                Adulta (65+):{' '}
                {activeUnitMetrics.razDepAdu !== null
                  ? activeUnitMetrics.razDepAdu.toFixed(1)
                  : 'N/D'}
              </span>
            </div>
          </button>
        </section>
      )}

      {/* 3. Sex Split Bar (HOM_MIT / MUJ_MIT) */}
      {!isPost2022Excluded && activeUnitMetrics.hom !== null && activeUnitMetrics.muj !== null && (
        <section className="rounded-md border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-900">
            <span>Composición por sexo ({projectionYear})</span>
            <span className="font-mono text-[10px] font-normal text-slate-500 tabular-nums">
              RHM: {activeUnitMetrics.rhm !== null ? activeUnitMetrics.rhm.toFixed(1) : 'N/D'}
            </span>
          </div>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-xs bg-slate-100">
            <div
              style={{
                width: `${activeUnitMetrics.malePct ?? 50}%`,
                backgroundColor: isProjected ? '#1d5b79' : '#0e4d64',
              }}
            />
            <div
              style={{
                width: `${activeUnitMetrics.femalePct ?? 50}%`,
                backgroundColor: isProjected ? '#b45309' : '#1b7a56',
              }}
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => selectModuleIndicator('HOM_MIT', 'proyecciones_demograficas')}
              className={`rounded border px-2 py-1 text-left cursor-pointer ${
                indicatorCode === 'HOM_MIT'
                  ? 'border-petrol-800 bg-petrol-50'
                  : 'border-slate-200 bg-slate-50/70 hover:border-petrol-800/50'
              }`}
            >
              <div className="text-[10px] font-medium text-petrol-900">Hombres (HOM_MIT)</div>
              <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {activeUnitMetrics.hom.toLocaleString('es-MX')}
                <span className="ml-1 text-[10px] font-normal text-slate-500">
                  ({activeUnitMetrics.malePct?.toFixed(1)}%)
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => selectModuleIndicator('MUJ_MIT', 'proyecciones_demograficas')}
              className={`rounded border px-2 py-1 text-left cursor-pointer ${
                indicatorCode === 'MUJ_MIT'
                  ? 'border-amber-700 bg-amber-50'
                  : 'border-slate-200 bg-slate-50/70 hover:border-amber-700/50'
              }`}
            >
              <div className="text-[10px] font-medium text-slate-700">Mujeres (MUJ_MIT)</div>
              <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {activeUnitMetrics.muj.toLocaleString('es-MX')}
                <span className="ml-1 text-[10px] font-normal text-slate-500">
                  ({activeUnitMetrics.femalePct?.toFixed(1)}%)
                </span>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* 4. Interactive Population Pyramid 1990–2040 with Reference Silhouette Overlay */}
      {!isPost2022Excluded && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Pirámide poblacional ({projectionYear})
              </h4>
              <p className="text-[10px] text-slate-500">
                18 grupos quinquenales (00–04 a 85+) ·{' '}
                {isProjected ? 'Proyectada' : 'Reconstruida'}
              </p>
            </div>
            <div className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setPyramidMode('pct')}
                className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                  pyramidMode === 'pct'
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                %
              </button>
              <button
                type="button"
                onClick={() => setPyramidMode('abs')}
                className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                  pyramidMode === 'abs'
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hab.
              </button>
            </div>
          </div>

          {/* Quick year selector & Reference Silhouette selector */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-y border-slate-100 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {PYRAMID_QUICK_YEARS.map((yr) => {
                const active = projectionYear === yr;
                const yrProj = yr > PROJECTIONS_RECONSTRUCTED_CUTOFF;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setProjectionYear(yr)}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums cursor-pointer ${
                      active
                        ? yrProj
                          ? 'border-amber-700 bg-amber-700 text-white'
                          : 'border-petrol-800 bg-petrol-800 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-600">
              <span>Silueta:</span>
              <select
                value={pyramidRefYear ?? ''}
                onChange={(e) =>
                  setPyramidRefYear(e.target.value ? Number(e.target.value) : null)
                }
                aria-label="Año de silueta comparativa"
                className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-slate-800"
              >
                <option value="">Ninguna</option>
                <option value="1990">1990</option>
                <option value="2005">2005</option>
                <option value="2020">2020</option>
                <option value="2040">2040</option>
              </select>
            </div>
          </div>

          {selectedUnitProjectionPyramid.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-slate-500">
              Cargando pirámide quinquenal municipal de {projectionFocusUnit.name}...
            </p>
          ) : (
            (() => {
              const ordered = [...selectedUnitProjectionPyramid].reverse();
              const refByIdx = new Map(referencePyramid.map((r) => [r.groupIndex, r]));
              const maxSide = Math.max(
                1e-6,
                ...ordered.flatMap((row) => {
                  const ref = refByIdx.get(row.groupIndex);
                  if (pyramidMode === 'pct') {
                    return [row.malePct, row.femalePct, ref?.malePct ?? 0, ref?.femalePct ?? 0];
                  }
                  return [row.male, row.female, ref?.male ?? 0, ref?.female ?? 0];
                }),
              );
              const maleBarColor = isProjected ? '#1d5b79' : '#0e4d64';
              const femaleBarColor = isProjected ? '#b45309' : '#1b7a56';

              return (
                <div>
                  <div className="mb-1.5 grid grid-cols-[1fr_42px_1fr] items-center text-[10px] font-semibold">
                    <span className="pr-1.5 text-right text-petrol-900">Hombres</span>
                    <span className="text-center text-slate-500">Edad</span>
                    <span className={`pl-1.5 ${isProjected ? 'text-amber-800' : 'text-sci-green-800'}`}>
                      Mujeres
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    {ordered.map((row) => {
                      const ref = refByIdx.get(row.groupIndex);
                      const mVal = pyramidMode === 'pct' ? row.malePct : row.male;
                      const fVal = pyramidMode === 'pct' ? row.femalePct : row.female;
                      const refMVal = ref ? (pyramidMode === 'pct' ? ref.malePct : ref.male) : null;
                      const refFVal = ref ? (pyramidMode === 'pct' ? ref.femalePct : ref.female) : null;

                      const mW = (mVal / maxSide) * 100;
                      const fW = (fVal / maxSide) * 100;
                      const refMW = refMVal !== null ? (refMVal / maxSide) * 100 : null;
                      const refFW = refFVal !== null ? (refFVal / maxSide) * 100 : null;

                      return (
                        <div
                          key={row.ageLabel}
                          title={`${row.ageLabel} años (${projectionYear}) — H: ${row.male.toLocaleString('es-MX')} (${row.malePct.toFixed(2)}%) · M: ${row.female.toLocaleString('es-MX')} (${row.femalePct.toFixed(2)}%)`}
                          className="grid grid-cols-[1fr_42px_1fr] items-center gap-1 py-0.5 hover:bg-slate-50"
                        >
                          {/* Male bar */}
                          <div className="flex items-center justify-end gap-1">
                            <span className="hidden sm:inline font-mono text-[9px] text-slate-500 tabular-nums">
                              {pyramidMode === 'pct'
                                ? `${row.malePct.toFixed(1)}%`
                                : formatCompactPop(row.male)}
                            </span>
                            <div className="relative flex h-2.5 flex-1 justify-end overflow-hidden rounded-l-xs bg-slate-100">
                              <div
                                className="h-full transition-all"
                                style={{
                                  width: `${mW > 0 ? Math.max(1.5, mW) : 0}%`,
                                  backgroundColor: maleBarColor,
                                }}
                              />
                              {refMW !== null && refMW > 0 && (
                                <div
                                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-slate-900/75"
                                  style={{ right: `${Math.min(99, refMW)}%` }}
                                  title={`Referencia ${pyramidRefYear}: ${pyramidMode === 'pct' ? `${ref?.malePct.toFixed(1)}%` : ref?.male.toLocaleString('es-MX')}`}
                                />
                              )}
                            </div>
                          </div>

                          {/* Age label */}
                          <span className="text-center font-mono text-[9.5px] font-medium text-slate-700 tabular-nums">
                            {row.ageLabel}
                          </span>

                          {/* Female bar */}
                          <div className="flex items-center gap-1">
                            <div className="relative flex h-2.5 flex-1 justify-start overflow-hidden rounded-r-xs bg-slate-100">
                              <div
                                className="h-full transition-all"
                                style={{
                                  width: `${fW > 0 ? Math.max(1.5, fW) : 0}%`,
                                  backgroundColor: femaleBarColor,
                                }}
                              />
                              {refFW !== null && refFW > 0 && (
                                <div
                                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-slate-900/75"
                                  style={{ left: `${Math.min(99, refFW)}%` }}
                                  title={`Referencia ${pyramidRefYear}: ${pyramidMode === 'pct' ? `${ref?.femalePct.toFixed(1)}%` : ref?.female.toLocaleString('es-MX')}`}
                                />
                              )}
                            </div>
                            <span className="hidden sm:inline font-mono text-[9px] text-slate-500 tabular-nums">
                              {pyramidMode === 'pct'
                                ? `${row.femalePct.toFixed(1)}%`
                                : formatCompactPop(row.female)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pyramidRefYear !== null && pyramidRefYear !== projectionYear && (
                    <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-slate-500">
                      <span>Marca vertical oscura = perfil {pyramidRefYear}</span>
                      <span className="font-mono tabular-nums">
                        Total {projectionYear}:{' '}
                        {selectedUnitProjectionPyramid
                          .reduce((acc, r) => acc + r.total, 0)
                          .toLocaleString('es-MX')}
                      </span>
                    </div>
                  )}

                  {/* Large age groups strip */}
                  {activeUnitMetrics.pct0_14 !== null && (
                    <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2">
                      {[
                        {
                          code: 'PCT_00_14',
                          label: '0–14 años',
                          val: activeUnitMetrics.pct0_14,
                        },
                        {
                          code: 'PCT_15_64',
                          label: '15–64 años',
                          val: activeUnitMetrics.pct15_64,
                        },
                        {
                          code: 'PCT_65_MAS',
                          label: '65+ años',
                          val: activeUnitMetrics.pct65m,
                        },
                      ].map((g) => (
                        <button
                          key={g.code}
                          type="button"
                          onClick={() => selectModuleIndicator(g.code, 'proyecciones_demograficas')}
                          className={`rounded border px-2 py-1 text-left cursor-pointer ${
                            indicatorCode === g.code
                              ? 'border-petrol-800 bg-petrol-50'
                              : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                          }`}
                        >
                          <div className="text-[9.5px] text-slate-600">{g.label}</div>
                          <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                            {g.val !== null ? `${g.val.toFixed(1)}%` : 'N/D'}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}

      {/* 5. Time Series 1990–2040 (Reconstruida vs Proyectada + INEGI Observed Overlay) */}
      {!isPost2022Excluded && selectedUnitProjectionSeries.length > 0 && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Serie temporal 1990–2040
              </h4>
              <p className="text-[10px] text-slate-500">
                Línea sólida: reconstruida · Punteada: proyectada
              </p>
            </div>
            <div className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setSeriesMetric('population')}
                className={`rounded-xs px-1.5 py-0.5 font-medium cursor-pointer ${
                  effectiveSeriesMetric === 'population'
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pob.
              </button>
              <button
                type="button"
                onClick={() => setSeriesMetric('density')}
                className={`rounded-xs px-1.5 py-0.5 font-medium cursor-pointer ${
                  effectiveSeriesMetric === 'density'
                    ? 'bg-petrol-800 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dens.
              </button>
              {hasAgingSeries && (
                <button
                  type="button"
                  onClick={() => setSeriesMetric('aging')}
                  className={`rounded-xs px-1.5 py-0.5 font-medium cursor-pointer ${
                    effectiveSeriesMetric === 'aging'
                      ? 'bg-petrol-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Envej.
                </button>
              )}
            </div>
          </div>

          {(() => {
            const W = 310;
            const H = 148;
            const padL = 42;
            const padR = 10;
            const padT = 14;
            const padB = 24;
            const plotW = W - padL - padR;
            const plotH = H - padT - padB;

            const xForYear = (yr: number) =>
              padL + ((yr - PROJECTIONS_MIN_YEAR) / (PROJECTIONS_MAX_YEAR - PROJECTIONS_MIN_YEAR)) * plotW;

            const getVal = (pt: (typeof selectedUnitProjectionSeries)[number]): number | null => {
              if (effectiveSeriesMetric === 'density') return pt.densityKm2;
              if (effectiveSeriesMetric === 'aging') return pt.indEnv65 ?? null;
              return pt.population;
            };

            const numericValues = selectedUnitProjectionSeries
              .map(getVal)
              .filter((v): v is number => v !== null && Number.isFinite(v));

            const inegiOverlayVals =
              effectiveSeriesMetric === 'population'
                ? selectedUnitCensusVsProjection
                    .map((p) => p.inegiPopulation)
                    .filter((v): v is number => v !== null)
                : [];

            const agingDepVals =
              effectiveSeriesMetric === 'aging'
                ? selectedUnitProjectionSeries
                    .map((p) => p.razDep ?? null)
                    .filter((v): v is number => v !== null)
                : [];

            const allVals = [...numericValues, ...inegiOverlayVals, ...agingDepVals];
            const minV = allVals.length > 0 ? Math.min(...allVals) * 0.94 : 0;
            const maxV = allVals.length > 0 ? Math.max(...allVals) * 1.04 : 1;
            const spanV = Math.max(1e-6, maxV - minV);
            const yForVal = (v: number) => padT + plotH - ((v - minV) / spanV) * plotH;

            const reconPts = selectedUnitProjectionSeries.filter(
              (pt) => pt.year <= PROJECTIONS_RECONSTRUCTED_CUTOFF && getVal(pt) !== null,
            );
            // Connect 2019 -> 2020 cleanly on projected dashed segment
            const projPts = selectedUnitProjectionSeries.filter(
              (pt) => pt.year >= PROJECTIONS_RECONSTRUCTED_CUTOFF && getVal(pt) !== null,
            );

            const toPath = (pts: typeof selectedUnitProjectionSeries) =>
              pts
                .map((pt, i) => {
                  const v = getVal(pt)!;
                  return `${i === 0 ? 'M' : 'L'}${xForYear(pt.year).toFixed(1)},${yForVal(v).toFixed(1)}`;
                })
                .join(' ');

            const reconPath = toPath(reconPts);
            const projPath = toPath(projPts);
            const splitX = xForYear(2019.5);
            const activePt = selectedUnitProjectionSeries.find((p) => p.year === projectionYear);
            const activeVal = activePt ? getVal(activePt) : null;

            return (
              <div>
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="Serie temporal CONAPO 1990-2040"
                >
                  {/* Shaded projection zone (2020-2040) */}
                  <rect
                    x={splitX}
                    y={padT}
                    width={W - padR - splitX}
                    height={plotH}
                    fill="#fef3c7"
                    fillOpacity="0.45"
                  />

                  {/* Horizontal gridlines */}
                  {[0, 0.5, 1].map((t) => {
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
                          strokeWidth="0.75"
                        />
                        <text
                          x={padL - 4}
                          y={y + 3}
                          textAnchor="end"
                          fontSize="8.5"
                          fill="#64748b"
                          className="font-mono"
                        >
                          {effectiveSeriesMetric === 'population'
                            ? formatCompactPop(val)
                            : val.toFixed(effectiveSeriesMetric === 'density' ? 0 : 0)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical boundary 2019 | 2020 */}
                  <line
                    x1={splitX}
                    x2={splitX}
                    y1={padT}
                    y2={padT + plotH}
                    stroke="#b45309"
                    strokeWidth="1"
                    strokeDasharray="3 2"
                  />
                  <text
                    x={splitX - 3}
                    y={padT + 8}
                    textAnchor="end"
                    fontSize="7.5"
                    fill="#0e4d64"
                    fontWeight="600"
                  >
                    Reconstruida
                  </text>
                  <text
                    x={splitX + 3}
                    y={padT + 8}
                    textAnchor="start"
                    fontSize="7.5"
                    fill="#92400e"
                    fontWeight="600"
                  >
                    Proyectada
                  </text>

                  {/* Optional Razón de dependencia secondary line in aging mode */}
                  {effectiveSeriesMetric === 'aging' && (
                    <path
                      d={selectedUnitProjectionSeries
                        .filter((pt) => pt.razDep != null)
                        .map(
                          (pt, i) =>
                            `${i === 0 ? 'M' : 'L'}${xForYear(pt.year).toFixed(1)},${yForVal(pt.razDep!).toFixed(1)}`,
                        )
                        .join(' ')}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth="1.2"
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Reconstructed line (solid petrol) */}
                  {reconPath && (
                    <path
                      d={reconPath}
                      fill="none"
                      stroke="#0e4d64"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Projected line (dashed amber) */}
                  {projPath && (
                    <path
                      d={projPath}
                      fill="none"
                      stroke="#b45309"
                      strokeWidth="2.2"
                      strokeDasharray="5 3"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* INEGI Census / Intercensal markers on population chart */}
                  {effectiveSeriesMetric === 'population' &&
                    selectedUnitCensusVsProjection.map((pt) => {
                      if (pt.inegiPopulation === null) return null;
                      const cx = xForYear(pt.year);
                      const cy = yForVal(pt.inegiPopulation);
                      if (pt.inegiType === 'encuesta') {
                        return (
                          <polygon
                            key={pt.year}
                            points={`${cx},${cy - 3.6} ${cx + 3.6},${cy} ${cx},${cy + 3.6} ${cx - 3.6},${cy}`}
                            fill="#ffffff"
                            stroke="#047857"
                            strokeWidth="1.5"
                          >
                            <title>
                              {pt.inegiLabel}: {pt.inegiPopulation.toLocaleString('es-MX')} hab.
                            </title>
                          </polygon>
                        );
                      }
                      return (
                        <circle
                          key={pt.year}
                          cx={cx}
                          cy={cy}
                          r="2.7"
                          fill="#0f172a"
                          stroke="#ffffff"
                          strokeWidth="0.9"
                        >
                          <title>
                            {pt.inegiLabel}: {pt.inegiPopulation.toLocaleString('es-MX')} hab.
                          </title>
                        </circle>
                      );
                    })}

                  {/* Active year vertical indicator */}
                  {activeVal !== null && (
                    <g>
                      <line
                        x1={xForYear(projectionYear)}
                        x2={xForYear(projectionYear)}
                        y1={padT}
                        y2={padT + plotH}
                        stroke={isProjected ? '#92400e' : '#0e4d64'}
                        strokeWidth="1"
                        strokeOpacity="0.45"
                      />
                      <circle
                        cx={xForYear(projectionYear)}
                        cy={yForVal(activeVal)}
                        r="3.8"
                        fill={isProjected ? '#b45309' : '#0e4d64'}
                        stroke="#ffffff"
                        strokeWidth="1.3"
                      />
                    </g>
                  )}

                  {/* Interactive click targets every year */}
                  {selectedUnitProjectionSeries.map((pt) => (
                    <rect
                      key={pt.year}
                      x={xForYear(pt.year) - plotW / 102}
                      y={padT}
                      width={plotW / 51}
                      height={plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onClick={() => setProjectionYear(pt.year)}
                    >
                      <title>
                        {pt.year} ({getProjectionPhaseShortLabel(pt.year)}):{' '}
                        {pt.population.toLocaleString('es-MX')} hab.
                      </title>
                    </rect>
                  ))}

                  {/* X-axis decade ticks */}
                  {[1990, 2000, 2010, 2020, 2030, 2040].map((yr) => (
                    <text
                      key={yr}
                      x={xForYear(yr)}
                      y={H - 6}
                      textAnchor="middle"
                      fontSize="8.5"
                      fill={yr >= 2020 ? '#92400e' : '#475569'}
                      fontWeight={yr === projectionYear ? '700' : '500'}
                      className="font-mono"
                    >
                      {yr}
                    </text>
                  ))}
                </svg>

                {/* Chart Legend */}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-0.5 w-3 bg-[#0e4d64]" />
                    Reconstruida (1990–2019)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-[#b45309]" />
                    Proyectada (2020–2040)
                  </span>
                  {effectiveSeriesMetric === 'population' && (
                    <>
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block h-2 w-2 rounded-full bg-slate-900" />
                        Censo/Conteo INEGI
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block h-2 w-2 rotate-45 border border-emerald-700 bg-white" />
                        EIC INEGI
                      </span>
                    </>
                  )}
                  {effectiveSeriesMetric === 'aging' && (
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-0.5 w-3 border-t border-dashed border-slate-500" />
                      Razón dependencia
                    </span>
                  )}
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* 6. Census / Intercensal (INEGI) vs Reconstructed & Projected (CONAPO) Table */}
      {!isPost2022Excluded && selectedUnitCensusVsProjection.length > 0 && (
        <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Contraste: Censal · Estimada · Proyectada
              </h4>
              <p className="text-[10px] text-slate-500">
                INEGI (fecha censal) frente a CONAPO (mitad de año, 1 de julio)
              </p>
            </div>
          </div>

          {!hasFullMuniCensusLoaded && (
            <button
              type="button"
              onClick={handleLoadMuniCensus}
              disabled={loadingMuniCensus}
              className="w-full rounded border border-petrol-800/30 bg-petrol-50/70 px-2.5 py-1.5 text-[10.5px] font-medium text-petrol-900 hover:bg-petrol-100/70 cursor-pointer disabled:opacity-60"
            >
              {loadingMuniCensus
                ? 'Cargando censos municipales INEGI 1990–2025...'
                : 'Cargar serie censal municipal INEGI 1990–2025 para contraste completo'}
            </button>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[10px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-1 pr-1.5 font-semibold">Año</th>
                  <th className="py-1 pr-1.5 font-semibold">INEGI</th>
                  <th className="py-1 pr-1.5 text-right font-semibold">Pob. INEGI</th>
                  <th className="py-1 pr-1.5 text-right font-semibold">CONAPO</th>
                  <th className="py-1 text-right font-semibold">Dif. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedUnitCensusVsProjection.map((row) => (
                  <tr
                    key={row.year}
                    onClick={() => setProjectionYear(row.year)}
                    className={`cursor-pointer hover:bg-slate-50 ${
                      projectionYear === row.year ? 'bg-petrol-50/60' : ''
                    }`}
                  >
                    <td className="py-1 pr-1.5 font-mono font-semibold text-slate-900">
                      {row.year}
                    </td>
                    <td className="py-1 pr-1.5 text-slate-600">
                      <span
                        className={
                          row.inegiType === 'encuesta'
                            ? 'font-medium text-emerald-800'
                            : 'text-slate-700'
                        }
                      >
                        {row.inegiType === 'censo'
                          ? 'Censo'
                          : row.inegiType === 'conteo'
                            ? 'Conteo'
                            : 'EIC (est.)'}
                      </span>
                    </td>
                    <td className="py-1 pr-1.5 text-right font-mono text-slate-800">
                      {row.inegiPopulation !== null
                        ? row.inegiPopulation.toLocaleString('es-MX')
                        : '—'}
                    </td>
                    <td
                      className={`py-1 pr-1.5 text-right font-mono ${
                        row.conapoPhase === 'proyectada'
                          ? 'text-amber-900 font-medium'
                          : 'text-petrol-900'
                      }`}
                    >
                      {row.conapoPopulation !== null
                        ? row.conapoPopulation.toLocaleString('es-MX')
                        : '—'}
                    </td>
                    <td className="py-1 text-right font-mono text-slate-600">
                      {row.diffPct !== null ? formatSigned(row.diffPct, '%', 1) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[9.5px] leading-snug text-slate-500">
            Las diferencias reflejan el ajuste por cobertura/conciliación demográfica y la fecha de
            referencia a mitad de año (1 de julio) empleada por CONAPO frente a la fecha censal del
            INEGI.
          </p>
        </section>
      )}

      {/* 7. Open Municipal Comparator & Fullscreen Workspace */}
      <button
        type="button"
        onClick={() => setActiveModal('comparador-proyecciones')}
        className="w-full rounded-md border border-petrol-800 bg-petrol-800 px-3 py-2 text-xs font-semibold text-white hover:bg-petrol-900 transition-colors cursor-pointer"
      >
        Comparador municipal, pirámides y tabla 1990–2040
      </button>

      {/* 8. Official CONAPO Metadata Footer */}
      {projectionsManifest && (
        <footer className="rounded-md border border-slate-200 bg-slate-50/80 p-2.5 text-[10px] leading-relaxed text-slate-600 space-y-1">
          <div className="font-semibold text-slate-800">
            Metadatos oficiales · {projectionsManifest.institution}
          </div>
          <div>
            Conjunto: {projectionsManifest.title} ({projectionsManifest.edition}).{' '}
            {projectionsManifest.referenceDateNote}
          </div>
          <div>
            Cobertura: {projectionsManifest.entityCount} entidades ·{' '}
            {projectionsManifest.municipalityCount.toLocaleString('es-MX')} municipios (marco
            municipal 2022).
          </div>
          <div>
            <a
              href={projectionsManifest.officialPortalUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-petrol-800 underline hover:text-petrol-950"
            >
              Portal oficial gob.mx / CONAPO
            </a>
          </div>
        </footer>
      )}
    </div>
  );
}
