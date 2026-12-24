import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
} from '../../types';

export type ProjectionPhase = 'reconstruida' | 'proyectada';

export const PROJECTIONS_MIN_YEAR = 1990;
export const PROJECTIONS_MAX_YEAR = 2040;
export const PROJECTIONS_RECONSTRUCTED_CUTOFF = 2019;
export const PROJECTIONS_START_YEAR = 2020;

export function getProjectionPhase(year: number): ProjectionPhase {
  return year <= PROJECTIONS_RECONSTRUCTED_CUTOFF ? 'reconstruida' : 'proyectada';
}

export function getProjectionPhaseLabel(year: number): string {
  return year <= PROJECTIONS_RECONSTRUCTED_CUTOFF
    ? 'Reconstrucción demográfica (Conciliación 1950–2019)'
    : 'Proyección prospectiva (Proyecciones 2020–2070)';
}

export function getProjectionPhaseShortLabel(year: number): string {
  return year <= PROJECTIONS_RECONSTRUCTED_CUTOFF ? 'Reconstruida' : 'Proyectada';
}

export function isProjectionGrowthIndicator(code: string): boolean {
  return (
    code === 'CREC_TASA_ANUAL' ||
    code === 'CREC_ABS_ANUAL' ||
    code === 'CREC_PCT_PERIODO' ||
    code === 'CREC_TMAC_PERIODO' ||
    code === 'CREC_ABS_PERIODO'
  );
}

export interface ConapoProjectionsManifest {
  sourceId: 'conapo_proyecciones_1990_2040';
  title: string;
  shortTitle: string;
  institution: string;
  edition: string;
  officialPortalUrl: string;
  officialDatasetUrl: string;
  referenceDateNote: string;
  methodologyNote: string;
  reconstructedVsProjectedNotice: string;
  years: number[];
  minYear: number;
  maxYear: number;
  defaultYear: number;
  reconstructedCutoffYear: number;
  projectionStartYear: number;
  reconstructedRange: { from: number; to: number; label: string; basis: string };
  projectedRange: { from: number; to: number; label: string; basis: string };
  ageGroups: string[];
  ageGroupCodes: string[];
  entityCount: number;
  municipalityCount: number;
  territorialClassificationCounts: Record<string, number>;
  post2022ExcludedCvegeos: string[];
  post2022ExclusionNote: string;
  nationalMilestones: Record<
    string,
    {
      pob: number;
      hom: number;
      muj: number;
      edadMed: number | null;
      indEnv65: number | null;
      razDep: number | null;
      phase: ProjectionPhase;
    }
  >;
  officialVariables: Array<{
    code: string;
    conapoVar: string;
    label: string;
    unit: string;
  }>;
}

/**
 * Tuple layout in nacional_entidades.json:
 * [0:POB_MIT, 1:HOM_MIT, 2:MUJ_MIT, 3:POB_00_14, 4:POB_15_64, 5:POB_60_MAS, 6:POB_65_MAS,
 *  7:EDAD_MED, 8:IND_ENV_60, 9:IND_ENV_65, 10:RHM, 11:RAZ_DEP, 12:RAZ_DEP_INF, 13:RAZ_DEP_ADU]
 */
export type ConapoEntityYearTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
];

/**
 * Tuple layout in anual/mun_{year}.json:
 * Same 14 fields + [14:POR_MUN]
 */
export type ConapoMunYearTuple = [...ConapoEntityYearTuple, number | null];

export interface ConapoNacionalEntidadesFile {
  years: number[];
  ageGroups: string[];
  seriesFields: string[];
  units: Record<
    string,
    {
      cvegeo: string;
      name: string;
      series: ConapoEntityYearTuple[];
      pyramids: Array<[number[], number[]]>;
    }
  >;
}

/** [cveEnt, nomMun, estMunCode ('N'|'M'|'U'), anioCambio] */
export type ConapoMunIndexEntry = [string, string, 'N' | 'M' | 'U', number];

export interface ConapoMunicipiosIndexFile {
  fields: string[];
  estMunLabels: Record<'N' | 'M' | 'U', string>;
  municipios: Record<string, ConapoMunIndexEntry>;
}

export interface ConapoMunicipiosPobSeriesFile {
  years: number[];
  poblacion: Record<string, number[]>;
}

export interface ConapoAnnualMunFile {
  year: number;
  phase: ProjectionPhase;
  fields: string[];
  data: Record<string, ConapoMunYearTuple>;
}

export interface ConapoStatePyramidsFile {
  cveEnt: string;
  years: number[];
  ageGroups: string[];
  municipios: Record<string, Array<[number[], number[]]>>;
}

export interface ProjectionPyramidRow {
  ageLabel: string;
  groupIndex: number;
  male: number;
  female: number;
  total: number;
  malePct: number;
  femalePct: number;
}

export interface ProjectionTimeSeriesPoint {
  year: number;
  phase: ProjectionPhase;
  population: number;
  densityKm2: number | null;
  annualAbsGrowth: number | null;
  annualRatePct: number | null;
  edadMed?: number | null;
  indEnv65?: number | null;
  razDep?: number | null;
  pct0_14?: number | null;
  pct15_64?: number | null;
  pct65Mas?: number | null;
}

export interface CensusVsProjectionComparisonPoint {
  year: number;
  inegiType: 'censo' | 'conteo' | 'encuesta';
  inegiLabel: string;
  inegiPopulation: number | null;
  conapoPhase: ProjectionPhase;
  conapoPopulation: number | null;
  diffAbs: number | null;
  diffPct: number | null;
}

export interface MunicipalProjectionSummary {
  cvegeo: string;
  cveEnt: string;
  name: string;
  entityName: string;
  estMunCode: 'N' | 'M' | 'U';
  estMunLabel: string;
  anioCambio: number;
  areaKm2: number | null;
  pob1990: number;
  pob2020: number;
  pobActive: number;
  pob2040: number;
  growthFromPob: number;
  growthToPob: number;
  growthAbs: number;
  growthPct: number | null;
  growthTmac: number | null;
  densityActive: number | null;
  series: number[];
}

// Module-level caches for zero-redundancy static fetches
let manifestCache: ConapoProjectionsManifest | null = null;
let nacEntCache: ConapoNacionalEntidadesFile | null = null;
let munIndexCache: ConapoMunicipiosIndexFile | null = null;
let munPobSeriesCache: ConapoMunicipiosPobSeriesFile | null = null;
const annualMunCache = new Map<number, ConapoAnnualMunFile>();
const statePyramidCache = new Map<string, ConapoStatePyramidsFile>();

async function fetchJsonStrict<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`No se pudo cargar ${url} (HTTP ${res.status})`);
  }
  const text = await res.text();
  if (text.trimStart().startsWith('<')) {
    throw new Error(`Respuesta HTML inesperada al consultar ${url}`);
  }
  return JSON.parse(text) as T;
}

export async function loadConapoProjectionsManifest(): Promise<ConapoProjectionsManifest> {
  if (manifestCache) return manifestCache;
  manifestCache = await fetchJsonStrict<ConapoProjectionsManifest>(
    './data/proyecciones/manifest.json',
  );
  return manifestCache;
}

export async function loadConapoNacionalEntidades(): Promise<ConapoNacionalEntidadesFile> {
  if (nacEntCache) return nacEntCache;
  nacEntCache = await fetchJsonStrict<ConapoNacionalEntidadesFile>(
    './data/proyecciones/nacional_entidades.json',
  );
  return nacEntCache;
}

export async function loadConapoMunicipiosIndex(): Promise<ConapoMunicipiosIndexFile> {
  if (munIndexCache) return munIndexCache;
  munIndexCache = await fetchJsonStrict<ConapoMunicipiosIndexFile>(
    './data/proyecciones/municipios_index.json',
  );
  return munIndexCache;
}

export async function loadConapoMunicipiosPobSeries(): Promise<ConapoMunicipiosPobSeriesFile> {
  if (munPobSeriesCache) return munPobSeriesCache;
  munPobSeriesCache = await fetchJsonStrict<ConapoMunicipiosPobSeriesFile>(
    './data/proyecciones/municipios_pob_1990_2040.json',
  );
  return munPobSeriesCache;
}

export async function loadConapoAnnualMunicipios(year: number): Promise<ConapoAnnualMunFile> {
  const clamped = Math.max(PROJECTIONS_MIN_YEAR, Math.min(PROJECTIONS_MAX_YEAR, Math.round(year)));
  const cached = annualMunCache.get(clamped);
  if (cached) return cached;
  const loaded = await fetchJsonStrict<ConapoAnnualMunFile>(
    `./data/proyecciones/anual/mun_${clamped}.json`,
  );
  annualMunCache.set(clamped, loaded);
  return loaded;
}

export async function loadConapoStatePyramids(cveEnt: string): Promise<ConapoStatePyramidsFile> {
  const padded = cveEnt.padStart(2, '0');
  const cached = statePyramidCache.get(padded);
  if (cached) return cached;
  const loaded = await fetchJsonStrict<ConapoStatePyramidsFile>(
    `./data/proyecciones/piramides/ent_${padded}.json`,
  );
  statePyramidCache.set(padded, loaded);
  return loaded;
}

export function buildConapoProjectionsIndicators(
  activeYear: number,
  growthFromYear: number,
  growthToYear: number,
): IndicatorDefinition[] {
  const phaseTag = activeYear <= PROJECTIONS_RECONSTRUCTED_CUTOFF ? 'reconstruida' : 'proyectada';
  const periodLabel = `${growthFromYear}–${growthToYear}`;
  const levels: CensusTerritorialScope[] = ['nacional', 'entidad', 'municipio'];
  const universe = `CONAPO (SGCONAPO 2024) · Población ${phaseTag} a mitad de año ${activeYear} (no es conteo censal observado)`;

  return [
    {
      code: 'POB_MIT',
      label: `Población total ${phaseTag} (${activeYear})`,
      shortLabel: `Población ${activeYear}`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Volumen y sexo',
      unit: 'personas',
      format: 'integer',
      description: `Población total a mitad de año ${activeYear} (${getProjectionPhaseLabel(activeYear)}). Valor oficial publicado por CONAPO (POB_MIT_MUN).`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'HOM_MIT',
      label: `Población masculina ${phaseTag} (${activeYear})`,
      shortLabel: `Hombres ${activeYear}`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Volumen y sexo',
      unit: 'personas',
      format: 'integer',
      description: `Población masculina a mitad de año ${activeYear} publicada por CONAPO (HOM_MIT_AÑO).`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: 'POB_MIT',
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'MUJ_MIT',
      label: `Población femenina ${phaseTag} (${activeYear})`,
      shortLabel: `Mujeres ${activeYear}`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Volumen y sexo',
      unit: 'personas',
      format: 'integer',
      description: `Población femenina a mitad de año ${activeYear} publicada por CONAPO (MUJ_MIT_AÑO).`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: 'POB_MIT',
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'DENS_PROY',
      label: `Densidad poblacional ${phaseTag} (${activeYear})`,
      shortLabel: `Densidad ${activeYear}`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Distribución territorial',
      unit: 'hab./km²',
      format: 'decimal',
      description: `Densidad poblacional ${phaseTag} en ${activeYear} calculada como POB_MIT / superficie territorial geodésica WGS84 del Marco Geoestadístico INEGI.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      derivedFormula: 'POB_MIT_MUN / Superficie geodésica oficial (km²)',
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'CREC_PCT_PERIODO',
      label: `Crecimiento poblacional proyectado (${periodLabel})`,
      shortLabel: `Crecimiento % (${periodLabel})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Crecimiento demográfico',
      unit: '%',
      format: 'percentage',
      description: `Cambio porcentual acumulado de la población oficial CONAPO entre ${growthFromYear} y ${growthToYear}. Rampa divergente centrada en 0% para distinguir crecimiento y decrecimiento.`,
      territorialLevels: levels,
      referenceUniverse: `CONAPO (SGCONAPO 2024) · Periodo ${periodLabel}`,
      denominatorCode: null,
      derivedFormula: `((POB_${growthToYear} − POB_${growthFromYear}) / POB_${growthFromYear}) × 100`,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: growthToYear,
    },
    {
      code: 'CREC_TMAC_PERIODO',
      label: `Tasa media anual de crecimiento (${periodLabel})`,
      shortLabel: `TMAC % (${periodLabel})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Crecimiento demográfico',
      unit: '% anual',
      format: 'percentage',
      description: `Tasa Media Anual de Crecimiento (TMAC) entre ${growthFromYear} y ${growthToYear} sobre población a mitad de año CONAPO.`,
      territorialLevels: levels,
      referenceUniverse: `CONAPO (SGCONAPO 2024) · Periodo ${periodLabel}`,
      denominatorCode: null,
      derivedFormula: `((POB_${growthToYear} / POB_${growthFromYear})^(1 / Δt) − 1) × 100`,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: growthToYear,
    },
    {
      code: 'CREC_ABS_PERIODO',
      label: `Crecimiento absoluto proyectado (${periodLabel})`,
      shortLabel: `Δ Hab. (${periodLabel})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Crecimiento demográfico',
      unit: 'personas',
      format: 'integer',
      description: `Ganancia o pérdida neta de población (habitantes) entre ${growthFromYear} y ${growthToYear} según CONAPO.`,
      territorialLevels: levels,
      referenceUniverse: `CONAPO (SGCONAPO 2024) · Periodo ${periodLabel}`,
      denominatorCode: null,
      derivedFormula: `POB_${growthToYear} − POB_${growthFromYear}`,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: growthToYear,
    },
    {
      code: 'CREC_TASA_ANUAL',
      label: `Tasa de crecimiento interanual (${activeYear > 1990 ? `${activeYear - 1}–${activeYear}` : 'N/A'})`,
      shortLabel: `Crec. anual % (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Crecimiento demográfico',
      unit: '% anual',
      format: 'percentage',
      description: `Variación porcentual anual respecto al año inmediato anterior (${Math.max(1990, activeYear - 1)} → ${activeYear}).`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      derivedFormula: '((POB_t − POB_{t-1}) / POB_{t-1}) × 100',
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'IND_ENV_65',
      label: `Índice de envejecimiento 65+ (${activeYear})`,
      shortLabel: `Envejecimiento 65+ (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: '65+ / 100 niños 0–14',
      format: 'decimal',
      description: `Índice oficial de envejecimiento CONAPO (IND_ENV_65): personas de 65 años y más por cada 100 menores de 0 a 14 años en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'IND_ENV_60',
      label: `Índice de envejecimiento 60+ (${activeYear})`,
      shortLabel: `Envejecimiento 60+ (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: '60+ / 100 niños 0–14',
      format: 'decimal',
      description: `Índice oficial de envejecimiento CONAPO (IND_ENV_60): personas de 60 años y más por cada 100 menores de 0 a 14 años en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'RAZ_DEP',
      label: `Razón de dependencia demográfica total (${activeYear})`,
      shortLabel: `Dependencia total (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Dependencia demográfica',
      unit: 'dep. / 100 activos',
      format: 'decimal',
      description: `Razón de dependencia total CONAPO (RAZ_DEP): población de 0–14 y 65+ años por cada 100 personas de 15–64 años en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'RAZ_DEP_INF',
      label: `Razón de dependencia infantil (${activeYear})`,
      shortLabel: `Dep. infantil (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Dependencia demográfica',
      unit: 'niños / 100 activos',
      format: 'decimal',
      description: `Razón de dependencia infantil CONAPO (RAZ_DEP_INF): población de 0–14 años por cada 100 personas de 15–64 años en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'RAZ_DEP_ADU',
      label: `Razón de dependencia adulta (${activeYear})`,
      shortLabel: `Dep. adulta (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Dependencia demográfica',
      unit: '65+ / 100 activos',
      format: 'decimal',
      description: `Razón de dependencia adulta mayor CONAPO (RAZ_DEP_ADU): población de 65+ años por cada 100 personas de 15–64 años en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'EDAD_MED',
      label: `Edad mediana de la población (${activeYear})`,
      shortLabel: `Edad mediana (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: 'años',
      format: 'decimal',
      description: `Edad mediana oficial CONAPO (EDAD_MED) en ${activeYear}: edad que divide a la población en dos mitades iguales.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'RHM',
      label: `Relación hombres–mujeres (${activeYear})`,
      shortLabel: `Relación H/M (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Volumen y sexo',
      unit: 'hombres / 100 mujeres',
      format: 'decimal',
      description: `Relación oficial hombres–mujeres CONAPO (RHM) en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'PCT_00_14',
      label: `Porcentaje de población de 0 a 14 años (${activeYear})`,
      shortLabel: `% 0–14 años (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: '%',
      format: 'percentage',
      description: `Participación porcentual del grupo de 0 a 14 años respecto a POB_MIT en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'PCT_15_64',
      label: `Porcentaje de población de 15 a 64 años (${activeYear})`,
      shortLabel: `% 15–64 años (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: '%',
      format: 'percentage',
      description: `Participación porcentual de la población en edad laboral (15 a 64 años) en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'PCT_65_MAS',
      label: `Porcentaje de población de 65 años y más (${activeYear})`,
      shortLabel: `% 65+ años (${activeYear})`,
      domain: 'proyecciones_demograficas',
      subgroup: 'Estructura etaria y envejecimiento',
      unit: '%',
      format: 'percentage',
      description: `Participación porcentual de personas mayores de 65 años y más en ${activeYear}.`,
      territorialLevels: levels,
      referenceUniverse: universe,
      denominatorCode: null,
      isDerived: true,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
  ];
}

function computeGrowthMetrics(
  pobSeries: number[],
  activeYear: number,
  growthFromYear: number,
  growthToYear: number,
) {
  const yi = activeYear - PROJECTIONS_MIN_YEAR;
  const fromIdx = Math.max(0, Math.min(50, growthFromYear - PROJECTIONS_MIN_YEAR));
  const toIdx = Math.max(0, Math.min(50, growthToYear - PROJECTIONS_MIN_YEAR));
  const pobNow = pobSeries[yi] ?? 0;
  const pobPrev = yi > 0 ? (pobSeries[yi - 1] ?? 0) : null;
  const pobFrom = pobSeries[fromIdx] ?? 0;
  const pobTo = pobSeries[toIdx] ?? 0;
  const dt = growthToYear - growthFromYear;

  const crecAbsAnual = pobPrev !== null ? pobNow - pobPrev : null;
  const crecTasaAnual =
    pobPrev !== null && pobPrev > 0 ? Number((((pobNow - pobPrev) / pobPrev) * 100).toFixed(3)) : null;

  const crecAbsPeriodo = dt > 0 ? pobTo - pobFrom : null;
  const crecPctPeriodo =
    dt > 0 && pobFrom > 0 ? Number((((pobTo - pobFrom) / pobFrom) * 100).toFixed(2)) : null;
  const crecTmacPeriodo =
    dt > 0 && pobFrom > 0 && pobTo > 0
      ? Number(((Math.pow(pobTo / pobFrom, 1 / dt) - 1) * 100).toFixed(3))
      : null;

  return {
    crecAbsAnual,
    crecTasaAnual,
    crecAbsPeriodo,
    crecPctPeriodo,
    crecTmacPeriodo,
  };
}

function buildRecordValuesFromTuple(
  tuple: ConapoEntityYearTuple | ConapoMunYearTuple,
  areaKm2: number | null,
  growth: ReturnType<typeof computeGrowthMetrics>,
): Record<string, number | null> {
  const [
    pob,
    hom,
    muj,
    p0_14,
    p15_64,
    p60m,
    p65m,
    edadMed,
    indEnv60,
    indEnv65,
    rhm,
    razDep,
    razDepInf,
    razDepAdu,
  ] = tuple;

  const densProy = areaKm2 && areaKm2 > 0 ? Number((pob / areaKm2).toFixed(2)) : null;
  const pct0_14 = pob > 0 ? Number(((p0_14 / pob) * 100).toFixed(2)) : null;
  const pct15_64 = pob > 0 ? Number(((p15_64 / pob) * 100).toFixed(2)) : null;
  const pct65m = pob > 0 ? Number(((p65m / pob) * 100).toFixed(2)) : null;

  return {
    POB_MIT: pob,
    HOM_MIT: hom,
    MUJ_MIT: muj,
    POB_00_14: p0_14,
    POB_15_64: p15_64,
    POB_60_MAS: p60m,
    POB_65_MAS: p65m,
    EDAD_MED: edadMed,
    IND_ENV_60: indEnv60,
    IND_ENV_65: indEnv65,
    RHM: rhm,
    RAZ_DEP: razDep,
    RAZ_DEP_INF: razDepInf,
    RAZ_DEP_ADU: razDepAdu,
    DENS_PROY: densProy,
    PCT_00_14: pct0_14,
    PCT_15_64: pct15_64,
    PCT_65_MAS: pct65m,
    CREC_ABS_ANUAL: growth.crecAbsAnual,
    CREC_TASA_ANUAL: growth.crecTasaAnual,
    CREC_ABS_PERIODO: growth.crecAbsPeriodo,
    CREC_PCT_PERIODO: growth.crecPctPeriodo,
    CREC_TMAC_PERIODO: growth.crecTmacPeriodo,
    POR_MUN: tuple.length >= 15 ? (tuple[14] as number | null) : null,
  };
}

export function buildProjectionsTabularDatasets(params: {
  activeYear: number;
  growthFromYear: number;
  growthToYear: number;
  nacEnt: ConapoNacionalEntidadesFile;
  munIndex: ConapoMunicipiosIndexFile | null;
  munPobSeries: ConapoMunicipiosPobSeriesFile | null;
  annualMun: ConapoAnnualMunFile | null;
  entityAreasKm2?: Record<string, { areaKm2: number }>;
  municipalityAreasKm2?: Record<string, { areaKm2: number }>;
}): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const {
    activeYear,
    growthFromYear,
    growthToYear,
    nacEnt,
    munIndex,
    munPobSeries,
    annualMun,
    entityAreasKm2,
    municipalityAreasKm2,
  } = params;

  const yi = Math.max(0, Math.min(50, activeYear - PROJECTIONS_MIN_YEAR));
  const detectedCodes = [
    'POB_MIT',
    'HOM_MIT',
    'MUJ_MIT',
    'DENS_PROY',
    'CREC_PCT_PERIODO',
    'CREC_TMAC_PERIODO',
    'CREC_ABS_PERIODO',
    'CREC_TASA_ANUAL',
    'IND_ENV_65',
    'IND_ENV_60',
    'RAZ_DEP',
    'RAZ_DEP_INF',
    'RAZ_DEP_ADU',
    'EDAD_MED',
    'RHM',
    'PCT_00_14',
    'PCT_15_64',
    'PCT_65_MAS',
  ];

  const makeDataset = (
    level: CensusTerritorialScope,
    records: CensusRecord[],
    fileName: string,
  ): LoadedTabularDataset => ({
    id: `conapo_proy_${level}_${activeYear}_${growthFromYear}_${growthToYear}`,
    level,
    fileName,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: detectedCodes,
    zeroCellCount: 0,
    confidentialCellCount: 0,
    unavailableCellCount: 0,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  });

  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};

  // National
  const natUnit = nacEnt.units['00'];
  if (natUnit && natUnit.series[yi]) {
    const natSeriesPob = natUnit.series.map((t) => t[0]);
    const totalMexicoAreaKm2 = entityAreasKm2
      ? Object.values(entityAreasKm2).reduce((acc, item) => acc + (item.areaKm2 || 0), 0)
      : null;
    const growth = computeGrowthMetrics(natSeriesPob, activeYear, growthFromYear, growthToYear);
    result.nacional = makeDataset(
      'nacional',
      [
        {
          cvegeo: '00',
          cveEnt: '00',
          name: 'Estados Unidos Mexicanos',
          level: 'nacional',
          values: buildRecordValuesFromTuple(natUnit.series[yi], totalMexicoAreaKm2, growth),
        },
      ],
      `CONAPO Proyecciones ${activeYear} (Nacional)`,
    );
  }

  // Entidades
  const entRecords: CensusRecord[] = [];
  for (const [cveEnt, unit] of Object.entries(nacEnt.units)) {
    if (cveEnt === '00' || !unit.series[yi]) continue;
    const entSeriesPob = unit.series.map((t) => t[0]);
    const areaKm2 = entityAreasKm2?.[cveEnt]?.areaKm2 ?? null;
    const growth = computeGrowthMetrics(entSeriesPob, activeYear, growthFromYear, growthToYear);
    entRecords.push({
      cvegeo: cveEnt,
      cveEnt,
      name: unit.name,
      entityName: unit.name,
      level: 'entidad',
      values: buildRecordValuesFromTuple(unit.series[yi], areaKm2, growth),
    });
  }
  entRecords.sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
  result.entidad = makeDataset(
    'entidad',
    entRecords,
    `CONAPO Proyecciones ${activeYear} (32 Entidades)`,
  );

  // Municipios (2,475)
  if (munIndex && munPobSeries) {
    const munRecords: CensusRecord[] = [];
    for (const [cvegeo, entry] of Object.entries(munIndex.municipios)) {
      const [cveEnt, nomMun] = entry;
      const pobSeries = munPobSeries.poblacion[cvegeo];
      if (!pobSeries) continue;
      const areaKm2 = municipalityAreasKm2?.[cvegeo]?.areaKm2 ?? null;
      const growth = computeGrowthMetrics(pobSeries, activeYear, growthFromYear, growthToYear);
      const entityName = nacEnt.units[cveEnt]?.name ?? cveEnt;

      const tuple = annualMun?.data[cvegeo];
      let values: Record<string, number | null>;
      if (tuple) {
        values = buildRecordValuesFromTuple(tuple, areaKm2, growth);
      } else {
        // Fallback while annual detail file finishes fetching: exact POB_MIT + density + growth immediately ready!
        const pob = pobSeries[yi] ?? 0;
        values = {
          POB_MIT: pob,
          HOM_MIT: null,
          MUJ_MIT: null,
          DENS_PROY: areaKm2 && areaKm2 > 0 ? Number((pob / areaKm2).toFixed(2)) : null,
          CREC_ABS_ANUAL: growth.crecAbsAnual,
          CREC_TASA_ANUAL: growth.crecTasaAnual,
          CREC_ABS_PERIODO: growth.crecAbsPeriodo,
          CREC_PCT_PERIODO: growth.crecPctPeriodo,
          CREC_TMAC_PERIODO: growth.crecTmacPeriodo,
          IND_ENV_65: null,
          IND_ENV_60: null,
          RAZ_DEP: null,
          RAZ_DEP_INF: null,
          RAZ_DEP_ADU: null,
          EDAD_MED: null,
          RHM: null,
          PCT_00_14: null,
          PCT_15_64: null,
          PCT_65_MAS: null,
        };
      }

      munRecords.push({
        cvegeo,
        cveEnt,
        cveMun: cvegeo.slice(2, 5),
        name: nomMun,
        entityName,
        municipalityName: nomMun,
        level: 'municipio',
        values,
      });
    }
    munRecords.sort((a, b) => a.cvegeo.localeCompare(b.cvegeo));
    result.municipio = makeDataset(
      'municipio',
      munRecords,
      `CONAPO Proyecciones ${activeYear} (2,475 Municipios)`,
    );
  }

  return result;
}

export function extractUnitProjectionTimeSeries(params: {
  cvegeo: string;
  level: CensusTerritorialScope;
  nacEnt: ConapoNacionalEntidadesFile | null;
  munPobSeries: ConapoMunicipiosPobSeriesFile | null;
  areaKm2: number | null;
}): ProjectionTimeSeriesPoint[] {
  const { cvegeo, level, nacEnt, munPobSeries, areaKm2 } = params;

  if ((level === 'nacional' || level === 'entidad') && nacEnt) {
    const key = level === 'nacional' ? '00' : cvegeo.padStart(2, '0');
    const unit = nacEnt.units[key];
    if (!unit) return [];
    return nacEnt.years.map((year, yi) => {
      const t = unit.series[yi];
      const prev = yi > 0 ? unit.series[yi - 1][0] : null;
      const pob = t[0];
      return {
        year,
        phase: getProjectionPhase(year),
        population: pob,
        densityKm2: areaKm2 && areaKm2 > 0 ? Number((pob / areaKm2).toFixed(2)) : null,
        annualAbsGrowth: prev !== null ? pob - prev : null,
        annualRatePct: prev !== null && prev > 0 ? Number((((pob - prev) / prev) * 100).toFixed(3)) : null,
        edadMed: t[7],
        indEnv65: t[9],
        razDep: t[11],
        pct0_14: pob > 0 ? Number(((t[3] / pob) * 100).toFixed(2)) : null,
        pct15_64: pob > 0 ? Number(((t[4] / pob) * 100).toFixed(2)) : null,
        pct65Mas: pob > 0 ? Number(((t[6] / pob) * 100).toFixed(2)) : null,
      };
    });
  }

  if (level === 'municipio' && munPobSeries) {
    const pobArr = munPobSeries.poblacion[cvegeo];
    if (!pobArr) return [];
    return munPobSeries.years.map((year, yi) => {
      const pob = pobArr[yi];
      const prev = yi > 0 ? pobArr[yi - 1] : null;
      return {
        year,
        phase: getProjectionPhase(year),
        population: pob,
        densityKm2: areaKm2 && areaKm2 > 0 ? Number((pob / areaKm2).toFixed(2)) : null,
        annualAbsGrowth: prev !== null ? pob - prev : null,
        annualRatePct: prev !== null && prev > 0 ? Number((((pob - prev) / prev) * 100).toFixed(3)) : null,
      };
    });
  }

  return [];
}

export function extractUnitPyramid(params: {
  cvegeo: string;
  level: CensusTerritorialScope;
  year: number;
  nacEnt: ConapoNacionalEntidadesFile | null;
  statePyramids: ConapoStatePyramidsFile | null;
}): ProjectionPyramidRow[] {
  const { cvegeo, level, year, nacEnt, statePyramids } = params;
  const yi = Math.max(0, Math.min(50, year - PROJECTIONS_MIN_YEAR));

  let pair: [number[], number[]] | null = null;
  let ageGroups: string[] = [];

  if ((level === 'nacional' || level === 'entidad') && nacEnt) {
    const key = level === 'nacional' ? '00' : cvegeo.padStart(2, '0');
    const unit = nacEnt.units[key];
    if (unit && unit.pyramids[yi]) {
      pair = unit.pyramids[yi];
      ageGroups = nacEnt.ageGroups;
    }
  } else if (level === 'municipio' && statePyramids) {
    const munPyrs = statePyramids.municipios[cvegeo];
    if (munPyrs && munPyrs[yi]) {
      pair = munPyrs[yi];
      ageGroups = statePyramids.ageGroups;
    }
  }

  if (!pair || ageGroups.length === 0) return [];
  const [males, females] = pair;
  const grandTotal =
    males.reduce((a, b) => a + b, 0) + females.reduce((a, b) => a + b, 0);

  return ageGroups.map((ageLabel, idx) => {
    const male = males[idx] ?? 0;
    const female = females[idx] ?? 0;
    const total = male + female;
    return {
      ageLabel,
      groupIndex: idx,
      male,
      female,
      total,
      malePct: grandTotal > 0 ? (male / grandTotal) * 100 : 0,
      femalePct: grandTotal > 0 ? (female / grandTotal) * 100 : 0,
    };
  });
}

export function buildMunicipalProjectionSummaries(params: {
  activeYear: number;
  growthFromYear: number;
  growthToYear: number;
  nacEnt: ConapoNacionalEntidadesFile;
  munIndex: ConapoMunicipiosIndexFile;
  munPobSeries: ConapoMunicipiosPobSeriesFile;
  municipalityAreasKm2?: Record<string, { areaKm2: number }>;
  filterEntityCode?: string | null;
}): MunicipalProjectionSummary[] {
  const {
    activeYear,
    growthFromYear,
    growthToYear,
    nacEnt,
    munIndex,
    munPobSeries,
    municipalityAreasKm2,
    filterEntityCode,
  } = params;

  const yi = Math.max(0, Math.min(50, activeYear - PROJECTIONS_MIN_YEAR));
  const fromIdx = Math.max(0, Math.min(50, growthFromYear - PROJECTIONS_MIN_YEAR));
  const toIdx = Math.max(0, Math.min(50, growthToYear - PROJECTIONS_MIN_YEAR));
  const dt = growthToYear - growthFromYear;

  const out: MunicipalProjectionSummary[] = [];
  for (const [cvegeo, entry] of Object.entries(munIndex.municipios)) {
    const [cveEnt, nomMun, estMunCode, anioCambio] = entry;
    if (filterEntityCode && cveEnt !== filterEntityCode) continue;
    const series = munPobSeries.poblacion[cvegeo];
    if (!series) continue;
    const areaKm2 = municipalityAreasKm2?.[cvegeo]?.areaKm2 ?? null;
    const pobFrom = series[fromIdx] ?? 0;
    const pobTo = series[toIdx] ?? 0;
    const pobActive = series[yi] ?? 0;

    out.push({
      cvegeo,
      cveEnt,
      name: nomMun,
      entityName: nacEnt.units[cveEnt]?.name ?? cveEnt,
      estMunCode,
      estMunLabel: munIndex.estMunLabels[estMunCode] ?? estMunCode,
      anioCambio,
      areaKm2,
      pob1990: series[0] ?? 0,
      pob2020: series[30] ?? 0,
      pobActive,
      pob2040: series[50] ?? 0,
      growthFromPob: pobFrom,
      growthToPob: pobTo,
      growthAbs: pobTo - pobFrom,
      growthPct: dt > 0 && pobFrom > 0 ? Number((((pobTo - pobFrom) / pobFrom) * 100).toFixed(2)) : null,
      growthTmac:
        dt > 0 && pobFrom > 0 && pobTo > 0
          ? Number(((Math.pow(pobTo / pobFrom, 1 / dt) - 1) * 100).toFixed(3))
          : null,
      densityActive: areaKm2 && areaKm2 > 0 ? Number((pobActive / areaKm2).toFixed(2)) : null,
      series,
    });
  }

  return out;
}
