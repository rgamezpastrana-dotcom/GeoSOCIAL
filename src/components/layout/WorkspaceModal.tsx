import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface WorkspaceModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function WorkspaceModal({ title, onClose, children }: WorkspaceModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3">
          <span className="font-display text-sm font-bold text-slate-900 truncate">
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Cerrar ${title}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>
      </div>
    </div>
  );
}
