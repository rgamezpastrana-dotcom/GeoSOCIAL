import { RightAnalyticsPanel } from './components/analytics/RightAnalyticsPanel';
import { StatisticsPanel } from './components/analytics/StatisticsPanel';
import { DataManagerPanel } from './components/data/DataManagerPanel';
import { HelpModal } from './components/layout/HelpModal';
import { TerritorialSidebar } from './components/layout/TerritorialSidebar';
import { TopBar } from './components/layout/TopBar';
import { WorkspaceModal } from './components/layout/WorkspaceModal';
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
    </div>
  );
}
