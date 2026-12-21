import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface WorkspaceModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function WorkspaceModal({ title, onClose, children }: WorkspaceModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Close with Escape key and restore focus cleanly on unmount
  useEffect(() => {
    const previousActive = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      previousActive?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[20000] flex items-center justify-center p-2 sm:p-4"
      role="presentation"
    >
      {/* Fondo oscurecido del modal (z-index: 20000) */}
      <div
        className="fixed inset-0 z-[20000] bg-slate-900/55 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Ventana de contenido centrada (z-index: 20001), hasta 95% ancho y 90% alto */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="relative z-[20001] flex h-[90vh] max-h-[90vh] w-[95vw] max-w-[95vw] xl:max-w-[min(95vw,1360px)] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl outline-none"
      >
        {/* Encabezado y botón de cierre siempre visibles */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3">
          <h2 id={titleId} className="font-display text-sm font-bold text-slate-900 truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Cerrar ${title}`}
            title="Cerrar ventana (Escape)"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-transparent text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-petrol-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido con desplazamiento vertical interno controlado */}
        <div className="panel-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-slate-50">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
