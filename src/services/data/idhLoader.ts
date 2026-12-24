import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';

export const IDH_AVAILABLE_YEARS = [2010, 2015, 2020] as const;
export type IdhReferenceYear = (typeof IDH_AVAILABLE_YEARS)[number];

export interface IdhOfficialCategorySpec {
  code: 1 | 2 | 3 | 4;
  label: 'Bajo' | 'Medio' | 'Alto' | 'Muy alto';
  rangeLabel: string;
  min: number;
  max: number;
  color: string;
}

/**
 * Categorías oficiales documentadas por el PNUD (Informe de Desarrollo Humano Municipal 2010–2020).
 * Nunca se recalculan mediante cuantiles ni cortes arbitrarios.
 */
export const IDH_OFFICIAL_CATEGORIES: IdhOfficialCategorySpec[] = [
  { code: 1, label: 'Bajo', rangeLabel: '< 0.550', min: 0.0, max: 0.5499, color: '#b91c1c' },
  { code: 2, label: 'Medio', rangeLabel: '0.550 – 0.699', min: 0.55, max: 0.6999, color: '#d97706' },
  { code: 3, label: 'Alto', rangeLabel: '0.700 – 0.799', min: 0.7, max: 0.7999, color: '#0e7490' },
  { code: 4, label: 'Muy alto', rangeLabel: '≥ 0.800', min: 0.8, max: 1.0, color: '#047857' },
];

export function classifyIdhOfficialCategory(value: number | null | undefined): IdhOfficialCategorySpec | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value >= 0.8) return IDH_OFFICIAL_CATEGORIES[3];
  if (value >= 0.7) return IDH_OFFICIAL_CATEGORIES[2];
  if (value >= 0.55) return IDH_OFFICIAL_CATEGORIES[1];
  return IDH_OFFICIAL_CATEGORIES[0];
}

export interface IdhManifestEdition {
  year: IdhReferenceYear;
  institution: string;
  title: string;
  levels: TerritorialLevel[];
  codes: string[];
  hasGenderInequality: boolean;
  hasIcfm: boolean;
  counts: {
    entidad: number;
    municipio: number;
    validIdhMunicipios: number;
    oaxacaDistrictMapped: number;
  };
  nationalSummary: {
    IDH: number | null;
    IDH_SALUD: number | null;
    IDH_EDUC: number | null;
    IDH_INGRESO: number | null;
    IDG: number | null;
  };
}

export interface IdhManifest {
  sourceId: 'pnud_idh_2010_2020';
  institution: string;
  publication: string;
  officialUrl: string;
  padUrl: string;
  nationalIdgSeries: Record<string, number | null>;
  nationalIdhSeries: Record<string, number | null>;
  editions: IdhManifestEdition[];
}

interface RawIdhRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName?: string;
  v: Array<number | null>;
  oaxDist?: {
    code: string;
    name: string;
    region: string;
  };
}

interface RawIdhLevelFile {
  year: IdhReferenceYear;
  institution: string;
  level: TerritorialLevel;
  codes: string[];
  national: RawIdhRecord;
  records: RawIdhRecord[];
}

export interface LoadedIdhEditionBundle {
  year: IdhReferenceYear;
  datasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  nationalRecord: CensusRecord;
}

export interface IdhRegionalSummary {
  indicatorCode: string;
  /** Promedio ponderado por población: Σ(índice_i × Pob_i) / Σ(Pob_i). Nunca suma índices. */
  weightedMean: number | null;
  /** Media aritmética simple entre unidades con dato */
  unweightedMean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  validCount: number;
  totalUnits: number;
  populationCovered: number;
  oaxacaDistrictUnits: number;
}

export interface IdhCategoryDistributionRow {
  code: 1 | 2 | 3 | 4;
  label: 'Bajo' | 'Medio' | 'Alto' | 'Muy alto';
  rangeLabel: string;
  color: string;
  units: number;
  unitsPct: number;
  population: number;
  populationPct: number;
}

export interface IdhTemporalPoint {
  year: IdhReferenceYear;
  idh: number | null;
  categoryLabel: string | null;
  salud: number | null;
  educacion: number | null;
  ingreso: number | null;
  ictpc: number | null;
  ape: number | null;
  aee: number | null;
  idg: number | null;
  icfm: number | null;
  pob: number | null;
}

export interface IdhTemporalSeriesResult {
  cvegeo: string;
  name: string;
  level: CensusTerritorialScope;
  oaxacaDistrict?: { code: string; name: string; region: string };
  points: IdhTemporalPoint[];
  deltaIdh2010_2020: number | null;
  deltaSalud2010_2020: number | null;
  deltaEduc2010_2020: number | null;
  deltaIngreso2010_2020: number | null;
  category2010: string | null;
  category2020: string | null;
}

const manifestCache: { data: IdhManifest | null } = { data: null };
const editionCache = new Map<IdhReferenceYear, LoadedIdhEditionBundle>();

/**
 * Builds the official UNDP Mexico (PNUD) indicator catalog for a given edition year (2010, 2015, 2020).
 * Note: IDG (gender inequality) and ICFM are published at municipal level for 2020 (ICFM 2018);
 * 2010 and 2015 expose strictly the methodologically comparable IDH & subindices suite.
 */
export function buildIdhIndicators(year: IdhReferenceYear = 2020): IndicatorDefinition[] {
  const levels: CensusTerritorialScope[] = ['nacional', 'entidad', 'municipio'];
  const base: IndicatorDefinition[] = [
    {
      code: 'IDH',
      label: 'Índice de Desarrollo Humano (IDH)',
      shortLabel: 'IDH',
      domain: 'desarrollo_humano',
      subgroup: 'Índice compuesto y clasificación oficial PNUD',
      unit: 'índice (0–1)',
      format: 'index_01',
      description:
        'Media geométrica de los subíndices de salud, educación e ingreso (escala 0 a 1; valores más cercanos a 1 indican mayor desarrollo humano). Categorías oficiales PNUD: Bajo (<0.550), Medio (0.550–0.699), Alto (0.700–0.799) y Muy alto (≥0.800).',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Informe de Desarrollo Humano Municipal 2010–2020 (corte ${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_CAT',
      label: 'Categoría oficial de desarrollo humano (PNUD)',
      shortLabel: 'Categoría oficial IDH',
      domain: 'desarrollo_humano',
      subgroup: 'Índice compuesto y clasificación oficial PNUD',
      unit: 'categoría oficial PNUD',
      format: 'categorical_idh',
      description:
        'Clasificación oficial del PNUD en cuatro niveles fijos: Bajo (<0.550), Medio (0.550–0.699), Alto (0.700–0.799) y Muy alto (≥0.800). Se conserva sin recálculo por cuantiles.',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Clasificación oficial IDH (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      isOfficialGrade: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_SALUD',
      label: 'Índice de salud (Subíndice SS)',
      shortLabel: 'Índice de salud',
      domain: 'desarrollo_humano',
      subgroup: 'Dimensiones del IDH (2010–2020)',
      unit: 'índice (0–1)',
      format: 'index_01',
      description:
        'Dimensión de vida larga y saludable del IDH municipal, calculada por el PNUD a partir de la tasa de supervivencia infantil (complemento de la tasa de mortalidad infantil CONAPO).',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Subíndice de salud (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_EDUC',
      label: 'Índice de educación (Subíndice SE)',
      shortLabel: 'Índice de educación',
      domain: 'desarrollo_humano',
      subgroup: 'Dimensiones del IDH (2010–2020)',
      unit: 'índice (0–1)',
      format: 'index_01',
      description:
        'Dimensión de acceso al conocimiento del IDH municipal, que combina los años promedio de escolaridad (25+ años) y los años esperados de escolaridad (6 a 24 años).',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Subíndice de educación (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_INGRESO',
      label: 'Índice de ingreso (Subíndice SI)',
      shortLabel: 'Índice de ingreso',
      domain: 'desarrollo_humano',
      subgroup: 'Dimensiones del IDH (2010–2020)',
      unit: 'índice (0–1)',
      format: 'index_01',
      description:
        'Dimensión de nivel de vida digno del IDH municipal, basada en la transformación logarítmica del ingreso corriente total per cápita anual ajustado (PPA).',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Subíndice de ingreso (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
  ];

  const gender2020: IndicatorDefinition[] =
    year === 2020
      ? [
          {
            code: 'IDG',
            label: 'Índice de Desigualdad de Género (IDG municipal)',
            shortLabel: 'Desigualdad de género (IDG)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1; menor es mejor)',
            format: 'index_01',
            description:
              'Mide la pérdida de desarrollo humano debida a las brechas entre mujeres y hombres en salud reproductiva, empoderamiento y mercado laboral. Escala 0 (plena igualdad) a 1 (máxima desigualdad). Publicado a nivel municipal en el corte 2020.',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · IDG municipal 2020 (2,358 municipios con estimación)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: false,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
          {
            code: 'IDG_EMPOD_M',
            label: 'Índice de empoderamiento — Mujeres (IDG)',
            shortLabel: 'Empoderamiento (Mujeres)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1)',
            format: 'index_01',
            description:
              'Componente de empoderamiento femenino del IDG municipal (representación en cabildos municipales y educación media superior o superior en mujeres de 25+ años).',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · Componente IDG 2020 (Mujeres)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: true,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
          {
            code: 'IDG_EMPOD_H',
            label: 'Índice de empoderamiento — Hombres (IDG)',
            shortLabel: 'Empoderamiento (Hombres)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1)',
            format: 'index_01',
            description:
              'Componente de empoderamiento masculino del IDG municipal (representación en cabildos y escolaridad media superior o superior en hombres de 25+ años).',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · Componente IDG 2020 (Hombres)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: true,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
          {
            code: 'IDG_LAB_M',
            label: 'Índice de mercado laboral — Mujeres (IDG)',
            shortLabel: 'Mercado laboral (Mujeres)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1)',
            format: 'index_01',
            description:
              'Participación económica de las mujeres de 15 años y más utilizada en el cálculo del Índice de Desigualdad de Género municipal (PNUD 2020).',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · Componente IDG 2020 (Mujeres)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: true,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
          {
            code: 'IDG_LAB_H',
            label: 'Índice de mercado laboral — Hombres (IDG)',
            shortLabel: 'Mercado laboral (Hombres)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1)',
            format: 'index_01',
            description:
              'Participación económica de los hombres de 15 años y más utilizada en el cálculo del Índice de Desigualdad de Género municipal (PNUD 2020).',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · Componente IDG 2020 (Hombres)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: true,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
          {
            code: 'IDG_SREP_M',
            label: 'Índice de salud reproductiva — Mujeres (IDG)',
            shortLabel: 'Salud reproductiva (Mujeres)',
            domain: 'desarrollo_humano',
            subgroup: 'Desigualdad de género (PNUD 2020)',
            unit: 'índice (0–1)',
            format: 'index_01',
            description:
              'Componente de salud reproductiva femenina del IDG municipal (razón de mortalidad materna y fecundidad adolescente), PNUD México 2020.',
            territorialLevels: levels,
            referenceUniverse: 'PNUD México · Componente IDG 2020 (Mujeres)',
            denominatorCode: null,
            isCatalogOfficial: true,
            higherIsBetter: true,
            institutionalSource: 'pnud',
            referenceYear: 2020,
          },
        ]
      : [];

  const complementary: IndicatorDefinition[] = [
    {
      code: 'IDH_ICTPC',
      label: 'Ingreso corriente total per cápita mensual',
      shortLabel: 'Ingreso per cápita (MXN)',
      domain: 'desarrollo_humano',
      subgroup: 'Indicadores complementarios PNUD',
      unit: 'MXN mensuales',
      format: 'decimal',
      description:
        'Ingreso corriente total per cápita mensual estimado por el PNUD México a partir de MCS-ENIGH y censos/encuestas INEGI para la dimensión de ingreso del IDH municipal.',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Indicador complementario IDH (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_APE',
      label: 'Años promedio de escolaridad',
      shortLabel: 'Escolaridad promedio',
      domain: 'desarrollo_humano',
      subgroup: 'Indicadores complementarios PNUD',
      unit: 'años',
      format: 'decimal',
      description:
        'Años promedio de escolaridad de la población de 25 años y más empleados por el PNUD para el subíndice de educación del IDH municipal.',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Indicador complementario IDH (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
    {
      code: 'IDH_AEE',
      label: 'Años esperados de escolaridad',
      shortLabel: 'Escolaridad esperada',
      domain: 'desarrollo_humano',
      subgroup: 'Indicadores complementarios PNUD',
      unit: 'años',
      format: 'decimal',
      description:
        'Años de escolaridad que se espera curse una niña o niño al ingresar al sistema educativo (6 a 24 años), publicados por el PNUD en la base 2010–2020.',
      territorialLevels: levels,
      referenceUniverse: `PNUD México · Indicador complementario IDH (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: year,
    },
  ];

  if (year === 2020) {
    complementary.push({
      code: 'ICFM',
      label: 'Índice de Capacidades Funcionales Municipales (ICFM)',
      shortLabel: 'Capacidades funcionales (ICFM)',
      domain: 'desarrollo_humano',
      subgroup: 'Indicadores complementarios PNUD',
      unit: 'índice (0–1)',
      format: 'index_01',
      description:
        'Indicador complementario publicado en el Informe de Desarrollo Humano Municipal 2010–2020 (último corte disponible 2018) que evalúa las capacidades institucionales de los gobiernos municipales en cinco etapas de política pública.',
      territorialLevels: levels,
      referenceUniverse: 'PNUD México · ICFM (último corte publicado 2018 en Informe 2010–2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'pnud',
      referenceYear: 2018,
    });
  }

  return [...base, ...gender2020, ...complementary];
}

function hydrateRawRecord(
  raw: RawIdhRecord,
  codes: string[],
  level: CensusTerritorialScope,
): CensusRecord {
  const values: Record<string, number | null> = {};
  const cellStatuses: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'> = {};

  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];
    const val = raw.v[i];
    if (typeof val === 'number' && Number.isFinite(val)) {
      values[code] = val;
    } else {
      values[code] = null;
      cellStatuses[code] = 'unavailable';
    }
  }

  const catSpec = classifyIdhOfficialCategory(values['IDH']);

  return {
    cvegeo: raw.cvegeo,
    cveEnt: raw.cveEnt,
    cveMun: raw.cveMun,
    name: raw.name,
    entityName: raw.entityName,
    level,
    officialGradeLabel: catSpec?.label ?? null,
    oaxacaDistrict: raw.oaxDist,
    values,
    cellStatuses,
  };
}

function buildLoadedDataset(
  file: RawIdhLevelFile,
  fileName: string,
): LoadedTabularDataset {
  const records = file.records.map((r) => hydrateRawRecord(r, file.codes, file.level));
  let zeroCellCount = 0;
  let unavailableCellCount = 0;
  for (const rec of records) {
    for (const val of Object.values(rec.values)) {
      if (val === 0) zeroCellCount += 1;
    }
    if (rec.cellStatuses) {
      for (const status of Object.values(rec.cellStatuses)) {
        if (status === 'unavailable') unavailableCellCount += 1;
      }
    }
  }
  return {
    id: `pnud-idh-${file.year}-${file.level}`,
    level: file.level,
    fileName,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: file.codes,
    zeroCellCount,
    confidentialCellCount: 0,
    unavailableCellCount,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };
}

export async function loadIdhManifest(): Promise<IdhManifest> {
  if (manifestCache.data) return manifestCache.data;
  const res = await fetch('./data/idh/manifest.json');
  if (!res.ok) {
    throw new Error(`No se pudo cargar el manifiesto oficial del PNUD IDH (${res.status}).`);
  }
  const data = (await res.json()) as IdhManifest;
  manifestCache.data = data;
  return data;
}

export async function loadIdhEdition(
  year: IdhReferenceYear,
): Promise<LoadedIdhEditionBundle> {
  const cached = editionCache.get(year);
  if (cached) return cached;

  const [entRes, munRes] = await Promise.all([
    fetch(`./data/idh/${year}/entidades.json`),
    fetch(`./data/idh/${year}/municipios.json`),
  ]);

  if (!entRes.ok || !munRes.ok) {
    throw new Error(`No fue posible cargar los datos oficiales PNUD IDH ${year}.`);
  }

  const [entFile, munFile] = (await Promise.all([
    entRes.json(),
    munRes.json(),
  ])) as [RawIdhLevelFile, RawIdhLevelFile];

  const entDataset = buildLoadedDataset(entFile, `pnud_idh_${year}_entidades.json`);
  const munDataset = buildLoadedDataset(munFile, `pnud_idh_${year}_municipios.json`);
  const nationalRecord = hydrateRawRecord(entFile.national, entFile.codes, 'nacional');

  const bundle: LoadedIdhEditionBundle = {
    year,
    datasets: {
      nacional: {
        ...entDataset,
        id: `pnud-idh-${year}-nacional`,
        level: 'nacional',
        recordCount: 1,
        records: [nationalRecord],
      },
      entidad: entDataset,
      municipio: munDataset,
    },
    nationalRecord,
  };

  editionCache.set(year, bundle);
  return bundle;
}

/**
 * Computes population-weighted regional summary for any PNUD composite index or component.
 * STRICT RULE: NEVER sums municipal indices to obtain state/regional totals.
 */
export function computeIdhRegionalSummary(
  records: CensusRecord[],
  indicatorCode: string,
): IdhRegionalSummary {
  const validValues: number[] = [];
  let weightedSum = 0;
  let popSum = 0;
  let oaxacaDistrictUnits = 0;

  for (const rec of records) {
    if (rec.oaxacaDistrict) oaxacaDistrictUnits += 1;
    const val = rec.values[indicatorCode];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    validValues.push(val);
    const pop = rec.values['IDH_POB'];
    if (typeof pop === 'number' && Number.isFinite(pop) && pop > 0) {
      weightedSum += val * pop;
      popSum += pop;
    }
  }

  if (validValues.length === 0) {
    return {
      indicatorCode,
      weightedMean: null,
      unweightedMean: null,
      median: null,
      min: null,
      max: null,
      validCount: 0,
      totalUnits: records.length,
      populationCovered: 0,
      oaxacaDistrictUnits,
    };
  }

  const sorted = [...validValues].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const unweightedMean = validValues.reduce((s, v) => s + v, 0) / validValues.length;

  return {
    indicatorCode,
    weightedMean: popSum > 0 ? weightedSum / popSum : null,
    unweightedMean,
    median,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    validCount: validValues.length,
    totalUnits: records.length,
    populationCovered: popSum,
    oaxacaDistrictUnits,
  };
}

/**
 * Computes official 4-tier UNDP Human Development Category distribution across units & population.
 */
export function computeIdhCategoryDistribution(
  records: CensusRecord[],
): IdhCategoryDistributionRow[] {
  const buckets = new Map<1 | 2 | 3 | 4, { units: number; population: number }>([
    [1, { units: 0, population: 0 }],
    [2, { units: 0, population: 0 }],
    [3, { units: 0, population: 0 }],
    [4, { units: 0, population: 0 }],
  ]);

  let totalUnits = 0;
  let totalPop = 0;

  for (const rec of records) {
    const idh = rec.values['IDH'];
    const cat = classifyIdhOfficialCategory(idh);
    if (!cat) continue;
    const pop = typeof rec.values['IDH_POB'] === 'number' && rec.values['IDH_POB']! > 0
      ? rec.values['IDH_POB']!
      : 0;
    const b = buckets.get(cat.code)!;
    b.units += 1;
    b.population += pop;
    totalUnits += 1;
    totalPop += pop;
  }

  return IDH_OFFICIAL_CATEGORIES.map((cat) => {
    const b = buckets.get(cat.code)!;
    return {
      code: cat.code,
      label: cat.label,
      rangeLabel: cat.rangeLabel,
      color: cat.color,
      units: b.units,
      unitsPct: totalUnits > 0 ? (b.units / totalUnits) * 100 : 0,
      population: b.population,
      populationPct: totalPop > 0 ? (b.population / totalPop) * 100 : 0,
    };
  });
}

/**
 * Loads the methodologically comparable 2010–2015–2020 UNDP temporal series for a specific
 * municipality, state, or national reference ('00').
 */
export async function loadIdhTemporalSeries(
  cvegeo: string,
  level: CensusTerritorialScope,
): Promise<IdhTemporalSeriesResult | null> {
  const [manifest, b2010, b2015, b2020] = await Promise.all([
    loadIdhManifest(),
    loadIdhEdition(2010),
    loadIdhEdition(2015),
    loadIdhEdition(2020),
  ]);

  const bundles: LoadedIdhEditionBundle[] = [b2010, b2015, b2020];
  let resolvedName = level === 'nacional' ? 'Estados Unidos Mexicanos' : cvegeo;
  let oaxacaDistrict: { code: string; name: string; region: string } | undefined;

  const points: IdhTemporalPoint[] = bundles.map((bundle) => {
    const rec =
      level === 'nacional'
        ? bundle.nationalRecord
        : bundle.datasets[level]?.records.find((r) => r.cvegeo === cvegeo) ?? null;

    if (rec) {
      resolvedName = rec.name;
      if (rec.oaxacaDistrict) oaxacaDistrict = rec.oaxacaDistrict;
    }

    const idh = rec?.values['IDH'] ?? null;
    const cat = classifyIdhOfficialCategory(idh);
    const idgVal =
      level === 'nacional'
        ? manifest.nationalIdgSeries[String(bundle.year)] ?? rec?.values['IDG'] ?? null
        : rec?.values['IDG'] ?? null;

    return {
      year: bundle.year,
      idh,
      categoryLabel: cat?.label ?? null,
      salud: rec?.values['IDH_SALUD'] ?? null,
      educacion: rec?.values['IDH_EDUC'] ?? null,
      ingreso: rec?.values['IDH_INGRESO'] ?? null,
      ictpc: rec?.values['IDH_ICTPC'] ?? null,
      ape: rec?.values['IDH_APE'] ?? null,
      aee: rec?.values['IDH_AEE'] ?? null,
      idg: idgVal,
      icfm: rec?.values['ICFM'] ?? null,
      pob: rec?.values['IDH_POB'] ?? null,
    };
  });

  if (points.every((p) => p.idh === null)) return null;

  const p10 = points[0];
  const p20 = points[2];

  return {
    cvegeo,
    name: resolvedName,
    level,
    oaxacaDistrict,
    points,
    deltaIdh2010_2020: p10.idh !== null && p20.idh !== null ? p20.idh - p10.idh : null,
    deltaSalud2010_2020: p10.salud !== null && p20.salud !== null ? p20.salud - p10.salud : null,
    deltaEduc2010_2020: p10.educacion !== null && p20.educacion !== null ? p20.educacion - p10.educacion : null,
    deltaIngreso2010_2020: p10.ingreso !== null && p20.ingreso !== null ? p20.ingreso - p10.ingreso : null,
    category2010: p10.categoryLabel,
    category2020: p20.categoryLabel,
  };
}
