import { useMemo, useState } from 'react';
import { ArrowDownUp, Search, SlidersHorizontal, Upload } from 'lucide-react';
import { TERRITORIAL_LEVELS } from '../../config';
import { computeOfficialGradeDistribution } from '../../services/data';
import { CLASSIFICATION_METHODS, formatIndicatorValue } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface StatisticsPanelProps {
  state: GeoSocialState;
}

export function StatisticsPanel({ state }: StatisticsPanelProps) {
  const {
    filter,
    activeIndicator,
    effectiveFormat,
    effectiveUnit,
    effectiveValueMode,
    scopeWeightedMetric,
    activeTabularDataset,
    statistics,
    classBreaks,
    ranking,
    rankingOrder,
    setRankingOrder,
    classificationMethod,
    scopeLabel,
    activeDataSource,
    isSurveySource,
    isMarginacionSource,
    activeMarginacionYear,
    isPobrezaSource,
    activePobrezaYear,
    pobrezaRegionalAggregate,
    isIdhSource,
    activeIdhYear,
    idhRegionalSummary,
    idhCategoryDistribution,
    isHistoricalSource,
    historicalYearFrom,
    historicalYearTo,
    isProjectionsSource,
    projectionYear,
    filteredRecords,
    scopePrecisionSummary,
    setSidebarOpen,
    setActiveView,
    isInitialBootLoading,
    progressiveLoadingLabel,
  } = state;

  const [searchQuery, setSearchQuery] = useState('');

  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod);

  const filteredRanking = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return ranking;
    return ranking.filter(
      (entry) =>
        entry.name.toLowerCase().includes(query) ||
        entry.cvegeo.includes(query) ||
        (entry.entityName?.toLowerCase().includes(query) ?? false),
    );
  }, [ranking, searchQuery]);

  const maxBreakCount = useMemo(
    () => Math.max(1, ...classBreaks.map((b) => b.count)),
    [classBreaks],
  );

  const isIdhOfficialCat = activeIndicator.format === 'categorical_idh';

  const officialGradeDist = useMemo(() => {
    if (!activeIndicator.isOfficialGrade) return [];
    if (isIdhOfficialCat) return idhCategoryDistribution;
    const code = activeIndicator.code === 'CONEVAL_GRS' ? 'CONEVAL_GRS' : 'CONAPO_GM';
    return computeOfficialGradeDistribution(filteredRecords, code);
  }, [
    activeIndicator.isOfficialGrade,
    activeIndicator.code,
    isIdhOfficialCat,
    idhCategoryDistribution,
    filteredRecords,
  ]);

  const predominantGradeRow = useMemo(() => {
    if (officialGradeDist.length === 0) return null;
    return officialGradeDist.reduce(
      (best, cur) => (cur.units > best.units ? cur : best),
      officialGradeDist[0],
    );
  }, [officialGradeDist]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50">
      {/* Contextual Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Procesamiento estadístico</span>
            <span aria-hidden="true">·</span>
            <span className={isSurveySource ? 'font-semibold text-amber-800' : 'font-semibold text-petrol-900'}>
              {activeDataSource.acronym} (
              {isSurveySource
                ? 'Encuesta · IC 90%'
                : isMarginacionSource
                  ? `Edición oficial ${activeMarginacionYear}`
                  : isPobrezaSource
                    ? `${activePobrezaYear >= 2022 ? 'INEGI · ENIGH' : 'CONEVAL'} ${activePobrezaYear}`
                    : isIdhSource
                      ? `PNUD · Corte ${activeIdhYear}`
                      : isHistoricalSource
                        ? `Serie histórica · ${historicalYearFrom}–${historicalYearTo}`
                        : isProjectionsSource
                          ? `CONAPO ${projectionYear} · ${projectionYear <= 2019 ? 'Reconstruida' : 'Proyectada (no censal)'}`
                          : 'Conteo censal'}
              )
            </span>
            <span aria-hidden="true">·</span>
            <span>{levelSpec.label}</span>
            <span aria-hidden="true">·</span>
            <span>{scopeLabel}</span>
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            {activeIndicator.label}{' '}
            <span className="font-mono text-sm font-medium text-teal-900">
              ({activeIndicator.code})
            </span>
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Parámetros
        </button>
      </div>

      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
        {!activeTabularDataset || !statistics ? (
          <section className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-base font-semibold text-slate-900">
              {isInitialBootLoading || progressiveLoadingLabel
                ? progressiveLoadingLabel ?? `Cargando datos oficiales de ${activeDataSource.acronym}...`
                : `Seleccione un territorio para consultar ${levelSpec.pluralLabel.toLowerCase()}`}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              GeoSOCIAL México carga bajo demanda los indicadores oficiales de{' '}
              <strong>{activeDataSource.fullName}</strong> conforme selecciona una entidad federativa
              o municipio, calculando localmente medidas de tendencia central, dispersión, percentiles
              y cortes coropléticos.
            </p>

            <div className="mt-6 grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Variable seleccionada</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  {activeIndicator.code}
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  Unidad: {activeIndicator.unit}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Clave territorial activa</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  {levelSpec.keyField} ({levelSpec.keyLength} dígitos)
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  Ejemplo: {levelSpec.keyFormatExample}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Método de clasificación activo</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {methodSpec?.label ?? classificationMethod}
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  Procesamiento 100% local en cliente
                </div>
              </div>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => setActiveView('datos')}
                className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-petrol-800" />
                Fuentes oficiales y opciones avanzadas
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Summary KPI Strip */}
            <section aria-label="Estadísticos descriptivos">
              {activeIndicator.isOfficialGrade ? (
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4">
                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">Unidades evaluadas</div>
                    <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {statistics.validCount.toLocaleString('es-MX')}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {isIdhOfficialCat
                        ? `4 categorías oficiales · PNUD ${activeIdhYear}`
                        : `5 grados oficiales · ${activeDataSource.acronym} ${activeMarginacionYear}`}
                    </div>
                  </div>
                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">
                      {isIdhOfficialCat ? 'Categoría predominante' : 'Grado predominante (moda)'}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-lg font-semibold text-slate-900">
                      {predominantGradeRow && (
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: predominantGradeRow.color }}
                        />
                      )}
                      <span>{predominantGradeRow?.label ?? 'N/D'}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {predominantGradeRow
                        ? `${predominantGradeRow.units.toLocaleString('es-MX')} u. (${predominantGradeRow.unitsPct.toFixed(1)}%)`
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-white p-4">
                    <div className={`text-xs ${isIdhOfficialCat ? 'text-emerald-800' : 'text-rose-800'}`}>
                      Unidades en Alto + Muy alto
                    </div>
                    <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${isIdhOfficialCat ? 'text-emerald-950' : 'text-rose-950'}`}>
                      {officialGradeDist
                        .filter((r) => (isIdhOfficialCat ? r.code >= 3 : r.code >= 4))
                        .reduce((s, r) => s + r.units, 0)
                        .toLocaleString('es-MX')}
                    </div>
                    <div className={`mt-0.5 text-[11px] tabular-nums ${isIdhOfficialCat ? 'text-emerald-800' : 'text-rose-800'}`}>
                      {officialGradeDist
                        .filter((r) => (isIdhOfficialCat ? r.code >= 3 : r.code >= 4))
                        .reduce((s, r) => s + r.unitsPct, 0)
                        .toFixed(1)}
                      % de las unidades
                    </div>
                  </div>
                  <div className="bg-white p-4">
                    <div className={`text-xs ${isIdhOfficialCat ? 'text-emerald-800' : 'text-rose-800'}`}>
                      Población en Alto + Muy alto
                    </div>
                    <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${isIdhOfficialCat ? 'text-emerald-950' : 'text-rose-950'}`}>
                      {officialGradeDist
                        .filter((r) => (isIdhOfficialCat ? r.code >= 3 : r.code >= 4))
                        .reduce((s, r) => s + r.populationPct, 0)
                        .toFixed(1)}
                      %
                    </div>
                    <div className={`mt-0.5 text-[11px] tabular-nums ${isIdhOfficialCat ? 'text-emerald-800' : 'text-rose-800'}`}>
                      {officialGradeDist
                        .filter((r) => (isIdhOfficialCat ? r.code >= 3 : r.code >= 4))
                        .reduce((s, r) => s + r.population, 0)
                        .toLocaleString('es-MX')}{' '}
                      hab.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4">
                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">Unidades con dato</div>
                    <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {statistics.validCount.toLocaleString('es-MX')}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      De {statistics.totalUnits.toLocaleString('es-MX')} · 0:{' '}
                      {statistics.zeroCount.toLocaleString('es-MX')} ·{' '}
                      {isSurveySource
                        ? `MI: ${(statistics.insufficientSampleCount ?? 0).toLocaleString('es-MX')}`
                        : `*: ${statistics.confidentialCount.toLocaleString('es-MX')}`}{' '}
                      · N/D: {statistics.unavailableCount.toLocaleString('es-MX')}
                    </div>
                  </div>

                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">
                      {effectiveFormat === 'integer'
                        ? 'Suma territorial'
                        : isPobrezaSource
                          ? 'Porcentaje regional (Σ num./Σ den.)'
                          : isIdhSource
                            ? 'Promedio ponderado (Σ·Pob/Σ Pob)'
                            : 'Valor ponderado'}
                    </div>
                    <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {effectiveFormat === 'integer'
                        ? formatIndicatorValue(statistics.sum, effectiveFormat)
                        : formatIndicatorValue(
                            scopeWeightedMetric ?? statistics.mean,
                            effectiveFormat,
                          )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {isPobrezaSource && pobrezaRegionalAggregate && pobrezaRegionalAggregate.weightedPercentage !== null
                        ? effectiveFormat === 'integer'
                          ? `${pobrezaRegionalAggregate.weightedPercentage.toFixed(2)}% regional (Pob. ref.: ${Math.round(pobrezaRegionalAggregate.denominatorSum).toLocaleString('es-MX')})`
                          : `${Math.round(pobrezaRegionalAggregate.numeratorSum).toLocaleString('es-MX')} pers. / ${Math.round(pobrezaRegionalAggregate.denominatorSum).toLocaleString('es-MX')}`
                        : isIdhSource && idhRegionalSummary
                          ? `Sin suma de índices · Pob.: ${Math.round(idhRegionalSummary.populationCovered).toLocaleString('es-MX')}`
                          : effectiveUnit}
                    </div>
                  </div>

                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">Media territorial</div>
                    <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {formatIndicatorValue(
                        statistics.mean,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      Mediana:{' '}
                      {formatIndicatorValue(
                        statistics.median,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      )}
                    </div>
                  </div>

                  <div className="bg-white p-4">
                    <div className="text-xs text-slate-500">Desviación estándar</div>
                    <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {formatIndicatorValue(
                        statistics.standardDeviation,
                        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      CV:{' '}
                      {statistics.coefficientOfVariation !== null
                        ? `${statistics.coefficientOfVariation.toFixed(1)}%`
                        : 'N/D'}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Statistical Precision Distribution Strip for Probabilistic Surveys (EIC 2025) */}
            {isSurveySource && scopePrecisionSummary && (
              <section
                aria-label="Precisión estadística de la encuesta"
                className="rounded-lg border border-amber-300/70 bg-amber-50/50 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold text-slate-900">
                      Precisión estadística oficial · Encuesta Intercensal 2025 (IC{' '}
                      {scopePrecisionSummary.confidenceLevelPercent}%)
                    </h2>
                    <p className="text-[11px] text-slate-600">
                      Estimaciones muestrales (no conteo censal). Clasificación INEGI según
                      Coeficiente de Variación (CV).
                    </p>
                  </div>
                  {scopePrecisionSummary.medianCvPercent !== null && (
                    <span className="font-mono text-xs font-semibold text-petrol-900 tabular-nums">
                      CV mediano: {scopePrecisionSummary.medianCvPercent.toFixed(2)}%
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">
                  <div className="rounded border border-emerald-200 bg-white px-3 py-2">
                    <div className="text-[10.5px] text-emerald-800">Alta (CV &lt; 15%)</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {scopePrecisionSummary.altaCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                  <div className="rounded border border-amber-200 bg-white px-3 py-2">
                    <div className="text-[10.5px] text-amber-800">Moderada (15%–30%)</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {scopePrecisionSummary.moderadaCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                  <div className="rounded border border-rose-200 bg-white px-3 py-2">
                    <div className="text-[10.5px] text-rose-800">Baja (CV ≥ 30%)</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {scopePrecisionSummary.bajaCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                  <div className="rounded border border-petrol-800/20 bg-white px-3 py-2">
                    <div className="text-[10.5px] text-petrol-900">Censados (*)</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {scopePrecisionSummary.censadoCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white px-3 py-2">
                    <div className="text-[10.5px] text-slate-600">Muestra insuf. (MI)</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {scopePrecisionSummary.insufficientSampleCount.toLocaleString('es-MX')}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Distribution & Quantiles */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {activeIndicator.isOfficialGrade
                      ? 'Distribución por grados oficiales (sin recálculo por cuantiles)'
                      : `Distribución por intervalos (${methodSpec?.label})`}
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {classBreaks.length} {activeIndicator.isOfficialGrade ? 'grados' : 'clases'}
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {classBreaks.map((item) => {
                    const widthPct = (item.count / maxBreakCount) * 100;
                    return (
                      <div key={item.index} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-slate-700 tabular-nums">
                            {item.label}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {item.count.toLocaleString('es-MX')} u.
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-xs bg-slate-100">
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${Math.max(item.count > 0 ? 2 : 0, widthPct)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {activeIndicator.isOfficialGrade ? (
                <section className="rounded-lg border border-slate-200 bg-white p-5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {isIdhOfficialCat
                      ? 'Participación territorial y poblacional por categoría oficial PNUD'
                      : 'Participación territorial y poblacional por grado oficial'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Categorías ordinales publicadas por {activeDataSource.institution} (
                    {isIdhOfficialCat ? activeIdhYear : activeMarginacionYear}); no aplica cálculo de
                    media aritmética ni cuantiles.
                  </p>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 text-left font-semibold">
                            {isIdhOfficialCat ? 'Categoría' : 'Grado'}
                          </th>
                          <th className="py-2 text-right font-semibold">Unidades</th>
                          <th className="py-2 text-right font-semibold">% U.</th>
                          <th className="py-2 text-right font-semibold">Población</th>
                          <th className="py-2 text-right font-semibold">% Pob.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {officialGradeDist.map((row) => (
                          <tr key={row.code}>
                            <td className="py-2 font-sans font-medium text-slate-800">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-xs"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.label}
                              </span>
                            </td>
                            <td className="py-2 text-right text-slate-900">
                              {row.units.toLocaleString('es-MX')}
                            </td>
                            <td className="py-2 text-right text-slate-600">
                              {row.unitsPct.toFixed(1)}%
                            </td>
                            <td className="py-2 text-right text-slate-900">
                              {row.population.toLocaleString('es-MX')}
                            </td>
                            <td className="py-2 text-right text-slate-600">
                              {row.populationPct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <section className="rounded-lg border border-slate-200 bg-white p-5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Cuartiles y dispersión territorial
                  </h2>
                  <dl className="mt-4 divide-y divide-slate-100 text-xs">
                    {[
                      ['Mínimo', formatIndicatorValue(statistics.min, effectiveFormat)],
                      ['Percentil 10 (P10)', formatIndicatorValue(statistics.p10, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Primer cuartil (P25)', formatIndicatorValue(statistics.p25, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Mediana (P50)', formatIndicatorValue(statistics.median, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Tercer cuartil (P75)', formatIndicatorValue(statistics.p75, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Percentil 90 (P90)', formatIndicatorValue(statistics.p90, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Rango intercuartílico (RIC)', formatIndicatorValue(statistics.iqr, effectiveFormat === 'percentage' ? 'percentage' : 'decimal')],
                      ['Máximo', formatIndicatorValue(statistics.max, effectiveFormat)],
                    ].map(([label, val]) => (
                      <div key={label} className="flex items-center justify-between py-2">
                        <dt className="text-slate-600">{label}</dt>
                        <dd className="font-mono font-medium text-slate-900 tabular-nums">{val}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </div>

            {/* Territorial Ranking Data Table */}
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Tabla territorial ({filteredRanking.length.toLocaleString('es-MX')} registros)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Fuente cargada: {activeTabularDataset.fileName} · Universo:{' '}
                    {activeIndicator.referenceUniverse}
                    {activeIndicator.denominatorCode
                      ? ` · Denominador: ${activeIndicator.denominatorCode}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar por nombre o CVEGEO..."
                      className="min-h-9 w-56 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setRankingOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5" />
                    {rankingOrder === 'desc' ? 'Mayor a menor' : 'Menor a mayor'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2.5 font-semibold text-right w-14">#</th>
                      <th className="px-4 py-2.5 font-semibold">CVEGEO</th>
                      <th className="px-4 py-2.5 font-semibold">Unidad territorial</th>
                      {filter.level !== 'entidad' && (
                        <th className="px-4 py-2.5 font-semibold">Entidad</th>
                      )}
                      <th className="px-4 py-2.5 font-semibold text-right">
                        {activeIndicator.code}
                        {effectiveValueMode === 'percentage' ? ' (%)' : ''}
                      </th>
                      {isSurveySource && effectiveValueMode === 'absolute' && (
                        <>
                          <th className="px-4 py-2.5 font-semibold text-right">Error est. (EE)</th>
                          <th className="px-4 py-2.5 font-semibold text-right">IC 90%</th>
                          <th className="px-4 py-2.5 font-semibold text-right">CV (%)</th>
                          <th className="px-4 py-2.5 font-semibold">Precisión</th>
                        </>
                      )}
                      <th className="px-4 py-2.5 font-semibold text-right">Participación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRanking.slice(0, 200).map((row) => (
                      <tr key={row.cvegeo} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 text-right font-mono text-slate-500 tabular-nums">
                          {row.rank}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums">
                          {row.cvegeo}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {row.name}
                          {row.samplingStatus === 'censado' && (
                            <span
                              title="Municipio censado (*) en EIC 2025"
                              className="ml-1 font-mono text-[10px] text-petrol-800"
                            >
                              *
                            </span>
                          )}
                        </td>
                        {filter.level !== 'entidad' && (
                          <td className="px-4 py-2.5 text-slate-600">
                            {row.entityName ?? '—'}
                          </td>
                        )}
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-medium tabular-nums ${
                            row.cellStatus === 'confidential' ||
                            row.cellStatus === 'insufficient_sample'
                              ? 'text-amber-700'
                              : row.cellStatus === 'unavailable'
                                ? 'text-slate-400'
                                : 'text-slate-900'
                          }`}
                        >
                          {formatIndicatorValue(
                            row.value,
                            effectiveFormat,
                            row.cellStatus,
                            true,
                          )}
                        </td>
                        {isSurveySource && effectiveValueMode === 'absolute' && (
                          <>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                              {row.precision?.standardError !== null &&
                              row.precision?.standardError !== undefined
                                ? `±${formatIndicatorValue(row.precision.standardError, effectiveFormat)}`
                                : row.samplingStatus === 'censado'
                                  ? '0 (Censado)'
                                  : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                              {row.precision?.ciLower90 !== null &&
                              row.precision?.ciLower90 !== undefined &&
                              row.precision?.ciUpper90 !== null &&
                              row.precision?.ciUpper90 !== undefined
                                ? `[${formatIndicatorValue(row.precision.ciLower90, effectiveFormat)} – ${formatIndicatorValue(row.precision.ciUpper90, effectiveFormat)}]`
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {row.precision?.cvPercent !== null &&
                              row.precision?.cvPercent !== undefined
                                ? `${row.precision.cvPercent.toFixed(2)}%`
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[11px] whitespace-nowrap">
                              {row.precision ? (
                                <span
                                  className={`font-medium ${
                                    row.precision.tier === 'alta' ||
                                    row.precision.tier === 'censado'
                                      ? 'text-emerald-800'
                                      : row.precision.tier === 'moderada'
                                        ? 'text-amber-800'
                                        : row.precision.tier === 'baja' ||
                                            row.precision.tier === 'muestra_insuficiente'
                                          ? 'text-rose-800'
                                          : 'text-slate-500'
                                  }`}
                                >
                                  {row.precision.tierLabel}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                          {row.shareOfTotal !== null ? `${row.shareOfTotal.toFixed(2)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredRanking.length > 200 && (
                <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
                  Mostrando los primeros 200 de {filteredRanking.length.toLocaleString('es-MX')}{' '}
                  registros. Utilice el buscador o exporte el reporte completo en CSV desde el
                  módulo de Reportes.
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
