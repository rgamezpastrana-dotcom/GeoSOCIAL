import type {
  CensusCellStatus,
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';

export interface PuebloIndigenaEntry {
  code?: string;
  pueblo: string;
  lengua: string;
  pHogInd: number;
}

export interface GroupEducProfile {
  pob15ymas: number | null;
  pctAlfab: number | null;
  pctAnalf: number | null;
  pctAnalfM: number | null;
  pctAnalfF: number | null;
}

export interface GroupEconProfile {
  pob12ymas: number | null;
  pea: number | null;
  pctPea: number | null;
  pctOcupDePea: number | null;
  pctDesocDePea: number | null;
  pctPnea: number | null;
}

export interface GroupHogaresProfile {
  hogares: number | null;
  pctFamiliar: number | null;
  pctNuclear: number | null;
  pctAmpliado: number | null;
  pctUnipersonal: number | null;
}

export interface DiversidadUnitRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName?: string;
  pobTotal: number | null;
  // 1. Criterio lingüístico (Hablantes de lengua indígena, 3+ años · INEGI Censo 2020)
  pob3ymas: number | null;
  p3ymHli: number | null;
  pctHli: number | null;
  p3hliNhe: number | null;
  pctMonolingueDeHli: number | null;
  p3hliHe: number | null;
  pctBilingueDeHli: number | null;
  // 2. Criterio de hogar indígena (INPI / INEGI Censo 2020 · población total)
  pHogInd: number | null;
  pctPHogInd: number | null;
  tipoMunIndCode?: number | null;
  tipoMunIndLabel?: string | null;
  // 3. Criterio de autoadscripción indígena (INPI · Muestra Censal 2020 · 3+ años · IC 90%)
  autoInd: number | null;
  pctAutoInd: number | null;
  autoIndEe: number | null;
  autoIndCv: number | null;
  autoIndIcInf: number | null;
  autoIndIcSup: number | null;
  autoIndCobertura: string;
  // 4. Población afromexicana o afrodescendiente (INPI / INEGI Censo 2020 · población total)
  pobAfro: number | null;
  pctPobAfro: number | null;
  tipoMunAfroCode?: number | null;
  tipoMunAfroLabel?: string | null;
  // 5. Pueblos indígenas en hogares (Catálogo INALI · INPI 2020)
  numPueblos: number;
  puebloDominante: string | null;
  topPueblos: PuebloIndigenaEntry[];
  // 6. Condiciones educativas, económicas y hogares DIRECTAS por grupo (Nacional y Estatal · INEGI Etnicidad 2020)
  hliEduc?: GroupEducProfile | null;
  hliEcon?: GroupEconProfile | null;
  hogIndCensal?: GroupHogaresProfile | null;
  afroEduc?: GroupEducProfile | null;
  afroEcon?: GroupEconProfile | null;
  hogAfroCensal?: GroupHogaresProfile | null;
  // 7. Contexto socioeconómico y de vivienda del municipio/entidad (INEGI ITER 2020)
  ctxGraproes: number | null;
  ctxPctAnalf: number | null;
  ctxPctInasist6_14: number | null;
  ctxPctPea: number | null;
  ctxPctOcup: number | null;
  ctxVph: number | null;
  ctxPctPisoTierra: number | null;
  ctxPctSinAgua: number | null;
  ctxPctSinDrenaje: number | null;
  ctxPctSinElec: number | null;
  ctxPromOcupCuarto: number | null;
  // 8. EIC 2025 (Encuesta probabilística IC 90%)
  eic25PctAutoInd: number | null;
  eic25PctHli: number | null;
  eic25PctMonolingue?: number | null;
  eic25PctComprende?: number | null;
  eic25PHogInd?: number | null;
  eic25PctAfro: number | null;
  eic25Status?: string | null;
}

export interface TypologySocioAggregate {
  code: number;
  label: string;
  municipalityCount: number;
  pobTotal: number;
  pHogInd: number;
  pobAfro: number;
  pctHli: number | null;
  pctAnalf: number | null;
  graproes: number | null;
  pctPea: number | null;
  pctPisoTierra: number | null;
  pctSinAgua: number | null;
  pctSinDrenaje: number | null;
  pctSinElec: number | null;
}

export interface DiversidadInpiManifest {
  schemaVersion: string;
  sourceId: 'inpi_diversidad_2020';
  title: string;
  institutions: string[];
  officialUrls: {
    inpiIndicadores2020: string;
    inegiCenso2020: string;
    inegiEic2025: string;
    inaliCatalogo: string;
  };
  referenceYear: number;
  entityCount: number;
  municipalityCount: number;
  pueblosCount: number;
  insufficientSampleAutoadscripcion: Array<{
    cvegeo: string;
    name: string;
    entityName: string;
  }>;
  nationalConceptualComparison: {
    hablantesLenguaIndigena3ymas: number;
    pctHablantesLenguaIndigena: number;
    poblacionIndigenaEnHogares: number;
    pctPoblacionIndigenaEnHogares: number;
    poblacionIndigenaAutoadscrita3ymas: number;
    pctPoblacionIndigenaAutoadscrita: number;
    poblacionAfromexicana: number;
    pctPoblacionAfromexicana: number;
  };
  typologyAggregatesIndigena: TypologySocioAggregate[];
  typologyAggregatesAfromexicana: TypologySocioAggregate[];
  pueblosNacional: PuebloIndigenaEntry[];
  conceptualDistinctionNotes: string[];
}

export interface DiversidadUnitBundle {
  units: Record<string, DiversidadUnitRecord>;
}

export const INPI_INDIGENA_TYPOLOGY_ORDER: Array<{ code: number; label: string; color: string }> = [
  { code: 1, label: 'Sin población indígena en hogares', color: '#e2e8f0' },
  { code: 2, label: '< 40% PI y < 5,000 personas', color: '#99d5c9' },
  { code: 3, label: '< 40% PI y ≥ 5,000 PI (o ag. <5k)', color: '#1b7a56' },
  { code: 4, label: 'Municipio indígena (≥ 40% PI)', color: '#0e4d64' },
];

export const INPI_AFRO_TYPOLOGY_ORDER: Array<{ code: number; label: string; color: string }> = [
  { code: 1, label: 'Sin población afromexicana', color: '#e2e8f0' },
  { code: 2, label: '< 30% y < 5,000 personas', color: '#fde68a' },
  { code: 3, label: '< 30% y ≥ 5,000 personas', color: '#f59e0b' },
  { code: 4, label: '30% a menos de 70%', color: '#c2410c' },
  { code: 5, label: '70% y más afromexicana', color: '#7c2d12' },
];

/**
 * Official indicators strictly separated by conceptual criterion:
 * 1. Hablantes de lengua indígena (criterio lingüístico, 3+ años)
 * 2. Población indígena en hogares (criterio de hogar INPI, población total)
 * 3. Población indígena por autoadscripción (Muestra Censal INPI, 3+ años, IC 90%)
 * 4. Población afromexicana o afrodescendiente (autoadscripción, población total)
 * 5. Condiciones educativas, económicas y de vivienda
 */
export const DIVERSIDAD_INPI_INDICATORS: IndicatorDefinition[] = [
  // --- 1. Criterio de Hogar (INPI) ---
  {
    code: 'INPI_TIPOMUN_IND',
    label: 'Tipología municipal de población indígena en hogares (INPI 2020)',
    shortLabel: 'Tipología municipal indígena (INPI)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de hogar · INPI (Censo 2020)',
    unit: 'tipología oficial INPI',
    format: 'categorical_inpi_ind',
    description:
      'Clasificación oficial publicada por el INPI según presencia y proporción de población indígena en hogares censales (≥40% PI, <40% y ≥5,000 PI o agrupaciones <5k, <40% y <5,000 PI, Sin PI). No se recalcula mediante cuantiles.',
    territorialLevels: ['municipio'],
    referenceUniverse: 'Municipios de México (INPI 2020 · Criterio de hogar)',
    denominatorCode: null,
    isCatalogOfficial: true,
    isOfficialGrade: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_PCT_PHOG_IND',
    label: 'Población indígena en hogares — criterio de hogar (%)',
    shortLabel: 'Indígena en hogares (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de hogar · INPI (Censo 2020)',
    unit: '% población total',
    format: 'percentage',
    description:
      'Porcentaje de la población total que habita en hogares donde la persona de referencia, su cónyuge o algún ascendiente habla lengua indígena (metodología INPI, Censo 2020). Concepto distinto a hablantes (3+) y autoadscripción.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población total (INPI · INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_PHOG_IND',
    label: 'Población indígena en hogares — criterio de hogar (personas)',
    shortLabel: 'Indígena en hogares (hab.)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de hogar · INPI (Censo 2020)',
    unit: 'personas',
    format: 'integer',
    description:
      'Total de personas que residen en hogares indígenas según criterio de hogar del INPI (Censo 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población total (INPI · INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_NUM_PUEBLOS',
    label: 'Número de pueblos indígenas presentes (Catálogo INALI · INPI 2020)',
    shortLabel: 'Pueblos indígenas presentes',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de hogar · INPI (Censo 2020)',
    unit: 'pueblos indígenas',
    format: 'integer',
    description:
      'Cantidad de agrupaciones lingüísticas / pueblos indígenas del Catálogo INALI con población en hogares indígenas registrada en la unidad territorial (INPI 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: '68 agrupaciones lingüísticas + categorías INALI (INPI 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  // --- 2. Criterio de Autoadscripción Indígena (INPI Muestra Censal 2020) ---
  {
    code: 'INPI_PCT_AUTO_IND',
    label: 'Población indígena por autoadscripción — 3+ años (INPI Muestra 2020, %)',
    shortLabel: 'Autoadscripción indígena (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de autoadscripción · INPI Muestra 2020 (IC 90%)',
    unit: '% población 3+ años',
    format: 'percentage',
    description:
      'Porcentaje de población de 3 años y más que se considera indígena por su cultura (INPI · Muestra Censal 2020, IC 90%). Criterio de autoidentificación distinto a lengua hablada y a hogar indígena; 3 municipios tienen muestra insuficiente (MI).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población de 3 años y más (INPI · Muestra Censal 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_AUTO_IND',
    label: 'Población indígena por autoadscripción — 3+ años (personas)',
    shortLabel: 'Autoadscripción indígena (hab.)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio de autoadscripción · INPI Muestra 2020 (IC 90%)',
    unit: 'personas',
    format: 'integer',
    description:
      'Estimación de población de 3 años y más que se autoadscribe indígena (INPI · Muestra Censal 2020, con error estándar, IC 90% y CV% oficiales).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población de 3 años y más (INPI · Muestra Censal 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  // --- 3. Criterio Lingüístico (Hablantes de Lengua Indígena, INEGI Censo 2020) ---
  {
    code: 'INPI_PCT_HLI',
    label: 'Hablantes de lengua indígena — criterio lingüístico 3+ años (%)',
    shortLabel: 'Hablantes lengua indígena (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio lingüístico · Hablantes (INEGI Censo 2020)',
    unit: '% población 3+ años',
    format: 'percentage',
    description:
      'Porcentaje de población de 3 años y más que habla alguna lengua indígena (INEGI Censo 2020). Es un concepto estrictamente lingüístico y no equivale a autoadscripción ni a población en hogares indígenas.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población de 3 años y más (INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_P3YM_HLI',
    label: 'Hablantes de lengua indígena — 3+ años (personas)',
    shortLabel: 'Hablantes lengua indígena (hab.)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio lingüístico · Hablantes (INEGI Censo 2020)',
    unit: 'personas',
    format: 'integer',
    description:
      'Total de personas de 3 años y más que declaran hablar alguna lengua indígena (INEGI Censo 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población de 3 años y más (INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_PCT_MONOLINGUE',
    label: 'Monolingüismo en lengua indígena (% de hablantes 3+ años)',
    shortLabel: 'Monolingüismo (% de HLI)',
    domain: 'indigena_afromexicana',
    subgroup: 'Criterio lingüístico · Hablantes (INEGI Censo 2020)',
    unit: '% de hablantes (HLI)',
    format: 'percentage',
    description:
      'Porcentaje de hablantes de lengua indígena de 3 años y más que no hablan español (P3HLINHE / P3YM_HLI × 100, INEGI Censo 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Hablantes de lengua indígena de 3+ años (INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  // --- 4. Población Afromexicana o Afrodescendiente (INPI / INEGI Censo 2020) ---
  {
    code: 'INPI_TIPOMUN_AFRO',
    label: 'Tipología municipal de población afromexicana (INPI 2020)',
    shortLabel: 'Tipología municipal afromexicana',
    domain: 'indigena_afromexicana',
    subgroup: 'Población afromexicana · INPI (Censo 2020)',
    unit: 'tipología oficial INPI',
    format: 'categorical_inpi_afro',
    description:
      'Tipología oficial del INPI según porcentaje y volumen de población que se autoadscribe afromexicana o afrodescendiente (≥70%, 30–70%, <30% con ≥5,000, <30% con <5,000, Sin PAfro).',
    territorialLevels: ['municipio'],
    referenceUniverse: 'Municipios de México (INPI 2020 · Población afromexicana)',
    denominatorCode: null,
    isCatalogOfficial: true,
    isOfficialGrade: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_PCT_POB_AFRO',
    label: 'Población afromexicana o afrodescendiente (%)',
    shortLabel: 'Población afromexicana (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Población afromexicana · INPI (Censo 2020)',
    unit: '% población total',
    format: 'percentage',
    description:
      'Porcentaje de la población total que se autorreconoce afromexicana, negra o afrodescendiente (INPI · INEGI Censo 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población total (INPI · INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  {
    code: 'INPI_POB_AFRO',
    label: 'Población afromexicana o afrodescendiente (personas)',
    shortLabel: 'Población afromexicana (hab.)',
    domain: 'indigena_afromexicana',
    subgroup: 'Población afromexicana · INPI (Censo 2020)',
    unit: 'personas',
    format: 'integer',
    description:
      'Total de personas que se consideran afromexicanas o afrodescendientes (INPI · INEGI Censo 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Población total (INPI · INEGI Censo 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inpi',
    referenceYear: 2020,
  },
  // --- 5. Condiciones Educativas y Económicas DIRECTAS por Grupo (Estatal · INEGI Etnicidad 2020) ---
  {
    code: 'HLI_PCT_ANALF',
    label: 'Analfabetismo en población hablante de lengua indígena 15+ (Estatal)',
    shortLabel: 'Analfabetismo HLI 15+ (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Condiciones educativas y económicas directas (Estatal · INEGI 2020)',
    unit: '% de HLI 15+ años',
    format: 'percentage',
    description:
      'Tasa oficial de analfabetismo específica de la población de 15 años y más hablante de lengua indígena (INEGI Censo 2020, Tabulado Etnicidad 06). Disponible a nivel nacional y estatal.',
    territorialLevels: ['nacional', 'entidad'],
    referenceUniverse: 'Hablantes de lengua indígena 15+ años (INEGI Etnicidad 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'AFRO_PCT_ANALF',
    label: 'Analfabetismo en población afromexicana 15+ (Estatal)',
    shortLabel: 'Analfabetismo afromexicana 15+ (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Condiciones educativas y económicas directas (Estatal · INEGI 2020)',
    unit: '% afromexicana 15+ años',
    format: 'percentage',
    description:
      'Tasa oficial de analfabetismo específica de la población afromexicana o afrodescendiente de 15 años y más (INEGI Censo 2020, Tabulado Etnicidad 16). Disponible a nivel nacional y estatal.',
    territorialLevels: ['nacional', 'entidad'],
    referenceUniverse: 'Población afromexicana 15+ años (INEGI Etnicidad 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'HLI_PCT_PEA',
    label: 'Participación económica (PEA) en hablantes de lengua indígena 12+ (Estatal)',
    shortLabel: 'PEA en HLI 12+ (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Condiciones educativas y económicas directas (Estatal · INEGI 2020)',
    unit: '% de HLI 12+ años',
    format: 'percentage',
    description:
      'Tasa específica de participación económica (PEA) de la población de 12 años y más hablante de lengua indígena (INEGI Censo 2020, Tabulado Etnicidad 08). Disponible a nivel nacional y estatal.',
    territorialLevels: ['nacional', 'entidad'],
    referenceUniverse: 'Hablantes de lengua indígena 12+ años (INEGI Etnicidad 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'AFRO_PCT_PEA',
    label: 'Participación económica (PEA) en población afromexicana 12+ (Estatal)',
    shortLabel: 'PEA afromexicana 12+ (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Condiciones educativas y económicas directas (Estatal · INEGI 2020)',
    unit: '% afromexicana 12+ años',
    format: 'percentage',
    description:
      'Tasa específica de participación económica (PEA) de la población afromexicana o afrodescendiente de 12 años y más (INEGI Censo 2020, Tabulado Etnicidad 18). Disponible a nivel nacional y estatal.',
    territorialLevels: ['nacional', 'entidad'],
    referenceUniverse: 'Población afromexicana 12+ años (INEGI Etnicidad 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  // --- 6. Contexto Educativo, Económico y de Vivienda Municipal (ITER 2020 cruzado con Tipología INPI) ---
  {
    code: 'CTX_GRAPROES',
    label: 'Grado promedio de escolaridad del territorio (Contexto ITER 2020)',
    shortLabel: 'Escolaridad promedio (años)',
    domain: 'indigena_afromexicana',
    subgroup: 'Contexto educativo, económico y de vivienda (ITER 2020)',
    unit: 'años de escolaridad',
    format: 'decimal',
    description:
      'Grado promedio de escolaridad de la población de 15 años y más del territorio (INEGI ITER 2020), para contraste socioeducativo según tipología municipal INPI.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Total municipal/estatal 15+ años (INEGI ITER 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    higherIsBetter: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'CTX_PCT_PISO_TIERRA',
    label: 'Viviendas con piso de tierra (Contexto vivienda ITER 2020)',
    shortLabel: 'Viviendas piso de tierra (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Contexto educativo, económico y de vivienda (ITER 2020)',
    unit: '% de viviendas',
    format: 'percentage',
    description:
      'Porcentaje de viviendas particulares habitadas con piso de tierra en la unidad territorial (INEGI ITER 2020), analizable por tipología municipal indígena y afromexicana INPI.',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Viviendas particulares habitadas del territorio (INEGI ITER 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'CTX_PCT_SIN_AGUA',
    label: 'Viviendas sin agua entubada (Contexto vivienda ITER 2020)',
    shortLabel: 'Viviendas sin agua (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Contexto educativo, económico y de vivienda (ITER 2020)',
    unit: '% de viviendas',
    format: 'percentage',
    description:
      'Porcentaje de viviendas particulares habitadas que no disponen de agua entubada en el ámbito de la vivienda (INEGI ITER 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Viviendas particulares habitadas del territorio (INEGI ITER 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  {
    code: 'CTX_PCT_SIN_DRENAJE',
    label: 'Viviendas sin drenaje (Contexto vivienda ITER 2020)',
    shortLabel: 'Viviendas sin drenaje (%)',
    domain: 'indigena_afromexicana',
    subgroup: 'Contexto educativo, económico y de vivienda (ITER 2020)',
    unit: '% de viviendas',
    format: 'percentage',
    description:
      'Porcentaje de viviendas particulares habitadas sin servicio de drenaje en la unidad territorial (INEGI ITER 2020).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'Viviendas particulares habitadas del territorio (INEGI ITER 2020)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2020,
  },
  // --- 7. Actualización 2025 (INEGI EIC 2025 · Encuesta probabilística IC 90%) ---
  {
    code: 'EIC25_PCT_AUTO_IND',
    label: 'Autoadscripción indígena (INEGI EIC 2025 · Encuesta IC 90%)',
    shortLabel: 'Autoadscripción indígena (2025)',
    domain: 'indigena_afromexicana',
    subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
    unit: '% población',
    format: 'percentage',
    description:
      'Estimación probabilística (IC 90%) de población que se considera indígena en la Encuesta Intercensal 2025 (INEGI, PCN_POB_IND).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'INEGI EIC 2025 · Encuesta probabilística (IC 90%)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2025,
  },
  {
    code: 'EIC25_PCT_HLI',
    label: 'Hablantes de lengua indígena 3+ años (INEGI EIC 2025 · Encuesta IC 90%)',
    shortLabel: 'Hablantes lengua indígena (2025)',
    domain: 'indigena_afromexicana',
    subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
    unit: '% población 3+ años',
    format: 'percentage',
    description:
      'Estimación probabilística (IC 90%) de población de 3 años y más hablante de lengua indígena en la Encuesta Intercensal 2025 (INEGI, PCN_P3YM_HLI).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'INEGI EIC 2025 · Encuesta probabilística (IC 90%)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2025,
  },
  {
    code: 'EIC25_PCT_AFRO',
    label: 'Población afromexicana o afrodescendiente (INEGI EIC 2025 · Encuesta IC 90%)',
    shortLabel: 'Población afromexicana (2025)',
    domain: 'indigena_afromexicana',
    subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
    unit: '% población',
    format: 'percentage',
    description:
      'Estimación probabilística (IC 90%) de población que se considera afromexicana o afrodescendiente en la Encuesta Intercensal 2025 (INEGI, PCN_POB_AFRO).',
    territorialLevels: ['nacional', 'entidad', 'municipio'],
    referenceUniverse: 'INEGI EIC 2025 · Encuesta probabilística (IC 90%)',
    denominatorCode: null,
    isCatalogOfficial: true,
    institutionalSource: 'inegi',
    referenceYear: 2025,
  },
];

let manifestPromise: Promise<DiversidadInpiManifest | null> | null = null;
let nacEntPromise: Promise<DiversidadUnitBundle | null> | null = null;
let munPromise: Promise<DiversidadUnitBundle | null> | null = null;

export function loadDiversidadInpiManifest(): Promise<DiversidadInpiManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch('./data/diversidad_inpi/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<DiversidadInpiManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function loadDiversidadInpiNacEnt(): Promise<DiversidadUnitBundle | null> {
  if (!nacEntPromise) {
    nacEntPromise = fetch('./data/diversidad_inpi/nacional_entidades.json')
      .then((res) => (res.ok ? (res.json() as Promise<DiversidadUnitBundle>) : null))
      .catch(() => null);
  }
  return nacEntPromise;
}

export function loadDiversidadInpiMunicipios(): Promise<DiversidadUnitBundle | null> {
  if (!munPromise) {
    munPromise = fetch('./data/diversidad_inpi/municipios.json')
      .then((res) => (res.ok ? (res.json() as Promise<DiversidadUnitBundle>) : null))
      .catch(() => null);
  }
  return munPromise;
}

function unitToValues(unit: DiversidadUnitRecord): {
  values: Record<string, number | null>;
  cellStatuses: Record<string, Exclude<CensusCellStatus, 'value' | 'zero'>>;
} {
  const values: Record<string, number | null> = {
    INPI_TIPOMUN_IND: unit.tipoMunIndCode ?? null,
    INPI_PCT_PHOG_IND: unit.pctPHogInd,
    INPI_PHOG_IND: unit.pHogInd,
    INPI_NUM_PUEBLOS: unit.numPueblos,
    INPI_PCT_AUTO_IND: unit.pctAutoInd,
    INPI_AUTO_IND: unit.autoInd,
    INPI_PCT_HLI: unit.pctHli,
    INPI_P3YM_HLI: unit.p3ymHli,
    INPI_PCT_MONOLINGUE: unit.pctMonolingueDeHli,
    INPI_TIPOMUN_AFRO: unit.tipoMunAfroCode ?? null,
    INPI_PCT_POB_AFRO: unit.pctPobAfro,
    INPI_POB_AFRO: unit.pobAfro,
    HLI_PCT_ANALF: unit.hliEduc?.pctAnalf ?? null,
    AFRO_PCT_ANALF: unit.afroEduc?.pctAnalf ?? null,
    HLI_PCT_PEA: unit.hliEcon?.pctPea ?? null,
    AFRO_PCT_PEA: unit.afroEcon?.pctPea ?? null,
    CTX_GRAPROES: unit.ctxGraproes,
    CTX_PCT_PISO_TIERRA: unit.ctxPctPisoTierra,
    CTX_PCT_SIN_AGUA: unit.ctxPctSinAgua,
    CTX_PCT_SIN_DRENAJE: unit.ctxPctSinDrenaje,
    EIC25_PCT_AUTO_IND: unit.eic25PctAutoInd,
    EIC25_PCT_HLI: unit.eic25PctHli,
    EIC25_PCT_AFRO: unit.eic25PctAfro,
    POBTOT: unit.pobTotal,
  };

  const cellStatuses: Record<string, Exclude<CensusCellStatus, 'value' | 'zero'>> = {};
  if (unit.autoIndCobertura.toLowerCase().includes('muestra insuficiente')) {
    cellStatuses.INPI_PCT_AUTO_IND = 'insufficient_sample';
    cellStatuses.INPI_AUTO_IND = 'insufficient_sample';
  }
  if (unit.eic25Status === 'muestra_insuficiente') {
    for (const k of ['EIC25_PCT_AUTO_IND', 'EIC25_PCT_HLI', 'EIC25_PCT_AFRO']) {
      if (values[k] === null) cellStatuses[k] = 'insufficient_sample';
    }
  }
  return { values, cellStatuses };
}

export function buildDiversidadTabularDatasets(params: {
  nacEnt: DiversidadUnitBundle | null;
  municipios: DiversidadUnitBundle | null;
}): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const { nacEnt, municipios } = params;
  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
  const indicatorCodes = DIVERSIDAD_INPI_INDICATORS.map((i) => i.code);
  const nowIso = new Date().toISOString();

  const buildAutoPrecision = (
    u: DiversidadUnitRecord,
  ): CensusRecord['precision'] | undefined => {
    if (
      u.autoIndEe !== null &&
      u.autoIndIcInf !== null &&
      u.autoIndIcSup !== null &&
      u.autoIndCv !== null
    ) {
      return {
        INPI_AUTO_IND: [u.autoIndEe, u.autoIndIcInf, u.autoIndIcSup, u.autoIndCv],
      };
    }
    return undefined;
  };

  if (nacEnt) {
    const nacUnit = nacEnt.units['00'];
    if (nacUnit) {
      const { values, cellStatuses } = unitToValues(nacUnit);
      const rec: CensusRecord = {
        cvegeo: '00',
        cveEnt: '00',
        name: nacUnit.name,
        entityName: 'Nacional',
        level: 'nacional',
        values,
        cellStatuses,
        precision: buildAutoPrecision(nacUnit),
      };
      result.nacional = {
        id: 'diversidad_inpi_nacional_2020',
        level: 'nacional',
        fileName: 'inpi_diversidad_2020_nacional.json',
        fileSizeBytes: 0,
        loadedAtIso: nowIso,
        sourceOrigin: 'hosted',
        recordCount: 1,
        detectedIndicatorCodes: indicatorCodes,
        zeroCellCount: 0,
        confidentialCellCount: 0,
        insufficientSampleCellCount: 0,
        unavailableCellCount: 0,
        suppressedCellCount: 0,
        duplicateRowsSkipped: 0,
        excludedAggregateRows: 0,
        records: [rec],
      };
    }

    const entRecords: CensusRecord[] = [];
    for (const [cve, u] of Object.entries(nacEnt.units)) {
      if (cve === '00') continue;
      const { values, cellStatuses } = unitToValues(u);
      entRecords.push({
        cvegeo: cve,
        cveEnt: cve,
        name: u.name,
        entityName: u.name,
        level: 'entidad',
        values,
        cellStatuses,
        precision: buildAutoPrecision(u),
      });
    }
    result.entidad = {
      id: 'diversidad_inpi_entidad_2020',
      level: 'entidad',
      fileName: 'inpi_diversidad_2020_entidades.json',
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: entRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      insufficientSampleCellCount: 0,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: entRecords,
    };
  }

  if (municipios) {
    const munRecords: CensusRecord[] = [];
    let miCount = 0;
    for (const [cve, u] of Object.entries(municipios.units)) {
      const { values, cellStatuses } = unitToValues(u);
      miCount += Object.values(cellStatuses).filter((s) => s === 'insufficient_sample').length;
      munRecords.push({
        cvegeo: cve,
        cveEnt: u.cveEnt,
        cveMun: u.cveMun,
        name: u.name,
        entityName: u.entityName,
        municipalityName: u.name,
        level: 'municipio' as TerritorialLevel,
        officialGradeLabel: u.tipoMunIndLabel ?? null,
        values,
        cellStatuses,
        precision: buildAutoPrecision(u),
      });
    }
    result.municipio = {
      id: 'diversidad_inpi_municipio_2020',
      level: 'municipio',
      fileName: 'inpi_diversidad_2020_municipios.json',
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: munRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      insufficientSampleCellCount: miCount,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: munRecords,
    };
  }

  return result;
}
