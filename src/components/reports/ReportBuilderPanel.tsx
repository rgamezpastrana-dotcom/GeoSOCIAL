import { useMemo, useState } from 'react';
import { Download, FileCode2, FileSpreadsheet, FileText, SlidersHorizontal } from 'lucide-react';
import { TERRITORIAL_LEVELS } from '../../config';
import { downloadGeneratedReport } from '../../services/reports';
import { CLASSIFICATION_METHODS, formatIndicatorValue } from '../../services/statistics';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type { ReportFormat, ReportOptions, ReportPayload } from '../../types';

interface ReportBuilderPanelProps {
  state: GeoSocialState;
}

export function ReportBuilderPanel({ state }: ReportBuilderPanelProps) {
  const {
    filter,
    activeIndicator,
    effectiveFormat,
    effectiveUnit,
    effectiveValueMode,
    scopeWeightedMetric,
    activeTabularDataset,
    classificationMethod,
    statistics,
    ranking,
    scopeLabel,
    activeBasemap,
    setBasemapId,
    lastExportCorsNotice,
    captureCurrentMapSnapshot,
    setSidebarOpen,
    setActiveView,
  } = state;

  const [options, setOptions] = useState<ReportOptions>({
    title: 'Ficha Técnica Sociodemográfica — Censo 2020',
    author: '',
    notes: '',
    includeDescriptiveStats: true,
    includeRankingTable: true,
    includeMethodologyNotes: true,
    maxTableRows: 100,
  });

  const levelSpec = TERRITORIAL_LEVELS[filter.level];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod);

  const payload = useMemo<ReportPayload>(
    () => ({
      generatedAtIso: new Date().toISOString(),
      options,
      territorialLevel: filter.level,
      scopeLabel,
      indicator: {
        ...activeIndicator,
        format: effectiveFormat,
        unit: effectiveUnit,
      },
      classificationMethod,
      datasetFileName: activeTabularDataset?.fileName ?? null,
      statistics,
      ranking,
      basemapLabel: activeBasemap.label,
      basemapAttribution: activeBasemap.attributionPlain,
      isHypsometricBasemap: activeBasemap.kind === 'terrain-hypsometric',
    }),
    [
      options,
      filter.level,
      scopeLabel,
      activeIndicator,
      effectiveFormat,
      effectiveUnit,
      classificationMethod,
      activeTabularDataset,
      statistics,
      ranking,
      activeBasemap,
    ],
  );

  const handleExport = (format: ReportFormat) => {
    const snapshot = format === 'html' ? captureCurrentMapSnapshot() : null;
    downloadGeneratedReport(
      {
        ...payload,
        generatedAtIso: new Date().toISOString(),
        mapSnapshotDataUrl: snapshot?.ok ? snapshot.dataUrl : null,
      },
      format,
    );
  };

  const hasData = Boolean(activeTabularDataset && ranking.length > 0);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <div className="text-xs text-slate-500">
            Generación de reportes · Exportación local sin API externa
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            Constructor de fichas técnicas y tabulados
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

      <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-12">
        {/* Configuration Form */}
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Configuración del documento
          </h2>

          <div>
            <label htmlFor="report-title" className="block text-xs font-medium text-slate-700">
              Título del reporte
            </label>
            <input
              id="report-title"
              type="text"
              value={options.title}
              onChange={(e) => setOptions((prev) => ({ ...prev, title: e.target.value }))}
              className="mt-1.5 w-full min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-800 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="report-author" className="block text-xs font-medium text-slate-700">
              Analista o área responsable (opcional)
            </label>
            <input
              id="report-author"
              type="text"
              value={options.author}
              onChange={(e) => setOptions((prev) => ({ ...prev, author: e.target.value }))}
              placeholder="Ej. Unidad de Análisis Territorial"
              className="mt-1.5 w-full min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="report-rows" className="block text-xs font-medium text-slate-700">
              Límite de filas en desglose tabular
            </label>
            <select
              id="report-rows"
              value={options.maxTableRows}
              onChange={(e) =>
                setOptions((prev) => ({ ...prev, maxTableRows: Number(e.target.value) }))
              }
              className="mt-1.5 w-full min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums focus:border-teal-800 focus:outline-none"
            >
              <option value={32}>32 registros (estatal)</option>
              <option value={100}>100 registros</option>
              <option value={500}>500 registros</option>
              <option value={5000}>Hasta 5,000 registros</option>
            </select>
          </div>

          <fieldset className="space-y-2.5 pt-1">
            <legend className="text-xs font-medium text-slate-700">
              Secciones incluidas
            </legend>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={options.includeDescriptiveStats}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    includeDescriptiveStats: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 accent-teal-900"
              />
              Resumen estadístico descriptivo
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={options.includeRankingTable}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    includeRankingTable: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 accent-teal-900"
              />
              Tabla de unidades territoriales ordenadas
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={options.includeMethodologyNotes}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    includeMethodologyNotes: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 accent-teal-900"
              />
              Notas metodológicas y trazabilidad de fuente
            </label>
          </fieldset>

          <div>
            <label htmlFor="report-notes" className="block text-xs font-medium text-slate-700">
              Observaciones metodológicas adicionales
            </label>
            <textarea
              id="report-notes"
              rows={3}
              value={options.notes}
              onChange={(e) => setOptions((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Notas sobre cobertura geográfica, criterios de selección o interpretación..."
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs font-semibold text-slate-900">
              Exportar reporte
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!hasData}
                onClick={() => handleExport('html')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-petrol-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-petrol-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                Ficha HTML
              </button>

              <button
                type="button"
                disabled={!hasData}
                onClick={() => handleExport('csv')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Tabla CSV
              </button>

              <button
                type="button"
                disabled={!hasData}
                onClick={() => handleExport('json')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Paquete JSON
              </button>
            </div>
            {!hasData && (
              <p className="mt-2.5 text-xs text-slate-500">
                Cargue primero un archivo censal en el módulo de{' '}
                <button
                  type="button"
                  onClick={() => setActiveView('datos')}
                  className="font-semibold text-teal-900 underline underline-offset-2 cursor-pointer"
                >
                  Gestión de datos
                </button>{' '}
                para habilitar la exportación con resultados reales.
              </p>
            )}
            {lastExportCorsNotice && (
              <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                <p className="leading-snug">{lastExportCorsNotice}</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'hypsometric', label: 'Mapa hipsométrico' },
                    { id: 'hillshade', label: 'Relieve sombreado' },
                    { id: 'openfreemap-positron', label: 'OpenFreeMap Positron' },
                    { id: 'none', label: 'Sin mapa base' },
                  ].map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => setBasemapId(alt.id)}
                      className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      Cambiar a {alt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Live Structured Preview */}
        <section className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <span className="text-xs font-semibold text-slate-700">
              Vista previa de la ficha técnica
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Salida local UTF-8
            </span>
          </div>

          <div className="mt-5 space-y-5">
            <div className="border-b border-teal-900/20 pb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {options.title || 'Ficha Técnica Sociodemográfica'}
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                <span>Nivel: {levelSpec.label}</span>
                <span aria-hidden="true">·</span>
                <span>Ámbito: {scopeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Indicador: {activeIndicator.label} ({activeIndicator.code})
                </span>
                {options.author && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Elaboró: {options.author}</span>
                  </>
                )}
              </div>
            </div>

            {!hasData || !statistics ? (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p className="text-xs font-medium text-slate-700">
                  En espera de un archivo tabular censal para poblar esta ficha técnica.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  No se muestran valores simulados. Una vez cargado el archivo oficial INEGI, el
                  resumen estadístico y la tabla territorial se integrarán automáticamente.
                </p>
              </div>
            ) : (
              <>
                {options.includeDescriptiveStats && (
                  <div>
                    <h4 className="text-xs font-semibold text-teal-900">
                      Resumen estadístico descriptivo
                    </h4>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        ['Unidades', statistics.validCount.toLocaleString('es-MX')],
                        effectiveFormat === 'integer'
                          ? ['Suma', formatIndicatorValue(statistics.sum, effectiveFormat)]
                          : [
                              'Ponderado',
                              formatIndicatorValue(
                                scopeWeightedMetric ?? statistics.mean,
                                effectiveFormat,
                              ),
                            ],
                        [
                          'Media',
                          formatIndicatorValue(
                            statistics.mean,
                            effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                          ),
                        ],
                        [
                          'Mediana',
                          formatIndicatorValue(
                            statistics.median,
                            effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
                          ),
                        ],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className="rounded border border-slate-200 bg-slate-50/70 p-2.5"
                        >
                          <div className="text-[11px] text-slate-500">{label}</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {val}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {options.includeRankingTable && (
                  <div>
                    <h4 className="text-xs font-semibold text-teal-900">
                      Muestra del desglose territorial (primeras 5 filas)
                    </h4>
                    <div className="mt-2 overflow-x-auto rounded border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <th className="px-3 py-2 font-semibold">CVEGEO</th>
                            <th className="px-3 py-2 font-semibold">Unidad</th>
                            <th className="px-3 py-2 font-semibold text-right">
                              {activeIndicator.code}
                              {effectiveValueMode === 'percentage' ? ' (%)' : ''}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ranking.slice(0, 5).map((item) => (
                            <tr key={item.cvegeo}>
                              <td className="px-3 py-1.5 font-mono text-slate-700 tabular-nums">
                                {item.cvegeo}
                              </td>
                              <td className="px-3 py-1.5 text-slate-900">{item.name}</td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-900 tabular-nums">
                                {formatIndicatorValue(item.value, effectiveFormat, item.cellStatus, true)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {options.includeMethodologyNotes && (
                  <div className="border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-600">
                    <p>
                      <strong className="font-semibold text-slate-800">Archivo fuente:</strong>{' '}
                      {activeTabularDataset?.fileName}.
                    </p>
                    <p className="mt-1">
                      <strong className="font-semibold text-slate-800">Mapa base incluido:</strong>{' '}
                      {activeBasemap.label} ({activeBasemap.attributionPlain}).
                    </p>
                    <p className="mt-1">
                      <strong className="font-semibold text-slate-800">Clasificación:</strong>{' '}
                      {methodSpec?.label ?? classificationMethod}.
                    </p>
                    {options.notes && (
                      <p className="mt-1">
                        <strong className="font-semibold text-slate-800">Observaciones:</strong>{' '}
                        {options.notes}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
