import type {
  ExternalInstitutionalSourceId,
  InstitutionalSourceId,
  InstitutionalSourceSpec,
} from '../types';

/**
 * Registry of official Mexican statistical sources integrated or architecturally prepared
 * in GeoSOCIAL México. Sources are strictly isolated by provenance to prevent mixing
 * Censo 2020 (ITER) counts with poverty, marginalization, or economic-unit surveys.
 */
export const INSTITUTIONAL_DATA_SOURCES: InstitutionalSourceSpec[] = [
  {
    id: 'inegi_iter_2020',
    acronym: 'INEGI · ITER 2020',
    fullName: 'Censo de Población y Vivienda 2020 — Principales resultados por localidad (ITER)',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/ccpv/2020/',
    status: 'active',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    joinKeyContract: 'CVEGEO oficial (2d Entidad · 5d Municipio · 9d Localidad) con ceros iniciales',
    thematicScope: [
      'Demografía y estructura por edad y sexo',
      'Educación, alfabetización y escolaridad',
      'Población indígena y afromexicana',
      'Migración y movilidad reciente',
      'Discapacidad y limitaciones',
      'Condición de actividad económica (PEA, ocupación, desocupación, PNEA)',
      'Afiliación a servicios de salud por institución',
      'Hogares censales y características de la vivienda',
    ],
    methodologicalSeparationNote:
      'Fuente censal principal activa. No incluye ingresos, salarios, pobreza multidimensional, PIB ni establecimientos económicos; dichos fenómenos pertenecen a fuentes institucionales independientes.',
    expectedKeyColumns: ['ENTIDAD', 'MUN', 'LOC', 'CVEGEO'],
    plannedIndicators: [],
  },
  {
    id: 'coneval',
    acronym: 'CONEVAL',
    fullName: 'Medición de la Pobreza Multidimensional e Índice de Rezago Social (IRS)',
    institution: 'Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL)',
    officialPortalUrl: 'https://www.coneval.org.mx/',
    status: 'prepared_adapter',
    supportedTerritorialLevels: ['entidad', 'municipio', 'localidad'],
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio para pobreza; 9d localidad para IRS) preservando ceros iniciales',
    thematicScope: [
      'Pobreza multidimensional y pobreza extrema (entidad y municipio)',
      'Carencias sociales (acceso efectivo a salud, seguridad social, alimentación, vivienda)',
      'Líneas de pobreza por ingresos',
      'Índice y grado de rezago social (entidad, municipio y localidad)',
    ],
    methodologicalSeparationNote:
      'Fuente independiente de INEGI ITER 2020. La pobreza y las carencias por ingresos o acceso efectivo no se estiman ni infieren a partir de los campos censales del ITER.',
    expectedKeyColumns: ['CVEGEO', 'CVE_MUN', 'CLAVE_MUNICIPIO', 'CVE_ENT', 'CLAVE_ENTIDAD', 'CVE_LOC'],
    plannedIndicators: [
      {
        code: 'CONEVAL_POB_PCT',
        label: 'Porcentaje de población en situación de pobreza',
        unit: '%',
        territorialScope: 'Entidad · Municipio',
      },
      {
        code: 'CONEVAL_POB_EXT_PCT',
        label: 'Porcentaje de población en pobreza extrema',
        unit: '%',
        territorialScope: 'Entidad · Municipio',
      },
      {
        code: 'CONEVAL_CAR_SALUD_PCT',
        label: 'Carencia por acceso a los servicios de salud',
        unit: '%',
        territorialScope: 'Entidad · Municipio',
      },
      {
        code: 'CONEVAL_IRS',
        label: 'Índice de rezago social (IRS)',
        unit: 'índice',
        territorialScope: 'Entidad · Municipio · Localidad',
      },
    ],
  },
  {
    id: 'conapo',
    acronym: 'CONAPO',
    fullName: 'Índices de Marginación y Proyecciones de Población',
    institution: 'Consejo Nacional de Población (CONAPO)',
    officialPortalUrl: 'https://www.gob.mx/conapo',
    status: 'prepared_adapter',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio, 9d localidad) con trazabilidad explícita del año de edición',
    thematicScope: [
      'Índice y grado de marginación (entidad, municipio y localidad)',
      'Índice de intensidad migratoria México–Estados Unidos',
      'Proyecciones de población y tasas demográficas proyectadas',
    ],
    methodologicalSeparationNote:
      'Fuente independiente de INEGI ITER 2020. Los índices sintéticos de marginación y proyecciones demográficas conservan su propia metodología, escala y edición temporal.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN', 'CVE_LOC', 'CLAVE'],
    plannedIndicators: [
      {
        code: 'CONAPO_IM_2020',
        label: 'Índice de marginación (IM)',
        unit: 'índice',
        territorialScope: 'Entidad · Municipio · Localidad',
      },
      {
        code: 'CONAPO_GM_2020',
        label: 'Grado de marginación',
        unit: 'categoría',
        territorialScope: 'Entidad · Municipio · Localidad',
      },
      {
        code: 'CONAPO_PROY_POB',
        label: 'Población proyectada a mitad de año',
        unit: 'habitantes',
        territorialScope: 'Nacional · Entidad · Municipio',
      },
    ],
  },
  {
    id: 'inegi_censos_economicos',
    acronym: 'INEGI · Censos Económicos',
    fullName: 'Censos Económicos (Unidades Económicas, Personal Ocupado y Producción)',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/ce/',
    status: 'prepared_adapter',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio) y clasificación SCIAN, estrictamente separado del Censo de Población',
    thematicScope: [
      'Unidades económicas (UE) y establecimientos por sector SCIAN',
      'Personal ocupado total en unidades económicas',
      'Remuneraciones totales y producción bruta total',
      'Valor agregado censal bruto (VACB) e inversión total',
    ],
    methodologicalSeparationNote:
      'Fuente económica independiente del Censo de Población 2020. El ITER mide condición laboral de personas residentes (12+ años), no establecimientos, salarios, valor agregado ni PIB.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN', 'ENTIDAD', 'MUNICIPIO'],
    plannedIndicators: [
      {
        code: 'CE_UE',
        label: 'Unidades económicas (UE)',
        unit: 'establecimientos',
        territorialScope: 'Nacional · Entidad · Municipio',
      },
      {
        code: 'CE_H001A',
        label: 'Personal ocupado total en unidades económicas',
        unit: 'personas',
        territorialScope: 'Nacional · Entidad · Municipio',
      },
      {
        code: 'CE_J000A',
        label: 'Total de remuneraciones',
        unit: 'millones de pesos',
        territorialScope: 'Nacional · Entidad · Municipio',
      },
      {
        code: 'CE_A131A',
        label: 'Valor agregado censal bruto (VACB)',
        unit: 'millones de pesos',
        territorialScope: 'Nacional · Entidad · Municipio',
      },
    ],
  },
];

export const INSTITUTIONAL_SOURCES_BY_ID: Record<InstitutionalSourceId, InstitutionalSourceSpec> =
  Object.fromEntries(
    INSTITUTIONAL_DATA_SOURCES.map((source) => [source.id, source]),
  ) as Record<InstitutionalSourceId, InstitutionalSourceSpec>;

export const EXTERNAL_INSTITUTIONAL_SOURCES: InstitutionalSourceSpec[] =
  INSTITUTIONAL_DATA_SOURCES.filter(
    (source): source is InstitutionalSourceSpec & { id: ExternalInstitutionalSourceId } =>
      source.id !== 'inegi_iter_2020',
  );
