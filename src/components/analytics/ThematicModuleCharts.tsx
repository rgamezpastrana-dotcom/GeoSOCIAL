import { useEffect, useState } from 'react';
import { formatIndicatorValue } from '../../services/statistics';
import type { MetricItem } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { CensusDomain } from '../../types';
import { Eic2025ThematicCharts } from './Eic2025ThematicCharts';
import { MarginacionRezagoCharts } from './MarginacionRezagoCharts';
import { PobrezaCarenciasCharts } from './PobrezaCarenciasCharts';
import { DesarrolloHumanoCharts } from './DesarrolloHumanoCharts';
import { AnalisisHistoricoCharts } from './AnalisisHistoricoCharts';
import { ProyeccionesDemograficasCharts } from './ProyeccionesDemograficasCharts';
import { MigracionConapoCharts } from './MigracionConapoCharts';
import { DiversidadCulturalCharts } from './DiversidadCulturalCharts';
import { VitalesAnalyticsCharts } from './VitalesAnalyticsCharts';
import { InfraestructuraAnalyticsCharts } from './InfraestructuraAnalyticsCharts';
import { DistribucionEspacialCharts } from './DistribucionEspacialCharts';
import { PopulationDensityPanel } from './PopulationDensityPanel';

interface ThematicModuleChartsProps {
  state: GeoSocialState;
}

type SocialModuleId =
  | 'demografia'
  | 'educacion'
  | 'indigena_afromexicana'
  | 'migracion'
  | 'discapacidad'
  | 'economia'
  | 'salud';

const SOCIAL_MODULES: Array<{ id: SocialModuleId; label: string }> = [
  { id: 'demografia', label: 'Demografía' },
  { id: 'educacion', label: 'Educación' },
  { id: 'indigena_afromexicana', label: 'Indígena / Afro' },
  { id: 'migracion', label: 'Migración' },
  { id: 'discapacidad', label: 'Discapacidad' },
  { id: 'economia', label: 'Economía' },
  { id: 'salud', label: 'Salud' },
];

function isSocialModule(domain: CensusDomain): domain is SocialModuleId {
  return SOCIAL_MODULES.some((m) => m.id === domain);
}

function formatMetricDisplay(item: MetricItem, mode: 'absolute' | 'percentage'): string {
  if (item.status === 'confidential') return '* (Confidencial)';
  if (item.status === 'unavailable' || item.absolute === null) return 'N/D';
  if (mode === 'percentage' && item.percentage !== null) {
    return `${item.percentage.toFixed(2)}%`;
  }
  return item.absolute.toLocaleString('es-MX', { maximumFractionDigits: 0 });
}

function formatMetricSecondary(item: MetricItem, mode: 'absolute' | 'percentage'): string {
  if (item.status === 'confidential' || item.absolute === null) return '';
  if (mode === 'percentage') {
    return `${item.absolute.toLocaleString('es-MX', { maximumFractionDigits: 0 })} hab.`;
  }
  if (item.percentage !== null) {
    return `${item.percentage.toFixed(2)}%`;
  }
  return '';
}

export function ThematicModuleCharts({ state }: ThematicModuleChartsProps) {
  const {
    activeDomain,
    indicatorCode,
    valueMode,
    setValueMode,
    selectModuleIndicator,
    profileTargetRecord,
    profileTargetLabel,
    demographyProfile,
    educationProfile,
    indigenousAfroProfile,
    migrationProfile,
    disabilityProfile,
    economyProfile,
    healthProfile,
    setActiveModal,
  } = state;

  const [selectedModule, setSelectedModule] = useState<SocialModuleId>(
    isSocialModule(activeDomain) ? activeDomain : 'demografia',
  );

  useEffect(() => {
    if (isSocialModule(activeDomain)) {
      setSelectedModule(activeDomain);
    }
  }, [activeDomain]);

  const handleModuleSwitch = (mod: SocialModuleId) => {
    setSelectedModule(mod);
    state.handleDomainChange(mod);
  };

  if (state.activeSourceId === 'inegi_intercensal_2025') {
    return <Eic2025ThematicCharts state={state} />;
  }

  if (state.isMarginacionSource) {
    return <MarginacionRezagoCharts state={state} />;
  }

  if (state.isPobrezaSource) {
    return <PobrezaCarenciasCharts state={state} />;
  }

  if (state.isIdhSource) {
    return <DesarrolloHumanoCharts state={state} />;
  }

  if (state.isHistoricalSource) {
    return <AnalisisHistoricoCharts state={state} />;
  }

  if (state.isProjectionsSource) {
    return <ProyeccionesDemograficasCharts state={state} />;
  }

  if (state.isMigracionSource) {
    return <MigracionConapoCharts state={state} />;
  }

  if (state.isDiversidadSource) {
    return <DiversidadCulturalCharts state={state} />;
  }

  if (state.isVitalesSource) {
    return <VitalesAnalyticsCharts state={state} />;
  }

  if (state.isInfraSource) {
    return <InfraestructuraAnalyticsCharts state={state} />;
  }

  if (state.isDistribucionSource) {
    return <DistribucionEspacialCharts state={state} />;
  }

  const renderInteractiveBar = (
    item: MetricItem,
    domain: SocialModuleId,
    maxScale: number,
    barColor = '#0e4d64',
    showSexLine = false,
  ) => {
    const active = indicatorCode === item.code;
    const numericVal =
      valueMode === 'percentage' && item.percentage !== null ? item.percentage : item.absolute;
    const widthPct =
      numericVal !== null && maxScale > 0 ? Math.min(100, (numericVal / maxScale) * 100) : 0;

    return (
      <button
        key={item.code}
        type="button"
        onClick={() => selectModuleIndicator(item.code, domain)}
        title={`Representar ${item.code} (${item.label}) en el mapa`}
        className={`block w-full rounded border px-2.5 py-2 text-left transition-colors cursor-pointer ${
          active
            ? 'border-petrol-800 bg-petrol-50/70'
            : 'border-slate-200/80 bg-white hover:border-petrol-800/40 hover:bg-slate-50/70'
        }`}
      >
        <div className="flex items-baseline justify-between gap-2 text-[11px]">
          <span className="truncate font-medium text-slate-800">
            <span className="font-mono text-[10px] text-petrol-800 mr-1">{item.code}</span>
            {item.shortLabel}
          </span>
          <span
            className={`font-mono font-semibold tabular-nums shrink-0 ${
              item.status === 'confidential'
                ? 'text-amber-700'
                : item.absolute === null
                  ? 'text-slate-400'
                  : 'text-slate-900'
            }`}
          >
            {formatMetricDisplay(item, valueMode)}
          </span>
        </div>

        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-xs bg-slate-100">
          <div
            className="h-full transition-all"
            style={{
              width: `${numericVal !== null && numericVal > 0 ? Math.max(2, widthPct) : 0}%`,
              backgroundColor: barColor,
            }}
          />
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500 tabular-nums">
          <span>
            {formatMetricSecondary(item, valueMode)}
            {item.denominatorCode ? ` · Base: ${item.denominatorCode}` : ''}
          </span>
          {showSexLine &&
            item.femaleAbsolute !== undefined &&
            item.maleAbsolute !== undefined &&
            (item.femaleAbsolute !== null || item.maleAbsolute !== null) && (
              <span className="font-mono text-slate-600 shrink-0">
                M:{' '}
                {valueMode === 'percentage' && item.femalePercentage != null
                  ? `${item.femalePercentage.toFixed(1)}%`
                  : item.femaleAbsolute != null
                    ? item.femaleAbsolute.toLocaleString('es-MX')
                    : 'N/D'}{' '}
                · H:{' '}
                {valueMode === 'percentage' && item.malePercentage != null
                  ? `${item.malePercentage.toFixed(1)}%`
                  : item.maleAbsolute != null
                    ? item.maleAbsolute.toLocaleString('es-MX')
                    : 'N/D'}
              </span>
            )}
        </div>
      </button>
    );
  };

  if (!profileTargetRecord) {
    return (
      <section className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600">
        Seleccione una entidad, municipio o localidad con datos ITER 2020 para desplegar los
        módulos demográficos y sociales.
      </section>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Header + Territory Context + Absolute / Percentage Switch */}
      <section className="rounded-md border border-slate-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-petrol-800">
              Módulos temáticos · ITER 2020 (INEGI)
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={profileTargetLabel}>
              {profileTargetLabel}
            </div>
          </div>

          <div
            role="group"
            aria-label="Modo de expresión de valores"
            className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              onClick={() => setValueMode('absolute')}
              aria-pressed={valueMode === 'absolute'}
              className={`rounded-xs px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                valueMode === 'absolute'
                  ? 'bg-petrol-800 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Abs.
            </button>
            <button
              type="button"
              onClick={() => setValueMode('percentage')}
              aria-pressed={valueMode === 'percentage'}
              className={`rounded-xs px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                valueMode === 'percentage'
                  ? 'bg-sci-green-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              %
            </button>
          </div>
        </div>

        {/* 7 Core Thematic Module Tabs */}
        <div className="mt-2.5 grid grid-cols-3 gap-1">
          {SOCIAL_MODULES.map((mod) => {
            const active = selectedModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => handleModuleSwitch(mod.id)}
                className={`min-h-7 rounded border px-1.5 py-1 text-[11px] font-medium whitespace-nowrap truncate transition-colors cursor-pointer ${
                  active
                    ? 'border-petrol-800 bg-petrol-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-petrol-50 hover:text-petrol-900'
                }`}
              >
                {mod.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] text-slate-500">
          Haga clic en cualquier indicador o barra para representarlo directamente en el mapa.
        </p>
      </section>

      {/* ================================================================= */}
      {/* MODULE 1: DEMOGRAFÍA                                              */}
      {/* ================================================================= */}
      {selectedModule === 'demografia' && (
        <div className="space-y-3.5">
          {/* Core demographic KPIs */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => selectModuleIndicator('POBTOT', 'demografia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'POBTOT'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500">Población total (POBTOT)</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {formatIndicatorValue(demographyProfile.pobtot, 'integer')}
              </div>
              <div className="text-[10px] text-slate-500">habitantes</div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('REL_H_M', 'demografia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'REL_H_M'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500">Masculinidad (REL_H_M)</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-petrol-900 tabular-nums">
                {formatIndicatorValue(demographyProfile.relHM, 'decimal')}
              </div>
              <div className="text-[10px] text-slate-500">hombres / 100 mujeres</div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('CALC_DENS_POB', 'demografia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'CALC_DENS_POB'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500">Densidad poblacional</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-sci-green-800 tabular-nums">
                {demographyProfile.densityPerKm2 !== null
                  ? `${demographyProfile.densityPerKm2.toLocaleString('es-MX', { maximumFractionDigits: 1 })} hab/km²`
                  : 'N/D'}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums truncate">
                {demographyProfile.areaKm2 !== null
                  ? `Sup. MG: ${demographyProfile.areaKm2.toLocaleString('es-MX', { maximumFractionDigits: 1 })} km²`
                  : 'Sin polígono oficial'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('CALC_DEP_TOT', 'demografia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'CALC_DEP_TOT'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500">Dependencia demográfica</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-petrol-900 tabular-nums">
                {demographyProfile.dependencyTotal !== null
                  ? `${demographyProfile.dependencyTotal.toFixed(2)}`
                  : 'N/D'}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">
                Juv:{' '}
                {demographyProfile.dependencyYouth !== null
                  ? demographyProfile.dependencyYouth.toFixed(1)
                  : 'N/D'}{' '}
                · Vej:{' '}
                {demographyProfile.dependencyOldAge !== null
                  ? demographyProfile.dependencyOldAge.toFixed(1)
                  : 'N/D'}
              </div>
            </button>
          </div>

          {/* Permanent Population Density & Territorial Surface Module */}
          <PopulationDensityPanel state={state} />

          {/* Sex composition bar */}
          <section className="rounded-md border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
              <span>Composición por sexo</span>
              <span className="font-mono text-[10px] font-normal text-slate-500">
                POBMAS / POBFEM
              </span>
            </div>
            <div className="mt-2 flex h-3 w-full overflow-hidden rounded-xs bg-slate-100">
              <div
                style={{ width: `${demographyProfile.malePct ?? 0}%`, backgroundColor: '#0e4d64' }}
                title="Población masculina (POBMAS)"
              />
              <div
                style={{ width: `${demographyProfile.femalePct ?? 0}%`, backgroundColor: '#1b7a56' }}
                title="Población femenina (POBFEM)"
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => selectModuleIndicator('POBMAS', 'demografia')}
                className="rounded border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-left hover:border-petrol-800 cursor-pointer"
              >
                <div className="text-[10px] font-medium text-petrol-900">Hombres (POBMAS)</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {valueMode === 'percentage' && demographyProfile.malePct !== null
                    ? `${demographyProfile.malePct.toFixed(2)}%`
                    : formatIndicatorValue(demographyProfile.pobmas, 'integer')}
                </div>
              </button>
              <button
                type="button"
                onClick={() => selectModuleIndicator('POBFEM', 'demografia')}
                className="rounded border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-left hover:border-sci-green-700 cursor-pointer"
              >
                <div className="text-[10px] font-medium text-sci-green-800">Mujeres (POBFEM)</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {valueMode === 'percentage' && demographyProfile.femalePct !== null
                    ? `${demographyProfile.femalePct.toFixed(2)}%`
                    : formatIndicatorValue(demographyProfile.pobfem, 'integer')}
                </div>
              </button>
            </div>
          </section>

          {/* Official 18-group Quinquennial Population Pyramid */}
          <section className="rounded-md border border-slate-200 bg-white p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Pirámide poblacional (grupos quinquenales)
              </h4>
              <span className="font-mono text-[10px] text-slate-500">
                {valueMode === 'percentage' ? '% de POBTOT' : 'Habitantes'}
              </span>
            </div>

            {!demographyProfile.hasPyramidData ? (
              <p className="mt-2 text-[11px] text-slate-500">
                Este registro no cuenta con desglose quinquenal por sexo (dato reservado por
                confidencialidad * o no disponible en la fuente cargada).
              </p>
            ) : (
              (() => {
                const ordered = [...demographyProfile.pyramid].reverse();
                const maxSide = Math.max(
                  1e-6,
                  ...ordered.flatMap((row) =>
                    valueMode === 'percentage'
                      ? [row.malePctOfTotal ?? 0, row.femalePctOfTotal ?? 0]
                      : [row.male ?? 0, row.female ?? 0],
                  ),
                );
                return (
                  <div className="mt-2.5">
                    <div className="mb-1.5 grid grid-cols-[1fr_44px_1fr] items-center text-[10px] font-semibold">
                      <span className="text-right pr-2 text-petrol-900">Hombres</span>
                      <span className="text-center text-slate-500">Edad</span>
                      <span className="pl-2 text-sci-green-800">Mujeres</span>
                    </div>
                    <div className="space-y-1">
                      {ordered.map((row) => {
                        const mVal = valueMode === 'percentage' ? row.malePctOfTotal : row.male;
                        const fVal = valueMode === 'percentage' ? row.femalePctOfTotal : row.female;
                        const mW = mVal !== null ? (mVal / maxSide) * 100 : 0;
                        const fW = fVal !== null ? (fVal / maxSide) * 100 : 0;
                        const isSelected = indicatorCode === row.code;

                        return (
                          <button
                            key={row.code}
                            type="button"
                            onClick={() => selectModuleIndicator(row.code, 'demografia')}
                            title={`${row.label} (${row.code}) — H: ${row.male?.toLocaleString('es-MX') ?? 'N/D'} · M: ${row.female?.toLocaleString('es-MX') ?? 'N/D'}`}
                            className={`grid w-full grid-cols-[1fr_44px_1fr] items-center gap-1 rounded-xs py-0.5 transition-colors cursor-pointer ${
                              isSelected ? 'bg-petrol-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-end gap-1">
                              <span className="font-mono text-[9px] text-slate-500 tabular-nums hidden sm:inline">
                                {mVal !== null
                                  ? valueMode === 'percentage'
                                    ? `${mVal.toFixed(1)}%`
                                    : mVal >= 1_000_000
                                      ? `${(mVal / 1_000_000).toFixed(1)}M`
                                      : mVal >= 1000
                                        ? `${(mVal / 1000).toFixed(0)}k`
                                        : mVal.toLocaleString('es-MX')
                                  : ''}
                              </span>
                              <div className="flex h-2.5 flex-1 justify-end bg-slate-100 rounded-l-xs overflow-hidden">
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${mW > 0 ? Math.max(2, mW) : 0}%`,
                                    backgroundColor: '#0e4d64',
                                  }}
                                />
                              </div>
                            </div>
                            <span className="text-center font-mono text-[10px] font-medium text-slate-700 tabular-nums">
                              {row.shortLabel}
                            </span>
                            <div className="flex items-center gap-1">
                              <div className="flex h-2.5 flex-1 justify-start bg-slate-100 rounded-r-xs overflow-hidden">
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${fW > 0 ? Math.max(2, fW) : 0}%`,
                                    backgroundColor: '#1b7a56',
                                  }}
                                />
                              </div>
                              <span className="font-mono text-[9px] text-slate-500 tabular-nums hidden sm:inline">
                                {fVal !== null
                                  ? valueMode === 'percentage'
                                    ? `${fVal.toFixed(1)}%`
                                    : fVal >= 1_000_000
                                      ? `${(fVal / 1_000_000).toFixed(1)}M`
                                      : fVal >= 1000
                                        ? `${(fVal / 1000).toFixed(0)}k`
                                        : fVal.toLocaleString('es-MX')
                                  : ''}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            )}
          </section>

          {/* Large age groups & Dependency indices */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Grandes grupos de edad y dependencia
              </h4>
              <span className="font-mono text-[10px] text-slate-500">POB0_14 · 15_64 · 65+</span>
            </div>
            {(() => {
              const maxAge = Math.max(
                1e-6,
                ...demographyProfile.largeAgeGroups.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {demographyProfile.largeAgeGroups.map((item, idx) =>
                    renderInteractiveBar(
                      item,
                      'demografia',
                      maxAge,
                      idx === 1 ? '#0e4d64' : '#1b7a56',
                    ),
                  )}
                </div>
              );
            })()}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {[
                { code: 'CALC_DEP_TOT', label: 'Dep. total', val: demographyProfile.dependencyTotal },
                { code: 'CALC_DEP_JUV', label: 'Dep. juvenil', val: demographyProfile.dependencyYouth },
                { code: 'CALC_DEP_VEJ', label: 'Dep. vejez', val: demographyProfile.dependencyOldAge },
              ].map((dep) => (
                <button
                  key={dep.code}
                  type="button"
                  onClick={() => selectModuleIndicator(dep.code, 'demografia', 'absolute')}
                  className={`rounded border px-2 py-1.5 text-left cursor-pointer ${
                    indicatorCode === dep.code
                      ? 'border-petrol-800 bg-petrol-50'
                      : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="text-[10px] text-slate-600 truncate">{dep.label}</div>
                  <div className="font-mono text-xs font-bold text-petrol-900 tabular-nums">
                    {dep.val !== null ? dep.val.toFixed(1) : 'N/D'}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Official Urban / Rural distribution (only when valid classification exists) */}
          <section className="rounded-md border border-slate-200 bg-white p-3">
            <h4 className="text-xs font-semibold text-slate-900">
              Distribución urbana y rural
            </h4>
            {demographyProfile.urbanRural.available ? (
              <div className="mt-2 space-y-2">
                <div className="flex h-3 w-full overflow-hidden rounded-xs bg-slate-100">
                  <div
                    style={{
                      width: `${demographyProfile.urbanRural.urbanSharePct ?? 0}%`,
                      backgroundColor: '#0e4d64',
                    }}
                  />
                  <div
                    style={{
                      width: `${demographyProfile.urbanRural.ruralSharePct ?? 0}%`,
                      backgroundColor: '#1b7a56',
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                    <div className="text-[10px] font-semibold text-petrol-900">Urbana</div>
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {valueMode === 'percentage' && demographyProfile.urbanRural.urbanSharePct !== null
                        ? `${demographyProfile.urbanRural.urbanSharePct.toFixed(2)}%`
                        : `${demographyProfile.urbanRural.urbanPopulation.toLocaleString('es-MX')} hab.`}
                    </div>
                    <div className="text-[10px] text-slate-500 tabular-nums">
                      {demographyProfile.urbanRural.urbanLocalities.toLocaleString('es-MX')} loc.
                      {demographyProfile.urbanRural.urbanSharePct !== null && valueMode === 'absolute'
                        ? ` (${demographyProfile.urbanRural.urbanSharePct.toFixed(1)}%)`
                        : ''}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                    <div className="text-[10px] font-semibold text-sci-green-800">Rural</div>
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {valueMode === 'percentage' && demographyProfile.urbanRural.ruralSharePct !== null
                        ? `${demographyProfile.urbanRural.ruralSharePct.toFixed(2)}%`
                        : `${demographyProfile.urbanRural.ruralPopulation.toLocaleString('es-MX')} hab.`}
                    </div>
                    <div className="text-[10px] text-slate-500 tabular-nums">
                      {demographyProfile.urbanRural.ruralLocalities.toLocaleString('es-MX')} loc.
                      {demographyProfile.urbanRural.ruralSharePct !== null && valueMode === 'absolute'
                        ? ` (${demographyProfile.urbanRural.ruralSharePct.toFixed(1)}%)`
                        : ''}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 leading-snug">
                  Clasificación oficial: {demographyProfile.urbanRural.classificationSource}.
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                La distribución urbana/rural se calcula únicamente con localidades clasificadas
                oficialmente (TAMLOC ITER 2020 o ámbito del Marco Geoestadístico). Seleccione un
                municipio para cargar sus localidades.
              </p>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 2: EDUCACIÓN                                               */}
      {/* ================================================================= */}
      {selectedModule === 'educacion' && (
        <div className="space-y-3.5">
          {/* GRAPROES by sex */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Grado promedio de escolaridad (15+ años)
              </h4>
              <span className="font-mono text-[10px] text-slate-500">años aprobados</span>
            </div>
            {[
              { code: 'GRAPROES', label: 'Total (GRAPROES)', val: educationProfile.graproes, color: '#0e4d64' },
              { code: 'GRAPROES_F', label: 'Mujeres (GRAPROES_F)', val: educationProfile.graproesF, color: '#1b7a56' },
              { code: 'GRAPROES_M', label: 'Hombres (GRAPROES_M)', val: educationProfile.graproesM, color: '#33658a' },
            ].map((row) => (
              <button
                key={row.code}
                type="button"
                onClick={() => selectModuleIndicator(row.code, 'educacion', 'absolute')}
                className={`block w-full rounded border px-2.5 py-1.5 text-left cursor-pointer ${
                  indicatorCode === row.code
                    ? 'border-petrol-800 bg-petrol-50/70'
                    : 'border-slate-200/80 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-800">{row.label}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {row.val !== null ? `${row.val.toFixed(2)} años` : 'N/D'}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full rounded-xs bg-slate-100 overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${row.val !== null ? Math.min(100, (row.val / 16) * 100) : 0}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
              </button>
            ))}
          </section>

          {/* Literacy / Illiteracy */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Analfabetismo (campos oficiales ITER)
            </h4>
            {(() => {
              const maxLit = Math.max(
                1e-6,
                ...educationProfile.literacyItems.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {educationProfile.literacyItems.map((item) =>
                    renderInteractiveBar(item, 'educacion', maxLit, '#0e4d64', true),
                  )}
                </div>
              );
            })()}
          </section>

          {/* School attendance / non-attendance */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Asistencia e inasistencia escolar por edad
            </h4>
            {(() => {
              const maxAtt = Math.max(
                1e-6,
                ...educationProfile.attendanceItems.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {educationProfile.attendanceItems.map((item) =>
                    renderInteractiveBar(
                      item,
                      'educacion',
                      maxAtt,
                      item.code.endsWith('A') && !item.code.includes('NOA') ? '#1b7a56' : '#0e4d64',
                      true,
                    ),
                  )}
                </div>
              );
            })()}
          </section>

          {/* Educational attainment levels */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Niveles educativos (15+ años · Base P_15YMAS)
            </h4>
            {(() => {
              const maxLvl = Math.max(
                1e-6,
                ...educationProfile.attainment15Plus.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {educationProfile.attainment15Plus.map((item) =>
                    renderInteractiveBar(item, 'educacion', maxLvl, '#0e4d64', true),
                  )}
                </div>
              );
            })()}
            <div className="border-t border-slate-200 pt-2">
              <div className="mb-1.5 text-[10px] font-semibold text-slate-600">
                Educación posbásica (18+ años · Base P_18YMAS)
              </div>
              {renderInteractiveBar(
                educationProfile.postBasic18Plus,
                'educacion',
                valueMode === 'percentage'
                  ? 100
                  : Math.max(1, educationProfile.postBasic18Plus.absolute ?? 1),
                '#1b7a56',
                true,
              )}
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 3: POBLACIÓN INDÍGENA Y AFROMEXICANA                       */}
      {/* ================================================================= */}
      {selectedModule === 'indigena_afromexicana' && (
        <div className="space-y-3.5">
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Población hablante de lengua indígena (3 años y más)
            </h4>
            {renderInteractiveBar(
              indigenousAfroProfile.hli3Plus,
              'indigena_afromexicana',
              valueMode === 'percentage' ? 100 : Math.max(1, indigenousAfroProfile.hli3Plus.absolute ?? 1),
              '#0e4d64',
              true,
            )}
            <div className="grid grid-cols-1 gap-1.5 pt-1">
              {renderInteractiveBar(
                indigenousAfroProfile.hli3Bilingual,
                'indigena_afromexicana',
                valueMode === 'percentage' ? 100 : Math.max(1, indigenousAfroProfile.hli3Plus.absolute ?? 1),
                '#1b7a56',
                true,
              )}
              {renderInteractiveBar(
                indigenousAfroProfile.hli3Monolingual,
                'indigena_afromexicana',
                valueMode === 'percentage' ? 100 : Math.max(1, indigenousAfroProfile.hli3Plus.absolute ?? 1),
                '#33658a',
                true,
              )}
            </div>
          </section>

          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Hablantes de 5+ años y hogares censales indígenas
            </h4>
            {[
              indigenousAfroProfile.hli5Plus,
              indigenousAfroProfile.hli5Bilingual,
              indigenousAfroProfile.hli5Monolingual,
              indigenousAfroProfile.indigenousHouseholdsPop,
            ].map((item) =>
              renderInteractiveBar(
                item,
                'indigena_afromexicana',
                valueMode === 'percentage'
                  ? 100
                  : Math.max(
                      1,
                      indigenousAfroProfile.indigenousHouseholdsPop.absolute ?? 0,
                      indigenousAfroProfile.hli5Plus.absolute ?? 0,
                    ),
                item.code === 'PHOG_IND' ? '#1b7a56' : '#0e4d64',
              ),
            )}
          </section>

          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Población afromexicana o afrodescendiente
            </h4>
            {renderInteractiveBar(
              indigenousAfroProfile.afromexican,
              'indigena_afromexicana',
              valueMode === 'percentage'
                ? Math.max(10, indigenousAfroProfile.afromexican.percentage ?? 10)
                : Math.max(1, indigenousAfroProfile.afromexican.absolute ?? 1),
              '#1b7a56',
              true,
            )}
          </section>

          <button
            type="button"
            onClick={() => state.setActiveSourceId('inpi_diversidad_2020')}
            className="w-full rounded-md border border-[#0f4c5c]/30 bg-[#0f4c5c]/5 px-3 py-2 text-left text-[11px] font-medium text-[#0f4c5c] transition-colors hover:bg-[#0f4c5c]/10 cursor-pointer"
          >
            Ampliar con INPI 2020 + INEGI Etnicidad (autoadscripción IC 90%, 72 pueblos INALI y brechas) →
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 4: MIGRACIÓN                                               */}
      {/* ================================================================= */}
      {selectedModule === 'migracion' && (
        <div className="space-y-3.5">
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Lugar de nacimiento (Base: POBTOT)
            </h4>
            {(() => {
              const maxBirth = Math.max(
                1e-6,
                ...migrationProfile.birthplaceItems.map((i) =>
                  valueMode === 'percentage' ? 100 : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {migrationProfile.birthplaceItems.map((item, idx) =>
                    renderInteractiveBar(
                      item,
                      'migracion',
                      maxBirth,
                      idx === 0 ? '#0e4d64' : '#1b7a56',
                      true,
                    ),
                  )}
                </div>
              );
            })()}
          </section>

          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Lugar de residencia en marzo de 2015 (5+ años · Base: P_5YMAS)
            </h4>
            {(() => {
              const maxRes = Math.max(
                1e-6,
                ...migrationProfile.residence2015Items.map((i) =>
                  valueMode === 'percentage' ? 100 : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {migrationProfile.residence2015Items.map((item, idx) =>
                    renderInteractiveBar(
                      item,
                      'migracion',
                      maxRes,
                      idx === 0 ? '#0e4d64' : '#1b7a56',
                      true,
                    ),
                  )}
                </div>
              );
            })()}
            <p className="text-[10px] leading-relaxed text-slate-500 pt-1">
              Nota metodológica ITER 2020: se presentan únicamente los campos oficiales presentes en
              el diccionario (entidad actual y otra entidad federativa). No se reconstruyen
              categorías ausentes como nacimiento o residencia en otro país.
            </p>
          </section>

          <button
            type="button"
            onClick={() => state.setActiveSourceId('conapo_migracion_2000_2020')}
            className="w-full rounded-md border border-[#0f4c5c]/30 bg-[#0f4c5c]/5 px-3 py-2 text-left text-[11px] font-medium text-[#0f4c5c] transition-colors hover:bg-[#0f4c5c]/10 cursor-pointer"
          >
            Ampliar con CONAPO IIM (2000–2020), remesas, retorno y causas INEGI →
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 5: DISCAPACIDAD Y LIMITACIONES                             */}
      {/* ================================================================= */}
      {selectedModule === 'discapacidad' && (
        <div className="space-y-3.5">
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <h4 className="text-xs font-semibold text-slate-900">
              Condición de discapacidad y limitación (Base: POBTOT)
            </h4>
            {(() => {
              const maxSum = Math.max(
                1e-6,
                ...disabilityProfile.summaryItems.map((i) =>
                  valueMode === 'percentage' ? 100 : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {disabilityProfile.summaryItems.map((item) =>
                    renderInteractiveBar(
                      item,
                      'discapacidad',
                      maxSum,
                      item.code === 'PSIND_LIM' ? '#1b7a56' : '#0e4d64',
                    ),
                  )}
                </div>
              );
            })()}
          </section>

          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Categorías de discapacidad
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: PCON_DISC</span>
            </div>
            {(() => {
              const maxCat = Math.max(
                1e-6,
                ...disabilityProfile.disabilityCategories.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {disabilityProfile.disabilityCategories.map((item) =>
                    renderInteractiveBar(item, 'discapacidad', maxCat, '#0e4d64'),
                  )}
                </div>
              );
            })()}
          </section>

          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Categorías de limitación
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: PCON_LIMI</span>
            </div>
            {(() => {
              const maxLim = Math.max(
                1e-6,
                ...disabilityProfile.limitationCategories.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {disabilityProfile.limitationCategories.map((item) =>
                    renderInteractiveBar(item, 'discapacidad', maxLim, '#1b7a56'),
                  )}
                </div>
              );
            })()}
            <p className="text-[10px] leading-relaxed text-slate-500 pt-1">
              Nota INEGI: las categorías de discapacidad y limitación no son mutuamente excluyentes
              (una persona puede reportar más de una dificultad); la suma de sus porcentajes puede
              superar 100%.
            </p>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 6: ECONOMÍA Y EMPLEO                                       */}
      {/* ================================================================= */}
      {selectedModule === 'economia' && (
        <div className="space-y-3.5">
          {/* Core Economic & Employment KPIs */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => selectModuleIndicator('CALC_TASA_PART_ECON', 'economia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'CALC_TASA_PART_ECON'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500 truncate">Participación económica</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-petrol-900 tabular-nums">
                {economyProfile.participationRate !== null
                  ? `${economyProfile.participationRate.toFixed(2)}%`
                  : 'N/D'}
              </div>
              <div className="text-[10px] text-slate-500 font-mono truncate">PEA / P_12YMAS</div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('CALC_TASA_DESOCUP', 'economia', 'absolute')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'CALC_TASA_DESOCUP'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500 truncate">Tasa de desocupación</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-amber-800 tabular-nums">
                {economyProfile.unemploymentRate !== null
                  ? `${economyProfile.unemploymentRate.toFixed(2)}%`
                  : 'N/D'}
              </div>
              <div className="text-[10px] text-slate-500 font-mono truncate">PDESOCUP / PEA</div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('POCUPADA', 'economia')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'POCUPADA'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500 truncate">Población ocupada</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-sci-green-800 tabular-nums">
                {valueMode === 'percentage' && economyProfile.occupationRate !== null
                  ? `${economyProfile.occupationRate.toFixed(2)}%`
                  : formatIndicatorValue(economyProfile.occupied.absolute, 'integer')}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums truncate">
                {valueMode === 'percentage'
                  ? `${formatIndicatorValue(economyProfile.occupied.absolute, 'integer')} hab.`
                  : economyProfile.occupationRate !== null
                    ? `${economyProfile.occupationRate.toFixed(2)}% de PEA`
                    : 'Base: PEA'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectModuleIndicator('PE_INAC', 'economia')}
              className={`rounded-md border p-2.5 text-left cursor-pointer ${
                indicatorCode === 'PE_INAC'
                  ? 'border-petrol-800 bg-petrol-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[10px] text-slate-500 truncate">No econ. activa (PNEA)</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {valueMode === 'percentage' && economyProfile.peInac.percentage !== null
                  ? `${economyProfile.peInac.percentage.toFixed(2)}%`
                  : formatIndicatorValue(economyProfile.peInac.absolute, 'integer')}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums truncate">
                {valueMode === 'percentage'
                  ? `${formatIndicatorValue(economyProfile.peInac.absolute, 'integer')} hab.`
                  : economyProfile.peInac.percentage !== null
                    ? `${economyProfile.peInac.percentage.toFixed(2)}% de P_12YMAS`
                    : 'Base: P_12YMAS'}
              </div>
            </button>
          </div>

          {/* Condition of economic activity (12+ universe) */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Condición de actividad económica (12+ años)
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: P_12YMAS</span>
            </div>

            {economyProfile.pea.percentage !== null && economyProfile.peInac.percentage !== null && (
              <div className="flex h-3 w-full overflow-hidden rounded-xs bg-slate-100">
                <div
                  style={{
                    width: `${Math.min(100, economyProfile.pea.percentage)}%`,
                    backgroundColor: '#0e4d64',
                  }}
                  title={`PEA: ${economyProfile.pea.percentage.toFixed(2)}%`}
                />
                <div
                  style={{
                    width: `${Math.min(100, economyProfile.peInac.percentage)}%`,
                    backgroundColor: '#94a3b8',
                  }}
                  title={`PNEA: ${economyProfile.peInac.percentage.toFixed(2)}%`}
                />
              </div>
            )}

            <div className="space-y-1.5">
              {renderInteractiveBar(
                economyProfile.pea,
                'economia',
                valueMode === 'percentage' ? 100 : Math.max(1, economyProfile.p12Plus ?? economyProfile.pea.absolute ?? 1),
                '#0e4d64',
                true,
              )}
              {renderInteractiveBar(
                economyProfile.peInac,
                'economia',
                valueMode === 'percentage' ? 100 : Math.max(1, economyProfile.p12Plus ?? economyProfile.peInac.absolute ?? 1),
                '#64748b',
                true,
              )}
            </div>
          </section>

          {/* Occupied vs Unemployed within PEA */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Ocupación y desocupación dentro de la PEA
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: PEA</span>
            </div>

            <div className="space-y-1.5">
              {renderInteractiveBar(
                economyProfile.occupied,
                'economia',
                valueMode === 'percentage' ? 100 : Math.max(1, economyProfile.pea.absolute ?? 1),
                '#1b7a56',
                true,
              )}
              {renderInteractiveBar(
                economyProfile.unemployed,
                'economia',
                valueMode === 'percentage'
                  ? Math.max(10, economyProfile.unemploymentRate ?? 10)
                  : Math.max(1, economyProfile.pea.absolute ?? 1),
                '#b45309',
                true,
              )}
            </div>
          </section>

          {/* Sex distribution (only when sex-disaggregated indicators exist) */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Distribución económica por sexo
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Mujeres · Hombres</span>
            </div>

            {!economyProfile.hasSexBreakdown ? (
              <p className="text-[11px] leading-relaxed text-slate-500">
                Este registro no cuenta con indicadores económicos desagregados por sexo (dato
                reservado por confidencialidad * o no disponible en la fuente cargada).
              </p>
            ) : (
              <>
                {/* Participation & Unemployment rates by sex */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => selectModuleIndicator('CALC_TASA_PART_ECON_F', 'economia', 'absolute')}
                    className={`rounded border p-2 text-left cursor-pointer ${
                      indicatorCode === 'CALC_TASA_PART_ECON_F'
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[10px] font-medium text-sci-green-800">
                      Participación mujeres
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {economyProfile.participationRateF !== null
                        ? `${economyProfile.participationRateF.toFixed(2)}%`
                        : 'N/D'}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      Desocup.:{' '}
                      {economyProfile.unemploymentRateF !== null
                        ? `${economyProfile.unemploymentRateF.toFixed(2)}%`
                        : 'N/D'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectModuleIndicator('CALC_TASA_PART_ECON_M', 'economia', 'absolute')}
                    className={`rounded border p-2 text-left cursor-pointer ${
                      indicatorCode === 'CALC_TASA_PART_ECON_M'
                        ? 'border-petrol-800 bg-petrol-50/70'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[10px] font-medium text-petrol-900">
                      Participación hombres
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {economyProfile.participationRateM !== null
                        ? `${economyProfile.participationRateM.toFixed(2)}%`
                        : 'N/D'}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      Desocup.:{' '}
                      {economyProfile.unemploymentRateM !== null
                        ? `${economyProfile.unemploymentRateM.toFixed(2)}%`
                        : 'N/D'}
                    </div>
                  </button>
                </div>

                {/* Stacked composition by sex across PEA, Occupied, Unemployed, Inactive */}
                <div className="space-y-2 pt-1">
                  {economyProfile.sexSplits.map((split) => (
                    <div key={split.code} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-800">{split.label}</span>
                        <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                          M: {split.femaleSharePct !== null ? `${split.femaleSharePct.toFixed(1)}%` : 'N/D'} · H:{' '}
                          {split.maleSharePct !== null ? `${split.maleSharePct.toFixed(1)}%` : 'N/D'}
                        </span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-xs bg-slate-100">
                        <div
                          style={{
                            width: `${split.femaleSharePct ?? 0}%`,
                            backgroundColor: '#1b7a56',
                          }}
                          title={`Mujeres (${split.femaleCode}): ${split.femaleAbsolute?.toLocaleString('es-MX') ?? 'N/D'}`}
                        />
                        <div
                          style={{
                            width: `${split.maleSharePct ?? 0}%`,
                            backgroundColor: '#0e4d64',
                          }}
                          title={`Hombres (${split.maleCode}): ${split.maleAbsolute?.toLocaleString('es-MX') ?? 'N/D'}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
                        <button
                          type="button"
                          onClick={() => selectModuleIndicator(split.femaleCode, 'economia')}
                          className="hover:text-sci-green-800 hover:underline cursor-pointer"
                        >
                          {split.femaleCode}:{' '}
                          {split.femaleAbsolute !== null
                            ? split.femaleAbsolute.toLocaleString('es-MX')
                            : 'N/D'}
                        </button>
                        <button
                          type="button"
                          onClick={() => selectModuleIndicator(split.maleCode, 'economia')}
                          className="hover:text-petrol-900 hover:underline cursor-pointer"
                        >
                          {split.maleCode}:{' '}
                          {split.maleAbsolute !== null
                            ? split.maleAbsolute.toLocaleString('es-MX')
                            : 'N/D'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Methodological Scope & External Sources Notice */}
          <section className="rounded-md border border-slate-200 bg-slate-50/80 p-3 space-y-1.5 text-[11px] leading-relaxed text-slate-600">
            <div className="font-semibold text-slate-800">
              Alcance metodológico ITER 2020 y fuentes independientes
            </div>
            <p>
              Los indicadores de este módulo miden exclusivamente condición de actividad económica
              de residentes de 12 años y más con denominadores oficiales (
              <span className="font-mono text-slate-800">P_12YMAS</span> y{' '}
              <span className="font-mono text-slate-800">PEA</span>). El ITER no reporta ingresos,
              salarios, pobreza ni producto interno bruto, por lo que dichas variables no se estiman
              ni infieren desde el censo.
            </p>
            <button
              type="button"
              onClick={() => setActiveModal('datos')}
              className="text-[11px] font-medium text-petrol-800 underline underline-offset-2 hover:text-petrol-950 cursor-pointer"
            >
              Consultar fuentes preparadas (CONEVAL · Censos Económicos · CONAPO)
            </button>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODULE 7: SALUD (AFILIACIÓN E INSTITUCIONES)                      */}
      {/* ================================================================= */}
      {selectedModule === 'salud' && (
        <div className="space-y-3.5">
          {/* Affiliation vs Unaffiliated KPIs & Stacked Coverage Bar */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Condición de afiliación a servicios de salud
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: POBTOT</span>
            </div>

            {healthProfile.affiliated.percentage !== null &&
              healthProfile.unaffiliated.percentage !== null && (
                <div className="flex h-3 w-full overflow-hidden rounded-xs bg-slate-100">
                  <div
                    style={{
                      width: `${Math.min(100, healthProfile.affiliated.percentage)}%`,
                      backgroundColor: '#1b7a56',
                    }}
                    title={`Con afiliación (PDER_SS): ${healthProfile.affiliated.percentage.toFixed(2)}%`}
                  />
                  <div
                    style={{
                      width: `${Math.min(100, healthProfile.unaffiliated.percentage)}%`,
                      backgroundColor: '#b45309',
                    }}
                    title={`Sin afiliación (PSINDER): ${healthProfile.unaffiliated.percentage.toFixed(2)}%`}
                  />
                </div>
              )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => selectModuleIndicator('PDER_SS', 'salud')}
                className={`rounded-md border p-2.5 text-left cursor-pointer ${
                  indicatorCode === 'PDER_SS'
                    ? 'border-petrol-800 bg-petrol-50/70'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <div className="text-[10px] font-medium text-sci-green-800">
                  Con afiliación (PDER_SS)
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {formatMetricDisplay(healthProfile.affiliated, valueMode)}
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums">
                  {formatMetricSecondary(healthProfile.affiliated, valueMode)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => selectModuleIndicator('PSINDER', 'salud')}
                className={`rounded-md border p-2.5 text-left cursor-pointer ${
                  indicatorCode === 'PSINDER'
                    ? 'border-petrol-800 bg-petrol-50/70'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <div className="text-[10px] font-medium text-amber-800">
                  Sin afiliación (PSINDER)
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {formatMetricDisplay(healthProfile.unaffiliated, valueMode)}
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums">
                  {formatMetricSecondary(healthProfile.unaffiliated, valueMode)}
                </div>
              </button>
            </div>
          </section>

          {/* Institutional distribution */}
          <section className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Distribución por institución de salud
              </h4>
              <span className="font-mono text-[10px] text-slate-500">Base: PDER_SS</span>
            </div>

            {(() => {
              const maxInst = Math.max(
                1e-6,
                ...healthProfile.institutions.map((i) =>
                  valueMode === 'percentage' ? (i.percentage ?? 0) : (i.absolute ?? 0),
                ),
              );
              return (
                <div className="space-y-1.5">
                  {healthProfile.institutions.map((item, idx) =>
                    renderInteractiveBar(
                      item,
                      'salud',
                      maxInst,
                      idx === 0 ? '#0e4d64' : idx === 1 ? '#1b7a56' : '#33658a',
                    ),
                  )}
                </div>
              );
            })()}

            {healthProfile.institutionalSumRatioPct !== null && (
              <div className="pt-1 text-[10px] text-slate-500 tabular-nums">
                Suma de registros institucionales respecto a PDER_SS:{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {healthProfile.institutionalSumRatioPct.toFixed(1)}%
                </span>{' '}
                (puede superar 100% por multiafiliación declarada).
              </div>
            )}
          </section>

          {/* Explicit Health Methodological Caution (Mandatory) */}
          <section className="rounded-md border border-amber-300/80 bg-amber-50/70 p-3 space-y-1.5 text-[11px] leading-relaxed text-amber-950">
            <div className="font-semibold text-amber-950">
              Nota metodológica sobre afiliación a servicios de salud
            </div>
            <p className="text-amber-900">
              Las variables <span className="font-mono">PDER_SS</span>,{' '}
              <span className="font-mono">PSINDER</span> y el desglose institucional registran la{' '}
              <strong>derechohabiencia o afiliación declarada</strong> en el Censo 2020. No deben
              interpretarse como una medición directa de la calidad, suficiencia de infraestructura o
              disponibilidad efectiva de atención médica.
            </p>
            <button
              type="button"
              onClick={() => setActiveModal('datos')}
              className="text-[11px] font-medium text-petrol-900 underline underline-offset-2 hover:text-petrol-950 cursor-pointer"
            >
              Ver arquitectura para carencias sociales (CONEVAL) y otras fuentes
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
