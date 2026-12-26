import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Info,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CARTOGRAPHIC_LAYER_SPECS,
  CENSUS_DOMAINS,
  GEOMETRIC_LAYER_ORDER,
  OFFICIAL_INEGI_SOURCES,
  OFFICIAL_ITER_2020_SOURCES,
  TERRITORIAL_LEVELS,
  TERRITORIAL_LEVEL_ORDER,
} from '../../config';
import { TEMPORAL_CATEGORY_LABELS } from '../../services/cartography';
import { formatFileSize } from '../../services/data';
import type { GeoSocialState } from '../../state/useGeoSocialState';
import type {
  CensusTerritorialScope,
  ExternalInstitutionalSourceId,
  GeometricLayerId,
  TerritorialLevel,
  TerritorialModificationCategory,
} from '../../types';

interface DataManagerPanelProps {
  state: GeoSocialState;
}

const TABULAR_SCOPES_ORDER: Array<{ id: CensusTerritorialScope; label: string; keySpec: string }> =
  [
    { id: 'nacional', label: 'Nacional (Referencia)', keySpec: 'ENTIDAD=00 · MUN=000 · LOC=0000' },
    { id: 'entidad', label: 'Entidad federativa', keySpec: 'ENTIDAD (2d) · MUN=000 · LOC=0000' },
    { id: 'municipio', label: 'Municipio', keySpec: 'CVEGEO (5d) · LOC=0000' },
    { id: 'localidad', label: 'Localidad', keySpec: 'CVEGEO (9d) · excluye 9998/9999' },
  ];

export function DataManagerPanel({ state }: DataManagerPanelProps) {
  const {
    filter,
    activeSourceId,
    setActiveSourceId,
    activeDataSource,
    dataSourcesCatalog,
    tabularDatasets,
    externalDatasets,
    externalDatasetsByLevel,
    autoLoadState,
    retryHostedAutoLoad,
    geoEditionMeta,
    topologyDiagnostics,
    activeGeoScale,
    cartographyEditionLabel,
    cartographySourceOrigin,
    availableIndicators,
    mapLayers,
    geometryVerification,
    linkageReport,
    temporalDiagnostics,
    cartographicEditionMode,
    setCartographicEditionMode,
    selectTerritoryByCvegeo,
    setActiveModal,
    lastImportFeedback,
    setLastImportFeedback,
    importUnifiedIterFile,
    importTabularFile,
    importExternalSourceFile,
    clearExternalSourceDataset,
    importCartographicLayer,
    clearTabularDataset,
    clearCartographicLayer,
    setSidebarOpen,
  } = state;

  const [targetLevel, setTargetLevel] = useState<TerritorialLevel>(filter.level);
  const [targetGeoLayer, setTargetGeoLayer] = useState<GeometricLayerId>('entidades');
  const [externalTargetLevels, setExternalTargetLevels] = useState<
    Record<ExternalInstitutionalSourceId, TerritorialLevel>
  >({
    inegi_intercensal_2025: 'municipio',
    coneval: 'municipio',
    conapo: 'municipio',
    pobreza_coneval_inegi: 'municipio',
    pnud_idh_2010_2020: 'municipio',
    inegi_historico_1990_2025: 'municipio',
    conapo_proyecciones_1990_2040: 'municipio',
    conapo_migracion_2000_2020: 'municipio',
    inpi_diversidad_2020: 'municipio',
    inegi_vitales_2019_2025: 'municipio',
    infraestructura_servicios_economia: 'municipio',
    distribucion_espacial_poblacion: 'entidad',
  });
  const [busyKind, setBusyKind] = useState<
    'unified' | 'tabular' | 'cartography' | ExternalInstitutionalSourceId | null
  >(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogDomainFilter, setCatalogDomainFilter] = useState<string>('all');
  const [showAdvancedManualImport, setShowAdvancedManualImport] = useState(false);
  const [temporalCategoryFilter, setTemporalCategoryFilter] = useState<
    'all' | TerritorialModificationCategory
  >('all');
  const [temporalSearch, setTemporalSearch] = useState('');
  const [temporalShowNationalCatalog, setTemporalShowNationalCatalog] = useState(true);

  const unifiedIterInputRef = useRef<HTMLInputElement | null>(null);
  const tabularInputRef = useRef<HTMLInputElement | null>(null);
  const geoInputRef = useRef<HTMLInputElement | null>(null);
  const externalInputRefs = useRef<
    Partial<Record<ExternalInstitutionalSourceId, HTMLInputElement | null>>
  >({});

  const handleUnifiedIterChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyKind('unified');
    try {
      await importUnifiedIterFile(file);
    } finally {
      setBusyKind(null);
      event.target.value = '';
    }
  };

  const handleTabularChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyKind('tabular');
    try {
      await importTabularFile(file, targetLevel);
    } finally {
      setBusyKind(null);
      event.target.value = '';
    }
  };

  const handleGeoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyKind('cartography');
    try {
      await importCartographicLayer(file, targetGeoLayer);
    } finally {
      setBusyKind(null);
      event.target.value = '';
    }
  };

  const handleExternalSourceChange = async (
    sourceId: ExternalInstitutionalSourceId,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyKind(sourceId);
    try {
      await importExternalSourceFile(sourceId, file, externalTargetLevels[sourceId]);
    } finally {
      setBusyKind(null);
      event.target.value = '';
    }
  };

  const filteredCatalog = useMemo(() => {
    const query = catalogSearch.trim().toLowerCase();
    return availableIndicators.filter((ind) => {
      if (catalogDomainFilter !== 'all' && ind.domain !== catalogDomainFilter) return false;
      if (!query) return true;
      return (
        ind.code.toLowerCase().includes(query) ||
        ind.label.toLowerCase().includes(query) ||
        ind.description.toLowerCase().includes(query) ||
        ind.referenceUniverse.toLowerCase().includes(query)
      );
    });
  }, [availableIndicators, catalogSearch, catalogDomainFilter]);

  const activeGeoSpec = CARTOGRAPHIC_LAYER_SPECS[targetGeoLayer];
  const domainLabelMap = useMemo(
    () => Object.fromEntries(CENSUS_DOMAINS.map((d) => [d.id, d.label])),
    [],
  );

  return (
    <div className="panel-scroll flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <div className="text-xs text-slate-500">
            Gestión de datos · Fuente activa: {activeDataSource.fullName} ({activeDataSource.referenceYearLabel})
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            Catálogo centralizado de fuentes sociodemográficas, cartografía y variables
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

      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
        {/* Automatic Official Loading & Cartographic Edition Correspondence Banner */}
        <section
          aria-label="Estado de carga automática de cartografía y Censo 2020"
          className={`rounded-lg border p-4 text-xs space-y-3 ${
            autoLoadState.status === 'loaded'
              ? 'border-sci-green-700/30 bg-sci-green-50 text-slate-900'
              : 'border-petrol-800/25 bg-petrol-50/70 text-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {autoLoadState.status === 'loaded' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sci-green-700" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-petrol-800" />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {autoLoadState.status === 'loaded'
                    ? 'Carga automática oficial activa (cartografía + ITER Censo 2020)'
                    : autoLoadState.status === 'checking'
                      ? 'Cargando cartografía oficial y bases ITER 2020...'
                      : 'Modo de respaldo — Importación manual opcional disponible'}
                </div>
                <p className="mt-1 leading-relaxed text-slate-700">{autoLoadState.message}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void retryHostedAutoLoad()}
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${autoLoadState.status === 'checking' ? 'animate-spin' : ''}`}
              />
              Recargar fuentes oficiales
            </button>
          </div>

          <div className="grid gap-3 border-t border-slate-300/60 pt-3 md:grid-cols-2">
            <div className="rounded-md border border-slate-200/90 bg-white/85 p-3">
              <div className="font-semibold text-petrol-900">Edición cartográfica activa</div>
              <div className="mt-1 text-slate-800 font-medium">{cartographyEditionLabel}</div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                Origen:{' '}
                {cartographySourceOrigin === 'hosted'
                  ? 'Archivos oficiales preprocesados en repositorio (con respaldo en vivo WSCATGEO v2)'
                  : cartographySourceOrigin === 'live_inegi'
                    ? 'Servicio oficial en vivo INEGI WSCATGEO v2'
                    : 'Importación manual'}
              </div>
              {geoEditionMeta?.editionNotice && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  {geoEditionMeta.editionNotice}
                </p>
              )}
            </div>

            <div className="rounded-md border border-slate-200/90 bg-white/85 p-3">
              <div className="font-semibold text-petrol-900">
                Correspondencia con claves censales 2020
              </div>
              {geoEditionMeta?.census2020Correspondence ? (
                <div className="mt-1 space-y-1 text-[11px] text-slate-700">
                  <div className="font-mono tabular-nums">
                    Entidades 2020: {geoEditionMeta.census2020Correspondence.statesGeoCount}/
                    {geoEditionMeta.census2020Correspondence.statesCensus2020Count} · Municipios
                    2020:{' '}
                    {geoEditionMeta.census2020Correspondence.municipalitiesMatched.toLocaleString(
                      'es-MX',
                    )}
                    /
                    {geoEditionMeta.census2020Correspondence.municipalitiesCensus2020Count.toLocaleString(
                      'es-MX',
                    )}{' '}
                    (faltantes:{' '}
                    {geoEditionMeta.census2020Correspondence.census2020MunicipalitiesWithoutGeo.length}
                    )
                  </div>
                  {geoEditionMeta.census2020Correspondence.post2020MunicipalitiesWithout2020Census
                    .length > 0 && (
                    <div className="text-slate-600">
                      Municipios posteriores a 2020 presentes en la geometría (
                      {
                        geoEditionMeta.census2020Correspondence
                          .post2020MunicipalitiesWithout2020Census.length
                      }
                      ):{' '}
                      <span className="font-mono text-[10px]">
                        {geoEditionMeta.census2020Correspondence.post2020MunicipalitiesWithout2020Census.join(
                          ', ',
                        )}
                      </span>
                      .
                    </div>
                  )}
                  <div className="text-slate-500">
                    Carga progresiva automática por entidad y municipio · Actualización reproducible
                    vía <span className="font-mono">npm run prepare-data</span>.
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-slate-600">
                  Las entidades, municipios y localidades se enlazan automáticamente mediante claves
                  geoestadísticas oficiales CVEGEO de 2, 5 y 9 caracteres.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Validation Feedback */}
        {lastImportFeedback && (
          <div
            role="status"
            className={`rounded-lg border p-4 text-xs ${
              lastImportFeedback.validation.ok
                ? 'border-sci-green-700/30 bg-sci-green-50 text-slate-900'
                : 'border-red-200 bg-red-50 text-red-950'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5">
                {lastImportFeedback.validation.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sci-green-700" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                )}
                <div>
                  <div className="font-semibold">
                    {lastImportFeedback.validation.ok
                      ? `Archivo procesado correctamente: ${lastImportFeedback.fileName}`
                      : `No se pudo procesar ${lastImportFeedback.fileName}`}
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    {lastImportFeedback.kind === 'tabular'
                      ? `Niveles cargados: ${
                          lastImportFeedback.levelsLoaded?.join(', ') || lastImportFeedback.level
                        }`
                      : `Cartografía: ${
                          lastImportFeedback.layerId
                            ? CARTOGRAPHIC_LAYER_SPECS[lastImportFeedback.layerId].label
                            : lastImportFeedback.level
                        }`}
                  </div>

                  {lastImportFeedback.validation.errors.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-red-800">
                      {lastImportFeedback.validation.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}

                  {lastImportFeedback.validation.warnings.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                      {lastImportFeedback.validation.warnings.map((warn, i) => (
                        <li key={i}>{warn}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setLastImportFeedback(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                Ocultar
              </button>
            </div>
          </div>
        )}

        {/* Official INEGI ITER 2020 & Cartography Sources */}
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-petrol-900">
            Fuentes oficiales documentadas (INEGI — Censo 2020 y Marco Geoestadístico)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            GeoSOCIAL México carga automáticamente la cartografía oficial y los tabulados ITER del
            Censo de Población y Vivienda 2020 sin requerir descargas previas por parte del usuario.
            Enlaces de referencia institucional:
          </p>

          <div className="mt-3.5 grid gap-3 md:grid-cols-3">
            {OFFICIAL_ITER_2020_SOURCES.map((src) => (
              <a
                key={src.id}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 transition-colors hover:border-petrol-800/40 hover:bg-petrol-50/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-petrol-900">{src.label}</span>
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-petrol-800" />
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {src.description}
                  </p>
                </div>
                <span className="font-mono text-[10px] text-sci-green-800 truncate">
                  {src.url}
                </span>
              </a>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-3 border-t border-slate-100 pt-3">
            {OFFICIAL_INEGI_SOURCES.map((src) => (
              <a
                key={src.id}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-petrol-800 underline underline-offset-2 hover:text-petrol-950"
              >
                <span>{src.name}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        </section>

        {/* Catálogo centralizado de fuentes de datos sociodemográficos (estático CSV/JSON · sin API Key) */}
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-petrol-900">
                <Database className="h-4 w-4 shrink-0 text-petrol-800" aria-hidden="true" />
                <span>Catálogo centralizado de fuentes de información sociodemográfica</span>
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Arquitectura modular basada en archivos abiertos estáticos (
                <span className="font-mono text-slate-800">CSV / JSON</span>) compatibles con GitHub
                Pages, sin API Keys ni servicios de pago, con vinculación estricta mediante claves{' '}
                <span className="font-mono text-slate-800">CVEGEO</span> preservando ceros iniciales
                y carga bajo demanda. Las fuentes sin archivo integrado se marcan explícitamente como{' '}
                <strong className="font-semibold text-slate-800">Pendiente de integración</strong>.
              </p>
            </div>
            <div className="text-[11px] font-mono text-slate-600 whitespace-nowrap shrink-0">
              {
                dataSourcesCatalog.filter(
                  (src) =>
                    src.availabilityStatus === 'available' ||
                    Boolean(externalDatasets[src.id as ExternalInstitutionalSourceId]),
                ).length
              }
              /{dataSourcesCatalog.length} fuentes con datos
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {dataSourcesCatalog.map((src) => {
              const isDefaultIter = src.id === 'inegi_iter_2020';
              const isActive = activeSourceId === src.id;
              const externalId = !isDefaultIter
                ? (src.id as ExternalInstitutionalSourceId)
                : null;
              const loadedByLevel = externalId ? (externalDatasetsByLevel[externalId] ?? {}) : {};
              const loadedLevelEntries = Object.entries(loadedByLevel) as Array<
                [TerritorialLevel, NonNullable<(typeof loadedByLevel)[TerritorialLevel]>]
              >;
              const isHostedAvailable = src.availabilityStatus === 'available';
              const hasData = isDefaultIter || isHostedAvailable || loadedLevelEntries.length > 0;
              const isBusy = externalId !== null && busyKind === externalId;

              return (
                <article
                  key={src.id}
                  className={`flex flex-col justify-between rounded-md border p-4 space-y-3 ${
                    isActive
                      ? 'border-petrol-800/50 bg-petrol-50/35 shadow-2xs'
                      : 'border-slate-200 bg-slate-50/45'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-xs font-bold text-slate-900">{src.acronym}</h3>
                          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                            {src.referenceYearLabel}
                          </span>
                          {isDefaultIter ? (
                            <span className="rounded bg-sci-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-sci-green-800">
                              Predeterminada · Disponible
                            </span>
                          ) : hasData ? (
                            <span className="rounded bg-sci-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-sci-green-800">
                              {loadedLevelEntries.length > 0
                                ? `Integrada (${loadedLevelEntries.length} nivel${loadedLevelEntries.length === 1 ? '' : 'es'})`
                                : 'Integrada · Disponible bajo demanda'}
                            </span>
                          ) : (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              Pendiente de integración
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-slate-800 leading-snug">
                          {src.fullName}
                        </div>
                      </div>

                      <a
                        href={src.officialPortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Abrir portal oficial de ${src.institution}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-petrol-800 hover:underline whitespace-nowrap shrink-0"
                      >
                        Portal oficial
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {/* 10 campos obligatorios del catálogo centralizado */}
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-200/80 pt-2.5 text-[10.5px] text-slate-600">
                      <div>
                        <dt className="font-semibold text-slate-800">Institución responsable</dt>
                        <dd>{src.institution}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-800">Cobertura geográfica</dt>
                        <dd>{src.geographicCoverage}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-800">
                          Desagregación territorial
                        </dt>
                        <dd>
                          {src.interactiveTerritorialLevels
                            .map((lvl) => TERRITORIAL_LEVELS[lvl].label)
                            .join(' · ')}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-800">
                          Formatos y actualización
                        </dt>
                        <dd>
                          <span className="font-mono text-sci-green-800">
                            {src.openFormats.join(' / ')}
                          </span>{' '}
                          · {src.updatedAt}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-800">Unidades de medida</dt>
                        <dd>{src.unitsOfMeasure.join('; ')}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-800">
                          Módulos e indicadores ({src.thematicModules.length} módulo
                          {src.thematicModules.length === 1 ? '' : 's'})
                        </dt>
                        <dd className="leading-snug">
                          {isDefaultIter
                            ? '200+ variables censales oficiales ITER 2020 y derivados geodésicos (demografía, densidad, educación, economía, salud, vivienda, hogares, servicios y conectividad).'
                            : src.id === 'inegi_intercensal_2025'
                              ? '341 indicadores oficiales EIC 2025 + densidad MG 2025 en 12 módulos (población/edad, fecundidad, migración, educación, indígena/afromexicana, discapacidad, salud, actividad económica, hogares, vivienda, servicios básicos, bienes y conectividad) con EE, IC 90% y CV.'
                              : src.id === 'conapo'
                                ? 'Índices de Marginación 2010, 2015, 2020 y 2025 (DP2): IM, IMN (0–100), Grado oficial de marginación (5 categorías Dalenius y Hodges sin recálculo), rezago educativo, carencias de servicios, pisos de tierra, hacinamiento (VHAC), distribución poblacional e ingresos.'
                                : src.id === 'coneval'
                                  ? 'Índice de Rezago Social 2000, 2005, 2010, 2015 y 2020 (entidades, municipios y 108,149 localidades 2020): IRS, Grado oficial de rezago social (5 categorías), rezago educativo, carencia de salud, vivienda, servicios básicos y equipamiento.'
                                  : src.id === 'pobreza_coneval_inegi'
                                    ? '16 indicadores oficiales de pobreza multidimensional, moderada, extrema, vulnerabilidad, 6 carencias sociales y líneas de pobreza por ingresos (LPI y LPEI) en personas y porcentaje: CONEVAL 2010, 2015 y 2020 (entidades y municipios) + INEGI 2022 y 2024 (nacional y entidades federativas, ENIGH).'
                                    : src.id === 'pnud_idh_2010_2020'
                                      ? 'Informe de Desarrollo Humano Municipal 2010–2020 (PNUD México): IDH, 4 categorías oficiales PNUD (Bajo, Medio, Alto, Muy alto), subíndices de salud, educación e ingreso (2010, 2015 y 2020), Índice de Desigualdad de Género (IDG 2020), brechas por sexo, escolaridad, ingreso per cápita e ICFM.'
                                      : src.plannedIndicators
                                          .map((ind) => `${ind.code} (${ind.shortLabel})`)
                                          .join(' · ')}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-800">Metodología y enlace CVEGEO</dt>
                        <dd className="leading-relaxed">
                          {src.methodology}{' '}
                          <span className="font-mono text-[10px] text-slate-500">
                            [{src.joinKeyContract}]
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Acciones: activar fuente y cargar archivo CSV / JSON oficial */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSourceId(src.id)}
                        disabled={isActive}
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded px-3 py-1 text-[11px] font-semibold transition-colors ${
                          isActive
                            ? 'bg-petrol-800 text-white cursor-default'
                            : 'border border-petrol-800/35 bg-white text-petrol-900 hover:bg-petrol-50 cursor-pointer'
                        }`}
                      >
                        {isActive ? 'Fuente activa en el visor' : 'Seleccionar como fuente activa'}
                      </button>

                      <span className="font-mono text-[10px] text-slate-500 truncate max-w-52">
                        {src.officialPortalUrl.replace(/^https?:\/\//, '')}
                      </span>
                    </div>

                    {externalId && (
                      <div className="space-y-2 border-t border-slate-200/70 pt-2">
                        {loadedLevelEntries.length > 0 && (
                          <div className="space-y-1">
                            {loadedLevelEntries.map(([lvl, ds]) => (
                              <div
                                key={lvl}
                                className="flex items-center justify-between gap-2 rounded border border-sci-green-700/25 bg-sci-green-50/70 px-2.5 py-1.5 text-[10.5px]"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-sci-green-900">
                                    {TERRITORIAL_LEVELS[lvl].label}
                                  </span>{' '}
                                  · <span className="text-slate-700 truncate">{ds.fileName}</span>{' '}
                                  <span className="font-mono text-slate-500">
                                    ({ds.fileFormat} · {ds.recordCount.toLocaleString('es-MX')}{' '}
                                    reg. · {formatFileSize(ds.fileSizeBytes)})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => clearExternalSourceDataset(externalId, lvl)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Quitar
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Nivel territorial para ${src.acronym}`}
                            value={externalTargetLevels[externalId]}
                            onChange={(e) =>
                              setExternalTargetLevels((prev) => ({
                                ...prev,
                                [externalId]: e.target.value as TerritorialLevel,
                              }))
                            }
                            className="min-h-8 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-petrol-800 focus:outline-none"
                          >
                            {TERRITORIAL_LEVEL_ORDER.filter((lvl) =>
                              src.interactiveTerritorialLevels.includes(lvl),
                            ).map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {TERRITORIAL_LEVELS[lvl].label}
                              </option>
                            ))}
                          </select>
                          <input
                            ref={(el) => {
                              externalInputRefs.current[externalId] = el;
                            }}
                            type="file"
                            accept=".csv,.json,text/csv,application/json"
                            onChange={(e) => void handleExternalSourceChange(externalId, e)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => externalInputRefs.current[externalId]?.click()}
                            className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded border border-petrol-800/30 bg-white px-2.5 py-1 text-[11px] font-medium text-petrol-900 hover:bg-petrol-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                          >
                            <Upload className="h-3 w-3 shrink-0" />
                            {isBusy ? 'Validando CVEGEO...' : 'Cargar CSV / JSON oficial'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Optional Advanced Tool: Manual CSV & GeoJSON Import (collapsed by default) */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowAdvancedManualImport((prev) => !prev)}
            aria-expanded={showAdvancedManualImport}
            className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">
                Importación manual de archivos (herramienta avanzada opcional)
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                No es necesaria para usar la aplicación. Ábrala únicamente si desea sustituir o
                cargar archivos CSV ITER 2020 o GeoJSON oficiales locales personalizados.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 shrink-0">
              {showAdvancedManualImport ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Ocultar
                </>
              ) : (
                <>
                  <ChevronRight className="h-3.5 w-3.5" />
                  Abrir opciones
                </>
              )}
            </span>
          </button>

          {showAdvancedManualImport && (
            <div className="grid gap-6 border-t border-slate-200 p-5 lg:grid-cols-2">
          {/* ITER 2020 Unified & Single-Level CSV Importer */}
          <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5">
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-sci-green-700" aria-hidden="true" />
                  Importador oficial ITER 2020 (CSV / JSON)
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Separa automáticamente en una sola lectura los registros{' '}
                  <strong className="font-semibold text-slate-800">
                    nacionales, estatales, municipales y de localidades
                  </strong>{' '}
                  sin duplicarlos, excluyendo filas agregadas especiales (LOC 9998/9999) y
                  diferenciando <span className="font-mono">0</span>,{' '}
                  <span className="font-mono">*</span> (confidencial) y{' '}
                  <span className="font-mono">N/D</span>.
                </p>
              </div>

              <div className="rounded-md border border-sci-green-700/25 bg-sci-green-50/60 p-4">
                <div className="text-xs font-semibold text-sci-green-800">
                  Importación unificada recomendada (ITER completo)
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  Compatible con <span className="font-mono">conjunto_de_datos_iter_00CSV20.csv</span>{' '}
                  o cualquier ITER estatal oficial. Conserva el 100% de las columnas censales.
                </p>
                <div className="mt-3">
                  <input
                    ref={unifiedIterInputRef}
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={handleUnifiedIterChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busyKind === 'unified'}
                    onClick={() => unifiedIterInputRef.current?.click()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-md bg-sci-green-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sci-green-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {busyKind === 'unified'
                      ? 'Procesando ITER 2020...'
                      : 'Importar archivo ITER 2020 oficial (CSV)'}
                  </button>
                </div>
              </div>

              {/* Optional single-level import */}
              <div className="border-t border-slate-200 pt-3.5">
                <div className="text-xs font-medium text-slate-700">
                  O importar archivo previamente filtrado a un solo nivel:
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Nivel territorial para importación individual"
                    value={targetLevel}
                    onChange={(e) => setTargetLevel(e.target.value as TerritorialLevel)}
                    className="min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                  >
                    {TERRITORIAL_LEVEL_ORDER.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {TERRITORIAL_LEVELS[lvl].label}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={tabularInputRef}
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={handleTabularChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busyKind === 'tabular'}
                    onClick={() => tabularInputRef.current?.click()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {busyKind === 'tabular' ? 'Procesando...' : 'Cargar nivel único'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Official Cartography Upload (Marco Geoestadístico / AGEEML) */}
          <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileJson className="h-4 w-4 text-petrol-800" aria-hidden="true" />
                Cartografía oficial (Marco Geoestadístico / AGEEML)
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Cargue geometrías oficiales en GeoJSON (WGS84). Para localidades rurales sin
                polígono oficial también se aceptan archivos CSV AGEEML con{' '}
                <span className="font-mono text-slate-800">LAT_DEC / LON_DEC</span>.
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {OFFICIAL_INEGI_SOURCES.map((src) => (
                  <a
                    key={src.id}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-petrol-800 underline underline-offset-2 hover:text-petrol-950"
                  >
                    <span>{src.name}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>

              <div className="mt-4">
                <label
                  htmlFor="select-geo-layer-target"
                  className="block text-xs font-medium text-slate-700"
                >
                  Capa cartográfica destino
                </label>
                <select
                  id="select-geo-layer-target"
                  value={targetGeoLayer}
                  onChange={(e) => setTargetGeoLayer(e.target.value as GeometricLayerId)}
                  className="mt-1.5 w-full min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                >
                  {GEOMETRIC_LAYER_ORDER.map((layerId) => (
                    <option key={layerId} value={layerId}>
                      {CARTOGRAPHIC_LAYER_SPECS[layerId].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
                <div>
                  <span className="font-semibold text-slate-800">Geometría:</span>{' '}
                  {activeGeoSpec.geometryRule}
                </div>
                <div>
                  <span className="font-semibold text-slate-800">Llave:</span>{' '}
                  <span className="font-mono text-petrol-900">{activeGeoSpec.keyFormat}</span>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <input
                ref={geoInputRef}
                type="file"
                accept={
                  targetGeoLayer === 'localidades_rurales'
                    ? '.geojson,.topojson,.json,.csv,application/geo+json,application/json,text/csv'
                    : '.geojson,.topojson,.json,application/geo+json,application/json'
                }
                onChange={handleGeoChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={busyKind === 'cartography'}
                onClick={() => geoInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 rounded-md bg-petrol-800 px-4 py-2 text-xs font-semibold text-white hover:bg-petrol-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                {busyKind === 'cartography'
                  ? 'Indexando geometrías...'
                  : `Cargar ${activeGeoSpec.shortLabel}`}
              </button>
            </div>
          </section>
            </div>
          )}
        </section>

        {/* Tabular ITER Datasets Inventory (4 deduplicated levels + cell state breakdown) */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Inventario de registros ITER 2020 cargados (sin duplicación)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Conteo transparente de valores cero reales (0), datos reservados por confidencialidad
              (*) y datos no disponibles (N/D).
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Nivel territorial</th>
                  <th className="px-4 py-2.5 font-semibold">Archivo y origen</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Registros</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Variables</th>
                  <th className="px-4 py-2.5 font-semibold">Calidad de celdas (0 / * / N/D)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {TABULAR_SCOPES_ORDER.map((scope) => {
                  const ds = tabularDatasets[scope.id];
                  return (
                    <tr key={scope.id}>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">{scope.label}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {scope.keySpec}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {ds ? (
                          <div>
                            <div className="font-medium text-slate-900">{ds.fileName}</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {ds.sourceOrigin === 'hosted'
                                ? 'Carga automática local'
                                : 'Importación manual'}{' '}
                              · {formatFileSize(ds.fileSizeBytes)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Sin archivo cargado</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top font-mono tabular-nums text-slate-900">
                        {ds ? ds.recordCount.toLocaleString('es-MX') : '—'}
                      </td>
                      <td className="px-4 py-3 text-right align-top font-mono tabular-nums text-slate-700">
                        {ds ? ds.detectedIndicatorCodes.length.toLocaleString('es-MX') : '—'}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-[11px] tabular-nums">
                        {ds ? (
                          <div className="space-y-0.5 text-slate-600">
                            <div>
                              0: {ds.zeroCellCount.toLocaleString('es-MX')} · *:{' '}
                              {ds.confidentialCellCount.toLocaleString('es-MX')} · N/D:{' '}
                              {ds.unavailableCellCount.toLocaleString('es-MX')}
                            </div>
                            {ds.duplicateRowsSkipped > 0 && (
                              <div className="text-[10px] text-slate-500">
                                Duplicados omitidos: {ds.duplicateRowsSkipped}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        {ds ? (
                          <button
                            type="button"
                            onClick={() => clearTabularDataset(scope.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Quitar
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cartographic Layers Inventory + State-Municipal Verification */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Capas cartográficas oficiales y verificación geométrica estatal-municipal
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">Capa cartográfica</th>
                  <th className="px-5 py-2.5 font-semibold">Archivo cargado</th>
                  <th className="px-5 py-2.5 font-semibold">Geometrías</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {GEOMETRIC_LAYER_ORDER.map((layerId) => {
                  const spec = CARTOGRAPHIC_LAYER_SPECS[layerId];
                  const asset = mapLayers[layerId];
                  return (
                    <tr key={layerId}>
                      <td className="px-5 py-3 font-semibold text-slate-900">{spec.label}</td>
                      <td className="px-5 py-3">
                        {asset ? (
                          <div>
                            <div className="font-medium text-slate-900">{asset.fileName}</div>
                            <div className="text-[11px] text-slate-500">
                              Llave {asset.matchedKeyField} · {formatFileSize(asset.fileSizeBytes)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Sin archivo GeoJSON cargado</span>
                        )}
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-700 tabular-nums">
                        {asset
                          ? `${asset.featureCount.toLocaleString('es-MX')} (${asset.polygonCount} pol. · ${asset.pointCount} pts.)`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {asset ? (
                          <button
                            type="button"
                            onClick={() => clearCartographicLayer(layerId)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Quitar
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {geometryVerification && (
            <div className="border-t border-slate-200 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-petrol-900">
                  Dictamen de coincidencia geométrica estatal-municipal
                </span>
                <span className="font-mono text-sci-green-800 tabular-nums">
                  {geometryVerification.statesWithFullCoincidence}/{geometryVerification.totalStates}{' '}
                  entidades exactas ({geometryVerification.overallCoincidenceRate.toFixed(1)}%)
                </span>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2 font-semibold">CVE_ENT</th>
                      <th className="px-3 py-2 font-semibold">Entidad</th>
                      <th className="px-3 py-2 font-semibold text-right">Municipios</th>
                      <th className="px-3 py-2 font-semibold text-right">Centroides dentro</th>
                      <th className="px-3 py-2 font-semibold text-right">Delta área</th>
                      <th className="px-3 py-2 font-semibold">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {geometryVerification.stateResults.map((res) => (
                      <tr key={res.cveEnt}>
                        <td className="px-3 py-2 font-mono tabular-nums">{res.cveEnt}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{res.stateName}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {res.municipalityCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {res.containedCentroids}/{res.municipalityCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {res.areaDeltaPercent.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 font-medium">
                            {res.status === 'coincidente' ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-sci-green-700" />
                                <span className="text-sci-green-800">Coincidente</span>
                              </>
                            ) : res.status === 'advertencia' ? (
                              <>
                                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                                <span className="text-amber-800">Advertencia</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                                <span className="text-red-800">Discrepancia</span>
                              </>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BEFORE vs AFTER Topological Validation & Precision Diagnostics */}
          {topologyDiagnostics && (
            <div className="border-t border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-petrol-900">
                    Validación topológica de geometrías — Errores geométricos reales (Antes vs. Después)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    Evalúa exclusivamente integridad geométrica (traslapes, huecos espurios, autointersecciones y anillos cerrados). Las diferencias administrativas entre años censales se reportan por separado en el módulo de compatibilidad temporal inferior. · Escala TopoJSON activa:{' '}
                    <span className="font-mono font-semibold text-sci-green-800">
                      {activeGeoScale}
                    </span>
                  </p>
                </div>
                <span className="font-mono text-[11px] text-sci-green-800 tabular-nums">
                  Disolución estatal vs. MGEE oficial: Δ máx.{' '}
                  {(
                    topologyDiagnostics.after.national.maxDissolvedVsOfficialMgeeAreaDeltaPct ?? 0
                  ).toFixed(5)}
                  %
                </span>
              </div>

              {/* Nationwide BEFORE vs AFTER summary table */}
              {topologyDiagnostics.before && (
                <div className="overflow-x-auto rounded border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-3 py-2 font-semibold">Indicador topológico nacional (2,478 mun.)</th>
                        <th className="px-3 py-2 font-semibold text-right">Antes (Douglas-Peucker)</th>
                        <th className="px-3 py-2 font-semibold text-right">Después (TopoJSON multiescala)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">Polígonos inválidos</td>
                        <td className="px-3 py-1.5 text-right text-amber-800">
                          {topologyDiagnostics.before.national.invalidPolygons.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {topologyDiagnostics.after.national.invalidPolygons.toLocaleString('es-MX')}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">Autointersecciones</td>
                        <td className="px-3 py-1.5 text-right text-amber-800">
                          {topologyDiagnostics.before.national.selfIntersections.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {topologyDiagnostics.after.national.selfIntersections.toLocaleString('es-MX')}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">Traslapes entre municipios vecinos</td>
                        <td className="px-3 py-1.5 text-right text-amber-800">
                          {topologyDiagnostics.before.national.overlaps.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {topologyDiagnostics.after.national.overlaps.toLocaleString('es-MX')}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">
                          Huecos topológicos espurios (&lt; 0.05 km²)
                        </td>
                        <td className="px-3 py-1.5 text-right text-amber-800">
                          {topologyDiagnostics.before.national.sliverGaps.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {topologyDiagnostics.after.national.sliverGaps.toLocaleString('es-MX')}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">
                          Huecos geográficos legítimos preservados (≥ 0.05 km²)
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-600">
                          {topologyDiagnostics.before.national.legitimateGeographicGaps.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right text-petrol-900">
                          {topologyDiagnostics.after.national.legitimateGeographicGaps.toLocaleString('es-MX')} (cuerpos de agua / exclaves)
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">
                          Anillos sin cerrar / duplicados / fragmentos espurios
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-600">
                          {topologyDiagnostics.before.national.unclosedRings} /{' '}
                          {topologyDiagnostics.before.national.duplicateGeometries} /{' '}
                          {topologyDiagnostics.before.national.spuriousFragments}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {topologyDiagnostics.after.national.unclosedRings} /{' '}
                          {topologyDiagnostics.after.national.duplicateGeometries} /{' '}
                          {topologyDiagnostics.after.national.spuriousFragments}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-slate-800">
                          Discordancia máxima límite estatal vs. municipal
                        </td>
                        <td className="px-3 py-1.5 text-right text-amber-800">
                          {(topologyDiagnostics.before.national.maxStateVsMunicipalAreaDeltaPct ?? 0).toFixed(4)}% (
                          {topologyDiagnostics.before.national.statesWithBoundaryDiscordance ?? 0} ent.)
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-sci-green-800">
                          {(topologyDiagnostics.after.national.maxStateVsMunicipalAreaDeltaPct ?? 0).toFixed(4)}% (
                          {topologyDiagnostics.after.national.statesWithBoundaryDiscordance ?? 0} ent.)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Priority 6 states verification table */}
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-slate-800">
                  Verificación específica en 6 entidades prioritarias (Antes → Después)
                </div>
                <div className="overflow-x-auto rounded border border-slate-200">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-3 py-2 font-semibold">Entidad</th>
                        <th className="px-3 py-2 font-semibold text-right">Unidades</th>
                        <th className="px-3 py-2 font-semibold text-right">Inválidos</th>
                        <th className="px-3 py-2 font-semibold text-right">Traslapes</th>
                        <th className="px-3 py-2 font-semibold text-right">Huecos espurios</th>
                        <th className="px-3 py-2 font-semibold text-right">Bordes compartidos</th>
                        <th className="px-3 py-2 font-semibold text-right">Inspeccionar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topologyDiagnostics.priorityStateCatalog.map((st) => {
                        const bef = topologyDiagnostics.before?.priorityStates[st.cveEnt];
                        const aft = topologyDiagnostics.after.priorityStates[st.cveEnt];
                        if (!aft) return null;
                        return (
                          <tr key={st.cveEnt}>
                            <td className="px-3 py-1.5 font-medium text-slate-900">
                              <span className="font-mono text-slate-500 mr-1.5">{st.cveEnt}</span>
                              {st.label}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700">
                              {aft.featureCount}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                              {bef ? `${bef.invalidPolygons} → ` : ''}
                              <span className="font-semibold text-sci-green-800">
                                {aft.invalidPolygons}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                              {bef ? `${bef.overlaps.toLocaleString('es-MX')} → ` : ''}
                              <span className="font-semibold text-sci-green-800">
                                {aft.overlaps}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                              {bef ? `${bef.sliverGaps.toLocaleString('es-MX')} → ` : ''}
                              <span className="font-semibold text-sci-green-800">
                                {aft.sliverGaps}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                              {bef ? `${bef.sharedBorderEdgeRatioPct}% → ` : ''}
                              <span className="font-semibold text-petrol-900">
                                {aft.sharedBorderEdgeRatioPct}%
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  selectTerritoryByCvegeo(st.cveEnt);
                                  setActiveModal(null);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-petrol-800 hover:underline cursor-pointer"
                              >
                                <MapPin className="h-3 w-3" />
                                Ver mapa
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Note distinguishing geometric topology from post-2020 temporal differences */}
              {topologyDiagnostics.post2020Municipalities.length > 0 && (
                <div className="rounded border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                  <strong>Integridad geométrica vs. temporal:</strong> Los{' '}
                  {topologyDiagnostics.post2020Municipalities.length} municipios creados después de
                  2020 incluidos en la edición MG dic. 2025 son geométricamente válidos (0 errores
                  topológicos); su correspondencia con el ITER 2020 se administra en el diagnóstico
                  temporal siguiente.
                </div>
              )}

              {/* Multi-scale TopoJSON LOD metadata */}
              <div className="grid gap-2 text-[10.5px] text-slate-600 md:grid-cols-3">
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-semibold text-slate-800">Vista nacional (TopoJSON)</div>
                  <div className="mt-0.5">{topologyDiagnostics.methodology.multiScaleLod.nacional}</div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-semibold text-slate-800">Vista estatal (TopoJSON)</div>
                  <div className="mt-0.5">{topologyDiagnostics.methodology.multiScaleLod.estatal}</div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-semibold text-slate-800">Vista municipal (TopoJSON)</div>
                  <div className="mt-0.5">{topologyDiagnostics.methodology.multiScaleLod.municipal}</div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Dedicated Temporal Compatibility & Territorial Modifications Diagnostics (Distinct from Geometry Topology Errors) */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-petrol-900">
                Diagnóstico de compatibilidad temporal y correspondencia estadística (MG 2020 ↔ MG dic. 2025)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Separado explícitamente de la validación topológica de geometrías: detecta municipios
                de nueva creación, municipios divididos o fusionados, modificaciones de delimitación
                con misma CVEGEO y faltantes cruzados entre cartografía y fuente estadística.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCartographicEditionMode('source_matched')}
                className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                  cartographicEditionMode === 'source_matched'
                    ? 'border-petrol-800 bg-petrol-800 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Cartografía del año fuente (MG {temporalDiagnostics.statisticalSourceYear})
              </button>
              <button
                type="button"
                onClick={() => setCartographicEditionMode('latest')}
                className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                  cartographicEditionMode === 'latest'
                    ? 'border-amber-700 bg-amber-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Cartografía más reciente (MG dic. 2025)
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Status summary banner */}
            <div
              className={`rounded-md border px-3.5 py-2.5 text-xs leading-snug ${
                temporalDiagnostics.isTemporallyAligned
                  ? 'border-sci-green-700/30 bg-sci-green-50/75 text-sci-green-900'
                  : 'border-amber-300/80 bg-amber-50/75 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  {temporalDiagnostics.isTemporallyAligned ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-sci-green-700" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  )}
                  <span>
                    Edición activa: {temporalDiagnostics.activeEditionLabel} · Fuente estadística:{' '}
                    {activeDataSource.id === 'inegi_iter_2020'
                      ? 'ITER Censo 2020'
                      : activeDataSource.acronym}
                  </span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {temporalDiagnostics.isTemporallyAligned
                    ? 'Correspondencia 1:1 exacta'
                    : `${temporalDiagnostics.nationalIssues.length} diferencias registradas`}
                </span>
              </div>
              <p className="mt-1 text-[11px]">
                {temporalDiagnostics.isTemporallyAligned
                  ? `La edición cartográfica coincide con la referencia territorial de ${activeDataSource.id === 'inegi_iter_2020' ? 'ITER 2020' : activeDataSource.acronym}: 0 municipios huérfanos y correspondencia territorial coherente.`
                  : temporalDiagnostics.summaryNotice ??
                    `Se visualiza cartografía de distinta edición respecto a ${activeDataSource.id === 'inegi_iter_2020' ? 'el Censo 2020' : activeDataSource.acronym}. Los municipios sin correspondencia se muestran en gris con tramado diagonal («Sin correspondencia territorial para el año seleccionado»), sin asignar 0 ni duplicar municipios de origen.`}
              </p>
              {temporalDiagnostics.partialCoverage.isPartial &&
                temporalDiagnostics.partialCoverage.reason && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-950">
                    Cobertura territorial parcial: {temporalDiagnostics.partialCoverage.reason}
                  </p>
                )}
            </div>

            {/* Category breakdown counts */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(
                [
                  'nueva_creacion',
                  'dividido_o_fusionado',
                  'delimitacion_modificada',
                  'geometria_sin_dato',
                  'dato_sin_geometria',
                ] as TerritorialModificationCategory[]
              ).map((cat) => {
                const countsMap =
                  temporalShowNationalCatalog || filter.cveEnt === 'ALL'
                    ? temporalDiagnostics.nationalCountsByCategory
                    : temporalDiagnostics.scopedCountsByCategory;
                const count = countsMap[cat];
                const isSelected = temporalCategoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setTemporalCategoryFilter((prev) => (prev === cat ? 'all' : cat))
                    }
                    className={`rounded border p-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-petrol-800 bg-petrol-50'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {count.toLocaleString('es-MX')}
                    </div>
                    <div className="mt-0.5 text-[10px] leading-tight text-slate-600">
                      {TEMPORAL_CATEGORY_LABELS[cat]}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Filterable structured diagnostic table */}
            {(() => {
              const sourceIssues =
                temporalShowNationalCatalog || filter.cveEnt === 'ALL'
                  ? temporalDiagnostics.nationalIssues
                  : temporalDiagnostics.scopedIssues;
              const q = temporalSearch.trim().toLowerCase();
              const filteredIssues = sourceIssues.filter((issue) => {
                if (temporalCategoryFilter !== 'all' && issue.category !== temporalCategoryFilter) {
                  return false;
                }
                if (!q) return true;
                return (
                  issue.cvegeo.includes(q) ||
                  issue.name.toLowerCase().includes(q) ||
                  issue.stateName.toLowerCase().includes(q) ||
                  issue.reason.toLowerCase().includes(q)
                );
              });

              return (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={temporalSearch}
                          onChange={(e) => setTemporalSearch(e.target.value)}
                          placeholder="Filtrar CVEGEO, municipio o entidad..."
                          className="min-h-8 w-60 rounded-md border border-slate-300 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                        />
                      </div>
                      <select
                        aria-label="Filtrar diagnóstico temporal por categoría"
                        value={temporalCategoryFilter}
                        onChange={(e) =>
                          setTemporalCategoryFilter(
                            e.target.value as 'all' | TerritorialModificationCategory,
                          )
                        }
                        className="min-h-8 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                      >
                        <option value="all">Todas las categorías ({sourceIssues.length})</option>
                        {(
                          [
                            'nueva_creacion',
                            'dividido_o_fusionado',
                            'delimitacion_modificada',
                            'geometria_sin_dato',
                            'dato_sin_geometria',
                          ] as TerritorialModificationCategory[]
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {TEMPORAL_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {filter.cveEnt !== 'ALL' && (
                      <div className="inline-flex rounded border border-slate-300 bg-slate-50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setTemporalShowNationalCatalog(false)}
                          className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                            !temporalShowNationalCatalog
                              ? 'bg-white text-petrol-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          Ámbito activo ({temporalDiagnostics.scopedIssues.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setTemporalShowNationalCatalog(true)}
                          className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                            temporalShowNationalCatalog
                              ? 'bg-white text-petrol-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          Catálogo nacional ({temporalDiagnostics.nationalIssues.length})
                        </button>
                      </div>
                    )}
                  </div>

                  {filteredIssues.length === 0 ? (
                    <div className="rounded border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
                      {temporalDiagnostics.isTemporallyAligned
                        ? `Sin incompatibilidades temporales en la edición activa (correspondencia ${temporalDiagnostics.activeEditionShortLabel} ↔ ${activeDataSource.id === 'inegi_iter_2020' ? 'ITER 2020' : activeDataSource.acronym}). Cambie a «Cartografía más reciente (MG dic. 2025)» para auditar los 9 municipios de nueva creación, 13 divididos y 58 con delimitación modificada.`
                        : 'No hay registros que coincidan con el filtro aplicado.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[340px] panel-scroll overflow-y-auto rounded border border-slate-200">
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead className="sticky top-0 z-10 bg-slate-50">
                          <tr className="border-b border-slate-200 text-slate-600">
                            <th className="px-3 py-2 font-semibold">CVEGEO</th>
                            <th className="px-3 py-2 font-semibold">Municipio / Entidad</th>
                            <th className="px-3 py-2 font-semibold">Categoría</th>
                            <th className="px-3 py-2 font-semibold text-right">Sup. 2020 → 2025</th>
                            <th className="px-3 py-2 font-semibold">Motivo y tratamiento</th>
                            <th className="px-3 py-2 font-semibold text-right">Mapa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredIssues.map((issue) => (
                            <tr key={`${issue.category}-${issue.cvegeo}`} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2 align-top font-mono font-semibold text-petrol-900 tabular-nums whitespace-nowrap">
                                {issue.cvegeo}
                              </td>
                              <td className="px-3 py-2 align-top min-w-[140px]">
                                <div className="font-semibold text-slate-900">
                                  {issue.name}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {issue.stateName} ({issue.cveEnt})
                                </div>
                              </td>
                              <td className="px-3 py-2 align-top whitespace-nowrap">
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    issue.category === 'nueva_creacion' ||
                                    issue.category === 'geometria_sin_dato'
                                      ? 'bg-slate-200 text-slate-800'
                                      : issue.category === 'dividido_o_fusionado'
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'bg-sky-100 text-sky-900'
                                  }`}
                                >
                                  {TEMPORAL_CATEGORY_LABELS[issue.category]}
                                </span>
                              </td>
                              <td className="px-3 py-2 align-top text-right font-mono text-[10.5px] tabular-nums whitespace-nowrap text-slate-700">
                                {issue.area2020Km2 !== null
                                  ? `${issue.area2020Km2.toLocaleString('es-MX', { maximumFractionDigits: 1 })}`
                                  : 'N/A'}{' '}
                                →{' '}
                                {issue.area2025Km2 !== null
                                  ? `${issue.area2025Km2.toLocaleString('es-MX', { maximumFractionDigits: 1 })} km²`
                                  : 'N/A'}
                                {issue.areaDeltaPct !== null && (
                                  <div
                                    className={`text-[10px] font-semibold ${
                                      issue.areaDeltaPct < 0 ? 'text-rose-700' : 'text-amber-800'
                                    }`}
                                  >
                                    {issue.areaDeltaPct > 0 ? '+' : ''}
                                    {issue.areaDeltaPct.toFixed(2)}%
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 align-top text-slate-700 leading-snug min-w-[220px]">
                                {issue.reason}
                              </td>
                              <td className="px-3 py-2 align-top text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    selectTerritoryByCvegeo(issue.cvegeo);
                                    setActiveModal(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-petrol-800/30 bg-petrol-50 px-2 py-1 text-[10.5px] font-semibold text-petrol-900 hover:bg-petrol-100 cursor-pointer"
                                >
                                  <MapPin className="h-3 w-3" />
                                  Ver
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </section>

        {/* Strict CVEGEO Linkage Diagnostics + Veracruz, Orizaba, Xalapa, Coatepec, Perote Validation */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-petrol-900">
              Vinculación {activeDataSource.id === 'inegi_iter_2020' ? 'Censo 2020' : activeDataSource.acronym} ↔ Marco Geoestadístico (claves CVEGEO)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enlace exclusivo por claves con ceros iniciales (Entidad 2d · Municipio 5d · Localidad
              9d), separación de totales especiales (00, 000, 0000) y exclusión de agregados
              9998/9999.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Nivel</th>
                  <th className="px-4 py-2.5 font-semibold text-right">
                    {activeDataSource.id === 'inegi_iter_2020' ? 'Censo ITER' : 'Registros fuente'}
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right">Geometrías MG</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Coincidencias</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Sin par</th>
                  <th className="px-4 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {TERRITORIAL_LEVEL_ORDER.map((lvl) => {
                  const summary = linkageReport.levels[lvl];
                  const mismatches = summary.censusOnlyCount + summary.geometryOnlyCount;
                  return (
                    <tr key={lvl}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {TERRITORIAL_LEVELS[lvl].label}{' '}
                        <span className="font-mono text-[10px] font-normal text-slate-500">
                          ({TERRITORIAL_LEVELS[lvl].keyLength}d)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {summary.censusCount.toLocaleString('es-MX')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {summary.geometryCount.toLocaleString('es-MX')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-petrol-900">
                        {summary.matchedCount.toLocaleString('es-MX')}
                        {summary.hasCensus && summary.hasGeometry
                          ? ` (${summary.matchRatePercent.toFixed(1)}%)`
                          : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {summary.hasCensus && summary.hasGeometry
                          ? `${mismatches.toLocaleString('es-MX')}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {summary.status === 'vinculado' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-sci-green-800">
                            <CheckCircle2 className="h-3.5 w-3.5 text-sci-green-700" />
                            Vinculado 100%
                          </span>
                        ) : summary.status === 'parcial' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                            Coincidencia parcial
                          </span>
                        ) : summary.status === 'sin_coincidencia' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-800">
                            <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                            Sin coincidencia
                          </span>
                        ) : (
                          <span className="text-slate-400">En espera de ambos archivos</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {linkageReport.allWarnings.length > 0 && (
            <div className="border-t border-slate-200 bg-amber-50/70 px-5 py-3 text-xs text-amber-950 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>Advertencias de coincidencia estadística y geométrica</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-900">
                {linkageReport.allWarnings.map((warn, i) => (
                  <li key={i}>{warn}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Veracruz, Orizaba, Xalapa, Coatepec y Perote Validation Table */}
          <div className="border-t border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Validación inicial: Veracruz, Orizaba, Xalapa, Coatepec y Perote
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Verifica construcción de claves con ceros iniciales (ej. 30038, 30087, 0001),
                  enlace Censo–Geometría y selección interactiva en el mapa.
                </p>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Especiales excluidos (9998/9999):{' '}
                {linkageReport.hierarchyIntegrity.excludedSpecialAggregateRows.toLocaleString(
                  'es-MX',
                )}
              </span>
            </div>

            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2 font-semibold">Territorio</th>
                    <th className="px-3 py-2 font-semibold">CVEGEO</th>
                    <th className="px-3 py-2 font-semibold">Cabecera (9d)</th>
                    <th className="px-3 py-2 font-semibold">Clave</th>
                    <th className="px-3 py-2 font-semibold text-right">POBTOT (ITER)</th>
                    <th className="px-3 py-2 font-semibold">Geometría MG</th>
                    <th className="px-3 py-2 font-semibold text-right">Probar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {linkageReport.veracruzTargets.map((t) => (
                    <tr key={t.cvegeo} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {t.name}{' '}
                        <span className="text-[10px] font-normal text-slate-500">
                          ({t.level === 'entidad' ? 'Entidad' : 'Municipio'})
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-petrol-900 tabular-nums">
                        {t.cvegeo}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600 tabular-nums">
                        {t.cabeceraCvegeo ?? '—'}
                      </td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sci-green-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sci-green-700" />
                          {t.keyValid ? 'Válida' : 'Error'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                        {t.hasCensusRecord && t.pobtot !== null
                          ? t.pobtot.toLocaleString('es-MX')
                          : 'Pendiente ITER'}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        {t.hasGeometry ? (
                          <span className="font-medium text-sci-green-800">Vinculada</span>
                        ) : (
                          <span className="text-slate-500">Pendiente GeoJSON</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            selectTerritoryByCvegeo(t.cvegeo);
                            setActiveModal(null);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-petrol-800/30 bg-petrol-50 px-2.5 py-1 text-[11px] font-semibold text-petrol-900 hover:bg-petrol-100 whitespace-nowrap cursor-pointer"
                        >
                          <MapPin className="h-3 w-3" />
                          Ubicar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Centralized Variable Catalog (All 8 required metadata attributes) */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Catálogo centralizado de variables ITER 2020 ({filteredCatalog.length} de{' '}
                {availableIndicators.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Incluye clave censal, nombre completo, descripción, unidad, niveles territoriales,
                categoría temática, universo de referencia y denominador aplicable.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Buscar clave o descripción..."
                  className="min-h-9 w-52 rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar catálogo por categoría temática"
                value={catalogDomainFilter}
                onChange={(e) => setCatalogDomainFilter(e.target.value)}
                className="min-h-9 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-petrol-800 focus:outline-none"
              >
                <option value="all">Todas las categorías</option>
                {CENSUS_DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] panel-scroll overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Clave censal</th>
                  <th className="px-4 py-2.5 font-semibold">Nombre completo y descripción</th>
                  <th className="px-4 py-2.5 font-semibold">Unidad</th>
                  <th className="px-4 py-2.5 font-semibold">Categoría</th>
                  <th className="px-4 py-2.5 font-semibold">Nivel territorial</th>
                  <th className="px-4 py-2.5 font-semibold">Universo de referencia</th>
                  <th className="px-4 py-2.5 font-semibold">Denominador (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCatalog.map((ind) => (
                  <tr key={ind.code} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 align-top font-mono font-semibold text-petrol-900 whitespace-nowrap">
                      {ind.code}
                    </td>
                    <td className="px-4 py-2.5 align-top min-w-[220px]">
                      <div className="font-medium text-slate-900">{ind.label}</div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        {ind.description}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 align-top text-slate-700 whitespace-nowrap">
                      {ind.unit}
                    </td>
                    <td className="px-4 py-2.5 align-top text-slate-700 whitespace-nowrap">
                      {domainLabelMap[ind.domain] ?? ind.domain}
                    </td>
                    <td className="px-4 py-2.5 align-top text-[11px] text-slate-600 whitespace-nowrap">
                      {ind.territorialLevels.join(' · ')}
                    </td>
                    <td className="px-4 py-2.5 align-top text-[11px] text-slate-700 min-w-[160px]">
                      {ind.referenceUniverse}
                    </td>
                    <td className="px-4 py-2.5 align-top font-mono text-[11px] text-sci-green-800 whitespace-nowrap">
                      {ind.denominatorCode ?? 'No aplica'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
