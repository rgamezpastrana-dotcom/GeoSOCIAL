import { FEDERAL_ENTITIES_BY_CODE, INSTITUTIONAL_SOURCES_BY_ID } from '../../config';
import type {
  DataImportValidation,
  ExternalInstitutionalSourceId,
  ExternalSourceRecord,
  InstitutionalSourceSpec,
  LoadedExternalDataset,
  TerritorialLevel,
} from '../../types';
import { buildEntidadKey, buildLocalidadKey, buildMunicipioKey } from '../cartography/geostatisticalKeys';
import { parseCsvMatrix } from './csvParser';
import { parseInegiCell } from './dataManager';

export interface ExternalSourceIngestResult {
  dataset: LoadedExternalDataset | null;
  validation: DataImportValidation;
}

export interface ExternalSourceAdapter {
  id: ExternalInstitutionalSourceId;
  spec: InstitutionalSourceSpec;
  ingestCsv: (
    rawText: string,
    fileName: string,
    fileSizeBytes: number,
    targetLevel: TerritorialLevel,
    editionLabel?: string,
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
  'ANIO',
  'AÑO',
  'YEAR',
  'FUENTE',
  'EDICION',
]);

function resolveExternalRowKey(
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

/**
 * Generic CSV adapter for independent Mexican institutional sources (CONEVAL, CONAPO,
 * INEGI Censos Económicos). Strictly isolates provenance from ITER 2020 and validates
 * official CVEGEO keys with leading zeros preserved.
 */
export function ingestExternalInstitutionalCsv(
  sourceId: ExternalInstitutionalSourceId,
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  targetLevel: TerritorialLevel,
  editionLabel?: string,
): ExternalSourceIngestResult {
  const spec = INSTITUTIONAL_SOURCES_BY_ID[sourceId];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!spec.supportedTerritorialLevels.includes(targetLevel)) {
    warnings.push(
      `Nota: ${spec.acronym} habitualmente publica estadísticas a nivel ${spec.supportedTerritorialLevels.join(', ')}; se validará la clave geoestadística para el nivel ${targetLevel}.`,
    );
  }

  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [`El archivo ${fileName} no contiene encabezados ni filas de datos válidas.`],
        warnings,
      },
    };
  }

  const rawHeaders = matrix[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const upperHeaders = rawHeaders.map((h) => h.toUpperCase());

  const candidateVarCols = upperHeaders.filter((h) => h && !EXTERNAL_METADATA_COLS.has(h));
  if (candidateVarCols.length === 0) {
    return {
      dataset: null,
      validation: {
        ok: false,
        errors: [
          `No se detectaron columnas numéricas de indicadores en ${fileName} para la fuente independiente ${spec.acronym}.`,
        ],
        warnings,
      },
    };
  }

  const recordsMap = new Map<string, ExternalSourceRecord>();
  const detectedNumericVars = new Set<string>();
  let matchedKeyColumn = '';
  let skippedRows = 0;

  for (let r = 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (!row || row.every((cell) => !cell || !cell.trim())) continue;

    const upperRow: Record<string, string> = {};
    for (let c = 0; c < upperHeaders.length; c += 1) {
      upperRow[upperHeaders[c]] = (row[c] ?? '').trim();
    }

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
    if (!name) {
      name =
        targetLevel === 'entidad'
          ? FEDERAL_ENTITIES_BY_CODE[keyInfo.cveEnt]?.name ?? `Entidad ${keyInfo.cveEnt}`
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
      level: targetLevel,
      sourceId,
      values,
      cellStatuses: Object.keys(cellStatuses).length > 0 ? cellStatuses : undefined,
    });
  }

  if (recordsMap.size === 0) {
    errors.push(
      `No se encontraron registros con clave geoestadística CVEGEO válida para el nivel "${targetLevel}" en ${fileName}.`,
    );
    return { dataset: null, validation: { ok: false, errors, warnings } };
  }

  if (skippedRows > 0) {
    warnings.push(
      `Se omitieron ${skippedRows.toLocaleString('es-MX')} filas sin clave CVEGEO válida para el nivel ${targetLevel} (p. ej. encabezados secundarios, totales nacionales o notas al pie).`,
    );
  }

  const dataset: LoadedExternalDataset = {
    id: `${sourceId}-${targetLevel}-${Date.now()}`,
    sourceId,
    sourceAcronym: spec.acronym,
    sourceFullName: spec.fullName,
    institution: spec.institution,
    editionLabel: editionLabel?.trim() || `Archivo institucional (${fileName})`,
    level: targetLevel,
    fileName,
    fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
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

function createAdapter(id: ExternalInstitutionalSourceId): ExternalSourceAdapter {
  return {
    id,
    spec: INSTITUTIONAL_SOURCES_BY_ID[id],
    ingestCsv: (rawText, fileName, fileSizeBytes, targetLevel, editionLabel) =>
      ingestExternalInstitutionalCsv(id, rawText, fileName, fileSizeBytes, targetLevel, editionLabel),
  };
}

/**
 * Modular adapter registry ready to integrate CONEVAL, CONAPO, and INEGI Censos Económicos
 * as independent, provenance-tagged data sources keyed by official CVEGEO.
 */
export const EXTERNAL_SOURCE_ADAPTERS: Record<
  ExternalInstitutionalSourceId,
  ExternalSourceAdapter
> = {
  coneval: createAdapter('coneval'),
  conapo: createAdapter('conapo'),
  inegi_censos_economicos: createAdapter('inegi_censos_economicos'),
};
