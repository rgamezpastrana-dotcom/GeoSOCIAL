import { useMemo } from 'react';
import { resolveRecordPrecision } from '../../services/data';
import { formatIndicatorValue, resolveIndicatorMetric } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { CensusDomain, IndicatorDefinition } from '../../types';
import { PopulationDensityPanel } from './PopulationDensityPanel';

interface Eic2025ThematicChartsProps {
  state: GeoSocialState;
}

const EIC_PYRAMID_GROUPS: Array<{ label: string; femaleCode: string; maleCode: string }> = [
  { label: '75+', femaleCode: 'PCN_P_75YMAS_F', maleCode: 'PCN_P_75YMAS_M' },
  { label: '70–74', femaleCode: 'PCN_P_70A74_F', maleCode: 'PCN_P_70A74_M' },
  { label: '65–69', femaleCode: 'PCN_P_65A69_F', maleCode: 'PCN_P_65A69_M' },
  { label: '60–64', femaleCode: 'PCN_P_60A64_F', maleCode: 'PCN_P_60A64_M' },
  { label: '55–59', femaleCode: 'PCN_P_55A59_F', maleCode: 'PCN_P_55A59_M' },
  { label: '50–54', femaleCode: 'PCN_P_50A54_F', maleCode: 'PCN_P_50A54_M' },
  { label: '45–49', femaleCode: 'PCN_P_45A49_F', maleCode: 'PCN_P_45A49_M' },
  { label: '40–44', femaleCode: 'PCN_P_40A44_F', maleCode: 'PCN_P_40A44_M' },
  { label: '35–39', femaleCode: 'PCN_P_35A39_F', maleCode: 'PCN_P_35A39_M' },
  { label: '30–34', femaleCode: 'PCN_P_30A34_F', maleCode: 'PCN_P_30A34_M' },
  { label: '25–29', femaleCode: 'PCN_P_25A29_F', maleCode: 'PCN_P_25A29_M' },
  { label: '20–24', femaleCode: 'PCN_P_20A24_F', maleCode: 'PCN_P_20A24_M' },
  { label: '15–19', femaleCode: 'PCN_P_15A19_F', maleCode: 'PCN_P_15A19_M' },
  { label: '10–14', femaleCode: 'PCN_P_10A14_F', maleCode: 'PCN_P_10A14_M' },
  { label: '5–9', femaleCode: 'PCN_P_5A9_F', maleCode: 'PCN_P_5A9_M' },
  { label: '0–4', femaleCode: 'PCN_P_0A4_F', maleCode: 'PCN_P_0A4_M' },
];

export function Eic2025ThematicCharts({ state }: Eic2025ThematicChartsProps) {
  const {
    activeDomain,
    activeSourceDomains,
    handleDomainChange,
    availableIndicators,
    indicatorCode,
    selectModuleIndicator,
    profileTargetRecord,
    profileTargetLabel,
    metricContext,
    activeDataSource,
  } = state;

  const domainIndicators = useMemo(
    () => availableIndicators.filter((ind) => ind.domain === activeDomain),
    [availableIndicators, activeDomain],
  );

  // Group indicators by official subgroup within the active EIC 2025 domain
  const groupedIndicators = useMemo(() => {
    const groups = new Map<string, IndicatorDefinition[]>();
    for (const ind of domainIndicators) {
      // Skip individual quinquennial pyramid bars from the flat list when we render the pyramid chart
      if (
        activeDomain === 'demografia' &&
        /^PCN_P_\d+A\d+_[FM]$|^PCN_P_75YMAS_[FM]$/.test(ind.code)
      ) {
        continue;
      }
      const key = ind.subgroup ?? 'Indicadores oficiales EIC 2025';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ind);
    }
    return Array.from(groups.entries());
  }, [domainIndicators, activeDomain]);

  const pyramidData = useMemo(() => {
    if (activeDomain !== 'demografia' || !profileTargetRecord) return null;
    const rows = EIC_PYRAMID_GROUPS.map((g) => ({
      label: g.label,
      femalePct: profileTargetRecord.values[g.femaleCode] ?? null,
      malePct: profileTargetRecord.values[g.maleCode] ?? null,
    }));
    const maxPct = Math.max(
      1,
      ...rows.flatMap((r) => [r.femalePct ?? 0, r.malePct ?? 0]),
    );
    const hasValues = rows.some((r) => r.femalePct !== null || r.malePct !== null);
    return hasValues ? { rows, maxPct } : null;
  }, [activeDomain, profileTargetRecord]);

  return (
    <div className="space-y-3.5">
      {/* Header & Survey Distinction Banner */}
      <div className="rounded-md border border-amber-300/80 bg-amber-50/55 p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-900">
            Perfiles temáticos · Encuesta Intercensal 2025
          </span>
          <span className="font-mono text-[10px] font-semibold text-amber-900">
            Encuesta · IC 90%
          </span>
        </div>
        <div className="text-[11px] font-medium text-petrol-900 truncate" title={profileTargetLabel}>
          {profileTargetLabel}
          {profileTargetRecord?.samplingStatus === 'censado' ? ' · Municipio censado (*)' : ''}
          {profileTargetRecord?.samplingStatus === 'muestra_insuficiente'
            ? ' · Muestra insuficiente (**)'
            : ''}
        </div>
        <p className="text-[10px] leading-snug text-slate-600">
          Estimaciones muestrales oficiales del INEGI (15 oct. 2025) con coeficiente de variación
          (CV) e intervalo de confianza al 90%. Haga clic en cualquier indicador para cartografiarlo.
        </p>
      </div>

      {/* 12-Module Selector Grid */}
      <div className="grid grid-cols-2 gap-1">
        {activeSourceDomains.map((mod) => {
          const active = mod.id === activeDomain;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => handleDomainChange(mod.id as CensusDomain)}
              className={`rounded px-2 py-1.5 text-left text-[10.5px] font-medium transition-colors truncate cursor-pointer ${
                active
                  ? 'bg-petrol-800 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-petrol-50 hover:text-petrol-900'
              }`}
              title={mod.label}
            >
              {mod.label}
            </button>
          );
        })}
      </div>

      {/* Derived Population Density over MG 2025 inside Demografía */}
      {activeDomain === 'demografia' && <PopulationDensityPanel state={state} />}

      {/* Official Quinquennial Population Pyramid (EIC 2025) */}
      {pyramidData && (
        <section className="rounded-md border border-slate-200 bg-white p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Pirámide poblacional estimada 2025 (% por sexo y edad)
            </h4>
            <span className="font-mono text-[10px] text-slate-500">EIC 2025</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] font-medium">
            <span className="text-petrol-800">← Hombres (%)</span>
            <span className="text-sci-green-800">Mujeres (%) →</span>
          </div>
          <div className="mt-2 space-y-1">
            {pyramidData.rows.map((row) => {
              const maleWidth =
                row.malePct !== null ? Math.max(1, (row.malePct / pyramidData.maxPct) * 100) : 0;
              const femaleWidth =
                row.femalePct !== null
                  ? Math.max(1, (row.femalePct / pyramidData.maxPct) * 100)
                  : 0;
              return (
                <div key={row.label} className="grid grid-cols-[1fr_42px_1fr] items-center gap-1.5 text-[10px]">
                  <div className="flex items-center justify-end gap-1">
                    <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                      {row.malePct !== null ? `${row.malePct.toFixed(1)}%` : '—'}
                    </span>
                    <div className="h-2.5 w-20 overflow-hidden rounded-xs bg-slate-100 flex justify-end">
                      <div className="h-full bg-petrol-700" style={{ width: `${maleWidth}%` }} />
                    </div>
                  </div>
                  <div className="text-center font-mono text-[9.5px] text-slate-600 tabular-nums">
                    {row.label}
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="h-2.5 w-20 overflow-hidden rounded-xs bg-slate-100">
                      <div
                        className="h-full bg-sci-green-700"
                        style={{ width: `${femaleWidth}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                      {row.femalePct !== null ? `${row.femalePct.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Indicator Cards per Official Subgroup with Precision Metadata */}
      {!profileTargetRecord ? (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Cargando estimaciones oficiales de {activeDataSource.acronym}...
        </div>
      ) : (
        groupedIndicators.map(([subgroupName, items]) => {
          const isPercentGroup = items.every((i) => i.format === 'percentage');
          const maxVal = isPercentGroup
            ? 100
            : Math.max(
                1,
                ...items.map((ind) => {
                  const res = resolveIndicatorMetric(
                    profileTargetRecord,
                    ind,
                    'absolute',
                    metricContext,
                  );
                  return res.value ?? 0;
                }),
              );

          return (
            <section
              key={subgroupName}
              className="rounded-md border border-slate-200 bg-white p-3 space-y-2"
            >
              <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1.5">
                <h4 className="text-xs font-semibold text-slate-900">{subgroupName}</h4>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {items.length} var.
                </span>
              </div>

              <div className="space-y-1.5">
                {items.map((ind) => {
                  const resolved = resolveIndicatorMetric(
                    profileTargetRecord,
                    ind,
                    'absolute',
                    metricContext,
                  );
                  const precision = resolveRecordPrecision(
                    profileTargetRecord,
                    ind.code,
                    activeDataSource.confidenceLevelPercent ?? 90,
                  );
                  const active = ind.code === indicatorCode;
                  const widthPct =
                    resolved.value !== null && maxVal > 0
                      ? Math.min(100, Math.max(0, (resolved.value / maxVal) * 100))
                      : 0;

                  return (
                    <button
                      key={ind.code}
                      type="button"
                      onClick={() => selectModuleIndicator(ind.code, ind.domain)}
                      title={`Cartografiar ${ind.code}: ${ind.label}`}
                      className={`block w-full rounded border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-petrol-800 bg-petrol-50/75'
                          : 'border-slate-200/80 bg-white hover:border-petrol-800/40 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-slate-800">
                          <span className="font-mono text-[9.5px] text-petrol-800 mr-1">
                            {ind.code}
                          </span>
                          {ind.shortLabel}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums shrink-0 ${
                            resolved.status === 'insufficient_sample'
                              ? 'text-amber-700'
                              : resolved.value === null
                                ? 'text-slate-400'
                                : 'text-slate-900'
                          }`}
                        >
                          {formatIndicatorValue(resolved.value, ind.format, resolved.status, true)}
                        </span>
                      </div>

                      {(ind.format === 'percentage' || ind.format === 'integer') && (
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-xs bg-slate-100">
                          <div
                            className="h-full bg-petrol-700 transition-all"
                            style={{ width: `${resolved.value && resolved.value > 0 ? Math.max(2, widthPct) : 0}%` }}
                          />
                        </div>
                      )}

                      {precision && (
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums text-slate-500">
                          <span>
                            {precision.tier === 'censado'
                              ? 'Censado (*)'
                              : precision.tier === 'muestra_insuficiente'
                                ? 'Muestra insuficiente (MI)'
                                : precision.standardError !== null
                                  ? `EE ±${formatIndicatorValue(precision.standardError, ind.format)}`
                                  : ind.unit}
                          </span>
                          {precision.cvPercent !== null && (
                            <span
                              className={
                                precision.tier === 'alta'
                                  ? 'text-emerald-800 font-semibold'
                                  : precision.tier === 'moderada'
                                    ? 'text-amber-800 font-semibold'
                                    : 'text-rose-800 font-semibold'
                              }
                            >
                              CV {precision.cvPercent.toFixed(1)}%
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
