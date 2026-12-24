import type {
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';

export type VitalesYear = 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025;
export const VITALES_YEARS: VitalesYear[] = [2019, 2020, 2021, 2022, 2023, 2024, 2025];

export type VitalesGeoBasis = 'residencia' | 'ocurrencia' | 'registro';
export type VitalesTimeBasis = 'registro' | 'ocurrencia';
export type VitalesSexFilter = 'total' | 'hombres' | 'mujeres';
export type VitalesAgeFilter = 'all' | 'infantil' | '00_14' | '15_64' | '65_mas';

export type RateStabilityTier = 'stable' | 'moderate' | 'unstable';

export interface VitalRateStabilityInfo {
  tier: RateStabilityTier;
  label: string;
  shortLabel: string;
  rsePercent: number | null;
  events: number;
  population: number | null;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  recommendation: string;
}

export interface VitalCauseCatalogEntry {
  id: string;
  label: string;
  shortLabel: string;
  icd10: string;
}

export interface VitalNationalAnnualRow {
  year: number;
  pob: number;
  nacReg: number;
  nacSameYr: number;
  nacExtemp: number;
  nacOcurYr: number;
  defReg: number;
  defSameYr: number;
  defExtemp: number;
  defOcurYr: number;
  crecNatural: number;
  matReg: number;
  divReg: number;
  tbn: number | null;
  tbm: number | null;
  tcn: number | null;
  tmi: number | null;
  tMat: number | null;
  tDiv: number | null;
}

export interface VitalesManifest {
  schemaVersion: string;
  sourceId: 'inegi_vitales_2019_2025';
  title: string;
  institutions: string[];
  officialUrls: {
    natalidad: string;
    mortalidad: string;
    matrimonios: string;
    divorcios: string;
    conapoDenominadores: string;
  };
  availableYears: VitalesYear[];
  defaultYear: VitalesYear;
  latestYear: VitalesYear;
  entityCount: number;
  municipalityCount: number;
  ageBands: string[];
  causeCatalog: VitalCauseCatalogEntry[];
  stabilityCriteria: {
    stable: string;
    moderate: string;
    unstable: string;
  };
  stabilitySummaryByYear: Record<string, { S: number; M: number; U: number }>;
  nationalAnnualSummary: VitalNationalAnnualRow[];
  methodologicalNotes: string[];
}

export interface VitalesEntityYearData {
  pob: number | null;
  hom: number | null;
  muj: number | null;
  p0_14: number | null;
  p15_64: number | null;
  p65p: number | null;
  nacRes: number;
  nacResH: number;
  nacResM: number;
  nacOcur: number;
  nacReg: number;
  nacResSameYr: number;
  nacResExtemp: number;
  nacMadreMenor20: number;
  nacOcurYrRes: number;
  nacOcurYrResH: number;
  nacOcurYrResM: number;
  nacOcurYrLoc: number;
  defRes: number;
  defResH: number;
  defResM: number;
  defOcur: number;
  defReg: number;
  defResSameYr: number;
  defResExtemp: number;
  defOcurYrRes: number;
  defOcurYrResH: number;
  defOcurYrResM: number;
  defOcurYrLoc: number;
  defAgeT: number[];
  defAgeH: number[];
  defAgeM: number[];
  def0_14: number;
  def15_64: number;
  def65p: number;
  defInfantil: number;
  causesT: number[];
  causesH: number[];
  causesM: number[];
  matRes: number;
  matReg: number;
  matMismoSexo: number;
  matEdadProm: number | null;
  divRes: number;
  divReg: number;
  divJud: number;
  divAdm: number;
  tbn: number | null;
  tbm: number | null;
  tbmH: number | null;
  tbmM: number | null;
  tcn: number | null;
  tmi: number | null;
  tMat: number | null;
  tDiv: number | null;
  divPor100Mat: number | null;
}

export interface VitalesEntityUnit {
  cvegeo: string;
  cveEnt: string;
  name: string;
  years: Record<string, VitalesEntityYearData>;
}

export interface VitalesNacEntBundle {
  years: VitalesYear[];
  ageBands: string[];
  causes: string[];
  units: Record<string, VitalesEntityUnit>;
}

/** Compact municipal record stored in anual/mun_{year}.json */
export interface VitalesMunCompactRecord {
  n: string;
  e: string;
  /** [pob, hom, muj, p0_14, p15_64, p65p] */
  p: Array<number | null>;
  /** [res, resH, resM, ocur, reg, sameYr, extemp, madreU20, ocurYrRes, ocurYrLoc] */
  b: number[];
  /** [res, resH, resM, ocur, reg, sameYr, extemp, ocurYrRes, ocurYrResH, ocurYrResM, ocurYrLoc] */
  d: number[];
  /** [ageT[10], ageH[10], ageM[10]] */
  da: [number[], number[], number[]];
  /** 13 cause counts (residence basis) */
  c: number[];
  /** [matRes, matReg, matMismo, divRes, divReg, divJud, divAdm] */
  nu: number[];
  /** 'S' | 'M' | 'U' */
  st: 'S' | 'M' | 'U';
}

export interface VitalesMunYearBundle {
  year: VitalesYear;
  count: number;
  units: Record<string, VitalesMunCompactRecord>;
}

export interface VitalesMunSeriesBundle {
  years: VitalesYear[];
  fields: string[];
  /** cvegeo -> [[nacRes, defRes, matRes, divRes, pob, nacOcurYrRes, defOcurYrRes], ...] */
  series: Record<string, Array<Array<number | null>>>;
}

/** Normalized active territorial vital statistics snapshot (works uniformly for Nacional, Entidad & Municipio) */
export interface VitalesActiveUnitView {
  cvegeo: string;
  cveEnt: string;
  name: string;
  entityName?: string;
  level: 'nacional' | 'entidad' | 'municipio';
  year: VitalesYear;
  pob: number | null;
  hom: number | null;
  muj: number | null;
  p0_14: number | null;
  p15_64: number | null;
  p65p: number | null;
  // Births
  nacRes: number;
  nacResH: number;
  nacResM: number;
  nacOcur: number;
  nacReg: number;
  nacSameYr: number;
  nacExtemp: number;
  nacMadreU20: number;
  nacOcurYrRes: number;
  nacOcurYrLoc: number;
  // Deaths
  defRes: number;
  defResH: number;
  defResM: number;
  defOcur: number;
  defReg: number;
  defSameYr: number;
  defExtemp: number;
  defOcurYrRes: number;
  defOcurYrResH: number;
  defOcurYrResM: number;
  defOcurYrLoc: number;
  defAgeT: number[];
  defAgeH: number[];
  defAgeM: number[];
  causesT: number[];
  causesH: number[] | null;
  causesM: number[] | null;
  // Nuptiality
  matRes: number;
  matReg: number;
  matMismoSexo: number;
  matEdadProm: number | null;
  divRes: number;
  divReg: number;
  divJud: number;
  divAdm: number;
}

export const VITALES_GEO_BASIS_LABELS: Record<VitalesGeoBasis, { label: string; shortLabel: string; note: string }> = {
  residencia: {
    label: 'Residencia habitual (recomendado)',
    shortLabel: 'Residencia habitual',
    note: 'Asigna cada evento al municipio donde reside habitualmente la persona (o la madre en nacimientos). Es la única base territorial metodológicamente compatible con la población residente para calcular tasas.',
  },
  ocurrencia: {
    label: 'Lugar de ocurrencia',
    shortLabel: 'Ocurrencia',
    note: 'Asigna nacimientos y defunciones al municipio donde ocurrió físicamente el evento. Refleja concentración de hospitales regionales; no debe dividirse entre la población residente local.',
  },
  registro: {
    label: 'Lugar de registro civil',
    shortLabel: 'Registro',
    note: 'Asigna el evento al municipio de la oficialía del Registro Civil o juzgado donde se inscribió. Útil para analizar carga administrativa, no tasas poblacionales.',
  },
};

export const VITALES_TIME_BASIS_LABELS: Record<VitalesTimeBasis, { label: string; shortLabel: string; note: string }> = {
  registro: {
    label: 'Año de registro (publicación anual oficial INEGI)',
    shortLabel: 'Año de registro',
    note: 'Contabiliza todos los hechos inscritos en el Registro Civil durante el año seleccionado, incluyendo registros extemporáneos de hechos ocurridos en años previos.',
  },
  ocurrencia: {
    label: 'Año de ocurrencia (reconstruido 2019–2025)',
    shortLabel: 'Año de ocurrencia',
    note: 'Reagrupa nacimientos y defunciones según el año exacto en que ocurrieron a partir de las bases 2019–2025. El año más reciente (2025) es preliminar por ocurrencia al poder recibir registros extemporáneos en años posteriores.',
  },
};

export const VITALES_SEX_LABELS: Record<VitalesSexFilter, string> = {
  total: 'Total (ambos sexos)',
  hombres: 'Hombres',
  mujeres: 'Mujeres',
};

export const VITALES_AGE_LABELS: Record<VitalesAgeFilter, string> = {
  all: 'Todas las edades',
  infantil: 'Menores de 1 año (mortalidad infantil)',
  '00_14': '0 a 14 años',
  '15_64': '15 a 64 años',
  '65_mas': '65 años y más',
};

export const VITALES_CAUSE_CODES: Array<{
  indicatorCode: string;
  causeIdx: number;
  id: string;
  label: string;
  shortLabel: string;
  icd10: string;
}> = [
  { indicatorCode: 'VIT_CAUSA_CORAZON', causeIdx: 0, id: 'CORAZON', label: 'Mortalidad por enfermedades del corazón (por 100,000 hab.)', shortLabel: 'Corazón (/100k)', icd10: 'I00–I09, I11, I13, I20–I51' },
  { indicatorCode: 'VIT_CAUSA_DIABETES', causeIdx: 1, id: 'DIABETES', label: 'Mortalidad por diabetes mellitus (por 100,000 hab.)', shortLabel: 'Diabetes (/100k)', icd10: 'E10–E14' },
  { indicatorCode: 'VIT_CAUSA_TUMORES', causeIdx: 2, id: 'TUMORES', label: 'Mortalidad por tumores malignos (por 100,000 hab.)', shortLabel: 'Tumores malignos (/100k)', icd10: 'C00–C97' },
  { indicatorCode: 'VIT_CAUSA_HIGADO', causeIdx: 3, id: 'HIGADO', label: 'Mortalidad por enfermedades del hígado (por 100,000 hab.)', shortLabel: 'Hígado (/100k)', icd10: 'K70–K76' },
  { indicatorCode: 'VIT_CAUSA_ACCIDENTES', causeIdx: 4, id: 'ACCIDENTES', label: 'Mortalidad por accidentes (por 100,000 hab.)', shortLabel: 'Accidentes (/100k)', icd10: 'V01–X59' },
  { indicatorCode: 'VIT_CAUSA_INFLUENZA_NEUMONIA', causeIdx: 5, id: 'INFLUENZA_NEUMONIA', label: 'Mortalidad por influenza y neumonía (por 100,000 hab.)', shortLabel: 'Influenza y neum. (/100k)', icd10: 'J09–J18' },
  { indicatorCode: 'VIT_CAUSA_CEREBROVASCULAR', causeIdx: 6, id: 'CEREBROVASCULAR', label: 'Mortalidad por enfermedades cerebrovasculares (por 100,000 hab.)', shortLabel: 'Cerebrovascular (/100k)', icd10: 'I60–I69' },
  { indicatorCode: 'VIT_CAUSA_AGRESIONES', causeIdx: 7, id: 'AGRESIONES', label: 'Mortalidad por agresiones / homicidios (por 100,000 hab.)', shortLabel: 'Agresiones (/100k)', icd10: 'X85–Y09, Y87.1' },
  { indicatorCode: 'VIT_CAUSA_COVID19', causeIdx: 8, id: 'COVID19', label: 'Mortalidad por COVID-19 (por 100,000 hab.)', shortLabel: 'COVID-19 (/100k)', icd10: 'U07.1–U07.2, U09.9' },
  { indicatorCode: 'VIT_CAUSA_EPOC', causeIdx: 9, id: 'EPOC', label: 'Mortalidad por EPOC (por 100,000 hab.)', shortLabel: 'EPOC (/100k)', icd10: 'J40–J44, J47' },
  { indicatorCode: 'VIT_CAUSA_RENAL', causeIdx: 10, id: 'RENAL', label: 'Mortalidad por insuficiencia renal (por 100,000 hab.)', shortLabel: 'Insuf. renal (/100k)', icd10: 'N17–N19' },
  { indicatorCode: 'VIT_CAUSA_AUTOINFLIGIDAS', causeIdx: 12, id: 'AUTOINFLIGIDAS', label: 'Mortalidad por lesiones autoinfligidas / suicidios (por 100,000 hab.)', shortLabel: 'Autoinfligidas (/100k)', icd10: 'X60–X84' },
];

/**
 * Evaluates epidemiological / demographic statistical stability of a vital rate
 * using Poisson Relative Standard Error (RSE % = 100 / sqrt(events)) and population size.
 */
export function evaluateVitalRateStability(
  events: number,
  population: number | null,
): VitalRateStabilityInfo {
  const safeEvents = Math.max(0, Math.round(events));
  const rsePercent = safeEvents > 0 ? Number((100 / Math.sqrt(safeEvents)).toFixed(1)) : null;

  if (population === null || population < 2500 || safeEvents < 10) {
    return {
      tier: 'unstable',
      label: 'Alta inestabilidad estadística',
      shortLabel: 'Inestable',
      rsePercent,
      events: safeEvents,
      population,
      color: '#b91c1c',
      bgClass: 'bg-rose-50',
      textClass: 'text-rose-800',
      borderClass: 'border-rose-200',
      recommendation:
        safeEvents === 0
          ? 'Sin eventos registrados en el corte; la tasa anual es 0 pero su varianza relativa en poblaciones pequeñas es elevada.'
          : `Con ${safeEvents.toLocaleString('es-MX')} evento(s) (RSE Poisson ≈ ${rsePercent}%${population !== null ? `, pob. ${population.toLocaleString('es-MX')}` : ''}), la tasa anual presenta alta volatilidad aleatoria. Analice conteos absolutos o promedios multianuales (trienios).`,
    };
  }

  if (population < 10000 || safeEvents < 20) {
    return {
      tier: 'moderate',
      label: 'Inestabilidad moderada (precaución)',
      shortLabel: 'Precaución',
      rsePercent,
      events: safeEvents,
      population,
      color: '#b45309',
      bgClass: 'bg-amber-50',
      textClass: 'text-amber-800',
      borderClass: 'border-amber-200',
      recommendation: `Base demográfica reducida (${population.toLocaleString('es-MX')} hab., ${safeEvents.toLocaleString('es-MX')} eventos, RSE ≈ ${rsePercent}%). Interpretar variaciones interanuales con cautela.`,
    };
  }

  return {
    tier: 'stable',
    label: 'Estadísticamente estable',
    shortLabel: 'Estable',
    rsePercent,
    events: safeEvents,
    population,
    color: '#047857',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-200',
    recommendation: `Denominador y frecuencia suficientes (${safeEvents.toLocaleString('es-MX')} eventos, RSE ≈ ${rsePercent}% ≤ 22.4%). Tasa anual estadísticamente confiable.`,
  };
}

export function buildVitalesIndicators(params: {
  year: VitalesYear;
  geoBasis: VitalesGeoBasis;
  timeBasis: VitalesTimeBasis;
  sex: VitalesSexFilter;
  ageGroup: VitalesAgeFilter;
}): IndicatorDefinition[] {
  const { year, geoBasis, timeBasis, sex, ageGroup } = params;
  const geoTag = VITALES_GEO_BASIS_LABELS[geoBasis].shortLabel;
  const timeTag = timeBasis === 'registro' ? `Año reg. ${year}` : `Año ocur. ${year}`;
  const sexTag = sex === 'total' ? '' : ` · ${VITALES_SEX_LABELS[sex]}`;
  const ageTag = ageGroup === 'all' ? '' : ` · ${VITALES_AGE_LABELS[ageGroup]}`;
  const isRes = geoBasis === 'residencia';

  const tbmUnit = ageGroup === 'infantil' ? 'por 1,000 nac. vivos' : 'por 1,000 hab.';
  const tbmLabel =
    ageGroup === 'infantil'
      ? `Tasa de mortalidad infantil (<1 año${sexTag}) — ${timeTag}`
      : ageGroup === 'all'
        ? `Tasa bruta de mortalidad (${sex === 'total' ? 'general' : sex.toLowerCase()}) — ${timeTag}`
        : `Tasa específica de mortalidad (${VITALES_AGE_LABELS[ageGroup]}${sexTag}) — ${timeTag}`;

  const core: IndicatorDefinition[] = [
    {
      code: 'VIT_TCN',
      label: `Tasa de crecimiento natural (por 1,000 hab.) — ${timeTag}`,
      shortLabel: `Crecimiento natural (‰)`,
      domain: 'estadisticas_vitales',
      subgroup: 'Dinámica poblacional y tasas (por 1,000 hab.)',
      unit: 'por 1,000 hab.',
      format: 'decimal',
      description:
        'Diferencia entre la tasa bruta de natalidad y la tasa bruta de mortalidad ((Nacimientos − Defunciones) / Población CONAPO a mitad de año × 1,000), calculada estrictamente por residencia habitual. Valores negativos indican déficit vegetativo (más defunciones que nacimientos).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Residencia habitual · Población CONAPO mitad de año ${year} (${timeTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_TBN',
      label: `Tasa bruta de natalidad${sexTag} (por 1,000 hab.) — ${timeTag}`,
      shortLabel: `Tasa natalidad (‰)`,
      domain: 'estadisticas_vitales',
      subgroup: 'Dinámica poblacional y tasas (por 1,000 hab.)',
      unit: 'por 1,000 hab.',
      format: 'decimal',
      description:
        'Nacimientos por cada 1,000 habitantes residentes a mitad de año (INEGI ENR por residencia habitual de la madre / población CONAPO mitad de año).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Residencia habitual · Población CONAPO mitad de año ${year} (${timeTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_TBM',
      label: tbmLabel,
      shortLabel: ageGroup === 'infantil' ? 'Mortalidad infantil (‰)' : `Tasa mortalidad (‰)`,
      domain: 'estadisticas_vitales',
      subgroup: 'Dinámica poblacional y tasas (por 1,000 hab.)',
      unit: tbmUnit,
      format: 'decimal',
      description:
        ageGroup === 'infantil'
          ? 'Defunciones de menores de 1 año por cada 1,000 nacimientos registrados (residencia habitual).'
          : 'Defunciones por cada 1,000 habitantes en el estrato demográfico compatible (INEGI EDR residencia habitual / población CONAPO a mitad de año).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Residencia habitual · Denominador compatible CONAPO ${year} (${timeTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_TMI',
      label: `Tasa de mortalidad infantil (<1 año por 1,000 nacidos vivos) — ${timeTag}`,
      shortLabel: 'Mortalidad infantil (‰)',
      domain: 'estadisticas_vitales',
      subgroup: 'Dinámica poblacional y tasas (por 1,000 hab.)',
      unit: 'por 1,000 nac. vivos',
      format: 'decimal',
      description:
        'Defunciones de niñas y niños menores de un año por cada 1,000 nacimientos registrados (residencia habitual). En municipios con pocos nacimientos anuales puede presentar alta inestabilidad estadística.',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Nacimientos registrados ${year} (residencia habitual)`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_CREC_NAT',
      label: `Crecimiento natural absoluto (Nacimientos − Defunciones) — ${geoTag} · ${timeTag}`,
      shortLabel: 'Crecimiento natural (pers.)',
      domain: 'estadisticas_vitales',
      subgroup: 'Volúmenes absolutos (hechos vitales)',
      unit: 'personas',
      format: 'integer',
      description:
        'Saldo vegetativo anual entre nacimientos y defunciones. Valores negativos señalan saldo natural negativo.',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Hechos vitales INEGI (${geoTag} · ${timeTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_NAC',
      label: `Nacimientos${sexTag} (${geoTag} · ${timeTag})`,
      shortLabel: `Nacimientos (${geoTag})`,
      domain: 'estadisticas_vitales',
      subgroup: 'Volúmenes absolutos (hechos vitales)',
      unit: 'nacimientos',
      format: 'integer',
      description: `Total de nacimientos según criterio territorial «${geoTag}» y base temporal «${timeTag}» (INEGI ENR).`,
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Estadística de Nacimientos Registrados (ENR · ${geoTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_DEF',
      label: `Defunciones${sexTag}${ageTag} (${geoTag} · ${timeTag})`,
      shortLabel: `Defunciones (${geoTag})`,
      domain: 'estadisticas_vitales',
      subgroup: 'Volúmenes absolutos (hechos vitales)',
      unit: 'defunciones',
      format: 'integer',
      description: `Total de defunciones generales según criterio territorial «${geoTag}», sexo, grupo de edad y base temporal «${timeTag}» (INEGI EDR).`,
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Estadísticas de Defunciones Registradas (EDR · ${geoTag})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_PCT_EXTEMP_NAC',
      label: `Nacimientos con registro extemporáneo (%) — Año reg. ${year}`,
      shortLabel: 'Nac. extemporáneos (%)',
      domain: 'estadisticas_vitales',
      subgroup: 'Oportunidad del registro y fecundidad adolescente',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje de nacimientos registrados en el año seleccionado cuyo año de nacimiento fue anterior al año de registro (residencia habitual).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Nacimientos registrados en ${year} (residencia habitual)`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_PCT_MADRE_U20',
      label: `Nacimientos de madres menores de 20 años (%) — Año reg. ${year}`,
      shortLabel: 'Madres <20 años (%)',
      domain: 'estadisticas_vitales',
      subgroup: 'Oportunidad del registro y fecundidad adolescente',
      unit: '%',
      format: 'percentage',
      description:
        'Porcentaje de nacimientos registrados en los que la madre tenía menos de 20 años al momento del nacimiento (residencia habitual).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Nacimientos registrados en ${year} (residencia habitual)`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_MAT',
      label: `Matrimonios registrados (${geoBasis === 'registro' ? 'Registro' : 'Residencia habitual'}) — ${year}`,
      shortLabel: 'Matrimonios (eventos)',
      domain: 'estadisticas_vitales',
      subgroup: 'Nupcialidad (Matrimonios y Divorcios)',
      unit: 'matrimonios',
      format: 'integer',
      description:
        'Total anual de matrimonios civiles inscritos ante el Registro Civil (INEGI EMAT). Permite alternar entre residencia habitual del contrayente 1 y municipio de registro.',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Estadística de Matrimonios (EMAT · ${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_TASA_MAT',
      label: `Tasa bruta de nupcialidad (matrimonios por 1,000 hab.) — ${year}`,
      shortLabel: 'Tasa nupcialidad (‰)',
      domain: 'estadisticas_vitales',
      subgroup: 'Nupcialidad (Matrimonios y Divorcios)',
      unit: 'por 1,000 hab.',
      format: 'decimal',
      description:
        'Matrimonios por cada 1,000 habitantes residentes a mitad de año (INEGI EMAT residencia habitual / CONAPO).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Residencia habitual · Población CONAPO mitad de año ${year}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_DIV',
      label: `Divorcios registrados (${geoBasis === 'registro' ? 'Registro' : 'Residencia habitual'}) — ${year}`,
      shortLabel: 'Divorcios (eventos)',
      domain: 'estadisticas_vitales',
      subgroup: 'Nupcialidad (Matrimonios y Divorcios)',
      unit: 'divorcios',
      format: 'integer',
      description:
        'Total anual de divorcios judiciales y administrativos registrados por el INEGI (ED).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Estadística de Divorcios (ED · ${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_TASA_DIV',
      label: `Tasa bruta de divorcialidad (divorcios por 1,000 hab.) — ${year}`,
      shortLabel: 'Tasa divorcialidad (‰)',
      domain: 'estadisticas_vitales',
      subgroup: 'Nupcialidad (Matrimonios y Divorcios)',
      unit: 'por 1,000 hab.',
      format: 'decimal',
      description:
        'Divorcios por cada 1,000 habitantes residentes a mitad de año (INEGI ED residencia habitual / CONAPO).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Residencia habitual · Población CONAPO mitad de año ${year}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_DIV_X100_MAT',
      label: `Relación divorcios por cada 100 matrimonios — ${year}`,
      shortLabel: 'Divorcios / 100 mat.',
      domain: 'estadisticas_vitales',
      subgroup: 'Nupcialidad (Matrimonios y Divorcios)',
      unit: 'divorcios / 100 mat.',
      format: 'decimal',
      description:
        'Número de divorcios registrados por cada 100 matrimonios registrados en el mismo año (residencia habitual).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Matrimonios y divorcios registrados en ${year}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
    {
      code: 'VIT_RAZON_OCUR_RES_DEF',
      label: `Razón defunciones por ocurrencia / residencia habitual — ${year}`,
      shortLabel: 'Razón ocur./resid. (def.)',
      domain: 'estadisticas_vitales',
      subgroup: 'Oportunidad del registro y fecundidad adolescente',
      unit: 'razón (ocur./resid.)',
      format: 'decimal',
      description:
        'Cociente entre defunciones ocurridas en el municipio y defunciones de residentes habituales. Valores > 1.2 evidencian atracción hospitalaria regional; valores < 0.8 señalan desplazamiento a otros municipios para atención médica.',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: `Defunciones registradas en ${year} (EDR)`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: year,
    },
  ];

  // Leading mortality causes (rates per 100,000 inhabitants — residence habitual)
  const causeIndicators: IndicatorDefinition[] = VITALES_CAUSE_CODES.map((c) => ({
    code: c.indicatorCode,
    label: `${c.label} — ${year}`,
    shortLabel: c.shortLabel,
    domain: 'estadisticas_vitales',
    subgroup: 'Principales causas de mortalidad (por 100,000 hab. · CIE-10)',
    unit: 'por 100,000 hab.',
    format: 'decimal',
    description: `Tasa cruda de mortalidad por ${c.label.toLowerCase()} (CIE-10: ${c.icd10}) por cada 100,000 habitantes residentes a mitad de año. En municipios pequeños con menos de 20 defunciones anuales por esta causa, interpretar con cautela por alta varianza Poisson.`,
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: `Residencia habitual · Población CONAPO ${year} (CIE-10: ${c.icd10})`,
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: year,
  }));

  // If user selected ocurrencia or registro, note that rates still strictly reference residencia habitual
  if (!isRes) {
    return [...core, ...causeIndicators];
  }
  return [...core, ...causeIndicators];
}

// ==================== FETCHERS WITH IN-MEMORY CACHE ====================

let cachedManifest: VitalesManifest | null = null;
let cachedNacEnt: VitalesNacEntBundle | null = null;
let cachedMunSeries: VitalesMunSeriesBundle | null = null;
const cachedMunYearMap = new Map<VitalesYear, VitalesMunYearBundle>();

export async function loadVitalesManifest(): Promise<VitalesManifest | null> {
  if (cachedManifest) return cachedManifest;
  try {
    const res = await fetch('./data/vitales/manifest.json');
    if (!res.ok) return null;
    cachedManifest = (await res.json()) as VitalesManifest;
    return cachedManifest;
  } catch {
    return null;
  }
}

export async function loadVitalesNacEnt(): Promise<VitalesNacEntBundle | null> {
  if (cachedNacEnt) return cachedNacEnt;
  try {
    const res = await fetch('./data/vitales/nacional_entidades.json');
    if (!res.ok) return null;
    cachedNacEnt = (await res.json()) as VitalesNacEntBundle;
    return cachedNacEnt;
  } catch {
    return null;
  }
}

export async function loadVitalesMunSeries(): Promise<VitalesMunSeriesBundle | null> {
  if (cachedMunSeries) return cachedMunSeries;
  try {
    const res = await fetch('./data/vitales/municipios_series.json');
    if (!res.ok) return null;
    cachedMunSeries = (await res.json()) as VitalesMunSeriesBundle;
    return cachedMunSeries;
  } catch {
    return null;
  }
}

export async function loadVitalesMunYear(year: VitalesYear): Promise<VitalesMunYearBundle | null> {
  const existing = cachedMunYearMap.get(year);
  if (existing) return existing;
  try {
    const res = await fetch(`./data/vitales/anual/mun_${year}.json`);
    if (!res.ok) return null;
    const bundle = (await res.json()) as VitalesMunYearBundle;
    cachedMunYearMap.set(year, bundle);
    return bundle;
  } catch {
    return null;
  }
}

export function normalizeEntityToActiveUnit(
  unit: VitalesEntityUnit,
  year: VitalesYear,
): VitalesActiveUnitView | null {
  const yData = unit.years[String(year)];
  if (!yData) return null;
  return {
    cvegeo: unit.cvegeo,
    cveEnt: unit.cveEnt,
    name: unit.name,
    entityName: unit.cvegeo === '00' ? 'Nacional' : unit.name,
    level: unit.cvegeo === '00' ? 'nacional' : 'entidad',
    year,
    pob: yData.pob,
    hom: yData.hom,
    muj: yData.muj,
    p0_14: yData.p0_14,
    p15_64: yData.p15_64,
    p65p: yData.p65p,
    nacRes: yData.nacRes,
    nacResH: yData.nacResH,
    nacResM: yData.nacResM,
    nacOcur: yData.nacOcur,
    nacReg: yData.nacReg,
    nacSameYr: yData.nacResSameYr,
    nacExtemp: yData.nacResExtemp,
    nacMadreU20: yData.nacMadreMenor20,
    nacOcurYrRes: yData.nacOcurYrRes,
    nacOcurYrLoc: yData.nacOcurYrLoc,
    defRes: yData.defRes,
    defResH: yData.defResH,
    defResM: yData.defResM,
    defOcur: yData.defOcur,
    defReg: yData.defReg,
    defSameYr: yData.defResSameYr,
    defExtemp: yData.defResExtemp,
    defOcurYrRes: yData.defOcurYrRes,
    defOcurYrResH: yData.defOcurYrResH,
    defOcurYrResM: yData.defOcurYrResM,
    defOcurYrLoc: yData.defOcurYrLoc,
    defAgeT: yData.defAgeT.slice(0, 10),
    defAgeH: yData.defAgeH.slice(0, 10),
    defAgeM: yData.defAgeM.slice(0, 10),
    causesT: yData.causesT,
    causesH: yData.causesH,
    causesM: yData.causesM,
    matRes: yData.matRes,
    matReg: yData.matReg,
    matMismoSexo: yData.matMismoSexo,
    matEdadProm: yData.matEdadProm,
    divRes: yData.divRes,
    divReg: yData.divReg,
    divJud: yData.divJud,
    divAdm: yData.divAdm,
  };
}

export function normalizeMunToActiveUnit(
  cvegeo: string,
  m: VitalesMunCompactRecord,
  year: VitalesYear,
): VitalesActiveUnitView {
  return {
    cvegeo,
    cveEnt: cvegeo.slice(0, 2),
    name: m.n,
    entityName: m.e,
    level: 'municipio',
    year,
    pob: m.p[0] ?? null,
    hom: m.p[1] ?? null,
    muj: m.p[2] ?? null,
    p0_14: m.p[3] ?? null,
    p15_64: m.p[4] ?? null,
    p65p: m.p[5] ?? null,
    nacRes: m.b[0] ?? 0,
    nacResH: m.b[1] ?? 0,
    nacResM: m.b[2] ?? 0,
    nacOcur: m.b[3] ?? 0,
    nacReg: m.b[4] ?? 0,
    nacSameYr: m.b[5] ?? 0,
    nacExtemp: m.b[6] ?? 0,
    nacMadreU20: m.b[7] ?? 0,
    nacOcurYrRes: m.b[8] ?? 0,
    nacOcurYrLoc: m.b[9] ?? 0,
    defRes: m.d[0] ?? 0,
    defResH: m.d[1] ?? 0,
    defResM: m.d[2] ?? 0,
    defOcur: m.d[3] ?? 0,
    defReg: m.d[4] ?? 0,
    defSameYr: m.d[5] ?? 0,
    defExtemp: m.d[6] ?? 0,
    defOcurYrRes: m.d[7] ?? 0,
    defOcurYrResH: m.d[8] ?? 0,
    defOcurYrResM: m.d[9] ?? 0,
    defOcurYrLoc: m.d[10] ?? 0,
    defAgeT: m.da[0],
    defAgeH: m.da[1],
    defAgeM: m.da[2],
    causesT: m.c,
    causesH: null,
    causesM: null,
    matRes: m.nu[0] ?? 0,
    matReg: m.nu[1] ?? 0,
    matMismoSexo: m.nu[2] ?? 0,
    matEdadProm: null,
    divRes: m.nu[3] ?? 0,
    divReg: m.nu[4] ?? 0,
    divJud: m.nu[5] ?? 0,
    divAdm: m.nu[6] ?? 0,
  };
}

function sumAgeStratum(ageArr: number[], ageGroup: VitalesAgeFilter): number {
  if (ageGroup === 'infantil') return ageArr[0] ?? 0;
  if (ageGroup === '00_14') return (ageArr[0] ?? 0) + (ageArr[1] ?? 0) + (ageArr[2] ?? 0);
  if (ageGroup === '15_64') {
    return (
      (ageArr[3] ?? 0) +
      (ageArr[4] ?? 0) +
      (ageArr[5] ?? 0) +
      (ageArr[6] ?? 0) +
      (ageArr[7] ?? 0)
    );
  }
  if (ageGroup === '65_mas') return (ageArr[8] ?? 0) + (ageArr[9] ?? 0);
  return ageArr.reduce((acc, v) => acc + (v ?? 0), 0);
}

function safeRate(num: number, den: number | null, mult: number): number | null {
  if (den === null || den <= 0) return null;
  return Number(((num / den) * mult).toFixed(2));
}

function computeUnitValues(
  u: VitalesActiveUnitView,
  geoBasis: VitalesGeoBasis,
  timeBasis: VitalesTimeBasis,
  sex: VitalesSexFilter,
  ageGroup: VitalesAgeFilter,
): {
  values: Record<string, number | null>;
  cellStatuses: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'>;
  zeroCount: number;
} {
  // Births count according to active selectors
  const nacResBase = timeBasis === 'ocurrencia' ? u.nacOcurYrRes : u.nacRes;
  const nacBySexRes =
    sex === 'hombres'
      ? u.nacResH
      : sex === 'mujeres'
        ? u.nacResM
        : nacResBase;

  const nacActiveCount =
    geoBasis === 'residencia'
      ? nacBySexRes
      : geoBasis === 'ocurrencia'
        ? timeBasis === 'ocurrencia'
          ? u.nacOcurYrLoc
          : u.nacOcur
        : u.nacReg;

  // Deaths count according to active selectors
  const defAgeArr =
    sex === 'hombres' ? u.defAgeH : sex === 'mujeres' ? u.defAgeM : u.defAgeT;
  const defResBase =
    timeBasis === 'ocurrencia'
      ? sex === 'hombres'
        ? u.defOcurYrResH
        : sex === 'mujeres'
          ? u.defOcurYrResM
          : u.defOcurYrRes
      : sex === 'hombres'
        ? u.defResH
        : sex === 'mujeres'
          ? u.defResM
          : u.defRes;

  const defBySexAgeRes =
    ageGroup === 'all' ? defResBase : sumAgeStratum(defAgeArr, ageGroup);

  const defActiveCount =
    geoBasis === 'residencia'
      ? defBySexAgeRes
      : geoBasis === 'ocurrencia'
        ? timeBasis === 'ocurrencia'
          ? u.defOcurYrLoc
          : u.defOcur
        : u.defReg;

  // Denominators strictly compatible with residence habitual
  const popTotal = u.pob;
  const popSex = sex === 'hombres' ? u.hom : sex === 'mujeres' ? u.muj : u.pob;

  // Age-specific compatible denominator (note: municipal CONAPO denominators provide total age strata)
  let tbmDenom: number | null = popSex;
  if (ageGroup === 'infantil') {
    tbmDenom = nacResBase > 0 ? nacResBase : null;
  } else if (ageGroup === '00_14') {
    tbmDenom = sex === 'total' ? u.p0_14 : u.p0_14 !== null ? Math.round(u.p0_14 * 0.5) : null;
  } else if (ageGroup === '15_64') {
    tbmDenom = sex === 'total' ? u.p15_64 : u.p15_64 !== null ? Math.round(u.p15_64 * 0.5) : null;
  } else if (ageGroup === '65_mas') {
    tbmDenom = sex === 'total' ? u.p65p : u.p65p !== null ? Math.round(u.p65p * 0.5) : null;
  }

  const defTotalResForBalance = timeBasis === 'ocurrencia' ? u.defOcurYrRes : u.defRes;
  const crecNatRes = nacResBase - defTotalResForBalance;
  const crecNatActive =
    geoBasis === 'residencia'
      ? crecNatRes
      : (geoBasis === 'ocurrencia' ? (timeBasis === 'ocurrencia' ? u.nacOcurYrLoc : u.nacOcur) : u.nacReg) -
        (geoBasis === 'ocurrencia' ? (timeBasis === 'ocurrencia' ? u.defOcurYrLoc : u.defOcur) : u.defReg);

  const matActive = geoBasis === 'registro' ? u.matReg : u.matRes;
  const divActive = geoBasis === 'registro' ? u.divReg : u.divRes;

  const infDeaths = u.defAgeT[0] ?? 0;

  const values: Record<string, number | null> = {
    POBTOT: popTotal,
    VIT_NAC: nacActiveCount,
    VIT_DEF: defActiveCount,
    VIT_CREC_NAT: crecNatActive,
    VIT_TBN: safeRate(nacBySexRes, popTotal, 1000),
    VIT_TBM: safeRate(defBySexAgeRes, tbmDenom, 1000),
    VIT_TCN: safeRate(crecNatRes, popTotal, 1000),
    VIT_TMI: nacResBase > 0 ? safeRate(infDeaths, nacResBase, 1000) : null,
    VIT_PCT_EXTEMP_NAC: u.nacRes > 0 ? Number(((u.nacExtemp / u.nacRes) * 100).toFixed(2)) : null,
    VIT_PCT_MADRE_U20: u.nacRes > 0 ? Number(((u.nacMadreU20 / u.nacRes) * 100).toFixed(2)) : null,
    VIT_MAT: matActive,
    VIT_TASA_MAT: safeRate(u.matRes, popTotal, 1000),
    VIT_DIV: divActive,
    VIT_TASA_DIV: safeRate(u.divRes, popTotal, 1000),
    VIT_DIV_X100_MAT: u.matRes > 0 ? Number(((u.divRes / u.matRes) * 100).toFixed(1)) : null,
    VIT_RAZON_OCUR_RES_DEF:
      u.defRes > 0 ? Number((u.defOcur / u.defRes).toFixed(2)) : null,
  };

  // Cause-specific mortality rates per 100,000 inhabitants (residence habitual)
  const causeArr =
    sex === 'hombres' && u.causesH
      ? u.causesH
      : sex === 'mujeres' && u.causesM
        ? u.causesM
        : u.causesT;
  const causeDenom =
    sex === 'hombres' && u.causesH
      ? u.hom
      : sex === 'mujeres' && u.causesM
        ? u.muj
        : popTotal;

  for (const c of VITALES_CAUSE_CODES) {
    const cnt = causeArr[c.causeIdx] ?? 0;
    values[c.indicatorCode] = safeRate(cnt, causeDenom, 100000);
  }

  const cellStatuses: Record<string, 'confidential' | 'insufficient_sample' | 'unavailable'> = {};
  let zeroCount = 0;
  for (const [k, v] of Object.entries(values)) {
    if (v === null) {
      cellStatuses[k] = 'unavailable';
    } else if (v === 0) {
      zeroCount += 1;
    }
  }

  return { values, cellStatuses, zeroCount };
}

export function buildVitalesTabularDatasets(params: {
  year: VitalesYear;
  geoBasis: VitalesGeoBasis;
  timeBasis: VitalesTimeBasis;
  sex: VitalesSexFilter;
  ageGroup: VitalesAgeFilter;
  nacEnt: VitalesNacEntBundle | null;
  munYear: VitalesMunYearBundle | null;
}): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const { year, geoBasis, timeBasis, sex, ageGroup, nacEnt, munYear } = params;
  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
  const indicatorCodes = buildVitalesIndicators({ year, geoBasis, timeBasis, sex, ageGroup }).map(
    (i) => i.code,
  );
  const nowIso = new Date().toISOString();

  if (nacEnt) {
    const nacRaw = nacEnt.units['00'];
    if (nacRaw) {
      const view = normalizeEntityToActiveUnit(nacRaw, year);
      if (view) {
        const { values, cellStatuses } = computeUnitValues(view, geoBasis, timeBasis, sex, ageGroup);
        result.nacional = {
          id: `inegi_vitales_nacional_${year}`,
          level: 'nacional',
          fileName: `inegi_vitales_${year}_nacional.json`,
          fileSizeBytes: 0,
          loadedAtIso: nowIso,
          sourceOrigin: 'hosted',
          recordCount: 1,
          detectedIndicatorCodes: indicatorCodes,
          zeroCellCount: 0,
          confidentialCellCount: 0,
          unavailableCellCount: 0,
          suppressedCellCount: 0,
          duplicateRowsSkipped: 0,
          excludedAggregateRows: 0,
          records: [
            {
              cvegeo: '00',
              cveEnt: '00',
              name: view.name,
              entityName: 'Nacional',
              level: 'nacional',
              values,
              cellStatuses,
            },
          ],
        };
      }
    }

    const entRecords: CensusRecord[] = [];
    for (const [cve, unit] of Object.entries(nacEnt.units)) {
      if (cve === '00') continue;
      const view = normalizeEntityToActiveUnit(unit, year);
      if (!view) continue;
      const { values, cellStatuses } = computeUnitValues(view, geoBasis, timeBasis, sex, ageGroup);
      entRecords.push({
        cvegeo: cve,
        cveEnt: cve,
        name: view.name,
        entityName: view.name,
        level: 'entidad',
        values,
        cellStatuses,
      });
    }

    result.entidad = {
      id: `inegi_vitales_entidad_${year}`,
      level: 'entidad',
      fileName: `inegi_vitales_${year}_entidades.json`,
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: entRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: entRecords,
    };
  }

  if (munYear) {
    const munRecords: CensusRecord[] = [];
    let unavail = 0;
    let zeroCnt = 0;
    for (const [cve, compact] of Object.entries(munYear.units)) {
      const view = normalizeMunToActiveUnit(cve, compact, year);
      const { values, cellStatuses, zeroCount } = computeUnitValues(
        view,
        geoBasis,
        timeBasis,
        sex,
        ageGroup,
      );
      zeroCnt += zeroCount;
      for (const st of Object.values(cellStatuses)) {
        if (st === 'unavailable') unavail += 1;
      }
      munRecords.push({
        cvegeo: cve,
        cveEnt: cve.slice(0, 2),
        cveMun: cve.slice(2, 5),
        name: view.name,
        entityName: view.entityName,
        municipalityName: view.name,
        level: 'municipio' as TerritorialLevel,
        values,
        cellStatuses,
      });
    }

    result.municipio = {
      id: `inegi_vitales_municipio_${year}`,
      level: 'municipio',
      fileName: `inegi_vitales_${year}_municipios.json`,
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: munRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: zeroCnt,
      confidentialCellCount: 0,
      unavailableCellCount: unavail,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: munRecords,
    };
  }

  return result;
}
