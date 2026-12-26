import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  Crosshair,
  ExternalLink,
  GraduationCap,
  Hospital,
  MapPin,
  Ruler,
  Scale,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  INFRA_BUFFER_RADIUS_OPTIONS_KM,
  INFRA_CATEGORIES,
  INFRA_CATEGORY_BY_ID,
  INFRA_STRAIGHT_LINE_DISCLAIMER,
} from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';

interface InfraestructuraAnalyticsChartsProps {
  state: GeoSocialState;
}

function fmtInt(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return Math.round(v).toLocaleString('es-MX');
}

function fmtDec(v: number | null | undefined, digits = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return v.toLocaleString('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return `${fmtDec(v, digits)}%`;
}

function fmtKm(v: number | null | undefined, digits = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'N/D';
  return `${fmtDec(v, digits)} km`;
}

export function InfraestructuraAnalyticsCharts({ state }: InfraestructuraAnalyticsChartsProps) {
  const {
    activeInfraUnit,
    infraManifest,
    infraNacEnt,
    activeIndicator,
    setIndicatorCode,
    infraCategoriesEnabled,
    toggleInfraCategory,
    setAllInfraCategories,
    infraShowPointsOnMap,
    setInfraShowPointsOnMap,
    infraMeasureMode,
    setInfraMeasureMode,
    infraProbePoint,
    setInfraProbePoint,
    infraBufferRadiusKm,
    setInfraBufferRadiusKm,
    evaluateInfraProbePoint,
    infraProbeNearest,
    infraProbeBuffer,
    setActiveModal,
  } = state;

  const u = activeInfraUnit ?? infraNacEnt?.units['00'] ?? null;
  const nac = infraNacEnt?.units['00'] ?? null;

  if (!u) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-600">
        Cargando bases oficiales de Infraestructura, servicios y actividad económica (CLUES, SEP,
        DENUE y Censos Económicos 2024)...
      </div>
    );
  }

  const isNational = u.cvegeo === '00';
  const unitHeading = isNational
    ? 'Estados Unidos Mexicanos'
    : u.cvegeo.length === 5
      ? `${u.name}, ${u.entityName}`
      : u.name;

  // Coverage curve data for Salud, Hospitales and Escuelas (preserve null without coercing to 0)
  const hasBasePopulation = typeof u.pob === 'number' && Number.isFinite(u.pob) && u.pob > 0;
  const covSaludData = [1, 3, 5, 10, 15].map((km, idx) => ({
    radio: `${km} km`,
    pct: u.covSalud?.[idx] ?? null,
    nacPct: nac?.covSalud?.[idx] ?? null,
  }));

  const covHospData = [5, 10, 15, 25, 50].map((km, idx) => ({
    radio: `${km} km`,
    pct: u.covHosp?.[idx] ?? null,
    nacPct: nac?.covHosp?.[idx] ?? null,
  }));

  const covEscData = [1, 3, 5, 10].map((km, idx) => ({
    radio: `${km} km`,
    pct: u.covEsc?.[idx] ?? null,
    nacPct: nac?.covEsc?.[idx] ?? null,
  }));

  const sectorData = [
    { name: 'Comercio', denue: u.denCom, ce: u.ceUeCom, color: '#b45309' },
    { name: 'Servicios', denue: u.denServ, ce: u.ceUeServ, color: '#0369a1' },
    { name: 'Industria', denue: u.denInd, ce: u.ceUeInd, color: '#6d28d9' },
  ];

  const isCeConf = u.ceStatus === 'confidential';
  const fmtCeInt = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? fmtInt(v) : isCeConf ? 'Confidencial (*)' : 'N/D';
  const fmtCeDec = (v: number | null | undefined, digits = 1) =>
    typeof v === 'number' && Number.isFinite(v)
      ? `${fmtDec(v, digits)} MDP`
      : isCeConf
        ? 'Confidencial (*)'
        : 'N/D';

  const instData = [
    { name: 'SSA / IMSS-B', value: u.saludInst.ssaImssb, color: '#0f766e' },
    { name: 'Privado', value: u.saludInst.priv, color: '#b91c1c' },
    { name: 'IMSS', value: u.saludInst.imss, color: '#15803d' },
    { name: 'ISSSTE', value: u.saludInst.issste, color: '#1d4ed8' },
    { name: 'Otras', value: u.saludInst.otras, color: '#64748b' },
  ].filter((d) => d.value > 0);

  const eduNivelData = [
    { name: 'Básica', value: u.escBasica, color: '#1d4ed8' },
    { name: 'Media Sup.', value: u.escMediaSup, color: '#0e7490' },
    { name: 'Superior', value: u.escSuperior, color: '#6d28d9' },
  ];

  const kpiCards = [
    {
      code: 'INF_SALUD_X10K',
      label: 'Salud / 10,000 hab.',
      value: fmtDec(u.saludX10k, 2),
      sub: `${fmtInt(u.saludTot)} unid. (${fmtInt(u.hosp)} hosp.)`,
      accent: 'text-teal-800',
    },
    {
      code: 'INF_ESC_X1K',
      label: 'Escuelas / 1,000 hab.',
      value: fmtDec(u.escX1k, 2),
      sub: `${fmtInt(u.escTot)} CCT (${fmtInt(u.escInmuebles)} plant.)`,
      accent: 'text-blue-800',
    },
    {
      code: 'INF_CE_UE',
      label: 'Unidades econ. (CE 2024)',
      value: fmtCeInt(u.ceUe),
      sub:
        typeof u.ueX1k === 'number' && Number.isFinite(u.ueX1k)
          ? `${fmtDec(u.ueX1k, 1)} UE / 1,000 hab.`
          : 'Tasa por hab.: N/D',
      accent: 'text-amber-800',
    },
    {
      code: 'INF_CE_PO',
      label: 'Personal ocupado (CE 2024)',
      value: fmtCeInt(u.cePo),
      sub: `VACB: ${fmtCeDec(u.ceVacb, 1)}`,
      accent: 'text-slate-900',
    },
    {
      code: 'INF_DIST_HOSP_KM',
      label: 'Dist. hospital (línea recta)',
      value: fmtKm(u.distHospKm, 1),
      sub: `Salud: ${fmtKm(u.distSaludKm, 1)} · Esc.: ${fmtKm(u.distEscKm, 1)}`,
      accent: 'text-rose-800',
    },
    {
      code: 'INF_COB_SALUD_5KM',
      label: 'Cobertura salud ≤ 5 km',
      value: fmtPct(u.covSalud?.[2], 1),
      sub: `Hosp ≤15 km: ${fmtPct(u.covHosp?.[2], 1)} · Esc ≤3 km: ${fmtPct(u.covEsc?.[1], 1)}`,
      accent: 'text-petrol-900',
    },
  ];

  return (
    <div className="space-y-3">
      {/* Territorial profile header */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-petrol-800">
              {u.cvegeo} · Infraestructura, servicios y economía
            </div>
            <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900">
              {unitHeading}
            </h3>
            <div className="mt-0.5 font-mono text-[10.5px] text-slate-600 tabular-nums">
              Población base (ITER 2020): {fmtInt(u.pob)} hab.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('comparador-infraestructura')}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-petrol-800 bg-petrol-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-petrol-900 cursor-pointer"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Comparar</span>
          </button>
        </div>

        {/* Straight-line methodological guardrail */}
        <div className="mt-2.5 flex items-start gap-2 rounded border border-amber-200 bg-amber-50/90 px-2.5 py-2 text-[10.5px] leading-snug text-amber-950">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{INFRA_STRAIGHT_LINE_DISCLAIMER}</span>
        </div>
      </div>

      {/* Interactive Straight-Line Distance & Catchment Buffer Tool */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Ruler className="h-3.5 w-3.5 text-petrol-800" />
            <span>Distancia en línea recta y área de influencia</span>
          </div>
          <button
            type="button"
            onClick={() => setInfraMeasureMode(!infraMeasureMode)}
            className={`rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
              infraMeasureMode
                ? 'border-amber-700 bg-amber-700 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {infraMeasureMode ? 'Modo clic activo' : 'Seleccionar punto en mapa'}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-[10.5px] font-medium text-slate-600 mr-1">Radio buffer:</span>
          {INFRA_BUFFER_RADIUS_OPTIONS_KM.map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => {
                setInfraBufferRadiusKm(km);
                if (infraProbePoint) {
                  void evaluateInfraProbePoint(infraProbePoint.lat, infraProbePoint.lng, km);
                }
              }}
              className={`rounded border px-2 py-0.5 font-mono text-[10.5px] tabular-nums cursor-pointer ${
                infraBufferRadiusKm === km
                  ? 'border-petrol-800 bg-petrol-800 text-white font-semibold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {km} km
            </button>
          ))}
          {infraProbePoint && (
            <button
              type="button"
              onClick={() => setInfraProbePoint(null)}
              className="ml-auto inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <X className="h-3 w-3" />
              Limpiar
            </button>
          )}
        </div>

        {infraProbePoint ? (
          <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Crosshair className="h-3 w-3 text-amber-700" />
                Punto evaluado (WGS84)
              </span>
              <span className="font-mono text-slate-600 tabular-nums">
                {infraProbePoint.lat.toFixed(4)}° N, {Math.abs(infraProbePoint.lng).toFixed(4)}° O
              </span>
            </div>

            {infraProbeBuffer && (
              <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-2">
                <div>
                  <div className="text-[10px] text-slate-500">
                    Población aprox. en {infraProbeBuffer.radiusKm} km
                  </div>
                  <div className="font-mono text-sm font-bold text-petrol-900 tabular-nums">
                    {fmtInt(infraProbeBuffer.estimatedPopulation)}
                  </div>
                  <div className="text-[9.5px] text-slate-500 tabular-nums">
                    {fmtInt(infraProbeBuffer.localitiesInside)} localidades ITER ≥50 hab.
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">
                    Establecimientos en {infraProbeBuffer.radiusKm} km
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {fmtInt(infraProbeBuffer.totalFacilitiesInside)}
                  </div>
                  <div className="text-[9.5px] text-slate-500 tabular-nums">
                    {infraProbeBuffer.countsByCategory.hospitales} hosp. ·{' '}
                    {infraProbeBuffer.countsByCategory.clinicas} clín. ·{' '}
                    {infraProbeBuffer.countsByCategory.escuelas} esc.
                  </div>
                </div>
                <div className="col-span-2 border-t border-slate-200/80 pt-1.5 text-[9.5px] leading-snug text-slate-500">
                  Aproximación en línea recta sobre centroides de 69,137 localidades ITER 2020 ≥50 hab.
                  (99.05% de la población nacional; excluye localidades &lt;50 hab., orografía y red vial).
                  Establecimientos económicos reflejan la muestra estratificada visible en teselas.
                </div>
              </div>
            )}

            {infraProbeNearest.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[9.5px] uppercase text-slate-500">
                      <th className="py-1 pr-2 font-semibold">Categoría</th>
                      <th className="py-1 pr-2 font-semibold">Más cercano</th>
                      <th className="py-1 text-right font-semibold">Línea recta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {infraProbeNearest.map((n) => {
                      const meta = INFRA_CATEGORY_BY_ID[n.category];
                      return (
                        <tr key={n.category}>
                          <td className="py-1 pr-2 font-medium text-slate-800 whitespace-nowrap">
                            <span
                              className="mr-1.5 inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.color }}
                              aria-hidden="true"
                            />
                            {meta.shortLabel}
                          </td>
                          <td className="py-1 pr-2 text-slate-600 truncate max-w-[140px]" title={n.point.name}>
                            {n.point.name || n.point.id}
                          </td>
                          <td className="py-1 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {n.distanceKm.toFixed(2)} km
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-2 text-[10.5px] text-slate-600 leading-relaxed">
            Activa <strong>Seleccionar punto en mapa</strong> y haz clic en cualquier ubicación del
            territorio para trazar líneas geodésicas a las unidades más cercanas y estimar la
            población cubierta dentro del radio seleccionado.
          </p>
        )}
      </div>

      {/* Category Filter Controls for Map Point Layers */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <MapPin className="h-3.5 w-3.5 text-petrol-800" />
            <span>Capas puntuales en mapa (6 categorías)</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setInfraShowPointsOnMap(!infraShowPointsOnMap)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {infraShowPointsOnMap ? 'Ocultar' : 'Mostrar'}
            </button>
            <button
              type="button"
              onClick={() => setAllInfraCategories(true)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Todas
            </button>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {INFRA_CATEGORIES.map((cat) => {
            const on = infraCategoriesEnabled[cat.id];
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => toggleInfraCategory(cat.id)}
                className={`flex items-center justify-between gap-1.5 rounded border px-2 py-1.5 text-left text-[10.5px] cursor-pointer transition ${
                  on
                    ? 'border-slate-300 bg-slate-50 text-slate-900 font-medium'
                    : 'border-slate-200 bg-white text-slate-400'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: on ? cat.color : '#cbd5e1' }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{cat.shortLabel}</span>
                </span>
                <span className="font-mono text-[9.5px] text-slate-500 shrink-0">
                  {cat.sourceLabel.split(' ')[1] ?? cat.sourceLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6-KPI Clickable Grid */}
      <div className="grid grid-cols-2 gap-2">
        {kpiCards.map((card) => {
          const isSelected = activeIndicator.code === card.code;
          return (
            <button
              key={card.code}
              type="button"
              onClick={() => setIndicatorCode(card.code)}
              className={`rounded border p-2.5 text-left transition cursor-pointer ${
                isSelected
                  ? 'border-petrol-800 bg-petrol-50/50 ring-1 ring-petrol-800/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-[10px] font-medium text-slate-600 leading-tight">
                {card.label}
              </div>
              <div className={`mt-1 font-mono text-base font-bold tabular-nums ${card.accent}`}>
                {card.value}
              </div>
              <div className="mt-0.5 truncate text-[9.5px] text-slate-500 tabular-nums">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Catchment Buffer Coverage Curves (Salud, Hospitales, Escuelas) */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <h4 className="text-xs font-semibold text-slate-900">
          Cobertura poblacional aproximada por área de influencia (%)
        </h4>
        <p className="mt-0.5 text-[10px] text-slate-500">
          % de población ITER 2020 dentro de cada radio en línea recta (vs. referencia nacional)
        </p>

        <div className="mt-2.5 space-y-3">
          {!hasBasePopulation && (
            <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] leading-snug text-slate-600">
              Municipio creado después del Censo 2020 (sin población base ITER 2020): las tasas
              poblacionales y coberturas por área de influencia se conservan como <strong>N/D</strong>{' '}
              sin imputación artificial.
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-700">
              <span>Unidades de salud CLUES (1–15 km)</span>
              <span className="font-mono text-teal-800 tabular-nums">
                Dist. media: {fmtKm(u.distSaludKm, 2)}
              </span>
            </div>
            <div className="h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={covSaludData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="radio" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) =>
                      typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(1)}%` : 'N/D'
                    }
                    contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
                  />
                  <Bar dataKey="pct" name={u.name} fill="#0f766e" radius={[2, 2, 0, 0]} />
                  {!isNational && (
                    <Bar dataKey="nacPct" name="Nacional" fill="#cbd5e1" radius={[2, 2, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2.5">
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-700">
              <span>Hospitales CLUES (5–50 km)</span>
              <span className="font-mono text-rose-800 tabular-nums">
                Dist. media: {fmtKm(u.distHospKm, 2)}
              </span>
            </div>
            <div className="h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={covHospData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="radio" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) =>
                      typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(1)}%` : 'N/D'
                    }
                    contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
                  />
                  <Bar dataKey="pct" name={u.name} fill="#b91c1c" radius={[2, 2, 0, 0]} />
                  {!isNational && (
                    <Bar dataKey="nacPct" name="Nacional" fill="#cbd5e1" radius={[2, 2, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2.5">
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-700">
              <span>Escuelas SEP (1–10 km)</span>
              <span className="font-mono text-blue-800 tabular-nums">
                Dist. media: {fmtKm(u.distEscKm, 2)}
              </span>
            </div>
            <div className="h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={covEscData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="radio" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) =>
                      typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(1)}%` : 'N/D'
                    }
                    contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
                  />
                  <Bar dataKey="pct" name={u.name} fill="#1d4ed8" radius={[2, 2, 0, 0]} />
                  {!isNational && (
                    <Bar dataKey="nacPct" name="Nacional" fill="#cbd5e1" radius={[2, 2, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Economic Structure: DENUE vs Censos Económicos 2024 */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Building2 className="h-3.5 w-3.5 text-amber-700" />
          <span>Estructura económica (DENUE y Censos Económicos 2024)</span>
        </div>
        <div className="mt-2 h-36 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sectorData} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: '#334155' }} />
              <YAxis
                tick={{ fontSize: 9.5, fill: '#475569' }}
                tickFormatter={(v: number) =>
                  v >= 1_000_000
                    ? `${(v / 1_000_000).toFixed(1)}M`
                    : v >= 1000
                      ? `${Math.round(v / 1000)}k`
                      : String(v)
                }
              />
              <Tooltip
                formatter={(val) =>
                  typeof val === 'number' && Number.isFinite(val)
                    ? Math.round(val).toLocaleString('es-MX')
                    : isCeConf
                      ? 'Confidencial (*)'
                      : 'N/D'
                }
                contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
              />
              <Bar dataKey="denue" name="DENUE (universo)" fill="#0e4d64" radius={[2, 2, 0, 0]} />
              <Bar dataKey="ce" name="CE 2024 (UE)" fill="#d97706" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[10.5px]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">Producción bruta (CE 2024):</span>
            <strong className="font-mono text-slate-900 tabular-nums">{fmtCeDec(u.cePbt, 1)}</strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">Valor agregado (VACB):</span>
            <strong className="font-mono text-slate-900 tabular-nums">{fmtCeDec(u.ceVacb, 1)}</strong>
          </div>
        </div>
        {(isCeConf || u.ceStatus === 'unavailable' || (u.ceConfSectors?.length ?? 0) > 0) && (
          <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] leading-snug text-slate-600">
            {isCeConf
              ? 'Confidencialidad estadística (Art. 38 Ley SNIEG): INEGI suprime personal ocupado y variables monetarias del total municipal.'
              : u.ceStatus === 'unavailable'
                ? 'Sin registros publicados para esta unidad territorial en los Censos Económicos 2024 (ref. 2023).'
                : `Confidencialidad sectorial (Art. 38 Ley SNIEG) en sectores SCIAN: ${u.ceConfSectors?.join(', ')}.`}
          </div>
        )}
      </div>

      {/* Health Infrastructure Breakdown (CLUES) */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Hospital className="h-3.5 w-3.5 text-rose-700" />
          <span>Infraestructura de salud por institución y nivel (CLUES)</span>
        </div>
        {instData.length > 0 && (
          <div className="mt-2 h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={instData} layout="vertical" margin={{ top: 2, right: 12, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9.5, fill: '#475569' }} />
                <YAxis type="category" dataKey="name" width={76} tick={{ fontSize: 10, fill: '#334155' }} />
                <Tooltip
                  formatter={(val) => Math.round(Number(val ?? 0)).toLocaleString('es-MX')}
                  contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
                />
                <Bar dataKey="value" name="Unidades CLUES" radius={[0, 2, 2, 0]}>
                  {instData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 text-center">
          {['1.er Nivel', '2.º Nivel', '3.er Nivel'].map((lbl, idx) => (
            <div key={lbl} className="rounded bg-slate-50 px-2 py-1">
              <div className="text-[9.5px] text-slate-500">{lbl}</div>
              <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {fmtInt(u.saludNivel?.[idx] ?? 0)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Education Infrastructure Breakdown (SEP) */}
      <div className="rounded border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <GraduationCap className="h-3.5 w-3.5 text-blue-700" />
            <span>Directorio escolar por nivel y control (SEP CCT)</span>
          </div>
          <span className="font-mono text-[10px] text-slate-600 tabular-nums">
            {u.escTot > 0 ? `${((u.escPub / u.escTot) * 100).toFixed(1)}% públicas` : 'N/D'}
          </span>
        </div>
        <div className="mt-2 h-28 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={eduNivelData} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: '#334155' }} />
              <YAxis tick={{ fontSize: 9.5, fill: '#475569' }} />
              <Tooltip
                formatter={(val) => Math.round(Number(val ?? 0)).toLocaleString('es-MX')}
                contentStyle={{ fontSize: '11px', borderRadius: '4px' }}
              />
              <Bar dataKey="value" name="Centros de trabajo" radius={[2, 2, 0, 0]}>
                {eduNivelData.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10.5px] text-slate-600">
          <span>
            Públicas: <strong className="font-mono text-slate-900 tabular-nums">{fmtInt(u.escPub)}</strong>
          </span>
          <span>
            Privadas: <strong className="font-mono text-slate-900 tabular-nums">{fmtInt(u.escPriv)}</strong>
          </span>
          {(u.escSostNoEsp ?? 0) > 0 && (
            <span>
              No esp.: <strong className="font-mono text-slate-900 tabular-nums">{fmtInt(u.escSostNoEsp)}</strong>
            </span>
          )}
          <span>
            Planteles: <strong className="font-mono text-slate-900 tabular-nums">{fmtInt(u.escInmuebles)}</strong>
          </span>
        </div>
      </div>

      {/* Official Sources & Provenance */}
      {infraManifest && (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-[10.5px] text-slate-600 space-y-1.5">
          <div className="font-semibold text-slate-800">Fuentes oficiales, periodos y alcances</div>
          <div className="text-slate-700">{infraManifest.referencePeriod}</div>
          <ul className="list-disc space-y-1 pl-4 text-[10px] leading-snug text-slate-600">
            <li>
              <strong>SEP CCT (corte abierto 2018-02):</strong> los 274,100 centros activos conservan
              registros sin coordenadas válidas en agregados municipales (175,941 planteles en mapa);
              48 CCT con sostenimiento no especificado se clasifican por separado sin imputación.
            </li>
            <li>
              <strong>DENUE 11/2026:</strong> totales municipales usan el 100% del universo
              (5,621,636 establecimientos; excluye SCIAN 11, 55, 61, 62 y 93); el mapa muestra una
              muestra estratificada de 104,025 unidades en 79 teselas 2° × 2°.
            </li>
            <li>
              <strong>Censos Económicos 2024 (ref. 2023):</strong> valores protegidos por Art. 38
              Ley SNIEG se muestran como <em>Confidencial (*)</em> y los municipios ausentes como{' '}
              <em>N/D</em>, sin convertirlos en cero.
            </li>
          </ul>
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
            <a
              href={infraManifest.officialUrls.denue}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-petrol-800 hover:underline"
            >
              INEGI DENUE <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={infraManifest.officialUrls.clues}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-petrol-800 hover:underline"
            >
              DGIS CLUES <ExternalLink className="h-3 w-3" />
            </a>
            {infraManifest.officialUrls.sep && (
              <a
                href={infraManifest.officialUrls.sep}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-petrol-800 hover:underline"
              >
                SEP CCT <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <a
              href={infraManifest.officialUrls.censosEconomicos}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-petrol-800 hover:underline"
            >
              Censos Económicos 2024 <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
