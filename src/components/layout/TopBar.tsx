import {
  Database,
  HelpCircle,
  PanelLeft,
  PanelRight,
  RotateCcw,
} from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface TopBarProps {
  state: GeoSocialState;
}

export function TopBar({ state }: TopBarProps) {
  const {
    leftPanelCollapsed,
    setLeftPanelCollapsed,
    rightPanelCollapsed,
    setRightPanelCollapsed,
    setSidebarOpen,
    setRightDrawerOpen,
    setActiveModal,
    resetAllFilters,
    loadedDatasetCount,
    activeFilterCount,
  } = state;

  return (
    <header className="z-30 shrink-0 border-b border-slate-200 bg-white">
      <div className="flex h-14 items-center justify-between gap-4 px-3 sm:px-5">
        {/* Left: Application title + Official source metadata */}
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-petrol-800 text-xs font-bold text-white"
            >
              GS
            </span>
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              GeoSOCIAL México
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:inline-block h-4 w-px bg-slate-200 shrink-0"
          />

          <p className="hidden lg:block truncate text-xs text-slate-600">
            Fuente: Censo de Población y Vivienda 2020 · INEGI
          </p>
        </div>

        {/* Right: General tools, Help, and Panel Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop panel toggles */}
          <button
            type="button"
            onClick={() => setLeftPanelCollapsed((prev) => !prev)}
            aria-pressed={!leftPanelCollapsed}
            title={leftPanelCollapsed ? 'Mostrar panel izquierdo' : 'Plegar panel izquierdo'}
            className={`hidden lg:inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !leftPanelCollapsed
                ? 'border-petrol-800/25 bg-petrol-50 text-petrol-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Controles</span>
          </button>

          <button
            type="button"
            onClick={() => setRightPanelCollapsed((prev) => !prev)}
            aria-pressed={!rightPanelCollapsed}
            title={rightPanelCollapsed ? 'Mostrar panel derecho' : 'Plegar panel derecho'}
            className={`hidden lg:inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !rightPanelCollapsed
                ? 'border-sci-green-700/25 bg-sci-green-50 text-sci-green-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Análisis</span>
          </button>

          {/* Mobile / tablet drawer triggers */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir panel de controles territoriales"
            className="inline-flex lg:hidden min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Controles</span>
          </button>

          <button
            type="button"
            onClick={() => setRightDrawerOpen(true)}
            aria-label="Abrir panel de análisis estadístico"
            className="inline-flex lg:hidden min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Análisis</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-4 w-px bg-slate-200 mx-0.5 shrink-0"
          />

          <button
            type="button"
            onClick={resetAllFilters}
            title="Restablecer ámbito nacional y filtros"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Restablecer</span>
            {activeFilterCount > 0 && (
              <span className="font-mono text-[11px] font-semibold text-petrol-800 tabular-nums">
                ({activeFilterCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('help')}
            title="Guía de uso y documentación metodológica"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Ayuda</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('datos')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-petrol-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-petrol-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Datos</span>
            {loadedDatasetCount > 0 && (
              <span className="font-mono text-[11px] text-petrol-100 tabular-nums">
                ({loadedDatasetCount})
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
