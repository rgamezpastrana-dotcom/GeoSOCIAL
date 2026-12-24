import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Info,
  Layers,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import {
  OFFICIAL_GRADE_CATEGORIES,
  computeGradeTransitionMatrix,
  computeOfficialGradeDistribution,
  computeVerifiedTemporalDelta,
  evaluateMarginacionTemporalComparability,
  formatOfficialGradeCode,
  getOfficialGradeColor,
  loadMarginacionEdition,
  type LoadedMarginacionEdition,
  type MarginacionSourceId,
} from '../../services/data';
import { formatIndicatorValue } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { CensusRecord } from '../../types';

interface MarginacionRezagoChartsProps {
  state: GeoSocialState;
}

type MatrixTab = 'temporal' | 'concordancia_2020';

const CONAPO_DEPRIVATION_GROUPS: Array<{ title: string; codes: string[] }> = [
  {
    title: 'Rezago educativo',
    codes: ['CONAPO_ANALF', 'CONAPO_SBASC'],
  },
  {
    title: 'Carencias de servicios básicos',
    codes: ['CONAPO_OVSDE', 'CONAPO_OVSEE', 'CONAPO_OVSAE'],
  },
  {
    title: 'Vivienda y hacinamiento',
    codes: ['CONAPO_OVPT', 'CONAPO_VHAC'],
  },
  {
    title: 'Distribución territorial e ingresos',
    codes: ['CONAPO_PL_5000', 'CONAPO_PO2SM'],
  },
];

const CONEVAL_DEPRIVATION_GROUPS: Array<{ title: string; codes: string[] }> = [
  {
    title: 'Rezago educativo',
    codes: ['IRS_ANALF', 'IRS_NO_ESC_6A14', 'IRS_EB_INC'],
  },
  {
    title: 'Salud y servicios básicos de la vivienda',
    codes: ['IRS_SIN_SS', 'IRS_SIN_SAN', 'IRS_SIN_AGUA', 'IRS_SIN_DREN', 'IRS_SIN_ELEC'],
  },
  {
    title: 'Características de la vivienda y bienes',
    codes: ['IRS_PISO_TIERRA', 'IRS_SIN_LAV', 'IRS_SIN_REF'],
  },
];

function filterByEntityScope(
  records: CensusRecord[],
  level: 'entidad' | 'municipio',
  cveEnt: string,
): CensusRecord[] {
  if (level === 'municipio' && cveEnt) {
    return records.filter((r) => r.cveEnt === cveEnt);
  }
  return records;
}

export function MarginacionRezagoCharts({ state }: MarginacionRezagoChartsProps) {
  const {
    activeSourceId,
    setActiveSourceId,
    activeMarginacionYear,
    availableMarginacionYears,
    activeMarginacionEdition,
    availableIndicators,
    activeIndicator,
    indicatorCode,
    selectModuleIndicator,
    scopeRecords,
    profileTargetRecord,
    profileTargetLabel,
    nationalRecord,
    filter,
    selectTerritoryByCvegeo,
    setActiveModal,
  } = state;

  const sourceId: MarginacionSourceId = activeSourceId === 'coneval' ? 'coneval' : 'conapo';
  const gradeCode: 'CONAPO_GM' | 'CONEVAL_GRS' =
    sourceId === 'conapo' ? 'CONAPO_GM' : 'CONEVAL_GRS';
  const indexCode = sourceId === 'conapo' ? 'CONAPO_IMN' : 'CONEVAL_IRS';

  // Comparison year state (defaults to previous available year)
  const otherYears = useMemo(
    () => availableMarginacionYears.filter((yr) => yr !== activeMarginacionYear),
    [availableMarginacionYears, activeMarginacionYear],
  );
  const [compareYear, setCompareYear] = useState<number>(() => {
    const earlier = otherYears.filter((y) => y < activeMarginacionYear);
    return earlier.length > 0 ? earlier[earlier.length - 1] : (otherYears[0] ?? 2020);
  });
  const [matrixTab, setMatrixTab] = useState<MatrixTab>('temporal');
  const [baseEdition, setBaseEdition] = useState<LoadedMarginacionEdition | null>(null);
  const [loadingBase, setLoadingBase] = useState(false);

  // Cross-institutional 2020 concordance editions
  const [concordanceEditions, setConcordanceEditions] = useState<{
    conapo2020: LoadedMarginacionEdition;
    coneval2020: LoadedMarginacionEdition;
  } | null>(null);
  const [loadingConcordance, setLoadingConcordance] = useState(false);

  // Keep compareYear valid when source or activeMarginacionYear changes
  useEffect(() => {
    if (!otherYears.includes(compareYear)) {
      const earlier = otherYears.filter((y) => y < activeMarginacionYear);
      setCompareYear(earlier.length > 0 ? earlier[earlier.length - 1] : (otherYears[0] ?? 2020));
    }
  }, [otherYears, compareYear, activeMarginacionYear]);

  // Load base edition on demand for temporal comparison
  useEffect(() => {
    if (matrixTab !== 'temporal') return;
    if (compareYear === activeMarginacionYear) {
      setBaseEdition(null);
      return;
    }
    let cancelled = false;
    setLoadingBase(true);
    loadMarginacionEdition(sourceId, compareYear)
      .then((ed) => {
        if (!cancelled) setBaseEdition(ed);
      })
      .catch(() => {
        if (!cancelled) setBaseEdition(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingBase(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId, compareYear, activeMarginacionYear, matrixTab]);

  // Load CONAPO 2020 + CONEVAL 2020 on demand for concordance matrix
  useEffect(() => {
    if (matrixTab !== 'concordancia_2020') return;
    if (concordanceEditions) return;
    let cancelled = false;
    setLoadingConcordance(true);
    Promise.all([loadMarginacionEdition('conapo', 2020), loadMarginacionEdition('coneval', 2020)])
      .then(([conapo2020, coneval2020]) => {
        if (!cancelled) setConcordanceEditions({ conapo2020, coneval2020 });
      })
      .catch(() => {
        if (!cancelled) setConcordanceEditions(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingConcordance(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matrixTab, concordanceEditions]);

  // 1. Official 5-grade distribution across active scope
  const gradeDistribution = useMemo(
    () => computeOfficialGradeDistribution(scopeRecords, gradeCode),
    [scopeRecords, gradeCode],
  );
  const totalDistUnits = useMemo(
    () => gradeDistribution.reduce((s, r) => s + r.units, 0),
    [gradeDistribution],
  );
  const highMarginationUnitsPct = useMemo(
    () =>
      gradeDistribution
        .filter((r) => r.code >= 4)
        .reduce((s, r) => s + r.unitsPct, 0),
    [gradeDistribution],
  );
  const highMarginationPopPct = useMemo(
    () =>
      gradeDistribution
        .filter((r) => r.code >= 4)
        .reduce((s, r) => s + r.populationPct, 0),
    [gradeDistribution],
  );

  const targetGradeCode =
    profileTargetRecord && typeof profileTargetRecord.values[gradeCode] === 'number'
      ? Math.round(profileTargetRecord.values[gradeCode] as number)
      : null;

  const indicatorByCode = useMemo(
    () => Object.fromEntries(availableIndicators.map((i) => [i.code, i])),
    [availableIndicators],
  );

  const deprivationGroups =
    sourceId === 'conapo' ? CONAPO_DEPRIVATION_GROUPS : CONEVAL_DEPRIVATION_GROUPS;

  // 2. Methodological comparability check + verified delta + 5x5 transition matrix
  const comparabilityVerdict = useMemo(
    () =>
      evaluateMarginacionTemporalComparability(
        sourceId,
        activeIndicator.code,
        compareYear,
        activeMarginacionYear,
      ),
    [sourceId, activeIndicator.code, compareYear, activeMarginacionYear],
  );

  const comparableLevel: 'entidad' | 'municipio' =
    filter.level === 'entidad' ? 'entidad' : 'municipio';

  const temporalTransition = useMemo(() => {
    if (!baseEdition || !activeMarginacionEdition) return null;
    const baseRecs = filterByEntityScope(
      baseEdition.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    const targetRecs = filterByEntityScope(
      activeMarginacionEdition.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    if (baseRecs.length === 0 || targetRecs.length === 0) return null;
    return computeGradeTransitionMatrix(baseRecs, targetRecs, gradeCode, gradeCode);
  }, [baseEdition, activeMarginacionEdition, comparableLevel, filter.cveEnt, gradeCode]);

  const verifiedDelta = useMemo(() => {
    if (!comparabilityVerdict.allowsNumericDelta || !baseEdition || !activeMarginacionEdition) {
      return null;
    }
    const baseRecs = filterByEntityScope(
      baseEdition.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    const targetRecs = filterByEntityScope(
      activeMarginacionEdition.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    return computeVerifiedTemporalDelta(
      baseRecs,
      targetRecs,
      sourceId,
      activeIndicator.code,
      compareYear,
      activeMarginacionYear,
    );
  }, [
    comparabilityVerdict.allowsNumericDelta,
    baseEdition,
    activeMarginacionEdition,
    comparableLevel,
    filter.cveEnt,
    sourceId,
    activeIndicator.code,
    compareYear,
    activeMarginacionYear,
  ]);

  const concordanceMatrix = useMemo(() => {
    if (!concordanceEditions) return null;
    const conapoRecs = filterByEntityScope(
      concordanceEditions.conapo2020.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    const conevalRecs = filterByEntityScope(
      concordanceEditions.coneval2020.tabularByLevel[comparableLevel]?.records ?? [],
      comparableLevel,
      filter.cveEnt,
    );
    if (conapoRecs.length === 0 || conevalRecs.length === 0) return null;
    return computeGradeTransitionMatrix(conapoRecs, conevalRecs, 'CONAPO_GM', 'CONEVAL_GRS');
  }, [concordanceEditions, comparableLevel, filter.cveEnt]);

  const activeMatrix = matrixTab === 'temporal' ? temporalTransition : concordanceMatrix;

  return (
    <div className="space-y-3.5">
      {/* Header Banner */}
      <section className="rounded-md border border-petrol-800/25 bg-petrol-50/45 p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold text-petrol-900">
              Marginación y rezago social ·{' '}
              {sourceId === 'conapo' ? 'CONAPO' : 'CONEVAL'} ({activeMarginacionYear})
            </div>
            <div
              className="mt-0.5 text-xs font-bold text-slate-900 truncate"
              title={profileTargetLabel}
            >
              {profileTargetLabel}
            </div>
          </div>
          {targetGradeCode && (
            <span
              className="shrink-0 rounded px-2 py-0.5 text-[10.5px] font-bold text-white shadow-2xs"
              style={{ backgroundColor: getOfficialGradeColor(targetGradeCode) }}
            >
              {formatOfficialGradeCode(targetGradeCode)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-slate-600">
          <span>
            {profileTargetRecord && typeof profileTargetRecord.values[indexCode] === 'number'
              ? `${sourceId === 'conapo' ? 'IMN' : 'IRS'}: ${(profileTargetRecord.values[indexCode] as number).toFixed(4)}`
              : 'Grado oficial sin recálculo por cuantiles'}
          </span>
          <button
            type="button"
            onClick={() => setActiveModal('mapa-comparativo-marginacion')}
            className="inline-flex items-center gap-1 rounded border border-petrol-800/35 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-petrol-900 hover:bg-petrol-100/60 cursor-pointer"
          >
            <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Mapa comparativo</span>
          </button>
        </div>

        {profileTargetRecord?.imputedNeighborMean && (
          <div className="flex items-start gap-1.5 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] leading-snug text-amber-950">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Nota técnica CONAPO 2025:</strong> Este municipio tuvo muestra insuficiente en
              la EIC 2025; CONAPO imputó sus indicadores con el promedio de municipios vecinos.
            </span>
          </div>
        )}
      </section>

      {/* Chart 1: Official 5-Grade Distribution (Units & Population) */}
      <section className="rounded-md border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Distribución oficial en 5 grados ({activeMarginacionYear})
            </h3>
            <p className="text-[10.5px] text-slate-500">
              Categorías publicadas por {sourceId === 'conapo' ? 'CONAPO' : 'CONEVAL'} (sin recálculo
              por cuantiles)
            </p>
          </div>
          {indicatorCode !== gradeCode && (
            <button
              type="button"
              onClick={() => selectModuleIndicator(gradeCode, 'marginacion_rezago')}
              className="text-[10.5px] font-semibold text-petrol-800 hover:underline shrink-0 cursor-pointer"
            >
              Ver grados
            </button>
          )}
        </div>

        {/* Stacked horizontal bar: Territorial Units */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px] text-slate-600">
            <span>Unidades territoriales ({totalDistUnits.toLocaleString('es-MX')})</span>
            <span className="font-mono font-semibold text-rose-800 tabular-nums">
              Alto + Muy alto: {highMarginationUnitsPct.toFixed(1)}%
            </span>
          </div>
          <div className="flex h-3.5 w-full overflow-hidden rounded-xs border border-slate-200 bg-slate-100">
            {gradeDistribution.map((row) =>
              row.unitsPct > 0 ? (
                <div
                  key={row.code}
                  style={{ width: `${row.unitsPct}%`, backgroundColor: row.color }}
                  title={`${row.label}: ${row.units.toLocaleString('es-MX')} u. (${row.unitsPct.toFixed(1)}%)`}
                />
              ) : null,
            )}
          </div>
        </div>

        {/* Stacked horizontal bar: Population */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px] text-slate-600">
            <span>Población residente</span>
            <span className="font-mono font-semibold text-rose-800 tabular-nums">
              Alto + Muy alto: {highMarginationPopPct.toFixed(1)}%
            </span>
          </div>
          <div className="flex h-3.5 w-full overflow-hidden rounded-xs border border-slate-200 bg-slate-100">
            {gradeDistribution.map((row) =>
              row.populationPct > 0 ? (
                <div
                  key={row.code}
                  style={{ width: `${row.populationPct}%`, backgroundColor: row.color }}
                  title={`${row.label}: ${row.population.toLocaleString('es-MX')} hab. (${row.populationPct.toFixed(1)}%)`}
                />
              ) : null,
            )}
          </div>
        </div>

        {/* Detailed 5-category table */}
        <div className="overflow-hidden rounded border border-slate-200/80">
          <table className="w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-2 py-1.5 text-left font-semibold">Grado oficial</th>
                <th className="px-2 py-1.5 text-right font-semibold">Unidades</th>
                <th className="px-2 py-1.5 text-right font-semibold">% Pob.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gradeDistribution.map((row) => {
                const isTarget = targetGradeCode === row.code;
                return (
                  <tr
                    key={row.code}
                    className={isTarget ? 'bg-petrol-50/70 font-semibold' : 'bg-white'}
                  >
                    <td className="px-2 py-1.5">
                      <span className="inline-flex items-center gap-1.5 text-slate-800">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: row.color }}
                          aria-hidden="true"
                        />
                        <span>{row.label}</span>
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-800">
                      {row.units.toLocaleString('es-MX')}{' '}
                      <span className="text-slate-400">({row.unitsPct.toFixed(1)}%)</span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-700">
                      {row.populationPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chart 2: Component Deprivation Profile */}
      <section className="rounded-md border border-slate-200 bg-white p-3.5 space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            Perfil de carencias y dimensiones estructurales
          </h3>
          <p className="text-[10.5px] text-slate-500">
            Haga clic en cualquier indicador para representarlo en el mapa. Línea vertical =
            referencia nacional.
          </p>
        </div>

        <div className="space-y-3">
          {deprivationGroups.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <div className="text-[10.5px] font-semibold text-petrol-900 border-b border-slate-100 pb-0.5">
                {group.title}
              </div>
              {group.codes.map((code) => {
                const ind = indicatorByCode[code];
                if (!ind) return null;
                const val = profileTargetRecord?.values[code] ?? null;
                const natVal = nationalRecord?.values[code] ?? null;
                const isSelected = indicatorCode === code;
                const pctWidth =
                  typeof val === 'number' && Number.isFinite(val)
                    ? Math.max(0, Math.min(100, val))
                    : 0;
                const natLeft =
                  typeof natVal === 'number' && Number.isFinite(natVal)
                    ? Math.max(0, Math.min(100, natVal))
                    : null;

                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => selectModuleIndicator(code, 'marginacion_rezago')}
                    className={`block w-full rounded border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-200/80 bg-white hover:border-petrol-700/40 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-slate-800">{ind.shortLabel}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatIndicatorValue(val, 'percentage')}
                      </span>
                    </div>
                    <div className="relative mt-1 h-2 w-full overflow-hidden rounded-xs bg-slate-100">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${pctWidth}%`,
                          backgroundColor: isSelected ? '#0e4d64' : '#c2410c',
                        }}
                      />
                      {natLeft !== null && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/80"
                          style={{ left: `${natLeft}%` }}
                          title={`Referencia nacional: ${natLeft.toFixed(2)}%`}
                        />
                      )}
                    </div>
                    {natLeft !== null && (
                      <div className="mt-0.5 text-[9.5px] font-mono text-slate-500 tabular-nums">
                        Nacional: {natLeft.toFixed(2)}%
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {sourceId === 'coneval' && (
          <div className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] text-slate-600">
            <div className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-petrol-800" />
              <span>
                <strong>Hacinamiento:</strong> no forma parte del IRS de CONEVAL (N/D). Disponible
                oficialmente en CONAPO (<span className="font-mono">CONAPO_VHAC</span>).
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveSourceId('conapo');
              }}
              className="shrink-0 font-semibold text-petrol-800 hover:underline cursor-pointer"
            >
              Ver CONAPO
            </button>
          </div>
        )}
      </section>

      {/* Chart 3: Methodological Comparability & 5x5 Transition / Concordance Matrix */}
      <section className="rounded-md border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ArrowRightLeft className="h-3.5 w-3.5 text-petrol-800 shrink-0" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-slate-900">
              Comparabilidad temporal y matrices 5×5
            </h3>
          </div>
        </div>

        {/* Mode Tabs: Temporal vs Cross-Institutional 2020 */}
        <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-0.5 text-[10.5px]">
          <button
            type="button"
            onClick={() => setMatrixTab('temporal')}
            aria-pressed={matrixTab === 'temporal'}
            className={`rounded px-2 py-1 font-semibold transition-colors cursor-pointer ${
              matrixTab === 'temporal'
                ? 'bg-petrol-800 text-white'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            Evolución temporal
          </button>
          <button
            type="button"
            onClick={() => setMatrixTab('concordancia_2020')}
            aria-pressed={matrixTab === 'concordancia_2020'}
            className={`rounded px-2 py-1 font-semibold transition-colors cursor-pointer ${
              matrixTab === 'concordancia_2020'
                ? 'bg-petrol-800 text-white'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            CONAPO vs CONEVAL 2020
          </button>
        </div>

        {matrixTab === 'temporal' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor="marginacion-base-year" className="font-medium text-slate-700">
                Comparar año base:
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  id="marginacion-base-year"
                  value={compareYear}
                  onChange={(e) => setCompareYear(Number(e.target.value))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-900 focus:border-petrol-800 focus:outline-none"
                >
                  {otherYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                <span className="font-mono text-slate-500">→ {activeMarginacionYear}</span>
              </div>
            </div>

            {/* Methodological Comparability Verdict Card */}
            <div
              className={`rounded-md border p-2.5 text-[10.5px] space-y-1.5 ${
                comparabilityVerdict.status === 'no_comparable'
                  ? 'border-rose-300/80 bg-rose-50/75 text-rose-950'
                  : comparabilityVerdict.status === 'comparable_con_cautela'
                    ? 'border-amber-300/80 bg-amber-50/75 text-amber-950'
                    : 'border-sci-green-700/30 bg-sci-green-50/70 text-sci-green-950'
              }`}
            >
              <div className="flex items-start gap-1.5 font-semibold leading-snug">
                {comparabilityVerdict.status === 'no_comparable' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
                ) : comparabilityVerdict.status === 'comparable_con_cautela' ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sci-green-700" />
                )}
                <span>{comparabilityVerdict.headline}</span>
              </div>
              <p className="leading-snug opacity-90">{comparabilityVerdict.reason}</p>
              {comparabilityVerdict.technicalNotes.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[10px] opacity-90">
                  {comparabilityVerdict.technicalNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}
              {!comparabilityVerdict.allowsNumericDelta && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      selectModuleIndicator(
                        sourceId === 'conapo' ? 'CONAPO_ANALF' : 'IRS_ANALF',
                        'marginacion_rezago',
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-petrol-900 hover:bg-petrol-50 cursor-pointer"
                  >
                    Ver Δ pp Analfabetismo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectModuleIndicator(
                        sourceId === 'conapo' ? 'CONAPO_VHAC' : 'IRS_PISO_TIERRA',
                        'marginacion_rezago',
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-petrol-900 hover:bg-petrol-50 cursor-pointer"
                  >
                    {sourceId === 'conapo' ? 'Ver Δ pp Hacinamiento' : 'Ver Δ pp Piso de tierra'}
                  </button>
                </div>
              )}
            </div>

            {/* Verified Numeric Delta Summary (Δ pp) when allowed */}
            {comparabilityVerdict.allowsNumericDelta && verifiedDelta && verifiedDelta.matchedUnits > 0 && (
              <div className="rounded-md border border-slate-200 bg-slate-50/75 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-900">
                    Cambio verificado ({compareYear} → {activeMarginacionYear})
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    n = {verifiedDelta.matchedUnits.toLocaleString('es-MX')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-500">Media Δ</div>
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {verifiedDelta.meanDelta !== null
                        ? `${verifiedDelta.meanDelta > 0 ? '+' : ''}${verifiedDelta.meanDelta.toFixed(2)}`
                        : 'N/D'}
                    </div>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50/60 px-2 py-1.5">
                    <div className="text-[9.5px] text-emerald-800">Reducen carencia</div>
                    <div className="font-mono text-xs font-bold text-emerald-900 tabular-nums">
                      {verifiedDelta.improvedCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                  <div className="rounded border border-rose-200 bg-rose-50/60 px-2 py-1.5">
                    <div className="text-[9.5px] text-rose-800">Aumentan carencia</div>
                    <div className="font-mono text-xs font-bold text-rose-900 tabular-nums">
                      {verifiedDelta.worsenedCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                </div>

                {/* Top 3 greatest reductions */}
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold text-slate-700">
                    Mayores reducciones de carencia ({verifiedDelta.verdict.unitLabel})
                  </div>
                  {[...verifiedDelta.units]
                    .sort((a, b) => a.delta - b.delta)
                    .slice(0, 3)
                    .map((u) => (
                      <button
                        key={u.cvegeo}
                        type="button"
                        onClick={() => selectTerritoryByCvegeo(u.cvegeo)}
                        className="flex w-full items-center justify-between gap-2 rounded bg-white px-2 py-1 text-[10.5px] border border-slate-200/80 hover:border-petrol-700 cursor-pointer"
                      >
                        <span className="truncate text-slate-800 font-medium">{u.name}</span>
                        <span className="font-mono font-semibold text-emerald-800 tabular-nums shrink-0">
                          {u.delta > 0 ? '+' : ''}
                          {u.delta.toFixed(2)} pp
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5x5 Official Grade Transition / Concordance Matrix */}
        {(loadingBase && matrixTab === 'temporal') ||
        (loadingConcordance && matrixTab === 'concordancia_2020') ? (
          <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-petrol-800" />
            <span>Cargando edición oficial para matriz 5×5...</span>
          </div>
        ) : activeMatrix && activeMatrix.matchedUnits > 0 ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 text-[10.5px]">
              <span className="font-semibold text-slate-800">
                {matrixTab === 'temporal'
                  ? `Matriz 5×5 de transición (${compareYear} filas → ${activeMarginacionYear} cols.)`
                  : 'Concordancia 2020 (CONAPO filas → CONEVAL cols.)'}
              </span>
              <span className="font-mono text-petrol-900 font-semibold tabular-nums shrink-0">
                Coincidencia: {activeMatrix.exactAgreementPct.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
              <div className="rounded border border-emerald-200 bg-emerald-50/70 px-1.5 py-1">
                <div className="text-emerald-800">
                  {matrixTab === 'temporal' ? 'Mejora de grado' : 'CONEVAL menor'}
                </div>
                <div className="font-mono font-bold text-emerald-900 tabular-nums">
                  {activeMatrix.improvedCount.toLocaleString('es-MX')}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1">
                <div className="text-slate-600">Mismo grado</div>
                <div className="font-mono font-bold text-slate-900 tabular-nums">
                  {activeMatrix.unchangedCount.toLocaleString('es-MX')}
                </div>
              </div>
              <div className="rounded border border-rose-200 bg-rose-50/70 px-1.5 py-1">
                <div className="text-rose-800">
                  {matrixTab === 'temporal' ? 'Mayor grado' : 'CONEVAL mayor'}
                </div>
                <div className="font-mono font-bold text-rose-900 tabular-nums">
                  {activeMatrix.worsenedCount.toLocaleString('es-MX')}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full border-collapse text-center font-mono text-[10px] tabular-nums">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-1.5 py-1 text-left font-sans font-semibold">Base \ Dest.</th>
                    {['MB', 'B', 'M', 'A', 'MA'].map((abbr, idx) => (
                      <th
                        key={abbr}
                        className="px-1 py-1 font-semibold"
                        title={OFFICIAL_GRADE_CATEGORIES[idx].label}
                      >
                        <span
                          className="inline-block h-2 w-2 rounded-full mr-0.5 align-middle"
                          style={{ backgroundColor: OFFICIAL_GRADE_CATEGORIES[idx].color }}
                        />
                        {abbr}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMatrix.matrix.map((rowCounts, rIdx) => (
                    <tr key={rIdx}>
                      <td className="px-1.5 py-1 text-left font-sans font-medium text-slate-700 bg-slate-50/60 whitespace-nowrap">
                        <span
                          className="inline-block h-2 w-2 rounded-full mr-1 align-middle"
                          style={{ backgroundColor: OFFICIAL_GRADE_CATEGORIES[rIdx].color }}
                        />
                        {OFFICIAL_GRADE_CATEGORIES[rIdx].label}
                      </td>
                      {rowCounts.map((cnt, cIdx) => {
                        const cellBg =
                          cnt === 0
                            ? 'text-slate-300'
                            : rIdx === cIdx
                              ? 'bg-petrol-50 font-bold text-petrol-950'
                              : cIdx < rIdx
                                ? 'bg-emerald-50/80 font-semibold text-emerald-900'
                                : 'bg-rose-50/80 font-semibold text-rose-900';
                        return (
                          <td key={cIdx} className={`px-1 py-1 ${cellBg}`}>
                            {cnt > 0 ? cnt.toLocaleString('es-MX') : '·'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeMatrix.unmatchedTargetUnits > 0 && (
              <p className="text-[10px] text-slate-500">
                Nota: {activeMatrix.unmatchedTargetUnits} unidad(es) de {activeMarginacionYear} sin
                par CVEGEO directo en {compareYear} (p. ej. municipios creados después de 2020) se
                excluyen de la matriz.
              </p>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            Seleccione un ámbito estatal o municipal para construir la matriz 5×5 de grados
            oficiales.
          </p>
        )}
      </section>
    </div>
  );
}
