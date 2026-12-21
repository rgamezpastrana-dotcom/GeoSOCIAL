import { SlidersHorizontal } from 'lucide-react';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import { PdfReportStudio } from './PdfReportStudio';

interface ReportBuilderPanelProps {
  state: GeoSocialState;
}

export function ReportBuilderPanel({ state }: ReportBuilderPanelProps) {
  const { setSidebarOpen } = state;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <div className="text-xs text-slate-500">
            Generación de reportes editoriales en PDF · Procesamiento local sin API externa
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            Estudio de reportes cartográficos y estadísticos (PDF / HTML / CSV / JSON)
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

      <PdfReportStudio state={state} variant="expanded" />
    </div>
  );
}
