import { CENSUS_2020_INDICATORS, FEDERAL_ENTITIES_BY_CODE } from '../../config';
import type {
  CensusRecord,
  CensusTerritorialScope,
  DataImportValidation,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';
import { parseCsvMatrix } from './csvParser';
import { classifyGeostatisticalRecord } from '../cartography/geostatisticalKeys';

const KNOWN_INDICATOR_CODES = new Set(CENSUS_2020_INDICATORS.map((ind) => ind.code));

const METADATA_COLUMNS = new Set([
  'CVEGEO',
  'CVE_GEO',
  'ENTIDAD',
  'CVE_ENT',
  'NOM_ENT',
  'MUN',
  'CVE_MUN',
  'NOM_MUN',
  'LOC',
  'CVE_LOC',
  'NOM_LOC',
  'NOMGEO',
  'NOMBRE',
  'LONGITUD',
  'LATITUD',
  'LON_DEC',
  'LAT_DEC',
  'ALTITUD',
  'TAMLOC',
]);



/**
 * Strictly parses an INEGI ITER 2020 cell without ever converting '*' to zero.
 */
export function parseInegiCell(raw: unknown): {
  value: number | null;
  kind: 'value' | 'zero' | 'confidential' | 'unavailable';
} {
  if (raw === null || raw === undefined) {
    return { value: null, kind: 'unavailable' };
  }
  const text = String(raw).trim();
  if (text === '*') {
    return { value: null, kind: 'confidential' };
  }
  if (!text || text.toUpperCase() === 'N/D' || text.toUpperCase() === 'ND' || text === '-') {
    return { value: null, kind: 'unavailable' };
  }
  const normalized = text.replace(/,/g, '');
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return { value: null, kind: 'unavailable' };
  }
  if (num === 0) {
    return { value: 0, kind: 'zero' };
  }
  return { value: num, kind: 'value' };
}

export interface IterBundleImportResult {
  datasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  validation: DataImportValidation;
  summary: {
    totalRowsProcessed: number;
    duplicateRowsSkipped: number;
    excludedAggregateRows: number;
    levelsLoaded: CensusTerritorialScope[];
    indicatorCount: number;
  };
}

interface LevelBucket {
  recordsMap: Map<string, CensusRecord>;
  zeroCellCount: number;
  confidentialCellCount: number;
  unavailableCellCount: number;
  duplicateRowsSkipped: number;
}

function createBucket(): LevelBucket {
  return {
    recordsMap: new Map<string, CensusRecord>(),
    zeroCellCount: 0,
    confidentialCellCount: 0,
    unavailableCellCount: 0,
    duplicateRowsSkipped: 0,
  };
}

function classifyRowLevel(
  upperRow: Record<string, unknown>,
  explicitTargetLevel?: TerritorialLevel,
): {
  scope: CensusTerritorialScope | 'excluded_aggregate' | null;
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
} {
  const result = classifyGeostatisticalRecord(
    {
      cvegeo: upperRow['CVEGEO'] ?? upperRow['CVE_GEO'],
      entidad: upperRow['ENTIDAD'] ?? upperRow['CVE_ENT'],
      mun: upperRow['MUN'] ?? upperRow['CVE_MUN'],
      loc: upperRow['LOC'] ?? upperRow['CVE_LOC'],
    },
    explicitTargetLevel,
  );
  return {
    scope: result.scope,
    cvegeo: result.cvegeo,
    cveEnt: result.cveEnt,
    cveMun: result.cveMun,
    cveLoc: result.cveLoc,
  };
}

/**
 * Unified official INEGI ITER 2020 importer.
 * Parses a single CSV or JSON file once and extracts national, state, municipal,
 * and locality records without duplicating rows, preserving ALL available indicators
 * and strictly separating zero (0), confidential ('*'), and unavailable ('N/D').
 */
export function ingestOfficialIterBundle(
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  sourceOrigin: 'manual' | 'hosted' = 'manual',
  explicitTargetLevel?: TerritorialLevel,
): IterBundleImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const lowerName = fileName.toLowerCase();

  let rowObjects: Array<Record<string, unknown>> = [];
  let headers: string[] = [];

  if (lowerName.endsWith('.json')) {
    try {
      const parsed = JSON.parse(rawText);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.records)
          ? parsed.records
          : Array.isArray(parsed?.data)
            ? parsed.data
            : null;
      if (!list || list.length === 0) {
        return {
          datasets: {},
          validation: {
            ok: false,
            warnings,
            errors: ['El archivo JSON debe contener un arreglo de registros censales no vacío.'],
          },
          summary: {
            totalRowsProcessed: 0,
            duplicateRowsSkipped: 0,
            excludedAggregateRows: 0,
            levelsLoaded: [],
            indicatorCount: 0,
          },
        };
      }
      rowObjects = list.filter(
        (item: unknown): item is Record<string, unknown> =>
          Boolean(item && typeof item === 'object'),
      );
      headers = Array.from(
        new Set(
          rowObjects
            .slice(0, 25)
            .flatMap((r) => Object.keys(r).map((k) => k.trim().toUpperCase())),
        ),
      );
    } catch {
      return {
        datasets: {},
        validation: {
          ok: false,
          warnings,
          errors: ['No fue posible interpretar el archivo JSON. Verifique su sintaxis.'],
        },
        summary: {
          totalRowsProcessed: 0,
          duplicateRowsSkipped: 0,
          excludedAggregateRows: 0,
          levelsLoaded: [],
          indicatorCount: 0,
        },
      };
    }
  } else {
    const matrix = parseCsvMatrix(rawText);
    if (matrix.length < 2) {
      return {
        datasets: {},
        validation: {
          ok: false,
          warnings,
          errors: ['El archivo CSV debe incluir encabezados y al menos un registro censal.'],
        },
        summary: {
          totalRowsProcessed: 0,
          duplicateRowsSkipped: 0,
          excludedAggregateRows: 0,
          levelsLoaded: [],
          indicatorCount: 0,
        },
      };
    }
    headers = matrix[0].map((h) => h.trim().toUpperCase());
    rowObjects = matrix.slice(1).map((cells) => {
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < headers.length; i += 1) {
        obj[headers[i]] = cells[i] ?? '';
      }
      return obj;
    });
  }

  // Preserve EVERY non-metadata indicator column from the ITER file
  const indicatorColumns = headers.filter((col) => col.length > 0 && !METADATA_COLUMNS.has(col));

  if (indicatorColumns.length === 0) {
    errors.push('No se detectaron columnas de indicadores censales en el archivo.');
    return {
      datasets: {},
      validation: { ok: false, warnings, errors },
      summary: {
        totalRowsProcessed: 0,
        duplicateRowsSkipped: 0,
        excludedAggregateRows: 0,
        levelsLoaded: [],
        indicatorCount: 0,
      },
    };
  }

  const detectedOfficial = indicatorColumns.filter((col) => KNOWN_INDICATOR_CODES.has(col));
  if (detectedOfficial.length === 0) {
    warnings.push(
      'Las columnas no coinciden con claves base ITER 2020 (ej. POBTOT, GRAPROES, TVIVPARHAB), pero se conservaron todas para su análisis.',
    );
  }

  const buckets: Record<CensusTerritorialScope, LevelBucket> = {
    nacional: createBucket(),
    entidad: createBucket(),
    municipio: createBucket(),
    localidad: createBucket(),
  };

  let excludedAggregateRows = 0;
  let totalRowsProcessed = 0;

  for (const rawRow of rowObjects) {
    const upperRow: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(rawRow)) {
      upperRow[key.trim().toUpperCase()] = val;
    }

    const classified = classifyRowLevel(upperRow, explicitTargetLevel);
    if (classified.scope === 'excluded_aggregate') {
      excludedAggregateRows += 1;
      continue;
    }
    if (!classified.scope || !classified.cvegeo) {
      continue;
    }

    // If caller explicitly asked for one single level, ignore other levels
    if (explicitTargetLevel && classified.scope !== explicitTargetLevel) {
      continue;
    }

    const bucket = buckets[classified.scope];
    if (bucket.recordsMap.has(classified.cvegeo)) {
      bucket.duplicateRowsSkipped += 1;
      continue;
    }

    const entityRef = FEDERAL_ENTITIES_BY_CODE[classified.cveEnt];
    const entityName =
      classified.scope === 'nacional'
        ? 'Estados Unidos Mexicanos'
        : (typeof upperRow['NOM_ENT'] === 'string' && upperRow['NOM_ENT'].trim()) ||
          entityRef?.name ||
          `Entidad ${classified.cveEnt}`;
    const municipalityName =
      typeof upperRow['NOM_MUN'] === 'string' && upperRow['NOM_MUN'].trim()
        ? upperRow['NOM_MUN'].trim()
        : undefined;
    const localityName =
      typeof upperRow['NOM_LOC'] === 'string' && upperRow['NOM_LOC'].trim()
        ? upperRow['NOM_LOC'].trim()
        : undefined;

    let name =
      (typeof upperRow['NOMGEO'] === 'string' && upperRow['NOMGEO'].trim()) ||
      (typeof upperRow['NOMBRE'] === 'string' && upperRow['NOMBRE'].trim()) ||
      '';

    if (!name) {
      if (classified.scope === 'nacional') name = 'Total nacional';
      else if (classified.scope === 'entidad') name = entityName;
      else if (classified.scope === 'municipio') {
        name = municipalityName ?? `Municipio ${classified.cvegeo}`;
      } else {
        name = localityName ?? `Localidad ${classified.cvegeo}`;
      }
    }

    const values: Record<string, number | null> = {};
    const cellStatuses: Record<string, 'confidential' | 'unavailable'> = {};
    let hasNonNumeric = false;

    for (const col of indicatorColumns) {
      const parsed = parseInegiCell(upperRow[col]);
      values[col] = parsed.value;
      if (parsed.kind === 'zero') {
        bucket.zeroCellCount += 1;
      } else if (parsed.kind === 'confidential') {
        bucket.confidentialCellCount += 1;
        cellStatuses[col] = 'confidential';
        hasNonNumeric = true;
      } else if (parsed.kind === 'unavailable') {
        bucket.unavailableCellCount += 1;
        cellStatuses[col] = 'unavailable';
        hasNonNumeric = true;
      }
    }

    let tamloc: number | null | undefined;
    let ambito: 'URBANO' | 'RURAL' | null | undefined;
    if (classified.scope === 'localidad') {
      const parsedTamloc = parseInegiCell(upperRow['TAMLOC']);
      if (parsedTamloc.value !== null && parsedTamloc.value >= 1) {
        tamloc = parsedTamloc.value;
        ambito = parsedTamloc.value >= 5 ? 'URBANO' : 'RURAL';
      } else {
        tamloc = null;
      }
      const rawAmbito = typeof upperRow['AMBITO'] === 'string' ? upperRow['AMBITO'].trim().toUpperCase() : '';
      if (rawAmbito.startsWith('U')) ambito = 'URBANO';
      else if (rawAmbito.startsWith('R')) ambito = 'RURAL';
    }

    bucket.recordsMap.set(classified.cvegeo, {
      cvegeo: classified.cvegeo,
      cveEnt: classified.cveEnt,
      cveMun: classified.cveMun,
      cveLoc: classified.cveLoc,
      name,
      entityName,
      municipalityName,
      level: classified.scope,
      tamloc,
      ambito,
      values,
      cellStatuses: hasNonNumeric ? cellStatuses : undefined,
    });
    totalRowsProcessed += 1;
  }

  const datasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
  const loadedLevels: CensusTerritorialScope[] = [];
  let totalDuplicates = 0;
  let totalConfidential = 0;
  let totalUnavailable = 0;
  let totalZeros = 0;

  const scopes: CensusTerritorialScope[] = ['nacional', 'entidad', 'municipio', 'localidad'];
  const nowIso = new Date().toISOString();

  for (const scope of scopes) {
    const bucket = buckets[scope];
    totalDuplicates += bucket.duplicateRowsSkipped;
    totalConfidential += bucket.confidentialCellCount;
    totalUnavailable += bucket.unavailableCellCount;
    totalZeros += bucket.zeroCellCount;

    if (bucket.recordsMap.size > 0) {
      loadedLevels.push(scope);
      datasets[scope] = {
        id: `iter-${scope}-${Date.now()}`,
        level: scope,
        fileName,
        fileSizeBytes,
        loadedAtIso: nowIso,
        sourceOrigin,
        recordCount: bucket.recordsMap.size,
        detectedIndicatorCodes: indicatorColumns,
        zeroCellCount: bucket.zeroCellCount,
        confidentialCellCount: bucket.confidentialCellCount,
        unavailableCellCount: bucket.unavailableCellCount,
        suppressedCellCount: bucket.confidentialCellCount,
        duplicateRowsSkipped: bucket.duplicateRowsSkipped,
        excludedAggregateRows,
        records: Array.from(bucket.recordsMap.values()),
      };
    }
  }

  if (loadedLevels.length === 0) {
    errors.push(
      'No se identificaron registros válidos con claves ITER 2020 (ENTIDAD, MUN, LOC o CVEGEO).',
    );
    return {
      datasets: {},
      validation: { ok: false, warnings, errors },
      summary: {
        totalRowsProcessed: 0,
        duplicateRowsSkipped: totalDuplicates,
        excludedAggregateRows,
        levelsLoaded: [],
        indicatorCount: indicatorColumns.length,
      },
    };
  }

  if (totalDuplicates > 0) {
    warnings.push(
      `Se omitieron ${totalDuplicates.toLocaleString('es-MX')} filas duplicadas por clave geoestadística.`,
    );
  }
  if (excludedAggregateRows > 0) {
    warnings.push(
      `Se excluyeron ${excludedAggregateRows.toLocaleString('es-MX')} filas resumen especiales (LOC 9998/9999) para evitar duplicación de totales.`,
    );
  }
  if (totalConfidential > 0) {
    warnings.push(
      `Se preservaron ${totalConfidential.toLocaleString('es-MX')} celdas reservadas por confidencialidad (*) sin convertirlas a cero (0: ${totalZeros.toLocaleString('es-MX')} valores cero reales; N/D: ${totalUnavailable.toLocaleString('es-MX')}).`,
    );
  }

  return {
    datasets,
    validation: { ok: true, warnings, errors },
    summary: {
      totalRowsProcessed,
      duplicateRowsSkipped: totalDuplicates,
      excludedAggregateRows,
      levelsLoaded: loadedLevels,
      indicatorCount: indicatorColumns.length,
    },
  };
}

/**
 * Backward-compatible single-level ingestion helper.
 */
export function ingestTabularCensusFile(
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  level: TerritorialLevel,
): { dataset: LoadedTabularDataset | null; validation: DataImportValidation } {
  const bundle = ingestOfficialIterBundle(rawText, fileName, fileSizeBytes, 'manual', level);
  const dataset = bundle.datasets[level] ?? null;
  return {
    dataset,
    validation: bundle.validation,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
