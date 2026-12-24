import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  StatisticalPrecisionTuple,
  TerritorialLevel,
} from '../../types';

export const POBREZA_AVAILABLE_YEARS = [2010, 2015, 2020, 2022, 2024] as const;
export type PobrezaEditionYear = (typeof POBREZA_AVAILABLE_YEARS)[number];

export const POBREZA_CONEVAL_YEARS = [2010, 2015, 2020] as const;
export const POBREZA_INEGI_YEARS = [2022, 2024] as const;

export const DEFAULT_POBREZA_YEAR: PobrezaEditionYear = 2020;

export const POBREZA_DENOMINATOR_CODE = 'POB_REF_POB';

export const POBREZA_QUADRANT_CODES = [
  'POB_EXTREMA',
  'POB_MODERADA',
  'POB_VUL_CAR',
  'POB_VUL_ING',
  'POB_NO_POB_VUL',
] as const;

export const POBREZA_SIX_CARENCIAS_CODES = [
  'POB_IC_REZE',
  'POB_IC_SALUD',
  'POB_IC_SEGSOC',
  'POB_IC_CV',
  'POB_IC_SBV',
  'POB_IC_ALI',
] as const;

export const POBREZA_INCOME_LINE_CODES = ['POB_LPI', 'POB_LPEI'] as const;

export interface PobrezaEditionMeta {
  year: PobrezaEditionYear;
  institution: 'CONEVAL' | 'INEGI';
  institutionFull: string;
  sourceTitle: string;
  methodologyTag: string;
  officialUrl: string;
  cartographyEdition: 'mg_2020' | 'mg_2025';
  levels: TerritorialLevel[];
  hasPrecisionMetrics: boolean;
  confidenceLevelPercent: number | null;
  files: {
    entidad: string;
    municipio?: string;
  };
  counts: {
    entidad: number;
    municipio: number;
    municipioValid: number;
    municipioUnavailable: number;
  };
  nationalSummary: {
    populationRef: number;
    povertyPersons: number;
    povertyPct: number | null;
    extremePovertyPersons: number;
    extremePovertyPct: number | null;
  };
  availabilityNote: string;
}

export interface PobrezaManifest {
  moduleId: 'pobreza_carencias';
  sourceId: 'pobreza_coneval_inegi';
  title: string;
  updatedAt: string;
  defaultYear: PobrezaEditionYear;
  codes: string[];
  aggregationRule: string;
  editions: PobrezaEditionMeta[];
}

interface RawPobrezaRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName?: string;
  v: Array<number | null>;
  nd?: string[];
  /** Official 2024 INEGI percentage precision tuples: [se, ciLow95, ciHigh95, cvPercent] */
  p?: Record<string, StatisticalPrecisionTuple>;
}

interface RawPobrezaFile {
  year: PobrezaEditionYear;
  institution: 'CONEVAL' | 'INEGI';
  level: TerritorialLevel;
  codes: string[];
  national?: RawPobrezaRecord | null;
  records: RawPobrezaRecord[];
}

export interface LoadedPobrezaEdition {
  year: PobrezaEditionYear;
  meta: PobrezaEditionMeta;
  tabularByLevel: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
}

export interface PobrezaRegionalAggregate {
  indicatorCode: string;
  numeratorSum: number;
  denominatorSum: number;
  /** (Σ personas_indicador / Σ poblacion_referencia) × 100 — NEVER a sum of municipal percentages */
  weightedPercentage: number | null;
  validUnitCount: number;
  unavailableUnitCount: number;
}

export function getPobrezaInstitutionForYear(year: number): 'CONEVAL' | 'INEGI' {
  return year >= 2022 ? 'INEGI' : 'CONEVAL';
}

export function getAllowedLevelsForPobrezaYear(year: number): TerritorialLevel[] {
  // Post-2020 INEGI measurements (2022, 2024) are published ONLY at national & state levels (ENIGH).
  // Municipal poverty is officially published only for 2010, 2015, and 2020 (CONEVAL).
  if (year >= 2022) {
    return ['entidad'];
  }
  return ['entidad', 'municipio'];
}

export function getCartographicEditionForPobrezaYear(year: number): 'mg_2020' | 'mg_2025' {
  return year >= 2024 ? 'mg_2025' : 'mg_2020';
}

export function isPobrezaMunicipalAvailable(year: number): boolean {
  return year <= 2020;
}

/**
 * Builds the complete official indicator catalog for «Pobreza y carencias sociales».
 * Every poverty, deprivation, and income-line indicator stores exact absolute population
 * (`personas`) with `denominatorCode: 'POB_REF_POB'` so users can toggle seamlessly between
 * `Absolutos` (personas) and `Porcentaje (%)` AND regional percentages are always calculated
 * strictly from compatible numerators and denominators (Σ personas / Σ pob. ref. × 100).
 */
export function buildPobrezaIndicators(year: number): IndicatorDefinition[] {
  const inst = getPobrezaInstitutionForYear(year);
  const instKey: 'coneval' | 'inegi' = inst === 'INEGI' ? 'inegi' : 'coneval';
  const levels: CensusTerritorialScope[] =
    year >= 2022 ? ['nacional', 'entidad'] : ['nacional', 'entidad', 'municipio'];
  const universe =
    year >= 2022
      ? `Población total de referencia ENIGH ${year} (INEGI · Nacional y Entidad Federativa)`
      : `Población de referencia de pobreza calibrada al MCS-ENIGH / MEC ${year} (CONEVAL · Estatal y Municipal)`;

  const make = (
    code: string,
    label: string,
    shortLabel: string,
    subgroup: string,
    description: string,
    higherIsBetter = false,
  ): IndicatorDefinition => ({
    code,
    label: `${label} (${year})`,
    shortLabel,
    domain: 'pobreza_carencias',
    subgroup,
    unit: 'personas',
    format: 'integer',
    description: `${description} Fuente: ${inst} (${year}). Disponible en cantidades absolutas (personas) y porcentaje oficial sobre población de referencia.`,
    territorialLevels: levels,
    referenceUniverse: universe,
    denominatorCode: POBREZA_DENOMINATOR_CODE,
    isCatalogOfficial: true,
    higherIsBetter,
    institutionalSource: instKey,
    referenceYear: year,
  });

  return [
    make(
      'POB_POBREZA',
      'Población en situación de pobreza',
      'Pobreza multidimensional',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas con al menos una carencia social y cuyo ingreso es insuficiente para adquirir bienes y servicios de la canasta alimentaria y no alimentaria (LPI).',
    ),
    make(
      'POB_MODERADA',
      'Población en situación de pobreza moderada',
      'Pobreza moderada',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas en situación de pobreza que no se encuentran en situación de pobreza extrema.',
    ),
    make(
      'POB_EXTREMA',
      'Población en situación de pobreza extrema',
      'Pobreza extrema',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas con tres o más carencias sociales y un ingreso inferior a la Línea de Pobreza Extrema por Ingresos (canasta alimentaria).',
    ),
    make(
      'POB_VUL_CAR',
      'Población vulnerable por carencias sociales',
      'Vulnerable por carencias',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas con una o más carencias sociales cuyo ingreso es igual o superior a la Línea de Pobreza por Ingresos.',
    ),
    make(
      'POB_VUL_ING',
      'Población vulnerable por ingresos',
      'Vulnerable por ingresos',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas sin carencias sociales cuyo ingreso es inferior a la Línea de Pobreza por Ingresos.',
    ),
    make(
      'POB_NO_POB_VUL',
      'Población no pobre y no vulnerable',
      'No pobre y no vulnerable',
      'Pobreza multidimensional y vulnerabilidad',
      'Personas con ingreso igual o superior a la Línea de Pobreza por Ingresos y sin ninguna carencia social.',
      true,
    ),
    make(
      'POB_IC_REZE',
      'Rezago educativo',
      'Rezago educativo',
      'Indicadores de carencias sociales',
      'Población en edad escolar o adulta que no cuenta con la educación obligatoria conforme a los criterios normativos de la medición oficial.',
    ),
    make(
      'POB_IC_SALUD',
      'Carencia por acceso a los servicios de salud',
      'Carencia de servicios de salud',
      'Indicadores de carencias sociales',
      'Población que no cuenta con adscripción o derecho a recibir servicios médicos en instituciones públicas o privadas de salud.',
    ),
    make(
      'POB_IC_SEGSOC',
      'Carencia por acceso a la seguridad social',
      'Carencia de seguridad social',
      'Indicadores de carencias sociales',
      'Población que no disfruta de acceso efectivo a mecanismos de seguridad social laboral, pensiones o programas equivalentes conforme a la LGDS.',
    ),
    make(
      'POB_IC_CV',
      'Carencia por calidad y espacios de la vivienda',
      'Calidad y espacios de vivienda',
      'Indicadores de carencias sociales',
      'Población en viviendas con piso de tierra, techos o muros de material endeble, o en condición de hacinamiento (> 2.5 personas por cuarto).',
    ),
    make(
      'POB_IC_SBV',
      'Carencia por acceso a los servicios básicos en la vivienda',
      'Servicios básicos en vivienda',
      'Indicadores de carencias sociales',
      'Población en viviendas sin agua entubada, drenaje conectado a red/fosa, energía eléctrica o que cocina con leña/carbón sin chimenea.',
    ),
    make(
      'POB_IC_ALI',
      'Carencia por acceso a la alimentación nutritiva y de calidad',
      'Carencia de alimentación',
      'Indicadores de carencias sociales',
      'Población en hogares con grado de inseguridad alimentaria moderada o severa (o limitación en la frecuencia de consumo de alimentos).',
    ),
    make(
      'POB_PRIV_1MAS',
      'Población con al menos una carencia social',
      'Al menos 1 carencia social',
      'Privación social acumulada',
      'Población que presenta una o más de las seis carencias sociales definidas por la LGDS.',
    ),
    make(
      'POB_PRIV_3MAS',
      'Población con tres o más carencias sociales',
      '3 o más carencias sociales',
      'Privación social acumulada',
      'Población que acumula tres o más carencias sociales simultáneas (umbral de privación social extrema).',
    ),
    make(
      'POB_LPI',
      'Población con ingreso inferior a la Línea de Pobreza por Ingresos (LPI)',
      'Ingreso < LPI (total)',
      'Bienestar económico (Líneas de pobreza)',
      'Población cuyo ingreso corriente total per cápita es insuficiente para adquirir la canasta alimentaria y no alimentaria.',
    ),
    make(
      'POB_LPEI',
      'Población con ingreso inferior a la Línea de Pobreza Extrema por Ingresos (LPEI)',
      'Ingreso < LPEI (extrema)',
      'Bienestar económico (Líneas de pobreza)',
      'Población cuyo ingreso corriente total per cápita es insuficiente incluso para adquirir la canasta alimentaria básica.',
    ),
    {
      code: POBREZA_DENOMINATOR_CODE,
      label: `Población de referencia de la medición de pobreza (${year})`,
      shortLabel: 'Población de referencia',
      domain: 'pobreza_carencias',
      subgroup: 'Universo de referencia (denominador oficial)',
      unit: 'personas',
      format: 'integer',
      description:
        year >= 2022
          ? `Población total de referencia estimada en la ENIGH ${year} (INEGI) utilizada como denominador oficial para los porcentajes de pobreza y carencias sociales.`
          : `Población de referencia estadística calibrada por CONEVAL (${year}) para que la suma municipal coincida con las estimaciones estatales MCS-ENIGH/MEC. Se emplea como denominador oficial de todos los porcentajes.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: instKey,
      referenceYear: year,
    },
  ];
}

let manifestCache: PobrezaManifest | null = null;
const editionCache = new Map<PobrezaEditionYear, LoadedPobrezaEdition>();

function parseRawRecord(
  raw: RawPobrezaRecord,
  codes: string[],
  level: CensusTerritorialScope,
): {
  record: CensusRecord;
  zeroCount: number;
  unavailableCount: number;
} {
  const values: Record<string, number | null> = {};
  const cellStatuses: Record<string, 'unavailable'> = {};
  let zeroCount = 0;
  let unavailableCount = 0;

  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];
    const val = raw.v[i];
    if (typeof val === 'number' && Number.isFinite(val)) {
      values[code] = val;
      if (val === 0) zeroCount += 1;
    } else {
      values[code] = null;
      cellStatuses[code] = 'unavailable';
      unavailableCount += 1;
    }
  }

  const record: CensusRecord = {
    cvegeo: raw.cvegeo,
    cveEnt: raw.cveEnt,
    cveMun: raw.cveMun,
    name: raw.name,
    entityName: raw.entityName ?? (level === 'entidad' ? raw.name : undefined),
    level,
    values,
    cellStatuses: Object.keys(cellStatuses).length > 0 ? cellStatuses : undefined,
    precision: raw.p,
  };

  return { record, zeroCount, unavailableCount };
}

function buildLoadedDatasetFromRaw(
  rawFile: RawPobrezaFile,
  fileName: string,
  fileSizeBytes: number,
): {
  dataset: LoadedTabularDataset;
  nationalDataset?: LoadedTabularDataset;
} {
  let zeroCellCount = 0;
  let unavailableCellCount = 0;
  const records: CensusRecord[] = [];

  for (const r of rawFile.records) {
    const parsed = parseRawRecord(r, rawFile.codes, rawFile.level);
    records.push(parsed.record);
    zeroCellCount += parsed.zeroCount;
    unavailableCellCount += parsed.unavailableCount;
  }

  const dataset: LoadedTabularDataset = {
    id: `pobreza_${rawFile.year}_${rawFile.level}`,
    level: rawFile.level,
    fileName,
    fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: [...rawFile.codes],
    zeroCellCount,
    confidentialCellCount: 0,
    unavailableCellCount,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };

  let nationalDataset: LoadedTabularDataset | undefined;
  if (rawFile.national) {
    const parsedNat = parseRawRecord(rawFile.national, rawFile.codes, 'nacional');
    nationalDataset = {
      id: `pobreza_${rawFile.year}_nacional`,
      level: 'nacional',
      fileName,
      fileSizeBytes,
      loadedAtIso: dataset.loadedAtIso,
      sourceOrigin: 'hosted',
      recordCount: 1,
      detectedIndicatorCodes: [...rawFile.codes],
      zeroCellCount: parsedNat.zeroCount,
      confidentialCellCount: 0,
      unavailableCellCount: parsedNat.unavailableCount,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: [parsedNat.record],
    };
  }

  return { dataset, nationalDataset };
}

export async function loadPobrezaManifest(): Promise<PobrezaManifest> {
  if (manifestCache) return manifestCache;
  const res = await fetch('./data/pobreza/manifest.json', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`No se pudo cargar manifest de pobreza (${res.status})`);
  }
  const manifest = (await res.json()) as PobrezaManifest;
  manifestCache = manifest;
  return manifest;
}

export function getCachedPobrezaEdition(year: PobrezaEditionYear): LoadedPobrezaEdition | null {
  return editionCache.get(year) ?? null;
}

export async function loadPobrezaEdition(year: PobrezaEditionYear): Promise<LoadedPobrezaEdition> {
  const cached = editionCache.get(year);
  if (cached) return cached;

  const manifest = await loadPobrezaManifest();
  const meta = manifest.editions.find((e) => e.year === year);
  if (!meta) {
    throw new Error(`Edición de pobreza ${year} no registrada en el manifiesto oficial.`);
  }

  const tabularByLevel: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};

  // 1) Always load Entidad (+ Nacional reference embedded inside entidades.json)
  const entUrl = `./data/pobreza/${meta.files.entidad}`;
  const entRes = await fetch(entUrl);
  if (!entRes.ok) {
    throw new Error(`No se pudo cargar el archivo estatal de pobreza ${year} (${entRes.status})`);
  }
  const entText = await entRes.text();
  const entRaw = JSON.parse(entText) as RawPobrezaFile;
  const entBuilt = buildLoadedDatasetFromRaw(
    entRaw,
    `pobreza_${year}_entidades.json`,
    new Blob([entText]).size,
  );
  tabularByLevel.entidad = entBuilt.dataset;
  if (entBuilt.nationalDataset) {
    tabularByLevel.nacional = entBuilt.nationalDataset;
  }

  // 2) Load Municipio ONLY when officially published (2010, 2015, 2020 CONEVAL)
  if (meta.files.municipio) {
    const munUrl = `./data/pobreza/${meta.files.municipio}`;
    const munRes = await fetch(munUrl);
    if (!munRes.ok) {
      throw new Error(`No se pudo cargar el archivo municipal de pobreza ${year} (${munRes.status})`);
    }
    const munText = await munRes.text();
    const munRaw = JSON.parse(munText) as RawPobrezaFile;
    const munBuilt = buildLoadedDatasetFromRaw(
      munRaw,
      `pobreza_${year}_municipios.json`,
      new Blob([munText]).size,
    );
    tabularByLevel.municipio = munBuilt.dataset;
  }

  const loaded: LoadedPobrezaEdition = {
    year,
    meta,
    tabularByLevel,
  };
  editionCache.set(year, loaded);
  return loaded;
}

/**
 * Computes regional poverty/deprivation aggregates strictly from compatible numerators and denominators:
 *   weightedPercentage = (Σ personas_indicador / Σ POB_REF_POB) × 100
 * NEVER sums municipal percentages and NEVER averages percentages across unequal populations.
 */
export function computePobrezaRegionalAggregate(
  records: CensusRecord[],
  indicatorCode: string,
): PobrezaRegionalAggregate {
  let numeratorSum = 0;
  let denominatorSum = 0;
  let validUnitCount = 0;
  let unavailableUnitCount = 0;

  for (const rec of records) {
    const num = rec.values[indicatorCode];
    const den = rec.values[POBREZA_DENOMINATOR_CODE];
    if (
      typeof num === 'number' &&
      Number.isFinite(num) &&
      typeof den === 'number' &&
      Number.isFinite(den) &&
      den > 0
    ) {
      numeratorSum += num;
      denominatorSum += den;
      validUnitCount += 1;
    } else {
      unavailableUnitCount += 1;
    }
  }

  return {
    indicatorCode,
    numeratorSum,
    denominatorSum,
    weightedPercentage: denominatorSum > 0 ? (numeratorSum / denominatorSum) * 100 : null,
    validUnitCount,
    unavailableUnitCount,
  };
}

export interface PobrezaTemporalPoint {
  year: PobrezaEditionYear;
  institution: 'CONEVAL' | 'INEGI';
  persons: number | null;
  populationRef: number | null;
  percentage: number | null;
}

/**
 * Loads the official multi-year temporal evolution for a territorial unit (nacional, entidad, or municipio).
 * - For 'municipio': loads strictly CONEVAL 2010, 2015, 2020 (never fabricates 2022/2024 municipal data).
 * - For 'entidad' or 'nacional': loads CONEVAL 2010, 2015, 2020 + INEGI 2022, 2024.
 */
export async function loadPobrezaTemporalSeries(
  cvegeo: string,
  level: CensusTerritorialScope,
  indicatorCode: string,
): Promise<PobrezaTemporalPoint[]> {
  const years: readonly PobrezaEditionYear[] =
    level === 'municipio' ? POBREZA_CONEVAL_YEARS : POBREZA_AVAILABLE_YEARS;

  const editions = await Promise.all(years.map((yr) => loadPobrezaEdition(yr)));
  return editions.map((ed) => {
    const ds = ed.tabularByLevel[level];
    const rec = ds?.records.find((r) => r.cvegeo === cvegeo);
    const persons =
      rec && typeof rec.values[indicatorCode] === 'number' ? (rec.values[indicatorCode] as number) : null;
    const populationRef =
      rec && typeof rec.values[POBREZA_DENOMINATOR_CODE] === 'number'
        ? (rec.values[POBREZA_DENOMINATOR_CODE] as number)
        : null;
    const percentage =
      persons !== null && populationRef !== null && populationRef > 0
        ? (persons / populationRef) * 100
        : null;

    return {
      year: ed.year,
      institution: ed.meta.institution,
      persons,
      populationRef,
      percentage,
    };
  });
}
