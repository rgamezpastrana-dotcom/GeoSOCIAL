import type {
  ExternalInstitutionalSourceId,
  InstitutionalSourceId,
  InstitutionalSourceSpec,
} from '../types';
import { CENSUS_DOMAINS } from './indicators';

export const DEFAULT_DATA_SOURCE_ID: InstitutionalSourceId = 'inegi_iter_2020';

/**
 * Catálogo centralizado de fuentes sociodemográficas oficiales de GeoSOCIAL México.
 *
 * Cada fuente incluye los metadatos completos requeridos:
 * - Institución responsable
 * - Nombre del conjunto de datos
 * - Año de referencia
 * - Cobertura geográfica
 * - Nivel de desagregación territorial
 * - Indicadores disponibles y módulos temáticos
 * - Unidades de medida
 * - Metodología
 * - URL oficial
 * - Fecha de actualización
 *
 * Las fuentes aún no cargadas se identifican explícitamente como «pendiente de integración»
 * sin fabricar datos ni inventar direcciones de servicios externos.
 */
export const INSTITUTIONAL_DATA_SOURCES: InstitutionalSourceSpec[] = [
  {
    id: 'inegi_iter_2020',
    acronym: 'INEGI · Censo 2020 (ITER)',
    fullName: 'Censo de Población y Vivienda 2020 — Principales resultados por localidad (ITER)',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'censo',
    referenceYear: 2020,
    referenceYearLabel: '2020',
    geographicCoverage:
      'Estados Unidos Mexicanos (32 entidades federativas, 2,469 municipios y localidades censales)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    interactiveTerritorialLevels: ['entidad', 'municipio', 'localidad'],
    thematicModules: CENSUS_DOMAINS.map((d) => ({
      id: d.id,
      label: d.label,
      description: d.description,
    })),
    unitsOfMeasure: [
      'personas',
      'viviendas',
      'hogares',
      '%',
      'hab./km²',
      'hab./ha',
      'km²',
      'hectáreas',
      'años de escolaridad',
      'hombres por 100 mujeres',
      'dependientes por 100 activos',
    ],
    methodology:
      'Enumeración censal exhaustiva referida al 15 de marzo de 2020 (ITER oficial INEGI). Se preservan las claves geoestadísticas CVEGEO con ceros iniciales (2d entidad, 5d municipio, 9d localidad), diferenciando cero real (0), confidencialidad estadística (*) y no disponible (N/D). Vinculación cartográfica predeterminada con Marco Geoestadístico 2020 y superficies geodésicas WGS84. No incluye ingresos, salarios, pobreza multidimensional ni PIB.',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/ccpv/2020/',
    updatedAt: '2021-01-25',
    availabilityStatus: 'available',
    openFormats: ['CSV', 'JSON', 'TopoJSON'],
    hostedManifestPath: './data/iter2020/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio · 9d Localidad) con ceros iniciales conservados',
    thematicScope: [
      'Demografía, estructura por edad y sexo y densidad poblacional',
      'Educación, alfabetización y grado promedio de escolaridad',
      'Población indígena y afromexicana',
      'Migración y movilidad territorial reciente',
      'Discapacidad y limitaciones en la actividad cotidiana',
      'Condición de actividad económica (PEA, ocupación, desocupación, PNEA)',
      'Afiliación a servicios de salud por institución',
      'Hogares censales, vivienda, servicios básicos y conectividad',
    ],
    methodologicalSeparationNote:
      'Fuente censal principal activa y predeterminada (conteo censal exhaustivo). No incluye ingresos, salarios, pobreza multidimensional, PIB ni establecimientos económicos; dichos fenómenos pertenecen a fuentes institucionales independientes.',
    expectedKeyColumns: ['ENTIDAD', 'MUN', 'LOC', 'CVEGEO'],
    plannedIndicators: [],
  },
  {
    id: 'inegi_intercensal_2025',
    acronym: 'INEGI · Encuesta Intercensal 2025 (EIC)',
    fullName:
      'Encuesta Intercensal 2025 (EIC 2025) — Principales resultados y estimaciones con precisión estadística',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'encuesta_probabilistica',
    confidenceLevelPercent: 90,
    localityCoverageDisclaimer:
      'Cobertura parcial de localidades: la EIC 2025 publica únicamente las 233 localidades de 50,000 y más habitantes (conforme al umbral censal), lo cual NO equivale a la cobertura exhaustiva de localidades del Censo de Población y Vivienda 2020.',
    referenceYear: 2025,
    referenceYearLabel: '2025',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas, 2,478 municipios del MG 2025 y 233 localidades de 50,000 y más habitantes)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    interactiveTerritorialLevels: ['entidad', 'municipio', 'localidad'],
    thematicModules: [
      {
        id: 'demografia',
        label: 'Demografía y estructura etaria',
        description:
          'Población total estimada, estructura por sexo y grupos quinquenales de edad, índices demográficos, situación conyugal y densidad sobre MG 2025.',
      },
      {
        id: 'fecundidad',
        label: 'Fecundidad',
        description:
          'Promedio de hijas e hijos nacidos vivos (PROM_HNV), tasa global de fecundidad (TGF) y porcentaje de mujeres con hijos nacidos vivos.',
      },
      {
        id: 'migracion',
        label: 'Migración y movilidad',
        description:
          'Lugar de nacimiento, residencia en octubre de 2020, migración interna e internacional y causas de desplazamiento.',
      },
      {
        id: 'educacion',
        label: 'Educación',
        description:
          'Asistencia escolar por edad, alfabetización, grado promedio de escolaridad y distribución por nivel educativo aprobado.',
      },
      {
        id: 'indigena_afromexicana',
        label: 'Población indígena y afromexicana',
        description:
          'Autoadscripción indígena, hablantes de lengua indígena, monolingüismo, hogares indígenas y población afromexicana o afrodescendiente.',
      },
      {
        id: 'discapacidad',
        label: 'Discapacidad',
        description:
          'Población con discapacidad, tipo de dificultad (ver, oír, caminar, recordar, autocuidado, hablar) y causas de la discapacidad.',
      },
      {
        id: 'salud',
        label: 'Salud (afiliación y uso)',
        description:
          'Afiliación a servicios de salud por institución (IMSS, ISSSTE, IMSS-Bienestar, privado, otros) y uso efectivo de servicios médicos.',
      },
      {
        id: 'economia',
        label: 'Actividad económica',
        description:
          'Condición de actividad económica (PEA, ocupada, desocupada, PNEA), posición en el trabajo, prestaciones laborales y movilidad cotidiana.',
      },
      {
        id: 'hogares',
        label: 'Hogares',
        description:
          'Total de hogares, población en hogares, jefatura femenina/masculina, ingresos monetarios no laborales (remesas, programas, jubilaciones) y seguridad alimentaria.',
      },
      {
        id: 'vivienda',
        label: 'Vivienda',
        description:
          'Viviendas particulares habitadas, promedio de ocupantes, hacinamiento, cuartos, materiales de pisos/paredes/techos, cocina y tenencia/escrituración.',
      },
      {
        id: 'servicios',
        label: 'Servicios básicos',
        description:
          'Electricidad, agua entubada, equipamiento hidráulico y energético (tinaco, cisterna, calentador solar), drenaje, sanitario y manejo de residuos.',
      },
      {
        id: 'conectividad',
        label: 'Bienes y conectividad',
        description:
          'Disponibilidad de refrigerador, lavadora, vehículos, bicicleta, computadora, teléfono celular, Internet, televisión de paga y servicios digitales.',
      },
    ],
    unitsOfMeasure: [
      'personas',
      'viviendas',
      'hogares',
      '%',
      'hab./km²',
      'hab./ha',
      'km²',
      'hectáreas',
      'años',
      'años promedio',
      'hijas(os) por mujer',
      'ocupantes/vivienda',
      'hombres por 100 mujeres',
    ],
    methodology:
      'Encuesta probabilística del INEGI con fecha de referencia al 15 de octubre de 2025 (341 indicadores oficiales en tabulado conjunto_datos_eic2025_105.csv). A diferencia del Censo 2020, sus resultados son estimaciones muestrales acompañadas de medidas oficiales de precisión estadística (Error estándar, Intervalo de confianza al 90% y Coeficiente de variación: Alta CV < 15%, Moderada 15% ≤ CV < 30%, Baja CV ≥ 30%). Incluye 750 municipios censados (*) y 7 con muestra insuficiente (** / MI). A nivel localidad publica únicamente las 233 localidades de 50,000 y más habitantes. Vinculada 1:1 con el Marco Geoestadístico 2025 (2,478 municipios).',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/eic/2025/',
    updatedAt: '2026-09-22',
    availabilityStatus: 'available',
    openFormats: ['CSV', 'JSON', 'GeoJSON'],
    hostedManifestPath: './data/eic2025/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio · 9d Localidad 50k+) con ceros iniciales enlazado 1:1 con Marco Geoestadístico 2025',
    thematicScope: [
      'Población total, sexo, grupos quinquenales de edad, situación conyugal y densidad (MG 2025)',
      'Fecundidad, migración interna/internacional y desplazamiento',
      'Educación, población indígena/afromexicana y discapacidad',
      'Salud (derechohabiencia y uso), actividad económica y movilidad cotidiana',
      'Hogares, vivienda, servicios básicos, equipamiento, bienes y conectividad',
      'Precisión estadística oficial INEGI por indicador (EE, IC 90%, CV %)',
    ],
    methodologicalSeparationNote:
      'Estimaciones derivadas de encuesta probabilística (no conteo censal exhaustivo). Cada indicador conserva su error estándar, intervalo de confianza al 90% y coeficiente de variación oficial. A nivel localidad únicamente se publican las 233 localidades de 50,000 y más habitantes.',
    expectedKeyColumns: ['CVE_ENT', 'CVE_MUN', 'CVE_LOC', 'CVEGEO', 'ESTIMADOR'],
    plannedIndicators: [],
  },
  {
    id: 'coneval',
    acronym: 'CONEVAL · Pobreza y Rezago Social',
    fullName: 'Medición de la Pobreza Multidimensional e Índice de Rezago Social (IRS)',
    institution: 'Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL)',
    statisticalNature: 'estimacion_compuesta',
    referenceYear: 2020,
    referenceYearLabel: '2020',
    geographicCoverage:
      'Estados Unidos Mexicanos (32 entidades federativas y municipios con estimación oficial de pobreza y rezago social)',
    supportedTerritorialLevels: ['entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'economia',
        label: 'Pobreza multidimensional e ingresos',
        description:
          'Pobreza multidimensional, pobreza extrema, vulnerabilidad por ingresos y líneas de bienestar (CONEVAL).',
      },
      {
        id: 'salud',
        label: 'Carencias sociales y salud',
        description:
          'Carencia por acceso a servicios de salud, seguridad social y alimentación nutritiva y de calidad.',
      },
      {
        id: 'vivienda',
        label: 'Rezago social y vivienda',
        description:
          'Índice de rezago social (IRS) y carencias por calidad, espacios y servicios básicos en la vivienda.',
      },
    ],
    unitsOfMeasure: ['%', 'personas', 'índice (desviación estándar)', 'categoría'],
    methodology:
      'Metodología oficial multidimensional de CONEVAL que combina el espacio del bienestar económico (líneas de pobreza por ingresos) y los seis derechos sociales (rezago educativo, acceso efectivo a salud, seguridad social, calidad y espacios de la vivienda, servicios básicos y alimentación). La medición municipal se publica a nivel entidad y municipio; las carencias por ingresos nunca se infieren del ITER.',
    officialPortalUrl: 'https://www.coneval.org.mx/Medicion/Paginas/PobrezaInicio.aspx',
    updatedAt: 'Pendiente de integración',
    availabilityStatus: 'pending',
    openFormats: ['CSV', 'JSON'],
    hostedManifestPath: null,
    status: 'prepared_adapter',
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio) preservando ceros iniciales',
    thematicScope: [
      'Pobreza multidimensional y pobreza extrema (entidad y municipio)',
      'Carencias sociales (acceso efectivo a salud, seguridad social, alimentación, vivienda)',
      'Líneas de pobreza por ingresos',
      'Índice y grado de rezago social (IRS)',
    ],
    methodologicalSeparationNote:
      'Fuente pendiente de integración. Independiente de INEGI ITER 2020: la pobreza y las carencias por ingresos o acceso efectivo nunca se estiman a partir de campos censales del ITER.',
    expectedKeyColumns: ['CVEGEO', 'CVE_MUN', 'CLAVE_MUNICIPIO', 'CVE_ENT', 'CLAVE_ENTIDAD'],
    plannedIndicators: [
      {
        code: 'CONEVAL_POB_PCT',
        label: 'Porcentaje de población en situación de pobreza',
        shortLabel: 'Pobreza multidimensional (%)',
        domain: 'economia',
        subgroup: 'Pobreza multidimensional',
        unit: '%',
        format: 'percentage',
        description: 'Porcentaje de población en situación de pobreza multidimensional según metodología CONEVAL.',
        territorialScope: 'Entidad · Municipio',
        referenceUniverse: 'Población en hogares con estimación CONEVAL',
      },
      {
        code: 'CONEVAL_POB_EXT_PCT',
        label: 'Porcentaje de población en pobreza extrema',
        shortLabel: 'Pobreza extrema (%)',
        domain: 'economia',
        subgroup: 'Pobreza multidimensional',
        unit: '%',
        format: 'percentage',
        description: 'Porcentaje de población con tres o más carencias sociales e ingreso inferior a la línea de pobreza extrema.',
        territorialScope: 'Entidad · Municipio',
        referenceUniverse: 'Población en hogares con estimación CONEVAL',
      },
      {
        code: 'CONEVAL_CAR_SALUD_PCT',
        label: 'Carencia por acceso a los servicios de salud',
        shortLabel: 'Carencia de acceso a salud (%)',
        domain: 'salud',
        subgroup: 'Carencias sociales',
        unit: '%',
        format: 'percentage',
        description: 'Porcentaje de población que presenta carencia por acceso efectivo a servicios de salud.',
        territorialScope: 'Entidad · Municipio',
        referenceUniverse: 'Población con estimación CONEVAL',
      },
      {
        code: 'CONEVAL_IRS',
        label: 'Índice de rezago social (IRS)',
        shortLabel: 'Índice de rezago social',
        domain: 'vivienda',
        subgroup: 'Rezago social',
        unit: 'índice',
        format: 'decimal',
        description: 'Medida ponderada de carencias en educación, salud, servicios básicos y espacios en la vivienda.',
        territorialScope: 'Entidad · Municipio',
        referenceUniverse: 'Unidades territoriales evaluadas por CONEVAL',
      },
    ],
  },
  {
    id: 'conapo',
    acronym: 'CONAPO · Marginación y Proyecciones',
    fullName: 'Índices de Marginación y Proyecciones de Población',
    institution: 'Consejo Nacional de Población (CONAPO)',
    statisticalNature: 'estimacion_compuesta',
    referenceYear: 2020,
    referenceYearLabel: '2020',
    geographicCoverage:
      'Estados Unidos Mexicanos (32 entidades federativas, municipios y localidades con índice de marginación)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    interactiveTerritorialLevels: ['entidad', 'municipio', 'localidad'],
    thematicModules: [
      {
        id: 'demografia',
        label: 'Proyecciones demográficas',
        description: 'Proyecciones de población a mitad de año, estructura etaria y tasas demográficas CONAPO.',
      },
      {
        id: 'vivienda',
        label: 'Índices de marginación',
        description: 'Índice y grado de marginación (método DP2) por entidad, municipio y localidad.',
      },
      {
        id: 'migracion',
        label: 'Intensidad migratoria',
        description: 'Índice de intensidad migratoria México–Estados Unidos y recepción de remesas.',
      },
    ],
    unitsOfMeasure: ['índice', 'personas', '%', 'categoría'],
    methodology:
      'Construcción sintética de índices de marginación mediante el método de Distancia P2 (DP2) a partir de exclusiones estructurales en educación, vivienda, distribución poblacional e ingresos monetarios, además de proyecciones demográficas por componentes. Conserva su propia escala y año de edición independiente del ITER.',
    officialPortalUrl: 'https://www.gob.mx/conapo',
    updatedAt: 'Pendiente de integración',
    availabilityStatus: 'pending',
    openFormats: ['CSV', 'JSON'],
    hostedManifestPath: null,
    status: 'prepared_adapter',
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio, 9d localidad) con ceros iniciales conservados',
    thematicScope: [
      'Índice y grado de marginación (entidad, municipio y localidad)',
      'Índice de intensidad migratoria México–Estados Unidos',
      'Proyecciones de población y tasas demográficas proyectadas',
    ],
    methodologicalSeparationNote:
      'Fuente pendiente de integración. Los índices sintéticos de marginación y proyecciones demográficas conservan su propia metodología, escala y edición temporal.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN', 'CVE_LOC', 'CLAVE'],
    plannedIndicators: [
      {
        code: 'CONAPO_IM_2020',
        label: 'Índice de marginación (IM)',
        shortLabel: 'Índice de marginación',
        domain: 'vivienda',
        subgroup: 'Marginación territorial',
        unit: 'índice',
        format: 'decimal',
        description: 'Índice de marginación calculado mediante metodología DP2 de CONAPO.',
        territorialScope: 'Entidad · Municipio · Localidad',
        referenceUniverse: 'Unidades territoriales evaluadas por CONAPO',
      },
      {
        code: 'CONAPO_IIM_2020',
        label: 'Índice de intensidad migratoria México–EE. UU.',
        shortLabel: 'Intensidad migratoria',
        domain: 'migracion',
        subgroup: 'Migración internacional',
        unit: 'índice',
        format: 'decimal',
        description: 'Medida sintética de participación de hogares en flujos migratorios internacionales y remesas.',
        territorialScope: 'Entidad · Municipio',
        referenceUniverse: 'Hogares censales evaluados por CONAPO',
      },
      {
        code: 'CONAPO_PROY_POB',
        label: 'Población proyectada a mitad de año',
        shortLabel: 'Población proyectada',
        domain: 'demografia',
        subgroup: 'Proyecciones',
        unit: 'personas',
        format: 'integer',
        description: 'Estimación demográfica proyectada a mitad de año por entidad o municipio.',
        territorialScope: 'Nacional · Entidad · Municipio',
        referenceUniverse: 'Población total proyectada',
      },
    ],
  },
  {
    id: 'inegi_censos_economicos',
    acronym: 'INEGI · Censos Económicos',
    fullName: 'Censos Económicos (Unidades Económicas, Personal Ocupado y Valor Agregado)',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'censo_economico',
    referenceYear: 2024,
    referenceYearLabel: '2024',
    geographicCoverage:
      'Estados Unidos Mexicanos (32 entidades federativas y municipios con actividad económica censada)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'economia',
        label: 'Estructura económica y establecimientos',
        description:
          'Unidades económicas (UE), personal ocupado total, remuneraciones y valor agregado censal bruto (VACB) por entidad y municipio.',
      },
    ],
    unitsOfMeasure: ['establecimientos', 'personas', 'millones de pesos', '%'],
    methodology:
      'Censo económico quinquenal del INEGI basado en establecimientos productores de bienes y servicios clasificados conforme al Sistema de Clasificación Industrial de América del Norte (SCIAN). Se publica a nivel nacional, estatal y municipal (no a nivel localidad rural). Estrictamente separado del Censo de Población y Vivienda.',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/ce/',
    updatedAt: 'Pendiente de integración',
    availabilityStatus: 'pending',
    openFormats: ['CSV', 'JSON'],
    hostedManifestPath: null,
    status: 'prepared_adapter',
    joinKeyContract:
      'Enlace independiente por CVEGEO (2d entidad, 5d municipio) y clasificación SCIAN con ceros iniciales',
    thematicScope: [
      'Unidades económicas (UE) y establecimientos por sector SCIAN',
      'Personal ocupado total en unidades económicas',
      'Remuneraciones totales y producción bruta total',
      'Valor agregado censal bruto (VACB) e inversión total',
    ],
    methodologicalSeparationNote:
      'Fuente pendiente de integración. El ITER mide condición laboral de personas residentes (12+ años), no establecimientos, salarios, valor agregado ni PIB.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN', 'ENTIDAD', 'MUNICIPIO'],
    plannedIndicators: [
      {
        code: 'CE_UE',
        label: 'Unidades económicas (UE)',
        shortLabel: 'Unidades económicas',
        domain: 'economia',
        subgroup: 'Establecimientos',
        unit: 'establecimientos',
        format: 'integer',
        description: 'Total de unidades económicas activas registradas en los Censos Económicos.',
        territorialScope: 'Nacional · Entidad · Municipio',
        referenceUniverse: 'Unidades económicas censadas',
      },
      {
        code: 'CE_H001A',
        label: 'Personal ocupado total en unidades económicas',
        shortLabel: 'Personal ocupado (UE)',
        domain: 'economia',
        subgroup: 'Empleo en establecimientos',
        unit: 'personas',
        format: 'integer',
        description: 'Total de personal ocupado remunerado y no remunerado en unidades económicas.',
        territorialScope: 'Nacional · Entidad · Municipio',
        referenceUniverse: 'Unidades económicas censadas',
      },
      {
        code: 'CE_J000A',
        label: 'Total de remuneraciones',
        shortLabel: 'Remuneraciones totales',
        domain: 'economia',
        subgroup: 'Producción y valor agregado',
        unit: 'millones de pesos',
        format: 'decimal',
        description: 'Pagos y aportaciones en dinero y especie al personal remunerado.',
        territorialScope: 'Nacional · Entidad · Municipio',
        referenceUniverse: 'Unidades económicas censadas',
      },
      {
        code: 'CE_A131A',
        label: 'Valor agregado censal bruto (VACB)',
        shortLabel: 'Valor agregado (VACB)',
        domain: 'economia',
        subgroup: 'Producción y valor agregado',
        unit: 'millones de pesos',
        format: 'decimal',
        description: 'Valor de la producción que se añade durante el proceso de trabajo en unidades económicas.',
        territorialScope: 'Nacional · Entidad · Municipio',
        referenceUniverse: 'Unidades económicas censadas',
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
