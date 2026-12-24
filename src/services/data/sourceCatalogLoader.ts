import {
  CENSUS_2020_INDICATORS,
  INSTITUTIONAL_SOURCES_BY_ID,
  buildDynamicIterIndicatorDefinition,
} from '../../config';
import type {
  CensusDomain,
  CensusTerritorialScope,
  ExternalInstitutionalSourceId,
  IndicatorDefinition,
  InstitutionalSourceId,
  InstitutionalSourceSpec,
  LoadedExternalDataset,
  LoadedTabularDataset,
  SourceLoadState,
  TerritorialLevel,
} from '../../types';
import {
  EXTERNAL_SOURCE_ADAPTERS,
  convertExternalDatasetToTabular,
} from './externalSourceRegistry';

interface HostedSourceManifestFile {
  level: TerritorialLevel;
  path: string;
  editionLabel?: string;
}

interface HostedSourceManifest {
  sourceId?: string;
  updatedAt?: string;
  files?: HostedSourceManifestFile[];
}

const onDemandSourceCache = new Map<
  string,
  Partial<Record<TerritorialLevel, LoadedExternalDataset>>
>();

function looksLikeHtmlDocument(text: string): boolean {
  const sample = text.trimStart().slice(0, 80).toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html');
}

/**
 * Builds the active IndicatorDefinition list dynamically for the selected data source.
 *
 * - For `inegi_iter_2020`: preserves 100% of CENSUS_2020_INDICATORS + dynamically detected ITER columns.
 * - For any external/future source: exposes its cataloged indicators plus any numeric columns detected
 *   in open CSV/JSON files loaded for that source, mapped cleanly to that source's thematic modules.
 */
export function buildIndicatorsForDataSource(
  source: InstitutionalSourceSpec,
  iterTabularDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>,
  externalDatasetsByLevel?: Partial<Record<TerritorialLevel, LoadedExternalDataset>>,
  eic2025Indicators?: IndicatorDefinition[],
  marginacionIndicators?: IndicatorDefinition[],
  pobrezaIndicators?: IndicatorDefinition[],
  idhIndicators?: IndicatorDefinition[],
  historicalIndicators?: IndicatorDefinition[],
  projectionsIndicators?: IndicatorDefinition[],
  migracionIndicators?: IndicatorDefinition[],
  diversidadIndicators?: IndicatorDefinition[],
  vitalesIndicators?: IndicatorDefinition[],
  infraestructuraIndicators?: IndicatorDefinition[],
  distribucionIndicators?: IndicatorDefinition[],
): IndicatorDefinition[] {
  if (source.id === 'inegi_iter_2020') {
    const base = [...CENSUS_2020_INDICATORS];
    const existing = new Set(base.map((item) => item.code));
    const extras: IndicatorDefinition[] = [];

    const allLoadedDatasets = Object.values(iterTabularDatasets).filter(
      (ds): ds is LoadedTabularDataset => Boolean(ds),
    );

    for (const ds of allLoadedDatasets) {
      for (const code of ds.detectedIndicatorCodes) {
        if (!existing.has(code)) {
          existing.add(code);
          extras.push(buildDynamicIterIndicatorDefinition(code, ds.fileName));
        }
      }
    }
    return [...base, ...extras];
  }

  if (source.id === 'inegi_intercensal_2025' && eic2025Indicators && eic2025Indicators.length > 0) {
    return eic2025Indicators;
  }

  if (
    (source.id === 'conapo' || source.id === 'coneval') &&
    marginacionIndicators &&
    marginacionIndicators.length > 0
  ) {
    return marginacionIndicators;
  }

  if (
    source.id === 'pobreza_coneval_inegi' &&
    pobrezaIndicators &&
    pobrezaIndicators.length > 0
  ) {
    return pobrezaIndicators;
  }

  if (
    source.id === 'pnud_idh_2010_2020' &&
    idhIndicators &&
    idhIndicators.length > 0
  ) {
    return idhIndicators;
  }

  if (
    source.id === 'inegi_historico_1990_2025' &&
    historicalIndicators &&
    historicalIndicators.length > 0
  ) {
    return historicalIndicators;
  }

  if (
    source.id === 'conapo_proyecciones_1990_2040' &&
    projectionsIndicators &&
    projectionsIndicators.length > 0
  ) {
    return projectionsIndicators;
  }

  if (
    source.id === 'conapo_migracion_2000_2020' &&
    migracionIndicators &&
    migracionIndicators.length > 0
  ) {
    return migracionIndicators;
  }

  if (
    source.id === 'inpi_diversidad_2020' &&
    diversidadIndicators &&
    diversidadIndicators.length > 0
  ) {
    return diversidadIndicators;
  }

  if (
    source.id === 'inegi_vitales_2019_2025' &&
    vitalesIndicators &&
    vitalesIndicators.length > 0
  ) {
    return vitalesIndicators;
  }

  if (
    source.id === 'infraestructura_servicios_economia' &&
    infraestructuraIndicators &&
    infraestructuraIndicators.length > 0
  ) {
    return infraestructuraIndicators;
  }

  if (
    source.id === 'distribucion_espacial_poblacion' &&
    distribucionIndicators &&
    distribucionIndicators.length > 0
  ) {
    return distribucionIndicators;
  }

  const defaultDomain: CensusDomain = source.thematicModules[0]?.id ?? 'demografia';
  const result: IndicatorDefinition[] = [];
  const seenCodes = new Set<string>();

  for (const stub of source.plannedIndicators) {
    seenCodes.add(stub.code);
    result.push({
      code: stub.code,
      label: stub.label,
      shortLabel: stub.shortLabel ?? stub.label,
      domain: stub.domain ?? defaultDomain,
      subgroup: stub.subgroup ?? source.acronym,
      unit: stub.unit,
      format:
        stub.format ??
        (stub.unit === '%' ? 'percentage' : stub.unit === 'personas' ? 'integer' : 'decimal'),
      description:
        stub.description ??
        `${stub.label} (${source.institution} · ${source.referenceYearLabel}).`,
      territorialLevels: [...source.supportedTerritorialLevels],
      referenceUniverse: stub.referenceUniverse ?? source.fullName,
      denominatorCode: null,
      isCatalogOfficial: true,
    });
  }

  // Merge any additional numeric indicator columns present in loaded CSV/JSON files for this source
  if (externalDatasetsByLevel) {
    for (const ds of Object.values(externalDatasetsByLevel)) {
      if (!ds) continue;
      for (const code of ds.detectedVariableCodes) {
        if (seenCodes.has(code)) continue;
        seenCodes.add(code);
        result.push({
          code,
          label: `${code} (${source.acronym})`,
          shortLabel: code,
          domain: defaultDomain,
          subgroup: `Variables cargadas (${ds.fileName})`,
          unit: source.unitsOfMeasure[0] ?? 'unidad',
          format: code.endsWith('_PCT') || code.includes('PORC') ? 'percentage' : 'decimal',
          description: `Indicador detectado en archivo abierto ${ds.fileFormat} (${ds.fileName}) de ${source.institution}.`,
          territorialLevels: [ds.level],
          referenceUniverse: `${source.fullName} (${ds.editionLabel})`,
          denominatorCode: null,
          isCatalogOfficial: false,
        });
      }
    }
  }

  return result;
}

/**
 * Checks whether a territorial level is supported by the given data source.
 */
export function isTerritorialLevelAllowedForSource(
  source: InstitutionalSourceSpec,
  level: TerritorialLevel,
): boolean {
  return source.interactiveTerritorialLevels.includes(level);
}

/**
 * Resolves the closest valid interactive territorial level when switching sources.
 * For example, switching from 'localidad' to a source that only supports ['entidad', 'municipio']
 * falls back cleanly to 'municipio'.
 */
export function resolveFallbackLevelForSource(
  source: InstitutionalSourceSpec,
  requestedLevel: TerritorialLevel,
): TerritorialLevel {
  if (source.interactiveTerritorialLevels.includes(requestedLevel)) {
    return requestedLevel;
  }
  if (
    requestedLevel === 'localidad' &&
    source.interactiveTerritorialLevels.includes('municipio')
  ) {
    return 'municipio';
  }
  return source.interactiveTerritorialLevels[0] ?? 'entidad';
}

/**
 * On-demand static loader for non-ITER data sources using relative GitHub Pages-compatible
 * paths (CSV/JSON only, no API keys). Never fabricates data or queries invented remote services:
 * if a source has `hostedManifestPath === null`, it immediately resolves as `pending`.
 */
export async function loadExternalSourceOnDemand(
  sourceId: ExternalInstitutionalSourceId,
): Promise<{
  datasetsByLevel: Partial<Record<TerritorialLevel, LoadedExternalDataset>>;
  loadState: SourceLoadState;
}> {
  const source = INSTITUTIONAL_SOURCES_BY_ID[sourceId];

  const cached = onDemandSourceCache.get(sourceId);
  if (cached && Object.keys(cached).length > 0) {
    const levels = Object.keys(cached) as TerritorialLevel[];
    return {
      datasetsByLevel: cached,
      loadState: {
        sourceId,
        status: 'ready',
        message: `Fuente ${source.acronym} cargada bajo demanda desde archivos estáticos abiertos (${levels.join(', ')}).`,
        loadedLevels: levels,
      },
    };
  }

  if (!source.hostedManifestPath || source.availabilityStatus === 'pending') {
    return {
      datasetsByLevel: {},
      loadState: {
        sourceId,
        status: 'pending',
        message: `${source.acronym} está registrada en el catálogo como pendiente de integración. No se generan datos ficticios; puede cargar un archivo abierto oficial (CSV o JSON) con clave CVEGEO desde Gestión de datos.`,
        loadedLevels: [],
      },
    };
  }

  try {
    const manifestRes = await fetch(source.hostedManifestPath, { cache: 'no-store' });
    if (!manifestRes.ok) {
      return {
        datasetsByLevel: {},
        loadState: {
          sourceId,
          status: 'pending',
          message: `No se encontró el manifiesto estático ${source.hostedManifestPath} para ${source.acronym}. Fuente marcada como pendiente de integración.`,
          loadedLevels: [],
        },
      };
    }

    const manifestText = await manifestRes.text();
    if (!manifestText || looksLikeHtmlDocument(manifestText)) {
      return {
        datasetsByLevel: {},
        loadState: {
          sourceId,
          status: 'pending',
          message: `${source.acronym} aún no cuenta con archivos estáticos publicados. Puede importar un CSV o JSON oficial desde Gestión de datos.`,
          loadedLevels: [],
        },
      };
    }

    const manifest = JSON.parse(manifestText) as HostedSourceManifest;
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    const baseDir = source.hostedManifestPath.replace(/\/[^/]+$/, '');
    const adapter = EXTERNAL_SOURCE_ADAPTERS[sourceId];
    const datasetsByLevel: Partial<Record<TerritorialLevel, LoadedExternalDataset>> = {};

    for (const entry of files) {
      if (!entry.path || !source.interactiveTerritorialLevels.includes(entry.level)) continue;
      const resolvedUrl = entry.path.startsWith('./')
        ? entry.path
        : `${baseDir}/${entry.path.replace(/^\/+/, '')}`;

      const fileRes = await fetch(resolvedUrl);
      if (!fileRes.ok) continue;
      const rawText = await fileRes.text();
      if (!rawText || looksLikeHtmlDocument(rawText)) continue;

      const fileName = entry.path.split('/').pop() || entry.path;
      const ingested = adapter.ingestFile(
        rawText,
        fileName,
        new Blob([rawText]).size,
        entry.level,
        entry.editionLabel,
        'hosted',
      );
      if (ingested.validation.ok && ingested.dataset) {
        datasetsByLevel[entry.level] = ingested.dataset;
      }
    }

    const loadedLevels = Object.keys(datasetsByLevel) as TerritorialLevel[];
    if (loadedLevels.length === 0) {
      return {
        datasetsByLevel: {},
        loadState: {
          sourceId,
          status: 'pending',
          message: `${source.acronym} se encuentra pendiente de integración de archivos abiertos CSV/JSON.`,
          loadedLevels: [],
        },
      };
    }

    onDemandSourceCache.set(sourceId, datasetsByLevel);
    return {
      datasetsByLevel,
      loadState: {
        sourceId,
        status: 'ready',
        message: `${source.acronym} cargada bajo demanda (${loadedLevels.join(', ')}).`,
        loadedLevels,
        loadedAtIso: new Date().toISOString(),
      },
    };
  } catch {
    return {
      datasetsByLevel: {},
      loadState: {
        sourceId,
        status: 'error',
        message: `No fue posible consultar los archivos estáticos de ${source.acronym}. Verifique la conexión o importe un CSV/JSON oficial.`,
        loadedLevels: [],
      },
    };
  }
}

/**
 * Converts a per-level map of LoadedExternalDataset into the standard CensusTerritorialScope
 * map consumed by map choropleths, descriptive stats, charts, and reports.
 */
export function buildTabularMapFromExternalDatasets(
  datasetsByLevel: Partial<Record<TerritorialLevel, LoadedExternalDataset>> | undefined,
): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
  if (!datasetsByLevel) return result;
  for (const [lvl, ds] of Object.entries(datasetsByLevel)) {
    if (!ds) continue;
    result[lvl as TerritorialLevel] = convertExternalDatasetToTabular(ds);
  }
  return result;
}

export function getSourceAvailabilityLabel(
  source: InstitutionalSourceSpec,
  hasLoadedManualOrHostedData: boolean,
): string {
  if (source.id === 'inegi_iter_2020' || source.availabilityStatus === 'available') {
    return 'Disponible';
  }
  if (hasLoadedManualOrHostedData) {
    return 'Cargada (archivo abierto)';
  }
  return 'Pendiente de integración';
}

export function isSourceDefault(sourceId: InstitutionalSourceId): boolean {
  return sourceId === 'inegi_iter_2020';
}
