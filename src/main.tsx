import {Component, type ErrorInfo, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends Component<{children: ReactNode}, ErrorBoundaryState> {
  state: ErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[GeoSOCIAL México] Error de inicialización:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-dvh w-full items-center justify-center bg-slate-50 p-6 text-slate-900">
          <div className="max-w-lg rounded-md border border-slate-300 bg-white p-5 shadow-sm space-y-3">
            <h1 className="text-sm font-bold text-slate-900">
              No se pudo inicializar la interfaz de GeoSOCIAL México
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Se detectó un error durante la carga inicial. Intente recargar la vista para restablecer la sesión.
            </p>
            <pre className="max-h-40 overflow-auto rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-red-700 whitespace-pre-wrap">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
