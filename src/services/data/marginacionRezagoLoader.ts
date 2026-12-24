import type {
  CensusRecord,
  CensusTerritorialScope,
  ClassBreak,
  IndicatorDefinition,
  LoadedTabularDataset,
  OfficialGradeCategory,
  TerritorialLevel,
} from '../../types';

export type MarginacionSourceId = 'conapo' | 'coneval';

export const CONAPO_AVAILABLE_YEARS = [2010, 2015, 2020, 2025] as const;
export type ConapoEditionYear = (typeof CONAPO_AVAILABLE_YEARS)[number];

export const CONEVAL_AVAILABLE_YEARS = [2000, 2005, 2010, 2015, 2020] as const;
export type ConevalEditionYear = (typeof CONEVAL_AVAILABLE_YEARS)[number];

export const DEFAULT_CONAPO_YEAR: ConapoEditionYear = 2025;
export const DEFAULT_CONEVAL_YEAR: ConevalEditionYear = 2020;

/**
 * Cinco categorías cartográficas oficiales publicadas por CONAPO (Grado de marginación)
 * y CONEVAL (Grado de rezago social).
 *
 * REGLA METODOLÓGICA ESTRICTA:
 * Estas cinco clases se preservan exactamente conforme a la publicación institucional
 * y NUNCA se recalculan mediante cuantiles, Jenks, intervalos iguales ni desviación estándar.
 */
export const OFFICIAL_GRADE_CATEGORIES: OfficialGradeCategory[] = [
  { value: 1, label: 'Muy bajo', color: '#1b7a56' },
  { value: 2, label: 'Bajo', color: '#65a30d' },
  { value: 3, label: 'Medio', color: '#eab308' },
  { value: 4, label: 'Alto', color: '#ea580c' },
  { value: 5, label: 'Muy alto', color: '#b91c1c' },
];

export const OFFICIAL_GRADE_BY_CODE: Record<number, OfficialGradeCategory> = {
  1: OFFICIAL_GRADE_CATEGORIES[0],
  2: OFFICIAL_GRADE_CATEGORIES[1],
  3: OFFICIAL_GRADE_CATEGORIES[2],
  4: OFFICIAL_GRADE_CATEGORIES[3],
  5: OFFICIAL_GRADE_CATEGORIES[4],
};

export function formatOfficialGradeCode(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/D';
  const rounded = Math.round(value);
  return OFFICIAL_GRADE_BY_CODE[rounded]?.label ?? 'N/D';
}

export function getOfficialGradeColor(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '#e2e8f0';
  const rounded = Math.round(value);
  return OFFICIAL_GRADE_BY_CODE[rounded]?.color ?? '#e2e8f0';
}

/**
 * Builds the fixed 5-class official institutional legend breaks (Muy bajo .. Muy alto)
 * directly from published grades, counting real territorial units in each category.
 * NEVER uses quantiles or statistical re-binning.
 */
export function buildOfficialGradeClassBreaks(
  values: Array<number | null | undefined>,
): ClassBreak[] {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const val of values) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      const code = Math.round(val);
      if (code >= 1 && code <= 5) {
        counts[code] += 1;
      }
    }
  }
  return OFFICIAL_GRADE_CATEGORIES.map((cat, idx) => ({
    index: idx,
    min: cat.value,
    max: cat.value,
    color: cat.color,
    count: counts[cat.value] ?? 0,
    label: cat.label,
    isOfficialGrade: true,
  }));
}

export interface MarginacionEditionMeta {
  year: number;
  cartographicEdition: 'mg_2020' | 'mg_2025';
  statisticalBase: string;
  indexMethod: string;
  stratificationMethod: string;
  officialUrl: string;
  levels: TerritorialLevel[];
  counts: Partial<Record<TerritorialLevel, number>>;
  imputedMunicipalitiesCount?: number;
  imputedMunicipalities?: string[];
  files: {
    entidad: string;
    municipio: string;
    localidadByEntityTemplate?: string;
  };
  gradeSummary: Partial<
    Record<TerritorialLevel, Record<string, { units: number; population: number }>>
  >;
}

export interface MarginacionRezagoManifest {
  generatedAt: string;
  sources: {
    conapo: {
      institution: string;
      fields: string[];
      editions: Record<string, MarginacionEditionMeta>;
    };
    coneval: {
      institution: string;
      fields: string[];
      editions: Record<string, MarginacionEditionMeta>;
    };
  };
}

interface RawMarginacionFile {
  source: MarginacionSourceId;
  year: number;
  level: TerritorialLevel;
  fields: string[];
  nacional?: {
    cvegeo: string;
    name: string;
    v: Array<number | null>;
  } | null;
  records: Array<{
    cvegeo: string;
    cveEnt: string;
    cveMun?: string;
    name: string;
    entityName?: string;
    grade?: string | null;
    imputed?: boolean;
    v: Array<number | null>;
  }>;
}

interface RawConevalLocalitiesFile {
  source: 'coneval';
  year: 2020;
  level: 'localidad';
  cveEnt: string;
  fields: string[];
  /** [cvegeo, name, munName, pob, analf, noEsc, ebInc, sinSs, piso, sinSan, sinAgua, sinDren, sinElec, sinLav, sinRef, irs, grsCode, rank] */
  rows: Array<Array<string | number | null>>;
}

export interface LoadedMarginacionEdition {
  sourceId: MarginacionSourceId;
  year: number;
  meta: MarginacionEditionMeta;
  tabularByLevel: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
}

export function getAvailableYearsForMarginacionSource(sourceId: MarginacionSourceId): number[] {
  return sourceId === 'conapo' ? [...CONAPO_AVAILABLE_YEARS] : [...CONEVAL_AVAILABLE_YEARS];
}

export function getAllowedLevelsForMarginacionEdition(
  sourceId: MarginacionSourceId,
  year: number,
): TerritorialLevel[] {
  if (sourceId === 'coneval' && year === 2020) {
    return ['entidad', 'municipio', 'localidad'];
  }
  return ['entidad', 'municipio'];
}

export function getCartographicEditionForMarginacionYear(
  sourceId: MarginacionSourceId,
  year: number,
): 'mg_2020' | 'mg_2025' {
  if (sourceId === 'conapo' && year === 2025) {
    return 'mg_2025';
  }
  return 'mg_2020';
}

/**
 * Builds the official indicator catalog for CONAPO (editions 2010, 2015, 2020, 2025).
 */
export function buildConapoIndicators(year: number): IndicatorDefinition[] {
  const levels: CensusTerritorialScope[] = ['entidad', 'municipio'];
  const allLevels: CensusTerritorialScope[] = ['nacional', 'entidad', 'municipio'];
  const stratNote =
    year === 2025
      ? 'Estratificación oficial CONAPO 2025 mediante agrupamiento óptimo 1D por mediana L1 (Song, Zhong y Wang, 2026) sobre Encuesta Intercensal 2025 (8 indicadores) + Censo 2020 (PL.5000).'
      : `Estratificación oficial CONAPO ${year} mediante Dalenius y Hodges sobre método de Distancia P2 (DP2).`;

  return [
    {
      code: 'CONAPO_GM',
      label: `Grado de marginación oficial (${year})`,
      shortLabel: `Grado de marginación (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONAPO)',
      unit: 'categoría oficial',
      format: 'categorical_grade',
      description: `Clasificación oficial publicada por CONAPO en cinco categorías (Muy bajo, Bajo, Medio, Alto y Muy alto). ${stratNote} Se representa de forma exacta sin recálculo por cuantiles.`,
      territorialLevels: levels,
      referenceUniverse: `Entidades y municipios evaluados por CONAPO (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      isOfficialGrade: true,
      officialGradeCategories: OFFICIAL_GRADE_CATEGORIES,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_IMN',
      label: `Índice de marginación normalizado 0–1 (IMN ${year})`,
      shortLabel: `Índice de marginación norm. (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONAPO)',
      unit: 'índice (0–1)',
      format: 'decimal',
      description: `Índice sintético de marginación DP2 normalizado en escala 0 a 1 (CONAPO ${year}). A MAYOR valor numérico corresponde MENOR marginación (0 = escenario más adverso; 1 = menor exclusión). No es aritméticamente comparable por resta simple entre 2020 y 2025.`,
      territorialLevels: levels,
      referenceUniverse: `Entidades y municipios evaluados por CONAPO (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_IM',
      label: `Índice de marginación bruto DP2 (IM ${year})`,
      shortLabel: `Índice de marginación DP2 (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONAPO)',
      unit: 'índice DP2',
      format: 'decimal',
      description: `Valor bruto del Índice de Marginación calculado mediante el método de Distancia P2 (DP2) de CONAPO (${year}). Valores mayores reflejan MENOR marginación. Su escala depende del año de referencia; no debe restarse entre ediciones.`,
      territorialLevels: levels,
      referenceUniverse: `Entidades y municipios evaluados por CONAPO (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_LUGAR_NAC',
      label: `Lugar nacional de marginación (${year})`,
      shortLabel: `Lugar nacional (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONAPO)',
      unit: 'posición (1 = mayor marginación)',
      format: 'integer',
      description: `Posición ordinal oficial en el contexto nacional (1 corresponde a la entidad o municipio con mayor marginación en ${year}).`,
      territorialLevels: levels,
      referenceUniverse: `Unidades territoriales ordenadas por CONAPO (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    // Rezago educativo
    {
      code: 'CONAPO_ANALF',
      label: 'Población de 15 años o más analfabeta (%)',
      shortLabel: 'Analfabetismo 15+ (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Rezago educativo',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población de 15 años o más que no sabe leer ni escribir (CONAPO ${year}). Indicador comparable en puntos porcentuales (Δ pp) entre ediciones.`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población de 15 años o más (universo oficial CONAPO)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_SBASC',
      label: 'Población de 15 años o más sin educación básica (%)',
      shortLabel: 'Sin educación básica 15+ (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Rezago educativo',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población de 15 años o más sin educación básica completa (CONAPO ${year}). Indicador comparable en puntos porcentuales (Δ pp) entre ediciones.`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población de 15 años o más (universo oficial CONAPO)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    // Carencias de servicios básicos
    {
      code: 'CONAPO_OVSDE',
      label: 'Ocupantes en viviendas particulares sin drenaje ni excusado (%)',
      shortLabel: 'Sin drenaje ni excusado (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de ocupantes en viviendas particulares habitadas sin drenaje ni servicio sanitario (CONAPO ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Ocupantes en viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_OVSEE',
      label: 'Ocupantes en viviendas particulares sin energía eléctrica (%)',
      shortLabel: 'Sin energía eléctrica (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de ocupantes en viviendas particulares habitadas que no disponen de energía eléctrica (CONAPO ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Ocupantes en viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_OVSAE',
      label: 'Ocupantes en viviendas particulares sin agua entubada (%)',
      shortLabel: 'Sin agua entubada (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de ocupantes en viviendas particulares habitadas que no disponen de agua entubada (CONAPO ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Ocupantes en viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    // Características de la vivienda
    {
      code: 'CONAPO_OVPT',
      label: 'Ocupantes en viviendas particulares con piso de tierra (%)',
      shortLabel: 'Con piso de tierra (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Características de la vivienda',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de ocupantes en viviendas particulares habitadas con piso de tierra (CONAPO ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Ocupantes en viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    // Hacinamiento
    {
      code: 'CONAPO_VHAC',
      label: 'Viviendas particulares con algún nivel de hacinamiento (%)',
      shortLabel: 'Viviendas con hacinamiento (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Hacinamiento',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que presentan algún grado de hacinamiento conforme al criterio oficial de CONAPO (${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    // Distribución poblacional e ingresos
    {
      code: 'CONAPO_PL_5000',
      label: 'Población en localidades con menos de 5,000 habitantes (%)',
      shortLabel: 'Localidades < 5,000 hab. (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Distribución poblacional e ingresos',
      unit: '%',
      format: 'percentage',
      description:
        year === 2025
          ? 'Porcentaje de población en localidades menores a 5,000 habitantes. En CONAPO 2025 este indicador conserva el insumo del Censo 2020 (recalculado sobre MG 2025 para municipios nuevos o modificados).'
          : `Porcentaje de población que reside en localidades con menos de 5,000 habitantes (CONAPO ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población total residente',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'CONAPO_PO2SM',
      label: 'Población ocupada con ingresos de hasta 2 salarios mínimos (%)',
      shortLabel: 'Ingresos ≤ 2 SM (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Distribución poblacional e ingresos',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población ocupada con ingreso por trabajo de hasta 2 salarios mínimos (CONAPO ${year}). Atención temporal: los incrementos legales del salario mínimo (2020–2025) desplazan el umbral nominal.`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población ocupada con ingreso especificado',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
    {
      code: 'POB_TOT',
      label: `Población total de referencia CONAPO (${year})`,
      shortLabel: `Población total (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Distribución poblacional e ingresos',
      unit: 'personas',
      format: 'integer',
      description: `Población total publicada en la base oficial del Índice de Marginación CONAPO (${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: `Población total (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: year,
    },
  ];
}

/**
 * Builds the official indicator catalog for CONEVAL IRS (editions 2000, 2005, 2010, 2015, 2020).
 */
export function buildConevalIndicators(year: number): IndicatorDefinition[] {
  const levels: CensusTerritorialScope[] =
    year === 2020 ? ['entidad', 'municipio', 'localidad'] : ['entidad', 'municipio'];
  const allLevels: CensusTerritorialScope[] = ['nacional', ...levels];

  return [
    {
      code: 'CONEVAL_GRS',
      label: `Grado de rezago social oficial (${year})`,
      shortLabel: `Grado de rezago social (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONEVAL)',
      unit: 'categoría oficial',
      format: 'categorical_grade',
      description: `Clasificación oficial publicada por CONEVAL en cinco grados (Muy bajo, Bajo, Medio, Alto y Muy alto) mediante estratificación de Dalenius y Hodges (${year}). Se preserva íntegra sin recálculo por cuantiles.`,
      territorialLevels: levels,
      referenceUniverse:
        year === 2020
          ? 'Entidades, municipios y localidades evaluados por CONEVAL (2020)'
          : `Entidades y municipios evaluados por CONEVAL (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      isOfficialGrade: true,
      officialGradeCategories: OFFICIAL_GRADE_CATEGORIES,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'CONEVAL_IRS',
      label: `Índice de rezago social (IRS ${year})`,
      shortLabel: `Índice de rezago social (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONEVAL)',
      unit: 'índice ACP',
      format: 'decimal',
      description: `Índice sintético ponderado por Análisis de Componentes Principales (ACP) publicado por CONEVAL (${year}). Un valor más alto y positivo indica MAYOR rezago social. Por ser un puntaje transversal estandarizado cada año, no debe restarse directamente entre ediciones.`,
      territorialLevels: levels,
      referenceUniverse: `Unidades territoriales evaluadas por CONEVAL (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: false,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'CONEVAL_LUGAR_NAC',
      label: `Lugar nacional de rezago social (${year})`,
      shortLabel: `Lugar nacional IRS (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Índices y grados oficiales (CONEVAL)',
      unit: 'posición (1 = mayor rezago)',
      format: 'integer',
      description: `Posición ordinal en el contexto nacional publicada por CONEVAL (${year}; posición 1 = mayor rezago social).`,
      territorialLevels: levels,
      referenceUniverse: `Unidades territoriales ordenadas por CONEVAL (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    // Rezago educativo
    {
      code: 'IRS_ANALF',
      label: 'Población de 15 años o más analfabeta (%)',
      shortLabel: 'Analfabetismo 15+ (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Rezago educativo',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población de 15 años o más analfabeta (CONEVAL IRS ${year}). Comparable en puntos porcentuales (Δ pp) entre 2000 y 2020.`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población de 15 años o más',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_NO_ESC_6A14',
      label: 'Población de 6 a 14 años que no asiste a la escuela (%)',
      shortLabel: 'Inasistencia 6–14 años (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Rezago educativo',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de niñas, niños y adolescentes de 6 a 14 años que no asisten a la escuela (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población de 6 a 14 años',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_EB_INC',
      label: 'Población de 15 años y más con educación básica incompleta (%)',
      shortLabel: 'Educ. básica incompleta 15+ (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Rezago educativo',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población de 15 años y más con educación básica incompleta (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población de 15 años y más',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    // Carencias de servicios básicos y salud
    {
      code: 'IRS_SIN_SS',
      label: 'Población sin derechohabiencia a servicios de salud (%)',
      shortLabel: 'Sin derechohabiencia salud (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos y salud',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de población sin derechohabiencia a servicios de salud (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Población total con información especificada',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_SAN',
      label: 'Viviendas que no disponen de excusado o sanitario (%)',
      shortLabel: 'Sin excusado/sanitario (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos y salud',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de excusado o sanitario (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_AGUA',
      label: 'Viviendas que no disponen de agua entubada de la red pública (%)',
      shortLabel: 'Sin agua entubada red pública (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos y salud',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de agua entubada de la red pública (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_DREN',
      label: 'Viviendas que no disponen de drenaje (%)',
      shortLabel: 'Sin drenaje (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos y salud',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de drenaje (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_ELEC',
      label: 'Viviendas que no disponen de energía eléctrica (%)',
      shortLabel: 'Sin energía eléctrica (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Carencias de servicios básicos y salud',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de energía eléctrica (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    // Características y bienes de la vivienda
    {
      code: 'IRS_PISO_TIERRA',
      label: 'Viviendas con piso de tierra (%)',
      shortLabel: 'Viviendas piso de tierra (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Características de la vivienda y bienes',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas con piso de tierra (CONEVAL IRS ${year}). Nota: El IRS de CONEVAL no incluye hacinamiento; para hacinamiento oficial consulte CONAPO (VHAC).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_LAV',
      label: 'Viviendas que no disponen de lavadora (%)',
      shortLabel: 'Sin lavadora (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Características de la vivienda y bienes',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de lavadora (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'IRS_SIN_REF',
      label: 'Viviendas que no disponen de refrigerador (%)',
      shortLabel: 'Sin refrigerador (%)',
      domain: 'marginacion_rezago',
      subgroup: 'Características de la vivienda y bienes',
      unit: '%',
      format: 'percentage',
      description: `Porcentaje de viviendas particulares habitadas que no disponen de refrigerador (CONEVAL IRS ${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: 'Viviendas particulares habitadas',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
    {
      code: 'POB_TOT',
      label: `Población total de referencia CONEVAL (${year})`,
      shortLabel: `Población total (${year})`,
      domain: 'marginacion_rezago',
      subgroup: 'Población de referencia',
      unit: 'personas',
      format: 'integer',
      description: `Población total publicada en la base oficial del Índice de Rezago Social CONEVAL (${year}).`,
      territorialLevels: allLevels,
      referenceUniverse: `Población total (${year})`,
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'coneval',
      referenceYear: year,
    },
  ];
}

export function buildMarginacionIndicators(
  sourceId: MarginacionSourceId,
  year: number,
): IndicatorDefinition[] {
  return sourceId === 'conapo' ? buildConapoIndicators(year) : buildConevalIndicators(year);
}

// ==============================================================================
// ON-DEMAND STATIC DATA LOADERS WITH CACHE
// ==============================================================================
const BASE_PATH = './data/marginacion_rezago';
let cachedManifest: MarginacionRezagoManifest | null = null;
const editionCache = new Map<string, LoadedMarginacionEdition>();
const conevalLocalitiesEntityCache = new Map<string, CensusRecord[]>();

export async function loadMarginacionRezagoManifest(): Promise<MarginacionRezagoManifest> {
  if (cachedManifest) return cachedManifest;
  const res = await fetch(`${BASE_PATH}/manifest.json`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`No se pudo cargar el manifiesto de Marginación y rezago social (${res.status}).`);
  }
  const parsed = (await res.json()) as MarginacionRezagoManifest;
  cachedManifest = parsed;
  return parsed;
}

function buildTabularDatasetFromRaw(raw: RawMarginacionFile, filePath: string): LoadedTabularDataset {
  const fields = raw.fields;
  const records: CensusRecord[] = raw.records.map((item) => {
    const values: Record<string, number | null> = {};
    for (let i = 0; i < fields.length; i += 1) {
      values[fields[i]] = item.v[i] ?? null;
    }
    return {
      cvegeo: item.cvegeo,
      cveEnt: item.cveEnt,
      cveMun: item.cveMun,
      name: item.name,
      entityName: item.entityName,
      level: raw.level,
      officialGradeLabel: item.grade ?? null,
      imputedNeighborMean: Boolean(item.imputed),
      values,
    };
  });

  return {
    id: `${raw.source}-${raw.year}-${raw.level}`,
    level: raw.level,
    fileName: filePath.split('/').pop() || filePath,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: records.length,
    detectedIndicatorCodes: [...fields],
    zeroCellCount: 0,
    confidentialCellCount: 0,
    unavailableCellCount: 0,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records,
  };
}

function buildNacionalDatasetFromRaw(raw: RawMarginacionFile, filePath: string): LoadedTabularDataset | null {
  if (!raw.nacional) return null;
  const values: Record<string, number | null> = {};
  for (let i = 0; i < raw.fields.length; i += 1) {
    values[raw.fields[i]] = raw.nacional.v[i] ?? null;
  }
  const rec: CensusRecord = {
    cvegeo: '00',
    cveEnt: '00',
    name: raw.nacional.name || 'Estados Unidos Mexicanos',
    level: 'nacional',
    values,
  };
  return {
    id: `${raw.source}-${raw.year}-nacional`,
    level: 'nacional',
    fileName: filePath.split('/').pop() || filePath,
    fileSizeBytes: 0,
    loadedAtIso: new Date().toISOString(),
    sourceOrigin: 'hosted',
    recordCount: 1,
    detectedIndicatorCodes: [...raw.fields],
    zeroCellCount: 0,
    confidentialCellCount: 0,
    unavailableCellCount: 0,
    suppressedCellCount: 0,
    duplicateRowsSkipped: 0,
    excludedAggregateRows: 0,
    records: [rec],
  };
}

export async function loadMarginacionEdition(
  sourceId: MarginacionSourceId,
  year: number,
): Promise<LoadedMarginacionEdition> {
  const key = `${sourceId}:${year}`;
  const existing = editionCache.get(key);
  if (existing) return existing;

  const manifest = await loadMarginacionRezagoManifest();
  const meta = manifest.sources[sourceId]?.editions[String(year)];
  if (!meta) {
    throw new Error(`La edición ${year} no está disponible para ${sourceId.toUpperCase()}.`);
  }

  const [entRes, munRes] = await Promise.all([
    fetch(`${BASE_PATH}/${meta.files.entidad}`),
    fetch(`${BASE_PATH}/${meta.files.municipio}`),
  ]);

  if (!entRes.ok || !munRes.ok) {
    throw new Error(`Error al cargar archivos oficiales de ${sourceId.toUpperCase()} ${year}.`);
  }

  const [entRaw, munRaw] = (await Promise.all([entRes.json(), munRes.json()])) as [
    RawMarginacionFile,
    RawMarginacionFile,
  ];

  const tabularByLevel: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {
    entidad: buildTabularDatasetFromRaw(entRaw, meta.files.entidad),
    municipio: buildTabularDatasetFromRaw(munRaw, meta.files.municipio),
  };

  const nacDs = buildNacionalDatasetFromRaw(entRaw, meta.files.entidad);
  if (nacDs) {
    tabularByLevel.nacional = nacDs;
  }

  const loaded: LoadedMarginacionEdition = {
    sourceId,
    year,
    meta,
    tabularByLevel,
  };
  editionCache.set(key, loaded);
  return loaded;
}

/**
 * Loads official CONEVAL 2020 locality IRS records for a single entity (on demand).
 */
export async function loadConevalLocalitiesByEntity(
  cveEnt: string,
  entityNameLookup?: Record<string, string>,
): Promise<CensusRecord[]> {
  const ent = cveEnt.padStart(2, '0');
  const cached = conevalLocalitiesEntityCache.get(ent);
  if (cached) return cached;

  const res = await fetch(`${BASE_PATH}/coneval/2020/localidades/${ent}.json`);
  if (!res.ok) {
    return [];
  }
  const raw = (await res.json()) as RawConevalLocalitiesFile;
  const fields = raw.fields;
  const entName = entityNameLookup?.[ent];

  const records: CensusRecord[] = raw.rows.map((row) => {
    const cvegeo = String(row[0] ?? '').padStart(9, '0');
    const name = String(row[1] ?? '');
    const munName = String(row[2] ?? '');
    const values: Record<string, number | null> = {};
    for (let i = 0; i < fields.length; i += 1) {
      const cell = row[i + 3];
      values[fields[i]] = typeof cell === 'number' ? cell : null;
    }
    const grsCode = values['CONEVAL_GRS'];
    return {
      cvegeo,
      cveEnt: cvegeo.slice(0, 2),
      cveMun: cvegeo.slice(2, 5),
      cveLoc: cvegeo.slice(5, 9),
      name,
      entityName: entName,
      municipalityName: munName,
      level: 'localidad',
      officialGradeLabel: formatOfficialGradeCode(grsCode),
      values,
    };
  });

  conevalLocalitiesEntityCache.set(ent, records);
  return records;
}

// ==============================================================================
// METHODOLOGICAL COMPARABILITY VERIFICATION ENGINE
// ==============================================================================
export type ComparabilityStatus = 'comparable' | 'comparable_con_cautela' | 'no_comparable';

export interface TemporalComparabilityVerdict {
  comparable: boolean;
  status: ComparabilityStatus;
  allowsNumericDelta: boolean;
  allowsGradeTransition: boolean;
  unitLabel: string;
  headline: string;
  reason: string;
  technicalNotes: string[];
}

const CONAPO_COMPARABLE_DEPRIVATION_CODES = new Set([
  'CONAPO_ANALF',
  'CONAPO_SBASC',
  'CONAPO_OVSDE',
  'CONAPO_OVSEE',
  'CONAPO_OVSAE',
  'CONAPO_OVPT',
  'CONAPO_VHAC',
]);

const CONEVAL_COMPARABLE_DEPRIVATION_CODES = new Set([
  'IRS_ANALF',
  'IRS_NO_ESC_6A14',
  'IRS_EB_INC',
  'IRS_SIN_SS',
  'IRS_PISO_TIERRA',
  'IRS_SIN_SAN',
  'IRS_SIN_AGUA',
  'IRS_SIN_DREN',
  'IRS_SIN_ELEC',
  'IRS_SIN_LAV',
  'IRS_SIN_REF',
]);

/**
 * Verifies official methodological comparability BEFORE permitting any temporal change calculation.
 *
 * Strictly enforces:
 * - CONAPO IM / IMN: NEVER allow raw arithmetic subtraction across 2025 vs ≤2020 (or different DP2 reference scenarios).
 * - CONEVAL IRS: NEVER allow raw arithmetic subtraction across editions (annual cross-sectional ACP mean=0).
 * - CONAPO PL_5000 (2020 vs 2025): blocked because 2025 reuses Censo 2020 values.
 * - CONAPO PO2SM (with 2025): flagged as non-comparable in real purchasing power due to statutory minimum wage increases.
 * - Official Grades (GM / GRS): arithmetic delta blocked; 5×5 official grade transition matrix enabled with stratification note.
 * - Structural deprivation percentages: Δ pp enabled with explicit source caveats (e.g. Censo 2020 → EIC 2025 + 7 imputed municipalities).
 */
export function evaluateMarginacionTemporalComparability(
  sourceId: MarginacionSourceId,
  indicatorCode: string,
  fromYear: number,
  toYear: number,
): TemporalComparabilityVerdict {
  if (fromYear === toYear) {
    return {
      comparable: false,
      status: 'no_comparable',
      allowsNumericDelta: false,
      allowsGradeTransition: false,
      unitLabel: '',
      headline: 'Seleccione dos años distintos para comparar',
      reason: 'El año base y el año destino coinciden.',
      technicalNotes: [],
    };
  }

  const involves2025 = fromYear === 2025 || toYear === 2025;
  const involves2015 = fromYear === 2015 || toYear === 2015;

  if (sourceId === 'conapo') {
    if (indicatorCode === 'CONAPO_IM' || indicatorCode === 'CONAPO_IMN') {
      return {
        comparable: false,
        status: 'no_comparable',
        allowsNumericDelta: false,
        allowsGradeTransition: true,
        unitLabel: '',
        headline: 'Resta directa bloqueada metodológicamente (índice sintético DP2)',
        reason: involves2025
          ? 'CONAPO 2025 calcula el índice DP2 y su normalización sobre un escenario de referencia independiente (escala municipal ~56–97 frente a ~24–63 en 2020), utiliza Encuesta Intercensal 2025 y cambia la estratificación de Dalenius-Hodges a mediana L1 (Song, Zhong y Wang, 2026). Restar IM o IMN entre 2020 y 2025 produciría diferencias espurias.'
          : 'El índice DP2 bruto y su normalización dependen de la matriz de correlaciones, desviaciones estándar y escenarios extremos de cada edición. CONAPO recomienda analizar cambios temporales mediante los porcentajes de carencias estructurales (Δ pp) y la matriz de transición de grados.',
        technicalNotes: [
          'Use los 7 indicadores estructurales comparables (analfabetismo, educación básica incompleta, drenaje, electricidad, agua, piso de tierra y hacinamiento) para calcular cambios en puntos porcentuales (Δ pp).',
          'Use la matriz 5×5 de transición de grados oficiales (Muy bajo → Muy alto) para evaluar cambios ordinales.',
        ],
      };
    }

    if (indicatorCode === 'CONAPO_GM') {
      return {
        comparable: true,
        status: involves2025 ? 'comparable_con_cautela' : 'comparable',
        allowsNumericDelta: false,
        allowsGradeTransition: true,
        unitLabel: 'transición de grado oficial',
        headline: involves2025
          ? 'Transición ordinal de grados oficiales (con nota de cambio de estratificación)'
          : 'Transición ordinal de grados oficiales CONAPO (Dalenius y Hodges)',
        reason: involves2025
          ? 'Se permite construir la matriz 5×5 de transición de grados oficiales (mejora / sin cambio / empeora), advirtiendo que 2020 empleó Dalenius y Hodges sobre Censo 2020 y 2025 empleó agrupamiento óptimo por mediana L1 sobre EIC 2025.'
          : 'Ambas ediciones utilizan DP2 y estratificación de Dalenius y Hodges; las categorías son ordinales (no aritméticas), por lo que se analiza mediante matriz de transición 5×5.',
        technicalNotes: involves2025
          ? [
              '2020: Censo 2020 + Dalenius y Hodges (2,469 municipios MG 2020).',
              '2025: EIC 2025 + mediana L1 (2,478 municipios MG 2025; 7 municipios imputados con media de vecinos; 9 municipios nuevos sin par directo en 2020).',
            ]
          : ['Se comparan exclusivamente municipios con clave CVEGEO coincidente entre ambas ediciones.'],
      };
    }

    if (indicatorCode === 'CONAPO_PL_5000' && ((fromYear === 2020 && toYear === 2025) || (fromYear === 2025 && toYear === 2020))) {
      return {
        comparable: false,
        status: 'no_comparable',
        allowsNumericDelta: false,
        allowsGradeTransition: false,
        unitLabel: '',
        headline: 'Cambio temporal no aplicable (PL.5000 reutiliza Censo 2020)',
        reason:
          'Conforme a la Nota Técnica CONAPO 2025, el indicador % de población en localidades menores a 5,000 habitantes (PL.5000) proviene directamente del Censo 2020 y no de la EIC 2025 (únicamente se recalculó geográficamente para los 9 municipios nuevos y 11 de origen).',
        technicalNotes: ['No representa variación intercensal 2020–2025.'],
      };
    }

    if (indicatorCode === 'CONAPO_PO2SM' && involves2025) {
      return {
        comparable: false,
        status: 'no_comparable',
        allowsNumericDelta: false,
        allowsGradeTransition: false,
        unitLabel: '',
        headline: 'Comparación bloqueada por desplazamiento legal del salario mínimo',
        reason:
          'Los aumentos sustantivos del salario mínimo general entre 2020 y 2025 (CONASAMI) elevaron el umbral nominal de «2 salarios mínimos», provocando que el indicador PO2SM aumente mecánicamente (p. ej. Nacional: 66.9% en 2020 → 80.7% en 2025) sin reflejar empeoramiento del ingreso real.',
        technicalNotes: [
          'Nota técnica CONAPO 2025 advierte que PO2SM no es interpretable como deterioro del ingreso entre 2020 y 2025.',
        ],
      };
    }

    if (CONAPO_COMPARABLE_DEPRIVATION_CODES.has(indicatorCode)) {
      const notes: string[] = [];
      if (involves2025) {
        notes.push(
          'Cambio de instrumento estadístico: Censo exhaustivo (2010/2020) frente a Encuesta Intercensal 2025 (estimación muestral).',
        );
        notes.push(
          'En CONAPO 2025, 7 municipios con muestra insuficiente en EIC 2025 fueron imputados con el promedio de municipios vecinos.',
        );
        notes.push(
          'Los 9 municipios creados después de 2020 (MG 2025) carecen de par exacto en 2020 y se excluyen del Δ municipal.',
        );
      } else if (involves2015) {
        notes.push('La edición 2015 proviene de la Encuesta Intercensal 2015 (muestral), mientras 2010 y 2020 son censales.');
      }
      return {
        comparable: true,
        status: involves2025 || involves2015 ? 'comparable_con_cautela' : 'comparable',
        allowsNumericDelta: true,
        allowsGradeTransition: false,
        unitLabel: 'pp (puntos porcentuales)',
        headline:
          involves2025 || involves2015
            ? `Comparable en puntos porcentuales (Δ pp ${fromYear}→${toYear}, con nota metodológica)`
            : `Comparable directamente en puntos porcentuales (Δ pp ${fromYear}→${toYear})`,
        reason:
          'Mantiene la misma definición conceptual y unidad porcentual entre ediciones. Un valor negativo (Δ pp < 0) indica reducción de la carencia.',
        technicalNotes: notes,
      };
    }

    if (indicatorCode === 'POB_TOT') {
      return {
        comparable: true,
        status: involves2025 || involves2015 ? 'comparable_con_cautela' : 'comparable',
        allowsNumericDelta: true,
        allowsGradeTransition: false,
        unitLabel: 'personas',
        headline: `Cambio absoluto de población (${fromYear}→${toYear})`,
        reason: involves2025
          ? 'Compara conteo censal con estimación de la Encuesta Intercensal 2025 (considerar cambios de delimitación municipal MG 2020→MG 2025).'
          : 'Cambio de población total entre ediciones oficiales.',
        technicalNotes: involves2025
          ? ['Excluye municipios creados después de 2020 sin registro directo en la edición base.']
          : [],
      };
    }

    return {
      comparable: false,
      status: 'no_comparable',
      allowsNumericDelta: false,
      allowsGradeTransition: false,
      unitLabel: '',
      headline: 'Variación aritmética no aplicable a posición ordinal',
      reason:
        'El lugar nacional depende del total de municipios en cada edición (2,456 en 2010; 2,469 en 2020; 2,478 en 2025); evalúe el cambio mediante grados oficiales o carencias porcentuales.',
      technicalNotes: [],
    };
  }

  // --- CONEVAL IRS ---
  if (indicatorCode === 'CONEVAL_IRS') {
    return {
      comparable: false,
      status: 'no_comparable',
      allowsNumericDelta: false,
      allowsGradeTransition: true,
      unitLabel: '',
      headline: 'Resta directa bloqueada metodológicamente (IRS transversal por ACP)',
      reason:
        'El Índice de Rezago Social de CONEVAL se calcula mediante Análisis de Componentes Principales (ACP) estandarizado de manera independiente para cada año (media 0). CONEVAL señala explícitamente que los puntajes transversales de IRS NO deben restarse entre años para medir avances temporales.',
      technicalNotes: [
        'Utilice los 11 indicadores porcentuales de carencias sociales (educación, salud, servicios básicos, piso y bienes) para calcular cambios verificados en puntos porcentuales (Δ pp) entre 2000 y 2020.',
        'Utilice la matriz 5×5 de transición de grados oficiales (GRS) para observar movimientos relativos entre categorías.',
      ],
    };
  }

  if (indicatorCode === 'CONEVAL_GRS') {
    return {
      comparable: true,
      status: 'comparable_con_cautela',
      allowsNumericDelta: false,
      allowsGradeTransition: true,
      unitLabel: 'transición de grado oficial',
      headline: `Transición relativa de grados oficiales CONEVAL (${fromYear}→${toYear})`,
      reason:
        'Permite construir la matriz 5×5 de transición ordinal (Muy bajo → Muy alto), recordando que cada corte anual se estratifica de manera relativa con Dalenius y Hodges.',
      technicalNotes: [
        'Un cambio de grado refleja posición relativa respecto al resto del país en ese año; complemente con el cambio Δ pp de las carencias individuales.',
      ],
    };
  }

  if (CONEVAL_COMPARABLE_DEPRIVATION_CODES.has(indicatorCode)) {
    const notes: string[] = [];
    if (involves2015) {
      notes.push('La edición 2015 utiliza la Encuesta Intercensal 2015 (estimación muestral; 2,446 municipios publicados).');
    }
    if (fromYear === 2005 || toYear === 2005) {
      notes.push('La edición 2005 proviene del II Conteo de Población y Vivienda 2005.');
    }
    return {
      comparable: true,
      status: involves2015 ? 'comparable_con_cautela' : 'comparable',
      allowsNumericDelta: true,
      allowsGradeTransition: false,
      unitLabel: 'pp (puntos porcentuales)',
      headline: `Comparable en puntos porcentuales (Δ pp ${fromYear}→${toYear})`,
      reason:
        'Los 11 indicadores componentes del IRS mantienen definiciones porcentuales homogéneas entre 2000 y 2020. Un valor negativo (Δ pp < 0) representa reducción de la carencia.',
      technicalNotes: notes,
    };
  }

  if (indicatorCode === 'POB_TOT') {
    return {
      comparable: true,
      status: involves2015 ? 'comparable_con_cautela' : 'comparable',
      allowsNumericDelta: true,
      allowsGradeTransition: false,
      unitLabel: 'personas',
      headline: `Cambio absoluto de población (${fromYear}→${toYear})`,
      reason: 'Diferencia poblacional entre las ediciones oficiales seleccionadas de CONEVAL.',
      technicalNotes: [],
    };
  }

  return {
    comparable: false,
    status: 'no_comparable',
    allowsNumericDelta: false,
    allowsGradeTransition: false,
    unitLabel: '',
    headline: 'Variación aritmética no aplicable a posición ordinal',
    reason: 'El lugar nacional varía según el número de unidades evaluadas en cada edición.',
    technicalNotes: [],
  };
}

// ==============================================================================
// GRADE DISTRIBUTION, TRANSITION MATRIX & VERIFIED DELTA CALCULATORS
// ==============================================================================
export interface OfficialGradeDistributionRow {
  code: 1 | 2 | 3 | 4 | 5;
  label: 'Muy bajo' | 'Bajo' | 'Medio' | 'Alto' | 'Muy alto';
  color: string;
  units: number;
  unitsPct: number;
  population: number;
  populationPct: number;
}

export function computeOfficialGradeDistribution(
  records: CensusRecord[],
  gradeCode: 'CONAPO_GM' | 'CONEVAL_GRS',
): OfficialGradeDistributionRow[] {
  const unitCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const popCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalUnits = 0;
  let totalPop = 0;

  for (const r of records) {
    const g = r.values[gradeCode];
    if (typeof g !== 'number' || !Number.isFinite(g)) continue;
    const code = Math.round(g);
    if (code < 1 || code > 5) continue;
    unitCounts[code] += 1;
    totalUnits += 1;
    const p = r.values['POB_TOT'];
    if (typeof p === 'number' && Number.isFinite(p)) {
      popCounts[code] += p;
      totalPop += p;
    }
  }

  return OFFICIAL_GRADE_CATEGORIES.map((cat) => ({
    code: cat.value,
    label: cat.label,
    color: cat.color,
    units: unitCounts[cat.value],
    unitsPct: totalUnits > 0 ? (unitCounts[cat.value] / totalUnits) * 100 : 0,
    population: popCounts[cat.value],
    populationPct: totalPop > 0 ? (popCounts[cat.value] / totalPop) * 100 : 0,
  }));
}

export type GradeTransitionDirection = 'mejora' | 'sin_cambio' | 'empeora';

export interface GradeTransitionUnit {
  cvegeo: string;
  name: string;
  entityName?: string;
  baseGrade: 1 | 2 | 3 | 4 | 5;
  targetGrade: 1 | 2 | 3 | 4 | 5;
  baseLabel: string;
  targetLabel: string;
  stepDelta: number; // target - base (<0 = mejora / menor marginación; >0 = empeora)
  direction: GradeTransitionDirection;
}

export interface GradeTransitionMatrixResult {
  matchedUnits: number;
  unmatchedBaseUnits: number;
  unmatchedTargetUnits: number;
  /** 5x5 matrix[baseIdx][targetIdx] where idx 0='Muy bajo' .. 4='Muy alto' */
  matrix: number[][];
  improvedCount: number;
  unchangedCount: number;
  worsenedCount: number;
  exactAgreementPct: number;
  byCvegeo: Record<string, GradeTransitionUnit>;
  units: GradeTransitionUnit[];
}

export function computeGradeTransitionMatrix(
  baseRecords: CensusRecord[],
  targetRecords: CensusRecord[],
  baseGradeCode: 'CONAPO_GM' | 'CONEVAL_GRS',
  targetGradeCode: 'CONAPO_GM' | 'CONEVAL_GRS',
): GradeTransitionMatrixResult {
  const baseById = new Map<string, CensusRecord>();
  for (const r of baseRecords) baseById.set(r.cvegeo, r);

  const targetById = new Map<string, CensusRecord>();
  for (const r of targetRecords) targetById.set(r.cvegeo, r);

  const matrix = Array.from({ length: 5 }, () => Array<number>(5).fill(0));
  const byCvegeo: Record<string, GradeTransitionUnit> = {};
  const units: GradeTransitionUnit[] = [];
  let improvedCount = 0;
  let unchangedCount = 0;
  let worsenedCount = 0;
  let unmatchedTargetUnits = 0;

  for (const [cvegeo, targetRec] of targetById.entries()) {
    const baseRec = baseById.get(cvegeo);
    if (!baseRec) {
      unmatchedTargetUnits += 1;
      continue;
    }
    const bg = baseRec.values[baseGradeCode];
    const tg = targetRec.values[targetGradeCode];
    if (typeof bg !== 'number' || typeof tg !== 'number') continue;
    const bCode = Math.round(bg) as 1 | 2 | 3 | 4 | 5;
    const tCode = Math.round(tg) as 1 | 2 | 3 | 4 | 5;
    if (bCode < 1 || bCode > 5 || tCode < 1 || tCode > 5) continue;

    matrix[bCode - 1][tCode - 1] += 1;
    const stepDelta = tCode - bCode;
    const direction: GradeTransitionDirection =
      stepDelta < 0 ? 'mejora' : stepDelta > 0 ? 'empeora' : 'sin_cambio';
    if (direction === 'mejora') improvedCount += 1;
    else if (direction === 'empeora') worsenedCount += 1;
    else unchangedCount += 1;

    const unit: GradeTransitionUnit = {
      cvegeo,
      name: targetRec.name,
      entityName: targetRec.entityName,
      baseGrade: bCode,
      targetGrade: tCode,
      baseLabel: formatOfficialGradeCode(bCode),
      targetLabel: formatOfficialGradeCode(tCode),
      stepDelta,
      direction,
    };
    byCvegeo[cvegeo] = unit;
    units.push(unit);
  }

  let unmatchedBaseUnits = 0;
  for (const cvegeo of baseById.keys()) {
    if (!targetById.has(cvegeo)) unmatchedBaseUnits += 1;
  }

  const matchedUnits = units.length;
  const exactAgreementPct = matchedUnits > 0 ? (unchangedCount / matchedUnits) * 100 : 0;

  return {
    matchedUnits,
    unmatchedBaseUnits,
    unmatchedTargetUnits,
    matrix,
    improvedCount,
    unchangedCount,
    worsenedCount,
    exactAgreementPct,
    byCvegeo,
    units,
  };
}

export interface VerifiedTemporalDeltaUnit {
  cvegeo: string;
  name: string;
  entityName?: string;
  baseValue: number;
  targetValue: number;
  delta: number;
}

export interface VerifiedTemporalDeltaResult {
  verdict: TemporalComparabilityVerdict;
  matchedUnits: number;
  meanDelta: number | null;
  medianDelta: number | null;
  improvedCount: number; // delta < -0.05 (carencia disminuyó)
  unchangedCount: number;
  worsenedCount: number; // delta > +0.05 (carencia aumentó)
  byCvegeo: Record<string, VerifiedTemporalDeltaUnit>;
  units: VerifiedTemporalDeltaUnit[];
}

export function computeVerifiedTemporalDelta(
  baseRecords: CensusRecord[],
  targetRecords: CensusRecord[],
  sourceId: MarginacionSourceId,
  indicatorCode: string,
  fromYear: number,
  toYear: number,
): VerifiedTemporalDeltaResult {
  const verdict = evaluateMarginacionTemporalComparability(sourceId, indicatorCode, fromYear, toYear);
  if (!verdict.allowsNumericDelta) {
    return {
      verdict,
      matchedUnits: 0,
      meanDelta: null,
      medianDelta: null,
      improvedCount: 0,
      unchangedCount: 0,
      worsenedCount: 0,
      byCvegeo: {},
      units: [],
    };
  }

  const baseById = new Map<string, CensusRecord>();
  for (const r of baseRecords) baseById.set(r.cvegeo, r);

  const byCvegeo: Record<string, VerifiedTemporalDeltaUnit> = {};
  const units: VerifiedTemporalDeltaUnit[] = [];
  const deltas: number[] = [];
  let improvedCount = 0;
  let unchangedCount = 0;
  let worsenedCount = 0;

  for (const targetRec of targetRecords) {
    const baseRec = baseById.get(targetRec.cvegeo);
    if (!baseRec) continue;
    const bv = baseRec.values[indicatorCode];
    const tv = targetRec.values[indicatorCode];
    if (typeof bv !== 'number' || !Number.isFinite(bv) || typeof tv !== 'number' || !Number.isFinite(tv)) {
      continue;
    }
    const delta = tv - bv;
    deltas.push(delta);
    const isDeprivation = indicatorCode !== 'POB_TOT';
    if (isDeprivation) {
      if (delta < -0.05) improvedCount += 1;
      else if (delta > 0.05) worsenedCount += 1;
      else unchangedCount += 1;
    } else {
      if (delta > 0) improvedCount += 1;
      else if (delta < 0) worsenedCount += 1;
      else unchangedCount += 1;
    }

    const u: VerifiedTemporalDeltaUnit = {
      cvegeo: targetRec.cvegeo,
      name: targetRec.name,
      entityName: targetRec.entityName,
      baseValue: bv,
      targetValue: tv,
      delta,
    };
    byCvegeo[targetRec.cvegeo] = u;
    units.push(u);
  }

  deltas.sort((a, b) => a - b);
  const meanDelta = deltas.length > 0 ? deltas.reduce((s, v) => s + v, 0) / deltas.length : null;
  const medianDelta =
    deltas.length > 0
      ? deltas.length % 2 === 1
        ? deltas[Math.floor(deltas.length / 2)]
        : (deltas[deltas.length / 2 - 1] + deltas[deltas.length / 2]) / 2
      : null;

  return {
    verdict,
    matchedUnits: units.length,
    meanDelta,
    medianDelta,
    improvedCount,
    unchangedCount,
    worsenedCount,
    byCvegeo,
    units,
  };
}
