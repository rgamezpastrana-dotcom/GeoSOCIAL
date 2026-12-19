import type {
  CensusTerritorialScope,
  HostedIterAutoLoadState,
  LoadedTabularDataset,
} from '../../types';
import { ingestOfficialIterBundle } from './dataManager';

interface HostedIterManifestEntry {
  path: string;
  label?: string;
}

interface HostedIterManifest {
  files?: Array<string | HostedIterManifestEntry>;
}

const HOSTED_MANIFEST_PATH = './data/iter2020/manifest.json';

function looksLikeHtmlDocument(text: string): boolean {
  const sample = text.trimStart().slice(0, 80).toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html');
}

/**
 * Checks for official INEGI ITER 2020 CSV files pre-hosted alongside the application
 * (compatible with GitHub Pages relative paths). Never fabricates or simulates data.
 */
export async function attemptHostedIterAutoLoad(): Promise<{
  datasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  autoLoadState: HostedIterAutoLoadState;
}> {
  try {
    const manifestRes = await fetch(HOSTED_MANIFEST_PATH, { cache: 'no-store' });
    if (!manifestRes.ok) {
      return {
        datasets: {},
        autoLoadState: {
          status: 'unavailable',
          message:
            'No se encontraron archivos CSV oficiales de ITER 2020 alojados junto con la aplicación y la descarga directa desde INEGI requiere acceso manual. Descargue el archivo oficial e impórtelo desde Gestión de datos.',
          checkedManifestPath: HOSTED_MANIFEST_PATH,
          loadedFiles: [],
        },
      };
    }

    const manifestText = await manifestRes.text();
    if (looksLikeHtmlDocument(manifestText)) {
      return {
        datasets: {},
        autoLoadState: {
          status: 'unavailable',
          message:
            'No hay archivos ITER 2020 prealojados disponibles en el servidor estático. Utilice la importación manual de archivos CSV oficiales del INEGI.',
          checkedManifestPath: HOSTED_MANIFEST_PATH,
          loadedFiles: [],
        },
      };
    }

    const manifest = JSON.parse(manifestText) as HostedIterManifest;
    const entries = Array.isArray(manifest.files) ? manifest.files : [];

    if (entries.length === 0) {
      return {
        datasets: {},
        autoLoadState: {
          status: 'unavailable',
          message:
            'No hay archivos CSV oficiales ITER 2020 prealojados en ./data/iter2020/. Los archivos del INEGI no permiten descarga directa CORS desde el navegador; utilice la importación manual o coloque sus CSV oficiales en public/data/iter2020/ y regístrelos en manifest.json.',
          checkedManifestPath: HOSTED_MANIFEST_PATH,
          loadedFiles: [],
        },
      };
    }

    const mergedDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
    const loadedFiles: string[] = [];

    for (const entry of entries) {
      const relativePath = typeof entry === 'string' ? entry : entry.path;
      if (!relativePath) continue;

      const resolvedUrl = relativePath.startsWith('./')
        ? relativePath
        : `./data/iter2020/${relativePath.replace(/^\/+/, '')}`;

      const fileRes = await fetch(resolvedUrl);
      if (!fileRes.ok) continue;

      const rawText = await fileRes.text();
      if (!rawText || looksLikeHtmlDocument(rawText)) continue;

      const fileName = relativePath.split('/').pop() || relativePath;
      const result = ingestOfficialIterBundle(
        rawText,
        fileName,
        new Blob([rawText]).size,
        'hosted',
      );

      if (result.validation.ok) {
        loadedFiles.push(fileName);
        for (const [scopeKey, dataset] of Object.entries(result.datasets)) {
          const scope = scopeKey as CensusTerritorialScope;
          if (!dataset) continue;
          const existing = mergedDatasets[scope];
          if (!existing) {
            mergedDatasets[scope] = dataset;
          } else {
            // Merge without duplicating records by CVEGEO
            const seen = new Map(existing.records.map((r) => [r.cvegeo, r]));
            let duplicates = existing.duplicateRowsSkipped + dataset.duplicateRowsSkipped;
            for (const rec of dataset.records) {
              if (seen.has(rec.cvegeo)) {
                duplicates += 1;
              } else {
                seen.set(rec.cvegeo, rec);
              }
            }
            const mergedCodes = Array.from(
              new Set([...existing.detectedIndicatorCodes, ...dataset.detectedIndicatorCodes]),
            );
            mergedDatasets[scope] = {
              ...existing,
              fileName: `${existing.fileName} + ${dataset.fileName}`,
              fileSizeBytes: existing.fileSizeBytes + dataset.fileSizeBytes,
              recordCount: seen.size,
              detectedIndicatorCodes: mergedCodes,
              zeroCellCount: existing.zeroCellCount + dataset.zeroCellCount,
              confidentialCellCount:
                existing.confidentialCellCount + dataset.confidentialCellCount,
              unavailableCellCount:
                existing.unavailableCellCount + dataset.unavailableCellCount,
              suppressedCellCount:
                existing.suppressedCellCount + dataset.suppressedCellCount,
              duplicateRowsSkipped: duplicates,
              excludedAggregateRows:
                existing.excludedAggregateRows + dataset.excludedAggregateRows,
              records: Array.from(seen.values()),
            };
          }
        }
      }
    }

    if (loadedFiles.length === 0) {
      return {
        datasets: {},
        autoLoadState: {
          status: 'unavailable',
          message:
            'Se consultó ./data/iter2020/manifest.json pero no fue posible leer los archivos CSV oficiales referenciados. Utilice la importación manual.',
          checkedManifestPath: HOSTED_MANIFEST_PATH,
          loadedFiles: [],
        },
      };
    }

    return {
      datasets: mergedDatasets,
      autoLoadState: {
        status: 'loaded',
        message: `Carga automática completada desde archivos oficiales alojados (${loadedFiles.join(', ')}).`,
        checkedManifestPath: HOSTED_MANIFEST_PATH,
        loadedFiles,
      },
    };
  } catch {
    return {
      datasets: {},
      autoLoadState: {
        status: 'unavailable',
        message:
          'No fue posible cargar automáticamente archivos ITER 2020 locales. Puede utilizar la importación manual opcional en Herramientas avanzadas.',
        checkedManifestPath: HOSTED_MANIFEST_PATH,
        loadedFiles: [],
      },
    };
  }
}

/**
 * Merges two LoadedTabularDatasets of the same territorial scope without duplicating records by CVEGEO.
 * If incoming has richer indicator columns for an already-present key (e.g., full ITER CSV replacing
 * compact wscatgeo/v2 summary), incoming overwrites that key cleanly.
 */
export function mergeTabularDatasets(
  existing: LoadedTabularDataset | undefined,
  incoming: LoadedTabularDataset,
): LoadedTabularDataset {
  if (!existing) return incoming;

  const seen = new Map(existing.records.map((r) => [r.cvegeo, r]));
  let duplicates = existing.duplicateRowsSkipped + incoming.duplicateRowsSkipped;
  for (const rec of incoming.records) {
    const prev = seen.get(rec.cvegeo);
    if (prev) {
      const prevCols = Object.keys(prev.values).length;
      const nextCols = Object.keys(rec.values).length;
      if (nextCols > prevCols) {
        seen.set(rec.cvegeo, rec);
      } else {
        duplicates += 1;
      }
    } else {
      seen.set(rec.cvegeo, rec);
    }
  }

  const mergedCodes = Array.from(
    new Set([...existing.detectedIndicatorCodes, ...incoming.detectedIndicatorCodes]),
  );

  return {
    ...existing,
    fileName: existing.fileName.includes(incoming.fileName)
      ? existing.fileName
      : `${existing.fileName} + ${incoming.fileName}`,
    fileSizeBytes: existing.fileSizeBytes + incoming.fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    recordCount: seen.size,
    detectedIndicatorCodes: mergedCodes,
    zeroCellCount: existing.zeroCellCount + incoming.zeroCellCount,
    confidentialCellCount: existing.confidentialCellCount + incoming.confidentialCellCount,
    unavailableCellCount: existing.unavailableCellCount + incoming.unavailableCellCount,
    suppressedCellCount: existing.suppressedCellCount + incoming.suppressedCellCount,
    duplicateRowsSkipped: duplicates,
    excludedAggregateRows: Math.max(
      existing.excludedAggregateRows,
      incoming.excludedAggregateRows,
    ),
    records: Array.from(seen.values()),
  };
}

/**
 * Progressively loads official ITER 2020 municipal data (all ~230 census indicators)
 * for a given federal entity from ./data/iter2020/municipios/{cveEnt}.csv.
 */
export async function loadHostedMunicipalIterForEntity(
  cveEnt: string,
): Promise<LoadedTabularDataset | null> {
  const ent = cveEnt.padStart(2, '0');
  const url = `./data/iter2020/municipios/${ent}.csv`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || looksLikeHtmlDocument(text)) return null;

    const result = ingestOfficialIterBundle(
      text,
      `iter2020_municipios_${ent}.csv`,
      new Blob([text]).size,
      'hosted',
      'municipio',
    );
    return result.datasets.municipio ?? null;
  } catch {
    return null;
  }
}

/**
 * Progressively loads official ITER 2020 locality data (all ~230 census indicators)
 * for a given municipality from ./data/iter2020/localidades/{cveEnt}/{cveMun}.csv if hosted.
 */
export async function loadHostedLocalityIterForMunicipality(
  cveEnt: string,
  cveMun: string,
): Promise<LoadedTabularDataset | null> {
  const ent = cveEnt.padStart(2, '0');
  const mun = cveMun.padStart(3, '0');
  const url = `./data/iter2020/localidades/${ent}/${mun}.csv`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || looksLikeHtmlDocument(text)) return null;

    const result = ingestOfficialIterBundle(
      text,
      `iter2020_localidades_${ent}${mun}.csv`,
      new Blob([text]).size,
      'hosted',
      'localidad',
    );
    return result.datasets.localidad ?? null;
  } catch {
    return null;
  }
}

