import { X } from 'lucide-react';

interface HelpModalProps {
  onClose: () => void;
  onOpenDataManager: () => void;
}

export function HelpModal({ onClose, onOpenDataManager }: HelpModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="help-modal-title" className="text-base font-bold text-slate-900">
              Guía de uso — GeoSOCIAL México
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Plataforma independiente de análisis geoespacial para el Censo de Población y Vivienda 2020 (INEGI)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de ayuda"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="panel-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5 text-xs leading-relaxed text-slate-700">
          <section>
            <h3 className="text-sm font-semibold text-petrol-900">
              1. Organización de la interfaz en cuatro secciones
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li>
                <strong className="font-semibold text-slate-900">Barra superior:</strong> identifica la fuente oficial, permite plegar o desplegar paneles laterales, restablecer filtros, abrir esta guía y gestionar archivos censales o cartográficos.
              </li>
              <li>
                <strong className="font-semibold text-slate-900">Panel lateral izquierdo (plegable y redimensionable):</strong> agrupa selección territorial (entidad, municipio y localidad), módulos temáticos, indicadores ITER 2020, filtros por rango, consultas avanzadas multicondición y configuración cartográfica.
              </li>
              <li>
                <strong className="font-semibold text-slate-900">Mapa interactivo central:</strong> visor Leaflet con cobertura de toda la República Mexicana, lectura de coordenadas WGS84 en tiempo real, simbolización coroplética y ajuste automático al redimensionar paneles.
              </li>
              <li>
                <strong className="font-semibold text-slate-900">Panel lateral derecho (plegable y redimensionable):</strong> integra resumen estadístico, gráficas de distribución y dispersión, tabla territorial ordenable, comparador de unidades territoriales, exportación y generador de reportes.
              </li>
            </ul>
          </section>

          <section className="border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-petrol-900">
              2. Carga automática e integridad de datos oficiales (INEGI)
            </h3>
            <p className="mt-1.5">
              GeoSOCIAL México carga automáticamente la cartografía oficial del Marco Geoestadístico y los tabulados ITER del Censo de Población y Vivienda 2020 al abrir la aplicación, sin requerir descargas manuales ni claves externas de IA:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>
                <strong className="font-semibold text-slate-900">Carga progresiva automática:</strong> al iniciar se despliegan las 32 entidades federativas; al seleccionar una entidad se cargan automáticamente sus municipios y cifras ITER 2020, y al elegir un municipio se cargan sus localidades urbanas y rurales (con respaldo en vivo al servicio oficial WSCATGEO v2 del INEGI).
              </li>
              <li>
                <strong className="font-semibold text-slate-900">Integridad censal:</strong> se conservan las claves geoestadísticas con ceros iniciales (<span className="font-mono">CVEGEO</span> de 2, 5 y 9 caracteres), se excluyen agregados especiales (<span className="font-mono">9998/9999</span>) y se diferencian los ceros reales (<span className="font-mono">0</span>), datos confidenciales (<span className="font-mono">*</span>) y no disponibles (<span className="font-mono">N/D</span>).
              </li>
              <li>
                <strong className="font-semibold text-slate-900">Importación manual opcional:</strong> disponible como herramienta avanzada dentro del panel <em>Datos</em> si desea analizar archivos CSV ITER o GeoJSON locales personalizados.
              </li>
            </ul>
          </section>

          <section className="border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-petrol-900">
              3. Ajuste de paneles laterales
            </h3>
            <p className="mt-1.5">
              Arrastre los bordes verticales internos de los paneles izquierdo y derecho para ajustar su anchura en escritorio, o utilice los botones de plegado para dedicar la totalidad de la pantalla al mapa central.
            </p>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDataManager();
            }}
            className="min-h-9 rounded-md bg-petrol-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-petrol-700 whitespace-nowrap cursor-pointer"
          >
            Abrir gestor de datos
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
