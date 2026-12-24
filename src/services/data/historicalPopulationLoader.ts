export interface HistoricalCensusSourceSpec {
  year: number;
  label: string;
  shortLabel: string;
  url: string;
}

export interface HistoricalPopulationSummary {
  version: string;
  generatedAt: string;
  years: number[];
  defaultFromYear: number;
  defaultToYear: number;
  sources: HistoricalCensusSourceSpec[];
  methodologyNote: string;
  comparabilityStats: {
    totalMunicipalities2020: number;
    comparable2010To2020: number;
    comparable2000To2020: number;
    without2010Record: number;
  };
  national: Record<string, number | null>;
  states: Record<string, Record<string, number | null>>;
}

export interface StateMunicipalHistoricalFile {
  cveEnt: string;
  years: number[];
  municipalities: Record<string, Record<string, number | null>>;
}

/**
 * Normalized lookup: `CVEGEO -> { [year]: officialPOBTOT | null }`
 * Keys: '00' (national), '01'..'32' (states), '01001'.. (5-digit municipalities).
 */
export type HistoricalPopulationLookup = Record<string, Record<number, number | null>>;

let summaryPromise: Promise<HistoricalPopulationSummary | null> | null = null;
const municipalCache = new Map<string, Promise<StateMunicipalHistoricalFile | null>>();

export function loadHistoricalPopulationSummary(): Promise<HistoricalPopulationSummary | null> {
  if (!summaryPromise) {
    summaryPromise = fetch('./data/series/poblacion_historica.json')
      .then((res) => (res.ok ? (res.json() as Promise<HistoricalPopulationSummary>) : null))
      .catch(() => null);
  }
  return summaryPromise;
}

export function loadStateMunicipalHistoricalPopulation(
  cveEnt: string,
): Promise<StateMunicipalHistoricalFile | null> {
  const cleanEnt = String(cveEnt || '').trim().padStart(2, '0');
  if (!/^\d{2}$/.test(cleanEnt) || cleanEnt === '00') {
    return Promise.resolve(null);
  }
  if (!municipalCache.has(cleanEnt)) {
    const req = fetch(`./data/series/municipios/${cleanEnt}.json`)
      .then((res) => (res.ok ? (res.json() as Promise<StateMunicipalHistoricalFile>) : null))
      .catch(() => null);
    municipalCache.set(cleanEnt, req);
  }
  return municipalCache.get(cleanEnt)!;
}

function normalizeYearRecord(raw: Record<string, number | null> | undefined): Record<number, number | null> {
  const out: Record<number, number | null> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    const yr = Number(k);
    if (Number.isFinite(yr)) {
      out[yr] = typeof v === 'number' && Number.isFinite(v) ? v : null;
    }
  }
  return out;
}

export function buildHistoricalPopulationLookup(
  summary: HistoricalPopulationSummary | null,
  loadedMunicipalFiles: Record<string, StateMunicipalHistoricalFile>,
): HistoricalPopulationLookup {
  const lookup: HistoricalPopulationLookup = {};

  if (summary) {
    lookup['00'] = normalizeYearRecord(summary.national);
    for (const [cveEnt, series] of Object.entries(summary.states || {})) {
      lookup[cveEnt] = normalizeYearRecord(series);
    }
  }

  for (const file of Object.values(loadedMunicipalFiles)) {
    if (!file?.municipalities) continue;
    for (const [cveMun, series] of Object.entries(file.municipalities)) {
      lookup[cveMun] = normalizeYearRecord(series);
    }
  }

  return lookup;
}
