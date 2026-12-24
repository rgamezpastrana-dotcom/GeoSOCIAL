import { RightAnalyticsPanel } from './components/analytics/RightAnalyticsPanel';
import { StatisticsPanel } from './components/analytics/StatisticsPanel';
import { DataManagerPanel } from './components/data/DataManagerPanel';
import { HelpModal } from './components/layout/HelpModal';
import { TerritorialSidebar } from './components/layout/TerritorialSidebar';
import { TopBar } from './components/layout/TopBar';
import { WorkspaceModal } from './components/layout/WorkspaceModal';
import { ComparativeMarginacionPanel } from './components/map/ComparativeMarginacionPanel';
import { ComparativeHistoricalModal } from './components/map/ComparativeHistoricalModal';
import { ComparativeProjectionsModal } from './components/map/ComparativeProjectionsModal';
import { ComparativeMigracionDiversidadModal } from './components/map/ComparativeMigracionDiversidadModal';
import { ComparativeVitalesModal } from './components/map/ComparativeVitalesModal';
import { ComparativeInfraestructuraModal } from './components/map/ComparativeInfraestructuraModal';
import { ComparativeDistribucionModal } from './components/map/ComparativeDistribucionModal';
import { MapViewport } from './components/map/MapViewport';
import { ReportBuilderPanel } from './components/reports/ReportBuilderPanel';
import { useGeoSocialState } from './state/useGeoSocialState';

export default function App() {
  const state = useGeoSocialState();

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#f4f6f8] text-slate-900">
      {/* 1. Barra superior horizontal */}
      <TopBar state={state} />

      {/* Espacio de trabajo principal en tres columnas: Izquierda + Mapa Central + Derecha */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* 2. Panel lateral izquierdo plegable y redimensionable */}
        <TerritorialSidebar state={state} />

        {/* 3. Mapa interactivo central (ocupa el mayor espacio disponible) */}
        <main className="relative z-0 isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <MapViewport state={state} />
        </main>

        {/* 4. Panel lateral derecho plegable y redimensionable */}
        <RightAnalyticsPanel state={state} />
      </div>

      {/* Ventanas modales de herramientas y vistas ampliadas (conservando todos los módulos) */}
      {state.activeModal === 'help' && (
        <HelpModal
          onClose={() => state.setActiveModal(null)}
          onOpenDataManager={() => state.setActiveModal('datos')}
        />
      )}

      {state.activeModal === 'datos' && (
        <WorkspaceModal
          title="Gestión de datos oficiales — INEGI Censo 2020"
          onClose={() => state.setActiveModal(null)}
        >
          <DataManagerPanel state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'estadistica-ampliada' && (
        <WorkspaceModal
          title="Procesamiento estadístico ampliado"
          onClose={() => state.setActiveModal(null)}
        >
          <StatisticsPanel state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'reportes-ampliado' && (
        <WorkspaceModal
          title="Constructor de reportes y vista previa completa"
          onClose={() => state.setActiveModal(null)}
        >
          <ReportBuilderPanel state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'mapa-comparativo-marginacion' && (
        <WorkspaceModal
          title="Mapas comparativos — Marginación y rezago social (CONAPO · CONEVAL)"
          onClose={() => state.setActiveModal(null)}
        >
          <ComparativeMarginacionPanel state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'mapa-comparativo-historico' && (
        <WorkspaceModal
          title={`Comparador histórico y tabla de evolución (${state.historicalYearFrom}–${state.historicalYearTo}) · INEGI`}
          onClose={() => state.setActiveModal(null)}
        >
          <ComparativeHistoricalModal state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'comparador-proyecciones' && (
        <WorkspaceModal
          title={`Proyecciones demográficas municipales 1990–2040 · CONAPO (Año activo: ${state.projectionYear})`}
          onClose={() => state.setActiveModal(null)}
        >
          <ComparativeProjectionsModal state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'comparador-migracion' && (
        <ComparativeMigracionDiversidadModal
          mode="migracion"
          state={state}
          onClose={() => state.setActiveModal(null)}
        />
      )}

      {state.activeModal === 'comparador-diversidad' && (
        <ComparativeMigracionDiversidadModal
          mode="diversidad"
          state={state}
          onClose={() => state.setActiveModal(null)}
        />
      )}

      {state.activeModal === 'comparador-vitales' && (
        <WorkspaceModal
          title={`Estadísticas vitales y dinámica poblacional (${state.vitalesYear}) · INEGI + CONAPO`}
          onClose={() => state.setActiveModal(null)}
        >
          <ComparativeVitalesModal state={state} />
        </WorkspaceModal>
      )}

      {state.activeModal === 'comparador-infraestructura' && (
        <ComparativeInfraestructuraModal
          state={state}
          onClose={() => state.setActiveModal(null)}
        />
      )}

      {state.activeModal === 'comparador-distribucion' && (
        <ComparativeDistribucionModal
          state={state}
          onClose={() => state.setActiveModal(null)}
        />
      )}
    </div>
  );
}
