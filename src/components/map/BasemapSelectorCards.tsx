import { RotateCcw } from 'lucide-react';
import {
  BASEMAP_OPTIONS,
  DEFAULT_HILLSHADE_CONFIG,
  HYPSOMETRIC_ELEVATION_BANDS,
  HYPSOMETRIC_SEA_COLOR,
} from '../../config';
import type { BasemapOption, HillshadeConfig } from '../../config';

interface BasemapSelectorCardsProps {
  basemapId: string;
  onSelectBasemap: (id: string) => void;
  basemapOpacity: number;
  onChangeBasemapOpacity: (opacity: number) => void;
  hypsometricHillshadeEnabled: boolean;
  onToggleHypsometricHillshade: (enabled: boolean) => void;
  hillshadeConfig: HillshadeConfig;
  onUpdateHillshadeConfig: (patch: Partial<HillshadeConfig>) => void;
  onResetHillshadeConfig: () => void;
  compact?: boolean;
}

function formatCompassDirectionEs(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  const sectors = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return sectors[Math.round(normalized / 45) % 8];
}

function BasemapThumbnail({ option }: { option: BasemapOption }) {
  switch (option.id) {
    case 'osm':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#f2efe9" />
          <path d="M0,48 Q30,42 54,54 T120,46 L120,64 L0,64 Z" fill="#aad3df" />
          <path d="M12,8 L48,12 L42,34 L8,28 Z" fill="#cdebb0" />
          <path d="M74,10 L110,16 L104,36 L70,28 Z" fill="#dff0c8" />
          <path d="M0,26 L120,18" stroke="#f7b97e" strokeWidth="3.2" fill="none" />
          <path d="M24,0 L56,64" stroke="#ffffff" strokeWidth="2.4" fill="none" />
          <path d="M78,0 L64,64" stroke="#fcd6a4" strokeWidth="2.2" fill="none" />
          <path d="M10,44 L112,34" stroke="#ffffff" strokeWidth="1.6" fill="none" />
          <circle cx="54" cy="22" r="2.2" fill="#7c5a3a" />
        </svg>
      );

    case 'opentopomap':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#e8eed5" />
          <path d="M0,64 Q26,34 62,36 T120,14 L120,64 Z" fill="#d9e5be" />
          <path d="M16,64 Q44,24 82,28 T120,26 L120,64 Z" fill="#e5d8b0" />
          <path d="M46,64 Q72,38 96,38 T120,44 L120,64 Z" fill="#d4be98" />
          <path d="M4,54 Q34,26 68,28 T118,12" stroke="#9e8761" strokeWidth="0.9" fill="none" />
          <path d="M10,60 Q40,34 74,35 T118,22" stroke="#9e8761" strokeWidth="0.9" fill="none" />
          <path d="M22,64 Q52,42 84,42 T118,34" stroke="#9e8761" strokeWidth="0.9" fill="none" />
          <path d="M0,18 Q28,22 44,44 T60,64" stroke="#5fa8d3" strokeWidth="2" fill="none" />
        </svg>
      );

    case 'openfreemap-liberty':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#f6f5f0" />
          <path d="M82,0 Q76,28 96,42 T120,52 L120,0 Z" fill="#b7d9ed" />
          <rect x="10" y="10" width="28" height="20" rx="2" fill="#d6ebc8" />
          <rect x="46" y="34" width="24" height="18" rx="2" fill="#e5e2d9" />
          <path d="M0,30 L120,22" stroke="#e9c46a" strokeWidth="2.8" fill="none" />
          <path d="M38,0 L48,64" stroke="#ffffff" strokeWidth="2.2" fill="none" />
          <path d="M12,56 L92,8" stroke="#ffffff" strokeWidth="1.5" fill="none" />
        </svg>
      );

    case 'openfreemap-positron':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#f3f5f7" />
          <path d="M0,50 Q42,44 74,54 T120,48 L120,64 L0,64 Z" fill="#dce5ec" />
          <path d="M0,22 L120,16" stroke="#ffffff" strokeWidth="2.8" fill="none" />
          <path d="M0,22 L120,16" stroke="#d5dde4" strokeWidth="0.8" fill="none" />
          <path d="M34,0 L52,64" stroke="#ffffff" strokeWidth="2.4" fill="none" />
          <path d="M78,0 L70,64" stroke="#e2e8f0" strokeWidth="1.4" fill="none" />
          <rect x="14" y="28" width="16" height="11" fill="#e7ecf0" />
          <rect x="56" y="26" width="18" height="12" fill="#e7ecf0" />
        </svg>
      );

    case 'openfreemap-dark':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#182028" />
          <path d="M0,48 Q38,42 74,54 T120,46 L120,64 L0,64 Z" fill="#0f1720" />
          <path d="M0,24 L120,16" stroke="#364a5e" strokeWidth="2.6" fill="none" />
          <path d="M32,0 L50,64" stroke="#2c3e50" strokeWidth="2" fill="none" />
          <path d="M84,0 L72,64" stroke="#263544" strokeWidth="1.5" fill="none" />
          <rect x="14" y="29" width="16" height="11" fill="#212d38" />
          <rect x="58" y="26" width="18" height="12" fill="#212d38" />
        </svg>
      );

    case 'hypsometric':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill={HYPSOMETRIC_SEA_COLOR} />
          <path d="M0,56 Q28,36 62,38 T120,26 L120,64 L0,64 Z" fill="#1f6332" />
          <path d="M6,58 Q36,30 68,32 T120,22 L120,64 L6,64 Z" fill="#7ab849" />
          <path d="M18,60 Q46,24 76,26 T120,24 L120,64 L18,64 Z" fill="#c7df63" />
          <path d="M30,62 Q54,20 82,22 T116,32 L116,64 L30,64 Z" fill="#f2dd4b" />
          <path d="M44,64 Q64,18 86,20 T108,38 L108,64 L44,64 Z" fill="#cc8f2e" />
          <path d="M56,64 Q70,22 86,24 T98,46 L98,64 L56,64 Z" fill="#8a4f28" />
          <path d="M66,46 Q74,26 84,30 T90,48 Z" fill="#8c949c" />
          <path d="M72,36 Q76,28 81,32 L78,39 Z" fill="#ffffff" />
        </svg>
      );

    case 'hillshade':
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <defs>
            <linearGradient id="hillshade-ridge" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="45%" stopColor="#cbd5e1" />
              <stop offset="52%" stopColor="#64748b" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <rect width="120" height="64" fill="#d6dee6" />
          <path d="M0,56 L36,22 L66,42 L94,14 L120,38 L120,64 L0,64 Z" fill="url(#hillshade-ridge)" />
          <path d="M36,22 L52,64 L12,64 Z" fill="#ffffff" fillOpacity="0.45" />
          <path d="M36,22 L66,42 L52,64 Z" fill="#334155" fillOpacity="0.4" />
          <path d="M94,14 L106,64 L66,42 Z" fill="#ffffff" fillOpacity="0.5" />
          <path d="M94,14 L120,38 L106,64 Z" fill="#1e293b" fillOpacity="0.45" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 120 64" className="h-full w-full block" aria-hidden="true">
          <rect width="120" height="64" fill="#edf1f4" />
          <path
            d="M26,20 L58,14 L88,24 L96,42 L68,52 L34,46 Z"
            fill="#0e4d64"
            fillOpacity="0.16"
            stroke="#0e4d64"
            strokeWidth="1.5"
          />
          <path d="M58,14 L62,36 L68,52" stroke="#0e4d64" strokeWidth="1" strokeDasharray="3 2" />
        </svg>
      );
  }
}

export function BasemapSelectorCards({
  basemapId,
  onSelectBasemap,
  basemapOpacity,
  onChangeBasemapOpacity,
  hypsometricHillshadeEnabled,
  onToggleHypsometricHillshade,
  hillshadeConfig,
  onUpdateHillshadeConfig,
  onResetHillshadeConfig,
  compact = false,
}: BasemapSelectorCardsProps) {
  const activeOption =
    BASEMAP_OPTIONS.find((item) => item.id === basemapId) ?? BASEMAP_OPTIONS[0];

  const showTerrainShadingControls =
    activeOption.kind === 'terrain-hillshade' ||
    (activeOption.kind === 'terrain-hypsometric' && hypsometricHillshadeEnabled);

  const isDefaultHillshade =
    hillshadeConfig.azimuthDeg === DEFAULT_HILLSHADE_CONFIG.azimuthDeg &&
    hillshadeConfig.altitudeDeg === DEFAULT_HILLSHADE_CONFIG.altitudeDeg &&
    hillshadeConfig.verticalExaggeration === DEFAULT_HILLSHADE_CONFIG.verticalExaggeration &&
    hillshadeConfig.contrast === DEFAULT_HILLSHADE_CONFIG.contrast &&
    hillshadeConfig.multidirectional === DEFAULT_HILLSHADE_CONFIG.multidirectional &&
    basemapOpacity === 1;

  const idSuffix = compact ? 'side' : 'map';

  return (
    <div className="space-y-3">
      {/* 2-Column Visual Thumbnail Cards */}
      <div
        role="radiogroup"
        aria-label="Selector de mapas base sin API Key"
        className="grid grid-cols-2 gap-2"
      >
        {BASEMAP_OPTIONS.map((option) => {
          const active = option.id === basemapId;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectBasemap(option.id)}
              title={`${option.label} — ${option.description}`}
              className={`group flex flex-col overflow-hidden rounded-md border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-petrol-800 bg-petrol-50/70 ring-1 ring-petrol-800'
                  : 'border-slate-200 bg-white hover:border-petrol-800/50 hover:bg-slate-50/60'
              }`}
            >
              <div
                className={`w-full overflow-hidden border-b border-slate-200/80 bg-slate-100 ${
                  compact ? 'h-12' : 'h-14'
                }`}
              >
                <BasemapThumbnail option={option} />
              </div>
              <div className="px-2 py-1.5 min-w-0">
                <div
                  className={`truncate text-[11px] font-semibold leading-tight ${
                    active ? 'text-petrol-950' : 'text-slate-800'
                  }`}
                >
                  {option.label}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-500">
                  {option.techLabel}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Contextual Controls for Active Basemap (Opacity, Hypsometric Hillshade Toggle & Shading Parameters) */}
      {(activeOption.supportsOpacity || activeOption.supportsHillshadeToggle) && (
        <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
          {activeOption.supportsOpacity && (
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor={`basemap-opacity-${idSuffix}`} className="font-medium text-slate-700">
                  Opacidad del mapa base
                </label>
                <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                  {Math.round(basemapOpacity * 100)}%
                </span>
              </div>
              <input
                id={`basemap-opacity-${idSuffix}`}
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(basemapOpacity * 100)}
                onChange={(e) => onChangeBasemapOpacity(Number(e.target.value) / 100)}
                className="mt-1 w-full accent-petrol-800 cursor-pointer"
              />
            </div>
          )}

          {activeOption.supportsHillshadeToggle && (
            <label className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px] text-slate-800 cursor-pointer">
              <span className="font-medium">Sombreado del relieve (hillshade)</span>
              <input
                type="checkbox"
                checked={hypsometricHillshadeEnabled}
                onChange={(e) => onToggleHypsometricHillshade(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-petrol-800 cursor-pointer"
              />
            </label>
          )}

          {showTerrainShadingControls && (
            <div className="border-t border-slate-200/80 pt-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-petrol-950">
                  Iluminación del relieve (MDT)
                </span>
                <button
                  type="button"
                  onClick={onResetHillshadeConfig}
                  disabled={isDefaultHillshade}
                  title="Restablecer parámetros predeterminados (315° NO · 45° · 1.0× · 100%)"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 disabled:cursor-default whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>Restablecer</span>
                </button>
              </div>

              {/* Azimut de iluminación: 0° a 360° */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`hs-azimuth-${idSuffix}`} className="text-slate-700">
                    Azimut solar
                  </label>
                  <span className="font-mono text-[10px] text-slate-700 tabular-nums">
                    {Math.round(hillshadeConfig.azimuthDeg)}°{' '}
                    {formatCompassDirectionEs(hillshadeConfig.azimuthDeg)}
                  </span>
                </div>
                <input
                  id={`hs-azimuth-${idSuffix}`}
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={Math.round(hillshadeConfig.azimuthDeg)}
                  onChange={(e) =>
                    onUpdateHillshadeConfig({ azimuthDeg: Number(e.target.value) })
                  }
                  className="mt-1 w-full accent-petrol-800 cursor-pointer"
                />
              </div>

              {/* Altitud solar: 10° a 90° */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`hs-altitude-${idSuffix}`} className="text-slate-700">
                    Altitud solar
                  </label>
                  <span className="font-mono text-[10px] text-slate-700 tabular-nums">
                    {Math.round(hillshadeConfig.altitudeDeg)}°
                  </span>
                </div>
                <input
                  id={`hs-altitude-${idSuffix}`}
                  type="range"
                  min={10}
                  max={90}
                  step={1}
                  value={Math.round(hillshadeConfig.altitudeDeg)}
                  onChange={(e) =>
                    onUpdateHillshadeConfig({ altitudeDeg: Number(e.target.value) })
                  }
                  className="mt-1 w-full accent-petrol-800 cursor-pointer"
                />
              </div>

              {/* Exageración vertical */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`hs-zfactor-${idSuffix}`} className="text-slate-700">
                    Exageración vertical
                  </label>
                  <span className="font-mono text-[10px] text-slate-700 tabular-nums">
                    {hillshadeConfig.verticalExaggeration.toFixed(1)}×
                  </span>
                </div>
                <input
                  id={`hs-zfactor-${idSuffix}`}
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.1}
                  value={hillshadeConfig.verticalExaggeration}
                  onChange={(e) =>
                    onUpdateHillshadeConfig({
                      verticalExaggeration: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full accent-petrol-800 cursor-pointer"
                />
              </div>

              {/* Contraste */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`hs-contrast-${idSuffix}`} className="text-slate-700">
                    Contraste
                  </label>
                  <span className="font-mono text-[10px] text-slate-700 tabular-nums">
                    {Math.round(hillshadeConfig.contrast * 100)}%
                  </span>
                </div>
                <input
                  id={`hs-contrast-${idSuffix}`}
                  type="range"
                  min={50}
                  max={200}
                  step={5}
                  value={Math.round(hillshadeConfig.contrast * 100)}
                  onChange={(e) =>
                    onUpdateHillshadeConfig({ contrast: Number(e.target.value) / 100 })
                  }
                  className="mt-1 w-full accent-petrol-800 cursor-pointer"
                />
              </div>

              {/* Sombreado multidireccional */}
              <label className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-800 cursor-pointer">
                <span className="font-medium">Sombreado multidireccional</span>
                <input
                  type="checkbox"
                  checked={hillshadeConfig.multidirectional}
                  onChange={(e) =>
                    onUpdateHillshadeConfig({ multidirectional: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-petrol-800 cursor-pointer"
                />
              </label>

              <p className="text-[10px] leading-snug text-slate-500">
                Predeterminado: azimut 315° (NO), altitud 45°, exageración 1.0× · Terrarium AWS sin API Key.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Compact Hypsometric Elevation Legend when Hypsometric is selected */}
      {activeOption.kind === 'terrain-hypsometric' && (
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <div className="flex items-baseline justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-900">Escala altitudinal</span>
            <span className="font-mono text-[10px] text-slate-500">m s.n.m.</span>
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-700">
            {HYPSOMETRIC_ELEVATION_BANDS.map((band) => (
              <li key={band.id} className="flex items-center gap-1.5 min-w-0">
                <span
                  className="h-2.5 w-3.5 shrink-0 rounded-[2px] border border-slate-900/20"
                  style={{ backgroundColor: band.color }}
                  aria-hidden="true"
                />
                <span className="truncate font-mono tabular-nums">{band.label}</span>
              </li>
            ))}
          </ul>
          <div className="mt-1.5 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500">
            MDT real (SRTM/GMTED/ETOPO1). Sin datos inventados.
          </div>
        </div>
      )}
    </div>
  );
}
