import { FEDERAL_ENTITIES_BY_CODE, INSTITUTIONAL_SOURCES_BY_ID } from '../../config';
import type {
  CensusRecord,
  DataImportValidation,
  ExternalInstitutionalSourceId,
  ExternalSourceRecord,
  InstitutionalSourceSpec,
  LoadedExternalDataset,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';
import {
  buildEntidadKey,
  buildLocalidadKey,
  buildMunicipioKey,
} from '../cartography/geostatisticalKeys';
import { parseCsvMatrix } from './csvParser';
import { parseInegiCell } from './dataManager';

export interface ExternalSourceIngestResult {
  dataset: LoadedExternalDataset | null;
  validation: DataImportValidation;
}

export interface ExternalSourceAdapter {
  id: ExternalInstitutionalSourceId;
  spec: InstitutionalSourceSpec;
  ingestFile: (
    rawText: string,
    fileName: string,
    fileSizeBytes: number,
    targetLevel: TerritorialLevel,
    editionLabel?: string,
    sourceOrigin?: 'manual' | 'hosted',
  ) => ExternalSourceIngestResult;
  ingestCsv: (
    rawText: string,
    fileName: string,
    fileSizeBytes: number,
    targetLevel: TerritorialLevel,
    editionLabel?: string,
    sourceOrigin?: 'manual' | 'hosted',
  ) => ExternalSourceIngestResult;
  ingestJson: (
    rawText: string,
    fileName: string,
    fileSizeBytes: number,
    targetLevel: TerritorialLevel,
    editionLabel?: string,
    sourceOrigin?: 'manual' | 'hosted',
  ) => ExternalSourceIngestResult;
}

const KEY_CANDIDATES_BY_LEVEL: Record<TerritorialLevel, string[]> = {
  entidad: ['CVEGEO', 'CVE_GEO', 'CVE_ENT', 'CLAVE_ENTIDAD', 'ENTIDAD', 'ENT', 'CLAVE'],
  municipio: ['CVEGEO', 'CVE_GEO', 'CVE_MUN', 'CLAVE_MUNICIPIO', 'CVE_ENT_MUN', 'CLAVE'],
  localidad: ['CVEGEO', 'CVE_GEO', 'CVE_LOC', 'CLAVE_LOCALIDAD', 'CLAVE'],
};

const NAME_CANDIDATES = [
  'NOMGEO',
  'NOM_MUN',
  'NOM_ENT',
  'NOM_LOC',
  'MUNICIPIO',
  'ENTIDAD_FEDERATIVA',
  'LOCALIDAD',
  'NOMBRE',
  'NAME',
];

const EXTERNAL_METADATA_COLS = new Set([
  'CVEGEO',
  'CVE_GEO',
  'CVE_ENT',
  'CLAVE_ENTIDAD',
  'ENTIDAD',
  'ENT',
  'CVE_MUN',
  'CLAVE_MUNICIPIO',
  'MUN',
  'CVE_LOC',
  'CLAVE_LOCALIDAD',
  'LOC',
  'CLAVE',
  'NOMGEO',
  'NOM_ENT',
  'NOM_MUN',
  'NOM_LOC',
  'ENTIDAD_FEDERATIVA',
  'MUNICIPIO',
  'LOCALIDAD',
  'NOMBRE',
  'NAME',
  'ANIO',
  'AÑO',
  'YEAR',
  'FUENTE',
  'EDICION',
  'NIVEL',
  'LEVEL',
]);

/**
 * Normalizes a territorial key for an external row strictly preserving leading zeros:
 * - entidad: 2 digits ('01'..'32')
 * - municipio: 5 digits ('01001'..'32058')
 * - localidad: 9 digits ('010010001'..'320589997', excluding 0000/9998/9999)
 */
export function resolveExternalRowKey(
  upperRow: Record<string, string>,
  level: TerritorialLevel,
): {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
  matchedColumn: string;
} | null {
  // 1. Direct combined key column (CVEGEO, CLAVE_MUNICIPIO, etc.)
  for (const col of KEY_CANDIDATES_BY_LEVEL[level]) {
    const raw = upperRow[col];
    if (!raw) continue;
    const digits = raw.replace(/\D/g, '');
    if (!digits) continue;

    if (level === 'entidad') {
      const cveEnt = buildEntidadKey(digits);
      if (cveEnt && cveEnt !== '00' && FEDERAL_ENTITIES_BY_CODE[cveEnt]) {
        return { cvegeo: cveEnt, cveEnt, matchedColumn: col };
      }
    } else if (level === 'municipio' && digits.length >= 4 && digits.length <= 5) {
      const padded = digits.padStart(5, '0');
      const cveEnt = padded.slice(0, 2);
      const cveMun = padded.slice(2, 5);
      if (cveEnt !== '00' && cveMun !== '000' && FEDERAL_ENTITIES_BY_CODE[cveEnt]) {
        return { cvegeo: padded, cveEnt, cveMun, matchedColumn: col };
      }
    } else if (level === 'localidad' && digits.length >= 8 && digits.length <= 9) {
      const padded = digits.padStart(9, '0');
      const cveEnt = padded.slice(0, 2);
      const cveMun = padded.slice(2, 5);
      const cveLoc = padded.slice(5, 9);
      if (
        cveEnt !== '00' &&
        cveMun !== '000' &&
        cveLoc !== '0000' &&
        cveLoc !== '9998' &&
        cveLoc !== '9999' &&
        FEDERAL_ENTITIES_BY_CODE[cveEnt]
      ) {
        return { cvegeo: padded, cveEnt, cveMun, cveLoc, matchedColumn: col };
      }
    }
  }

  // 2. Split ENTIDAD + MUN (+ LOC) fallback
  const entRaw = upperRow['CVE_ENT'] ?? upperRow['ENTIDAD'] ?? upperRow['CLAVE_ENTIDAD'];
  const munRaw = upperRow['CVE_MUN'] ?? upperRow['MUN'] ?? upperRow['MUNICIPIO'];
  const locRaw = upperRow['CVE_LOC'] ?? upperRow['LOC'];

  const cveEnt = buildEntidadKey(entRaw);
  if (!cveEnt || cveEnt === '00' || !FEDERAL_ENTITIES_BY_CODE[cveEnt]) return null;

  if (level === 'entidad') {
    return { cvegeo: cveEnt, cveEnt, matchedColumn: 'CVE_ENT' };
  }
  if (level === 'municipio' && munRaw) {
    const key = buildMunicipioKey(cveEnt, munRaw);
    if (key && key.slice(2, 5) !== '000') {
      return { cvegeo: key, cveEnt, cveMun: key.slice(2, 5), matchedColumn: 'CVE_ENT+CVE_MUN' };
    }
  }
  if (level === 'localidad' && munRaw && locRaw) {
    const key = buildLocalidadKey(cveEnt, munRaw, locRaw);
    const cveLoc = key.slice(5, 9);
    if (key && cveLoc !== '0000' && cveLoc !== '9998' && cveLoc !== '9999') {
      return {
        cvegeo: key,
        cveEnt,
        cveMun: key.slice(2, 5),
        cveLoc,
        matchedColumn: 'CVE_ENT+CVE_MUN+CVE_LOC',
      };
    }
  }

  return null;
}

function buildDatasetFromNormalizedRows(params: {
  sourceId: ExternalInstitutionalSourceId;
  rows: Array<Record<string, string>>;
  candidateVarCols: string[];
  fileName: string;
  fileFormat: 'CSV' | 'JSON';
  fileSizeBytes: number;
  targetLevel: TerritorialLevel;
  editionLabel?: string;
  sourceOrigin: 'manual' | 'hosted';
  initialWarnings?: string[];
}): ExternalSourceIngestResult {
  const {
    sourceId,
    rows,
    candidateVarCols,
    fileName,
    fileFormat,
    fileSizeBytes,
    targetLevel,
    editionLabel,
    sourceOrigin,
    initialWarnings = [],
  } = params;

  const spec = INSTITUTIONAL_SOURCES_BY_ID[sourceId];
  const errors: string[] = [];
  const warnings = [...initialWarnings];

  if (!spec.interactiveTerritorialLevels.includes(targetLevel)) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [
          `El nivel territorial "${targetLevel}" no está habilitado en la fuente ${spec.acronym} (niveles permitidos: ${spec.interactiveTerritorialLevels.join(', ')}).`,
        ],
        warnings,
      },
    };
  }

  if (candidateVarCols.length === 0) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [
          `No se detectaron columnas numéricas de indicadores en ${fileName} para la fuente ${spec.acronym}.`,
        ],
        warnings,
      },
    };
  }

  const recordsMap = new Map<string, ExternalSourceRecord>();
  const detectedNumericVars = new Set<string>();
  let matchedKeyColumn = '';
  let skippedRows = 0;

  for (const upperRow of rows) {
    const keyInfo = resolveExternalRowKey(upperRow, targetLevel);
    if (!keyInfo) {
      skippedRows += 1;
      continue;
    }

    if (!matchedKeyColumn) matchedKeyColumn = keyInfo.matchedColumn;

    let name = '';
    for (const nameCol of NAME_CANDIDATES) {
      if (upperRow[nameCol]) {
        name = upperRow[nameCol];
        break;
      }
    }
    const entityMeta = FEDERAL_ENTITIES_BY_CODE[keyInfo.cveEnt];
    if (!name) {
      name =
        targetLevel === 'entidad'
          ? entityMeta?.name ?? `Entidad ${keyInfo.cveEnt}`
          : `Territorio ${keyInfo.cvegeo}`;
    }

    const values: Record<string, number | null> = {};
    const cellStatuses: Record<string, 'confidential' | 'unavailable'> = {};

    for (const col of candidateVarCols) {
      const parsed = parseInegiCell(upperRow[col]);
      if (parsed.kind === 'value' || parsed.kind === 'zero') {
        values[col] = parsed.value;
        detectedNumericVars.add(col);
      } else {
        values[col] = null;
        cellStatuses[col] = parsed.kind;
      }
    }

    recordsMap.set(keyInfo.cvegeo, {
      cvegeo: keyInfo.cvegeo,
      cveEnt: keyInfo.cveEnt,
      cveMun: keyInfo.cveMun,
      cveLoc: keyInfo.cveLoc,
      name,
      entityName: entityMeta?.name ?? upperRow['NOM_ENT'] ?? upperRow['ENTIDAD_FEDERATIVA'],
      municipalityName: upperRow['NOM_MUN'] ?? upperRow['MUNICIPIO'] ?? (targetLevel === 'municipio' ? name : undefined),
      level: targetLevel,
      sourceId,
      values,
      cellStatuses: Object.keys(cellStatuses).length > 0 ? cellStatuses : undefined,
    });
  }

  if (recordsMap.size === 0) {
    errors.push(
      `No se encontraron registros con clave geoestadística CVEGEO válida (con ceros iniciales) para el nivel "${targetLevel}" en ${fileName}.`,
    );
    return { dataset: null, validation: { ok: false, errors, warnings } };
  }

  if (skippedRows > 0) {
    warnings.push(
      `Se omitieron ${skippedRows.toLocaleString('es-MX')} filas sin clave CVEGEO válida para el nivel ${targetLevel} (p. ej. totales nacionales o notas al pie).`,
    );
  }

  const dataset: LoadedExternalDataset = {
    id: `${sourceId}-${targetLevel}-${Date.now()}`,
    sourceId,
    sourceAcronym: spec.acronym,
    sourceFullName: spec.fullName,
    institution: spec.institution,
    editionLabel: editionLabel?.trim() || `${spec.referenceYearLabel} (${fileName})`,
    level: targetLevel,
    fileName,
    fileFormat,
    fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin,
    recordCount: recordsMap.size,
    detectedVariableCodes: Array.from(detectedNumericVars),
    matchedKeyColumn,
    records: Array.from(recordsMap.values()),
  };

  return {
    dataset,
    validation: {
      ok: true,
      errors: [],
      warnings,
    },
  };
}

/**
 * Open CSV adapter for independent Mexican institutional sources (Encuesta Intercensal 2025,
 * CONEVAL, CONAPO, INEGI Censos Económicos). Strictly isolates provenance from ITER 2020
 * and validates official CVEGEO keys with leading zeros preserved.
 */
export function ingestExternalInstitutionalCsv(
  sourceId: ExternalInstitutionalSourceId,
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  targetLevel: TerritorialLevel,
  editionLabel?: string,
  sourceOrigin: 'manual' | 'hosted' = 'manual',
): ExternalSourceIngestResult {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [`El archivo ${fileName} no contiene encabezados ni filas de datos válidas.`],
        warnings: [],
      },
    };
  }

  const rawHeaders = matrix[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const upperHeaders = rawHeaders.map((h) => h.toUpperCase());
  const candidateVarCols = upperHeaders.filter((h) => h && !EXTERNAL_METADATA_COLS.has(h));

  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (!row || row.every((cell) => !cell || !cell.trim())) continue;
    const upperRow: Record<string, string> = {};
    for (let c = 0; c < upperHeaders.length; c += 1) {
      upperRow[upperHeaders[c]] = (row[c] ?? '').trim();
    }
    rows.push(upperRow);
  }

  return buildDatasetFromNormalizedRows({
    sourceId,
    rows,
    candidateVarCols,
    fileName,
    fileFormat: 'CSV',
    fileSizeBytes,
    targetLevel,
    editionLabel,
    sourceOrigin,
  });
}

/**
 * Open JSON adapter for static GitHub Pages-compatible institutional files.
 * Accepts:
 * - JSON array of flat objects: [{ CVEGEO: "04001", CONEVAL_POB_PCT: 51.2 }, ...]
 * - Object wrapper with `records`, `data`, or `rows` array, with optional nested `values` object.
 * Always preserves leading zeros in CVEGEO strings.
 */
export function ingestExternalInstitutionalJson(
  sourceId: ExternalInstitutionalSourceId,
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  targetLevel: TerritorialLevel,
  editionLabel?: string,
  sourceOrigin: 'manual' | 'hosted' = 'manual',
): ExternalSourceIngestResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [`El archivo ${fileName} no contiene JSON válido.`],
        warnings: [],
      },
    };
  }

  const rawItems: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? Array.isArray((parsed as { records?: unknown }).records)
        ? ((parsed as { records: unknown[] }).records)
        : Array.isArray((parsed as { data?: unknown }).data)
          ? ((parsed as { data: unknown[] }).data)
          : Array.isArray((parsed as { rows?: unknown }).rows)
            ? ((parsed as { rows: unknown[] }).rows)
            : []
      : [];

  if (rawItems.length === 0) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [
          `El archivo JSON ${fileName} no contiene un arreglo de registros (ni las propiedades records/data/rows).`,
        ],
        warnings: [],
      },
    };
  }

  const candidateVarSet = new Set<string>();
  const rows: Array<Record<string, string>> = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const upperRow: Record<string, string> = {};

    for (const [key, val] of Object.entries(obj)) {
      if (key === 'values' && val && typeof val === 'object' && !Array.isArray(val)) {
        for (const [vk, vv] of Object.entries(val as Record<string, unknown>)) {
          const uvk = vk.trim().toUpperCase();
          if (!uvk) continue;
          upperRow[uvk] = vv === null || vv === undefined ? '' : String(vv).trim();
          if (!EXTERNAL_METADATA_COLS.has(uvk)) candidateVarSet.add(uvk);
        }
        continue;
      }
      const uk = key.trim().toUpperCase();
      if (!uk || (val && typeof val === 'object')) continue;
      upperRow[uk] = val === null || val === undefined ? '' : String(val).trim();
      if (!EXTERNAL_METADATA_COLS.has(uk)) candidateVarSet.add(uk);
    }

    if (Object.keys(upperRow).length > 0) {
      rows.push(upperRow);
    }
  }

  return buildDatasetFromNormalizedRows({
    sourceId,
    rows,
    candidateVarCols: Array.from(candidateVarSet),
    fileName,
    fileFormat: 'JSON',
    fileSizeBytes,
    targetLevel,
    editionLabel,
    sourceOrigin,
  });
}

/**
 * Format-detecting open-file adapter supporting CSV and JSON without requiring any API key.
 */
export function ingestExternalInstitutionalFile(
  sourceId: ExternalInstitutionalSourceId,
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  targetLevel: TerritorialLevel,
  editionLabel?: string,
  sourceOrigin: 'manual' | 'hosted' = 'manual',
): ExternalSourceIngestResult {
  const lower = fileName.trim().toLowerCase();
  const trimmed = rawText.trimStart();
  const looksLikeJson =
    lower.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (looksLikeJson) {
    return ingestExternalInstitutionalJson(
      sourceId,
      rawText,
      fileName,
      fileSizeBytes,
      targetLevel,
      editionLabel,
      sourceOrigin,
    );
  }
  return ingestExternalInstitutionalCsv(
    sourceId,
    rawText,
    fileName,
    fileSizeBytes,
    targetLevel,
    editionLabel,
    sourceOrigin,
  );
}

/**
 * Adapts a provenance-isolated LoadedExternalDataset into the standard LoadedTabularDataset
 * shape keyed by normalized CVEGEO, allowing all existing map choropleths, descriptive stats,
 * charts, rankings, comparisons, and reports to work identically across any loaded source.
 */
export function convertExternalDatasetToTabular(
  external: LoadedExternalDataset,
): LoadedTabularDataset {
  let zeroCellCount = 0;
  let confidentialCellCount = 0;
  let unavailableCellCount = 0;

  const records: CensusRecord[] = external.records.map((rec) => {
    for (const val of Object.values(rec.values)) {
      if (val === 0) zeroCellCount += 1;
    }
    if (rec.cellStatuses) {
      for (const st of Object.values(rec.cellStatuses)) {
        if (st === 'confidential') confidentialCellCount += 1;
        else if (st === 'unavailable') unavailableCellCount += 1;
      }
    }
    return {
      cvegeo: rec.cvegeo,
      cveEnt: rec.cveEnt,
      cveMun: rec.cveMun,
      cveLoc: rec.cveLoc,
      name: rec.name,
      entityName: rec.entityName,
      municipalityName: rec.municipalityName,
      level: rec.level,
      values: rec.values,
      cellStatuses: rec.cellStatuses,
    };
  });

  return {
    id: external.id,
    level: external.level,
    fileName: external.fileName,
    fileSizeBytes: external.fileSizeBytes,
    loadedAtIso: external.loadedAtIso,
    sourceOrigin: external.sourceOrigin,
    recordCount: records.length,
    detectedIndicatorCodes: external.detectedVariableCodes,
    zeroCellCount,
    confidentialCellCount,
    unavailableCellCount,
    suppressedCellCount: confidentialCellCount,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };
}

function createAdapter(id: ExternalInstitutionalSourceId): ExternalSourceAdapter {
  return {
    id,
    spec: INSTITUTIONAL_SOURCES_BY_ID[id],
    ingestFile: (rawText, fileName, fileSizeBytes, targetLevel, editionLabel, sourceOrigin) =>
      ingestExternalInstitutionalFile(
        id,
        rawText,
        fileName,
        fileSizeBytes,
        targetLevel,
        editionLabel,
        sourceOrigin,
      ),
    ingestCsv: (rawText, fileName, fileSizeBytes, targetLevel, editionLabel, sourceOrigin) =>
      ingestExternalInstitutionalCsv(
        id,
        rawText,
        fileName,
        fileSizeBytes,
        targetLevel,
        editionLabel,
        sourceOrigin,
      ),
    ingestJson: (rawText, fileName, fileSizeBytes, targetLevel, editionLabel, sourceOrigin) =>
      ingestExternalInstitutionalJson(
        id,
        rawText,
        fileName,
        fileSizeBytes,
        targetLevel,
        editionLabel,
        sourceOrigin,
      ),
  };
}

/**
 * Modular adapter registry ready to integrate Encuesta Intercensal 2025, CONEVAL, CONAPO,
 * and INEGI Censos Económicos as independent, provenance-tagged CSV/JSON sources keyed by CVEGEO.
 */
export const EXTERNAL_SOURCE_ADAPTERS: Record<
  ExternalInstitutionalSourceId,
  ExternalSourceAdapter
> = {
  inegi_intercensal_2025: createAdapter('inegi_intercensal_2025'),
  coneval: createAdapter('coneval'),
  conapo: createAdapter('conapo'),
  pobreza_coneval_inegi: createAdapter('pobreza_coneval_inegi'),
  pnud_idh_2010_2020: createAdapter('pnud_idh_2010_2020'),
  inegi_historico_1990_2025: createAdapter('inegi_historico_1990_2025'),
  conapo_proyecciones_1990_2040: createAdapter('conapo_proyecciones_1990_2040'),
  conapo_migracion_2000_2020: createAdapter('conapo_migracion_2000_2020'),
  inpi_diversidad_2020: createAdapter('inpi_diversidad_2020'),
  inegi_vitales_2019_2025: createAdapter('inegi_vitales_2019_2025'),
  infraestructura_servicios_economia: createAdapter('infraestructura_servicios_economia'),
  distribucion_espacial_poblacion: createAdapter('distribucion_espacial_poblacion'),
};
