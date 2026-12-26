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
    id: 'conapo',
    acronym: 'CONAPO · Índice de Marginación (2010–2025)',
    fullName: 'Índices de Marginación por Entidad Federativa y Municipio (CONAPO · Ediciones 2010, 2015, 2020 y 2025)',
    institution: 'Consejo Nacional de Población (CONAPO)',
    statisticalNature: 'estimacion_compuesta',
    referenceYear: 2025,
    referenceYearLabel: '2010 · 2015 · 2020 · 2025',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,456–2,478 municipios según edición oficial)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'marginacion_rezago',
        label: 'Marginación y rezago social',
        description:
          'Índice de marginación (DP2 bruto y normalizado), grado oficial de marginación (5 categorías), rezago educativo, carencias de servicios básicos, características de la vivienda, hacinamiento, localidad rural (<5,000 hab.) e ingresos laborales (≤2 SM).',
      },
    ],
    unitsOfMeasure: ['categoría oficial (5 grados)', 'índice DP2', 'índice (0–1)', '%', 'personas', 'lugar nacional'],
    methodology:
      'Construcción oficial de CONAPO mediante el método de Distancia P2 (DP2) sobre 9 indicadores socioeconómicos de exclusión estructural. Ediciones 2010, 2015 y 2020 utilizan estratificación de Dalenius y Hodges y Marco Geoestadístico 2020 (2,469 municipios en 2020); la edición 2025 utiliza Encuesta Intercensal 2025 (8 indicadores, 7 municipios imputados con media de vecinos) + Censo 2020 (PL.5000), estratificación óptima 1D por mediana L1 (Song, Zhong y Wang, 2026) y Marco Geoestadístico 2025 (2,478 municipios). Los 5 grados oficiales publicados (Muy bajo, Bajo, Medio, Alto, Muy alto) se conservan íntegros sin recálculo por cuantiles.',
    officialPortalUrl: 'https://www.gob.mx/conapo/documentos/indices-de-marginacion-2025',
    updatedAt: '2026-10-15',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/marginacion_rezago/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio) con ceros iniciales enlazado a MG 2020 (2010–2020) y MG 2025 (2025)',
    thematicScope: [
      'Grado oficial de marginación (5 categorías institucionales sin recálculo por cuantiles)',
      'Índice de marginación DP2 bruto (IM) y normalizado (IMN 0–1)',
      'Rezago educativo (analfabetismo y educación básica incompleta)',
      'Carencias de servicios básicos (drenaje/excusado, energía eléctrica, agua entubada)',
      'Características de la vivienda (piso de tierra) y hacinamiento (VHAC)',
      'Distribución poblacional (<5,000 hab.) e ingresos laborales (≤2 salarios mínimos)',
    ],
    methodologicalSeparationNote:
      'Fuente oficial CONAPO. En el método DP2, un valor numérico mayor del índice IM/IMN refleja MENOR marginación. La edición 2025 no es aritméticamente restable con 2020 en IM/IMN por cambio de escenario de referencia, fuente muestral (EIC 2025) y método de estratificación (mediana L1 vs. Dalenius-Hodges); sí es verificable la transición de grados oficiales y el cambio en puntos porcentuales (Δ pp) de los indicadores estructurales comparables.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'coneval',
    acronym: 'CONEVAL · Índice de Rezago Social (2000–2020)',
    fullName: 'Índice de Rezago Social (IRS) por Entidad, Municipio y Localidad (CONEVAL · Ediciones 2000, 2005, 2010, 2015 y 2020)',
    institution: 'Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL)',
    statisticalNature: 'estimacion_compuesta',
    localityCoverageDisclaimer:
      'El nivel localidad está disponible oficialmente para la edición 2020 (108,149 localidades evaluadas por CONEVAL). En 2015 no se publicó IRS a nivel localidad.',
    referenceYear: 2020,
    referenceYearLabel: '2000 · 2005 · 2010 · 2015 · 2020',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas, 2,442–2,469 municipios y 108,149 localidades en 2020)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio', 'localidad'],
    interactiveTerritorialLevels: ['entidad', 'municipio', 'localidad'],
    thematicModules: [
      {
        id: 'marginacion_rezago',
        label: 'Marginación y rezago social',
        description:
          'Índice de rezago social (ACP), grado oficial de rezago social (5 categorías), rezago educativo, carencia de servicios de salud, servicios básicos de la vivienda, calidad del piso y activos del hogar (lavadora y refrigerador).',
      },
    ],
    unitsOfMeasure: ['categoría oficial (5 grados)', 'índice ACP', '%', 'personas', 'lugar nacional'],
    methodology:
      'Medida ponderada oficial de CONEVAL calculada mediante Análisis de Componentes Principales (ACP) sobre 11 indicadores de educación, acceso a servicios de salud, servicios básicos, calidad y espacios (piso de tierra) y activos en la vivienda (lavadora y refrigerador). Estratificación oficial en 5 grados mediante Dalenius y Hodges (Muy bajo, Bajo, Medio, Alto, Muy alto), preservada íntegra sin recálculo por cuantiles. No incluye hacinamiento ni ingresos monetarios.',
    officialPortalUrl: 'https://www.coneval.org.mx/Medicion/IRS/Paginas/Indice_Rezago_Social_2020.aspx',
    updatedAt: '2021-05-14',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/marginacion_rezago/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio · 9d Localidad en 2020) con ceros iniciales enlazado a Marco Geoestadístico 2020',
    thematicScope: [
      'Grado oficial de rezago social (5 categorías institucionales sin recálculo por cuantiles)',
      'Índice de rezago social (IRS por ACP) y lugar nacional',
      'Rezago educativo (analfabetismo 15+, inasistencia 6–14 años, educación básica incompleta 15+)',
      'Salud (población sin derechohabiencia a servicios de salud)',
      'Carencias de servicios básicos (excusado/sanitario, agua entubada, drenaje, energía eléctrica)',
      'Características y bienes de la vivienda (piso de tierra, sin lavadora, sin refrigerador)',
    ],
    methodologicalSeparationNote:
      'Fuente oficial CONEVAL (IRS transversal 2000–2020). Un valor más alto y positivo de IRS indica MAYOR rezago social (polaridad opuesta al DP2 de CONAPO). Por ser un índice ACP estandarizado en cada corte anual, el puntaje bruto IRS no debe restarse entre años; en cambio, los 11 indicadores porcentuales de carencias sí permiten calcular variación en puntos porcentuales (Δ pp) entre 2000, 2005, 2010, 2015 y 2020.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN', 'CVE_LOC'],
    plannedIndicators: [],
  },
  {
    id: 'pobreza_coneval_inegi',
    acronym: 'CONEVAL · INEGI · Pobreza y Carencias Sociales (2010–2024)',
    fullName:
      'Medición Oficial de Pobreza Multidimensional y Carencias Sociales (CONEVAL Municipal/Estatal 2010, 2015, 2020 · INEGI Nacional/Estatal 2022 y 2024)',
    institution:
      'Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL 2010–2020) e Instituto Nacional de Estadística y Geografía (INEGI 2022–2024)',
    statisticalNature: 'estimacion_compuesta',
    confidenceLevelPercent: 95,
    localityCoverageDisclaimer:
      'Las mediciones oficiales de pobreza municipal de CONEVAL (2010, 2015 y 2020) cubren entidades federativas y municipios (no localidades). Las mediciones posteriores publicadas por INEGI (2022 y 2024, base ENIGH) están disponibles oficialmente únicamente a nivel nacional y por entidad federativa; no existen estimaciones municipales oficiales para 2022 ni 2024.',
    referenceYear: 2020,
    referenceYearLabel: '2010 · 2015 · 2020 (CONEVAL) · 2022 · 2024 (INEGI)',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas en 2010–2024; 2,456–2,469 municipios en 2010, 2015 y 2020)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'pobreza_carencias',
        label: 'Pobreza y carencias sociales',
        description:
          'Pobreza multidimensional, moderada y extrema; vulnerabilidad por carencias e ingresos; las seis carencias sociales (rezago educativo, salud, seguridad social, calidad y espacios de la vivienda, servicios básicos y alimentación nutritiva) y líneas de pobreza por ingresos (LPI y LPEI), en personas absolutas y porcentaje oficial.',
      },
    ],
    unitsOfMeasure: ['personas', '%'],
    methodology:
      'Medición multidimensional oficial de la pobreza en México conforme a la Ley General de Desarrollo Social (LGDS). Para 2010, 2015 y 2020 (CONEVAL), las estimaciones municipales combinan el MCS-ENIGH / MEC con la muestra censal / Encuesta Intercensal mediante estimación en áreas pequeñas (SAE) calibrada a las entidades federativas. Para 2022 y 2024 (INEGI, serie PM 2016–2024), las cifras oficiales provienen de la ENIGH a nivel nacional y por entidad federativa (con intervalos de confianza al 95% y CV% en 2024). Regla estricta de agregación: los porcentajes regionales siempre se calculan como (Σ personas del indicador / Σ población de referencia de pobreza) × 100; nunca se suman porcentajes municipales.',
    officialPortalUrl: 'https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx',
    updatedAt: '2025-08-13',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/pobreza/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad en 2010–2024 · 5d Municipio en 2010, 2015 y 2020) con ceros iniciales conservados',
    thematicScope: [
      'Pobreza multidimensional (total, moderada y extrema) en personas y porcentaje',
      'Población vulnerable por carencias sociales, vulnerable por ingresos y no pobre y no vulnerable',
      'Seis carencias sociales: rezago educativo, servicios de salud, seguridad social, calidad y espacios de la vivienda, servicios básicos y alimentación nutritiva y de calidad',
      'Población con al menos una carencia social y con tres o más carencias sociales',
      'Bienestar económico: población con ingreso inferior a la Línea de Pobreza por Ingresos (LPI) y a la Línea de Pobreza Extrema por Ingresos (LPEI)',
    ],
    methodologicalSeparationNote:
      'En 2010, 2015 y 2020 se muestran las bases oficiales municipales y estatales de CONEVAL (calibradas al MCS-ENIGH/MEC). Para 2022 y 2024 se incorporan las mediciones oficiales posteriores publicadas por INEGI (ENIGH) únicamente a nivel nacional y por entidad federativa, respetando la disponibilidad oficial. Los porcentajes regionales nunca se obtienen sumando porcentajes municipales, sino dividiendo numeradores y denominadores poblacionales compatibles.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'pnud_idh_2010_2020',
    acronym: 'PNUD · IDH 2010–2020',
    fullName:
      'Informe de Desarrollo Humano Municipal 2010–2020: una década de transformaciones locales en México',
    institution: 'Programa de las Naciones Unidas para el Desarrollo (PNUD) en México',
    statisticalNature: 'estimacion_compuesta',
    localityCoverageDisclaimer:
      'El Informe de Desarrollo Humano Municipal 2010–2020 del PNUD México cubre el ámbito nacional, estatal (32 entidades) y municipal (sin desagregación a localidad). En Oaxaca, el IDH y sus subíndices (salud, educación e ingreso) se estimaron oficialmente en 30 distritos; los 570 municipios de Oaxaca muestran el valor oficial de su distrito con aviso metodológico explícito. El Índice de Desigualdad de Género (IDG) y sus subíndices por sexo están publicados a nivel municipal únicamente para 2020 (con serie nacional 2010–2020).',
    referenceYear: 2020,
    referenceYearLabel: '2010 · 2015 · 2020 (IDH) · 2020 (IDG) · 2018 (ICFM)',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,457 municipios — 1,887 municipios directos y 570 municipios de Oaxaca vinculados a sus 30 distritos oficiales PNUD)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'desarrollo_humano',
        label: 'Desarrollo humano y desigualdad',
        description:
          'Índice de Desarrollo Humano (IDH), categorías oficiales PNUD (Bajo, Medio, Alto, Muy alto), subíndices de salud, educación e ingreso (2010, 2015 y 2020), Índice de Desigualdad de Género (IDG 2020), brechas por sexo en empoderamiento y mercado laboral, escolaridad, ingreso per cápita y Capacidades Funcionales Municipales (ICFM).',
      },
    ],
    unitsOfMeasure: ['índice (0–1)', 'categoría oficial PNUD', 'años', 'MXN mensuales'],
    methodology:
      'El IDH municipal del PNUD México sintetiza tres dimensiones mediante media geométrica: salud (tasa de supervivencia infantil), educación (años promedio y años esperados de escolaridad) e ingreso (ingreso corriente total per cápita mensual ajustado). Se clasifica en cuatro categorías oficiales documentadas por el PNUD: Bajo (< 0.550), Medio (0.550–0.699), Alto (0.700–0.799) y Muy alto (≥ 0.800). El Índice de Desigualdad de Género (IDG, 0 a 1, menor es mejor) mide brechas entre mujeres y hombres en salud reproductiva, empoderamiento y mercado laboral. Regla estricta de agregación: los valores estatales y regionales NUNCA se calculan sumando índices municipales, sino mediante promedio ponderado por población (Σ IDH_i × Pob_i / Σ Pob_i) y estadísticos de distribución.',
    officialPortalUrl:
      'https://www.undp.org/es/mexico/publicaciones/informe-de-desarrollo-humano-municipal-2010-2020-una-decada-de-transformaciones-locales-en-mexico-0',
    updatedAt: '2024-05-15',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/idh/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio; municipios de Oaxaca vinculados a sus 30 distritos oficiales PNUD) con ceros iniciales conservados',
    thematicScope: [
      'Índice de Desarrollo Humano (IDH) y clasificación oficial PNUD (Bajo, Medio, Alto, Muy alto)',
      'Subíndices dimensionales: Salud (SS), Educación (SE) e Ingreso (SI) para 2010, 2015 y 2020',
      'Índice de Desigualdad de Género municipal (IDG 2020) y subíndices por sexo (Empoderamiento, Mercado Laboral, Salud Reproductiva)',
      'Indicadores complementarios PNUD: Ingreso corriente per cápita, Años promedio de escolaridad, Años esperados de escolaridad e Índice de Capacidades Funcionales Municipales (ICFM)',
    ],
    methodologicalSeparationNote:
      'Fuente independiente oficial del PNUD México (Informe 2010–2020 y Plataforma PAD). Los análisis temporales comparan únicamente cortes metodológicamente homologados (2010–2015–2020 para IDH y sus componentes). Los agregados estatales y regionales se expresan siempre como promedios ponderados por población y nunca como sumas de índices municipales.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'inegi_historico_1990_2025',
    acronym: 'INEGI · Serie Histórica 1990–2025',
    fullName:
      'Análisis Histórico y Temporal de la Población (INEGI · Censos, Conteos y Encuestas Intercensales 1990–2025)',
    institution: 'Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'censo',
    localityCoverageDisclaimer:
      'La serie histórica homologada cubre el ámbito nacional, las 32 entidades federativas y los municipios oficiales de cada edición (de 2,403 municipios en 1990 a 2,478 en 2025). Incluye control automático de compatibilidad territorial y metodológica: no calcula variaciones en municipios creados, segregados o modificados en el periodo ni en indicadores con ruptura conceptual.',
    referenceYear: 2025,
    referenceYearLabel: '1990 · 1995 · 2000 · 2005 · 2010 · 2015 · 2020 · 2025',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,403–2,478 municipios según corte oficial INEGI)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'analisis_historico',
        label: 'Análisis histórico y temporal (1990–2025)',
        description:
          'Comparaciones intercensales entre dos años (1990–2025): cambio absoluto, cambio porcentual, tasa media anual de crecimiento (TMAC), cambio en densidad poblacional, estructura por edad y sexo, educación, vivienda y servicios con control de compatibilidad territorial.',
      },
    ],
    unitsOfMeasure: ['% anual (TMAC)', '%', 'pp', 'personas', 'hab./km²', 'viviendas', 'años'],
    methodology:
      'Integra exclusivamente bases oficiales ITER (1990, 1995, 2000, 2005, 2010 y 2020) y resultados oficiales de las Encuestas Intercensales (2015 y 2025) del INEGI. La Tasa Media Anual de Crecimiento (TMAC) utiliza los intervalos exactos entre fechas de referencia oficiales (12 mar 1990, 5 nov 1995, 14 feb 2000, 17 oct 2005, 12 jun 2010, 15 mar 2015, 15 mar 2020 y 15 oct 2025). Bloquea automáticamente comparaciones en 129 municipios creados, segregados, suprimidos o con delimitación modificada durante el intervalo comparado, así como cruces con ruptura conceptual (p. ej. agua entubada 1990–2000 vs. 2005–2025 y escolaridad/piso de tierra/grandes grupos de edad previos a 2005).',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/ccpv/2020/',
    updatedAt: '2026-12-22',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/historico/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio) con registro histórico de compatibilidad territorial 1990–2025',
    thematicScope: [
      'Evolución demográfica 1990–2025: población total, cambio absoluto, cambio porcentual y TMAC',
      'Cambio en densidad poblacional (hab./km²) con superficies geodésicas oficiales WGS84',
      'Transición de estructura por edad y sexo (0–14, 15–64, 65+, relación H/M, razón de dependencia e índice de envejecimiento)',
      'Cambios históricos en educación (analfabetismo 15+ y escolaridad promedio), vivienda y servicios básicos',
      'Control estricto de compatibilidad territorial (municipios creados, divididos o modificados) y rupturas metodológicas',
    ],
    methodologicalSeparationNote:
      'Distingue explícitamente enumeraciones censales/conteos (1990, 1995, 2000, 2005, 2010 y 2020) frente a estimaciones por encuesta probabilística (Encuestas Intercensales 2015 y 2025, viviendas particulares habitadas, IC 90%). En ITER 1995, 15 municipios de Chiapas no fueron enumerados y se muestran sin dato.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'conapo_proyecciones_1990_2040',
    acronym: 'CONAPO · Proyecciones Demográficas (1990–2040)',
    fullName:
      'Reconstrucción y Proyecciones de la Población de los Municipios de México, 1990–2040 (SGCONAPO 2024)',
    institution: 'Consejo Nacional de Población (CONAPO · Secretaría de Gobernación)',
    statisticalNature: 'proyeccion_demografica',
    localityCoverageDisclaimer:
      'Las bases oficiales de reconstrucción y proyecciones municipales de CONAPO (edición 2024) cubren el ámbito nacional, las 32 entidades federativas y 2,475 municipios vigentes hasta 2022 (sin desagregación a localidad). Los 3 municipios incorporados en 2024 (24059 Villa de Pozos, 25019 Eldorado y 25020 Juan José Ríos) no cuentan con serie municipal propia en esta edición. Ningún valor CONAPO equivale a un conteo censal observado del INEGI.',
    referenceYear: 2025,
    referenceYearLabel: '1990–2019 (Reconstruida) · 2020–2040 (Proyectada)',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,475 municipios · 51 cortes anuales 1990–2040)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'proyecciones_demograficas',
        label: 'Proyecciones demográficas (1990–2040)',
        description:
          'Población total anual a mitad de año, estructura por sexo y 18 grupos quinquenales de edad, crecimiento demográfico proyectado, densidad poblacional proyectada, índice de envejecimiento (65+ y 60+), razón de dependencia (total, infantil y adulta) y edad mediana.',
      },
    ],
    unitsOfMeasure: [
      'personas',
      '%',
      '% anual',
      'hab./km²',
      '65+ / 100 niños',
      'dep. / 100 activos',
      'años',
      'hombres / 100 mujeres',
    ],
    methodology:
      'Bases oficiales publicadas por la Secretaría General del CONAPO (SGCONAPO 2024, población a mitad de año — 1 de julio). La serie 1990–2019 corresponde a población RECONSTRUIDA conforme a la Conciliación Demográfica de México 1950–2019; la serie 2020–2040 corresponde a estimaciones PROYECTADAS derivadas de las Proyecciones de la población de México y las entidades federativas, 2020–2070. Para los 71 municipios nuevos y 88 modificados entre 1990 y 2022, CONAPO realizó reconstrucción geoespacial homogénea. La densidad poblacional proyectada se calcula sobre superficies geodésicas oficiales WGS84 del Marco Geoestadístico INEGI.',
    officialPortalUrl:
      'https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040',
    updatedAt: '2024-07-01',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/proyecciones/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio, 2,475 municipios CONAPO 2024) con ceros iniciales conservados',
    thematicScope: [
      'Población total anual a mitad de año (1990–2040), hombres y mujeres',
      'Pirámides poblacionales oficiales en 18 grupos quinquenales (00–04 a 85+)',
      'Crecimiento demográfico anual y acumulado proyectado (Δ %, TMAC y Δ absoluto)',
      'Densidad poblacional reconstruida y proyectada (hab./km² sobre superficie geodésica MG)',
      'Índices de envejecimiento (65+ y 60+), razones de dependencia (total, infantil y adulta) y edad mediana',
      'Contraste explícito entre población censal observada (INEGI 1990–2020), estimada por encuesta (EIC 2015/2025), reconstruida (CONAPO 1990–2019) y proyectada (CONAPO 2020–2040)',
    ],
    methodologicalSeparationNote:
      'Diferenciación obligatoria: los datos 1990–2019 son población RECONSTRUIDA por CONAPO (Conciliación 1950–2019) y 2020–2040 son PROYECCIONES demográficas (escenario prospectivo 2020–2070). No deben presentarse ni interpretarse como conteos censales observados del INEGI.',
    expectedKeyColumns: ['CVEGEO', 'CLAVE', 'CLAVE_ENT', 'AÑO'],
    plannedIndicators: [],
  },
  {
    id: 'conapo_migracion_2000_2020',
    acronym: 'CONAPO · INEGI · Migración e Intensidad Migratoria',
    fullName:
      'Índices de Intensidad Migratoria México–Estados Unidos (CONAPO 2000–2020 DP2) y Movilidad Territorial (INEGI Censo 2020 · EIC 2025)',
    institution: 'Consejo Nacional de Población (CONAPO) e Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'estimacion_compuesta',
    localityCoverageDisclaimer:
      'Los Índices de Intensidad Migratoria de CONAPO (2000, 2010 y 2020) cubren 32 entidades federativas y 2,469 municipios (sin desagregación a localidad). El saldo neto migratorio interno y las causas de emigración/retorno internacional del Censo 2020 se publican oficialmente a nivel nacional y por entidad federativa.',
    referenceYear: 2020,
    referenceYearLabel: '2000 · 2010 · 2020 (CONAPO) · 2020–2025 (INEGI)',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,469 municipios)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'migracion',
        label: 'Migración e intensidad migratoria (CONAPO · INEGI)',
        description:
          'Índice y grado oficial de intensidad migratoria México–EUA (2000, 2010 y 2020), viviendas receptoras de remesas, emigrantes a EUA, migración circular y de retorno, saldo neto migratorio interno estatal y actualización EIC 2025.',
      },
    ],
    unitsOfMeasure: ['grado oficial CONAPO', 'índice DP2', '%', 'personas', 'meses'],
    methodology:
      'Integra las bases oficiales de CONAPO (Índices de Intensidad Migratoria México–Estados Unidos 2000, 2010 y 2020 por método de Distancia P2; un valor menor del índice DP2 representa mayor intensidad migratoria; grados oficiales Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto conservados sin cuantiles), los Tabulados Oficiales Básico y Ampliado de Migración del Censo 2020 (saldo neto interno, emigración internacional, retorno y causas) y las estimaciones probabilísticas (IC 90%) de la Encuesta Intercensal 2025.',
    officialPortalUrl:
      'https://www.gob.mx/conapo/documentos/indices-de-intensidad-migratoria-mexico-estados-unidos-2020',
    updatedAt: '2026-12-24',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/migracion_conapo/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio, 2,469 municipios MG 2020) con ceros iniciales conservados',
    thematicScope: [
      'Índice y grado oficial de intensidad migratoria México–EUA (CONAPO DP2 · 2000, 2010 y 2020)',
      'Hogares / viviendas receptoras de remesas (CONAPO 2020 y EIC 2025)',
      'Migración internacional, emigrantes a EUA, migración circular y migración de retorno',
      'Migración interna acumulada y reciente, saldo neto migratorio estatal y causas de migración/retorno',
    ],
    methodologicalSeparationNote:
      'Distingue estrictamente indicadores censales 2020, índices sintéticos DP2 de CONAPO (2000–2020), tabulados estatales del Cuestionario Ampliado 2020 y estimaciones probabilísticas (IC 90%) de la Encuesta Intercensal 2025.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'inpi_diversidad_2020',
    acronym: 'INPI · INEGI · Diversidad Cultural (Indígena y Afro)',
    fullName:
      'Indicadores Socioeconómicos de los Pueblos Indígenas y Afromexicano (INPI 2020) y Etnicidad (INEGI Censo 2020 · EIC 2025)',
    institution:
      'Instituto Nacional de los Pueblos Indígenas (INPI) e Instituto Nacional de Estadística y Geografía (INEGI)',
    statisticalNature: 'estimacion_compuesta',
    confidenceLevelPercent: 90,
    localityCoverageDisclaimer:
      'Cubre el ámbito nacional, 32 entidades federativas y 2,469 municipios (marco 2020). La autoadscripción indígena proviene de la Muestra Censal 2020 (IC 90%): 786 municipios censados, 1,679 muestreados y 3 con muestra insuficiente (04012, 07125 y 29048) preservados sin dato. Las tasas educativas y económicas directas por grupo poblacional (HLI y afromexicana) están publicadas oficialmente a nivel nacional y estatal; a nivel municipal se integra el contexto socioeconómico y de vivienda del ITER 2020 cruzado con la tipología oficial INPI.',
    referenceYear: 2020,
    referenceYearLabel: '2020 (INPI · Censo) · 2025 (EIC)',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas, 2,469 municipios y 72 agrupaciones INALI)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'indigena_afromexicana',
        label: 'Diversidad cultural (INPI · INEGI)',
        description:
          'Separación conceptual estricta entre hablantes de lengua indígena (3+), población indígena por criterio de hogar (INPI), autoadscripción indígena (Muestra Censal 2020, IC 90%) y población afromexicana; pueblos indígenas (Catálogo INALI); condiciones educativas, económicas y de vivienda.',
      },
    ],
    unitsOfMeasure: ['tipología oficial INPI', 'personas', '%', 'pueblos indígenas', 'años de escolaridad'],
    methodology:
      'Integra las bases oficiales del INPI (https://www.inpi.gob.mx/indicadores2020/) y los Tabulados de Etnicidad e ITER del Censo 2020 + EIC 2025 del INEGI. Separa rigurosamente tres criterios no equivalentes: (1) Hablantes de lengua indígena (3+ años, criterio lingüístico: 7.36M), (2) Población indígena en hogares (criterio de hogar INPI: 11.98M y tipología municipal oficial), y (3) Población indígena por autoadscripción (Muestra Censal 2020, 3+ años: 23.23M con EE, IC 90% y CV%), junto con población afromexicana o afrodescendiente (2.58M).',
    officialPortalUrl: 'https://www.inpi.gob.mx/indicadores2020/',
    updatedAt: '2026-12-24',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/diversidad_inpi/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio, 2,469 municipios MG 2020) con ceros iniciales conservados',
    thematicScope: [
      'Separación conceptual obligatoria: Hablantes de lengua indígena vs. Hogares indígenas (INPI) vs. Autoadscripción (Muestra 2020)',
      'Tipologías municipales oficiales INPI (indígena en 4 categorías y afromexicana en 5 categorías)',
      'Presencia y distribución territorial de pueblos indígenas (Catálogo INALI · 72 agrupaciones)',
      'Condiciones educativas (alfabetismo/analfabetismo, escolaridad), económicas (PEA, ocupación) y de vivienda (piso de tierra, agua, drenaje, electricidad)',
    ],
    methodologicalSeparationNote:
      'Nunca equipara hablantes de lengua indígena, población indígena por criterio de hogar y población por autoadscripción. Respeta cobertura muestral (IC 90%, CV% y 3 municipios con muestra insuficiente) y diferencia tasas estatales directas por grupo poblacional frente a contexto municipal por tipología INPI.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'inegi_vitales_2019_2025',
    acronym: 'INEGI · Estadísticas Vitales (2019–2025)',
    fullName:
      'Estadísticas Vitales y Dinámica Poblacional (INEGI ENR, EDR, EMAT y ED 2019–2025 · Denominadores CONAPO)',
    institution:
      'Instituto Nacional de Estadística y Geografía (INEGI) · Denominadores poblacionales CONAPO',
    statisticalNature: 'registros_administrativos',
    localityCoverageDisclaimer:
      'Las estadísticas vitales anuales del INEGI (Nacimientos ENR, Defunciones EDR, Matrimonios EMAT y Divorcios ED, 2019–2025) se integran a nivel nacional, entidad federativa (32) y municipal (2,475 municipios con denominadores CONAPO a mitad de año). Las tasas se calculan preferentemente por residencia habitual y señalan explícitamente inestabilidad estadística (RSE Poisson) en poblaciones pequeñas (< 10,000 hab. o < 20 eventos).',
    referenceYear: 2025,
    referenceYearLabel: '2019 · 2020 · 2021 · 2022 · 2023 · 2024 · 2025',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas y 2,475 municipios · serie anual 2019–2025)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'estadisticas_vitales',
        label: 'Estadísticas vitales y dinámica poblacional',
        description:
          'Nacimientos, defunciones por sexo, grupos de edad y 13 causas principales (CIE-10), matrimonios, divorcios, tasas de natalidad, mortalidad y crecimiento natural (por 1,000 y 100,000 hab.), distinción residencia habitual vs. ocurrencia/registro, año de registro vs. ocurrencia y control de estabilidad estadística en poblaciones pequeñas.',
      },
    ],
    unitsOfMeasure: [
      'eventos',
      'por 1,000 hab.',
      'por 1,000 nac. vivos',
      'por 100,000 hab.',
      '%',
      'divorcios / 100 mat.',
    ],
    methodology:
      'Integra directamente los conjuntos oficiales de Datos Abiertos anuales del INEGI (2019–2025): Estadística de Nacimientos Registrados (ENR), Estadísticas de Defunciones Registradas (EDR, con codificación oficial CIE-10 y edad agrupada), Estadística de Matrimonios (EMAT) y Estadística de Divorcios (ED), enlazados con los denominadores poblacionales oficiales a mitad de año de CONAPO (SGCONAPO 2024). Prioriza el municipio de residencia habitual para el cálculo de tasas compatibles y diferencia explícitamente lugar de ocurrencia/registro así como año de registro frente a año de ocurrencia. Evalúa la estabilidad estadística de las tasas mediante error estándar relativo Poisson (RSE = 100/√n).',
    officialPortalUrl: 'https://www.inegi.org.mx/programas/edr/',
    updatedAt: '2026-12-24',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/vitales/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio, residencia habitual vs. ocurrencia/registro) con ceros iniciales conservados',
    thematicScope: [
      'Nacimientos registrados y ocurridos, registro extemporáneo y madres menores de 20 años (ENR 2019–2025)',
      'Defunciones registradas y ocurridas por sexo, 10 grupos de edad y mortalidad infantil (EDR 2019–2025)',
      '13 principales causas de mortalidad (CIE-10) y tasas por 100,000 habitantes',
      'Matrimonios civiles (EMAT) y divorcios judiciales/administrativos (ED)',
      'Tasas de natalidad, mortalidad, crecimiento natural (por 1,000 hab.) y control de inestabilidad estadística en poblaciones pequeñas',
    ],
    methodologicalSeparationNote:
      'Registros administrativos vitales del INEGI combinados con denominadores poblacionales CONAPO a mitad de año. Nunca divide eventos por ocurrencia o registro entre la población residente local; distingue año de registro frente a año de ocurrencia y alerta sobre inestabilidad estadística cuando hay menos de 20 eventos o población menor a 10,000 habitantes.',
    expectedKeyColumns: ['CVEGEO', 'ENT_RESID', 'MUN_RESID'],
    plannedIndicators: [],
  },
  {
    id: 'infraestructura_servicios_economia',
    acronym: 'DENUE · CLUES · SEP · CE 2024 · Infraestructura y Economía',
    fullName:
      'Infraestructura, servicios y actividad económica (INEGI DENUE y Censos Económicos 2024 · DGIS CLUES · SEP CCT)',
    institution:
      'INEGI (DENUE y Censos Económicos 2024) · Secretaría de Salud / DGIS (CLUES) · SEP (Centros de Trabajo)',
    statisticalNature: 'registros_administrativos',
    localityCoverageDisclaimer:
      'Integra registros oficiales georreferenciados a nivel nacional, entidad federativa (32) y municipio (2,469+ municipios) con carga dinámica en teselas espaciales de 2° × 2° según la extensión del mapa (nunca se cargan todos los establecimientos del país simultáneamente). Las distancias en línea recta (Haversine WGS84) y áreas de influencia poblacional sobre ~189 mil localidades del ITER 2020 son aproximaciones geodésicas y NO equivalen a distancias o tiempos reales de desplazamiento por carretera.',
    referenceYear: 2024,
    referenceYearLabel: '2024 (CE ref. 2023) · 2026 (DENUE 11/2026 · CLUES 2026-11) · SEP CCT',
    geographicCoverage:
      'Estados Unidos Mexicanos (Nacional, 32 entidades federativas, municipios oficiales y capas puntuales georreferenciadas en teselas 2° × 2°)',
    supportedTerritorialLevels: ['nacional', 'entidad', 'municipio'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'infraestructura_economia',
        label: 'Infraestructura, servicios y actividad económica',
        description:
          'Capas geográficas de hospitales, clínicas y centros de salud (CLUES), escuelas (SEP CCT), establecimientos comerciales, industriales y de servicios (DENUE) con agrupamiento espacial y carga por teselas; indicadores municipales de Censos Económicos 2024, tasas por población, distancia en línea recta al establecimiento más cercano y cobertura poblacional por áreas de influencia.',
      },
    ],
    unitsOfMeasure: [
      'establecimientos',
      'unidades de salud',
      'escuelas',
      'personas',
      'millones de pesos',
      'por 1,000 hab.',
      'por 10,000 hab.',
      'por 100,000 hab.',
      'km (línea recta)',
      '%',
    ],
    methodology:
      'Combina exclusivamente bases descargables oficiales sin requerir API Key: Catálogo CLUES 2026-11 de la DGIS/Secretaría de Salud (unidades médicas en operación georreferenciadas por tipo, nivel de atención e institución), Catálogo Nacional de Centros de Trabajo (CCT) de la SEP (escuelas activas por control público, privado o no especificado y nivel educativo), Directorio Estadístico Nacional de Unidades Económicas (DENUE 11/2026) del INEGI por sectores SCIAN (comercio, industria y servicios) y Censos Económicos 2024 del INEGI (resultados definitivos con periodo de referencia económica 2023, preservando confidencialidad Art. 38 Ley SNIEG). Las distancias al establecimiento más cercano y coberturas por áreas de influencia (1 a 50 km) se calculan por fórmula geodésica Haversine sobre los centroides habitados del ITER 2020 y NO representan tiempos ni distancias viales.',
    officialPortalUrl: 'https://www.inegi.org.mx/app/mapa/denue/',
    updatedAt: '2026-12-25',
    availabilityStatus: 'available',
    openFormats: ['JSON', 'CSV'],
    hostedManifestPath: './data/infraestructura/manifest.json',
    status: 'active',
    joinKeyContract:
      'CVEGEO oficial (2d Entidad · 5d Municipio) y coordenadas WGS84 particionadas en teselas espaciales 2° × 2°',
    thematicScope: [
      'Capas puntuales con agrupamiento espacial y carga dinámica por extensión: Hospitales, Clínicas y centros de salud, Escuelas, Comercio, Industria y Servicios',
      'Establecimientos por municipio (CLUES, SEP, universo DENUE y Censos Económicos 2024)',
      'Escuelas por cada mil habitantes y unidades de salud por cada diez mil habitantes',
      'Distancia geodésica en línea recta al establecimiento más cercano (precalculada e interactiva en mapa)',
      'Distribución espacial de servicios y cobertura poblacional aproximada mediante áreas de influencia (1–50 km)',
    ],
    methodologicalSeparationNote:
      'Fuente multisectorial oficial (INEGI DENUE y CE 2024, DGIS CLUES, SEP CCT e ITER 2020 como población base). Las distancias calculadas son estrictamente en línea recta (Haversine WGS84) y no deben interpretarse como distancias o tiempos reales de desplazamiento por carretera.',
    expectedKeyColumns: ['CVEGEO', 'CVE_ENT', 'CVE_MUN'],
    plannedIndicators: [],
  },
  {
    id: 'distribucion_espacial_poblacion',
    acronym: 'WorldPop · GHS-POP (COG) · Distribución Espacial',
    fullName:
      'Distribución espacial de la población en cuadrículas raster (WorldPop 2000–2030 y Copernicus / EC JRC GHS-POP R2023A)',
    institution:
      'WorldPop (University of Southampton) · European Commission JRC / Copernicus GHSL · CONANP · CONAGUA / CONABIO',
    statisticalNature: 'estimacion_raster_modelada',
    localityCoverageDisclaimer:
      'Todos los resultados corresponden a ESTIMACIONES POBLACIONALES MODELADAS en cuadrículas raster optimizadas (Cloud Optimized GeoTIFF, 30" ~1 km y 15" ~460 m) leídas bajo demanda por teselas HTTP Range; NO equivalen a conteos censales directos del INEGI. Permite delimitar áreas de interés mediante entidades federativas, municipios, cuencas y subcuencas hidrográficas (CONAGUA/CONABIO), Áreas Naturales Protegidas Federales (CONANP Abril 2025), polígonos dibujados o archivos GeoJSON/KML.',
    referenceYear: 2020,
    referenceYearLabel: '2000–2030 (WorldPop) · 2025 (GHS-POP R2023A)',
    geographicCoverage:
      'Estados Unidos Mexicanos en cuadrículas COG WGS84 (EPSG:4326) a 30" (~1 km) y 15" (~460 m), más 232 ANP federales, 1,474 cuencas y 976 subcuencas oficiales',
    supportedTerritorialLevels: ['nacional', 'entidad'],
    interactiveTerritorialLevels: ['entidad', 'municipio'],
    thematicModules: [
      {
        id: 'distribucion_espacial',
        label: 'Distribución espacial de la población',
        description:
          'Visualización de capas raster Cloud Optimized GeoTIFF (WorldPop conteo UN-adj, densidad hab./km², R2024B restringido a asentamientos 2015–2030 y EC JRC GHS-POP R2023A 2025), verificación estricta de unidades (hab./píxel vs. hab./km²), estadísticas zonales con ponderación exacta de píxeles fraccionales sobre 6 tipos de áreas de interés y exportación en CSV, GeoTIFF recortado y PDF.',
      },
    ],
    unitsOfMeasure: [
      'hab./píxel (estimación modelada)',
      'hab./km²',
      'personas (estimación modelada)',
      'km²',
      'ha',
      '%',
    ],
    methodology:
      'Emplea exclusivamente cuadrículas oficiales publicadas por WorldPop (Global 2000–2020 UN-adjusted, Population Density y Global 2015–2030 R2024B Constrained) y Copernicus / EC JRC (GHS-POP R2023A E2025 3" agregado por suma conservativa exacta a 15" y 30"), empaquetadas como Cloud Optimized GeoTIFF (COG) con teselas DEFLATE 256×256 y pirámides internas para lectura parcial vía HTTP Range sin descargar archivos nacionales completos. Antes de cada cálculo zonal se verifican las unidades físicas del raster (habitantes por píxel frente a densidad en hab./km²). La contribución parcial de píxeles intersectados por el borde del polígono de interés se calcula mediante recorte geométrico exacto de Sutherland–Hodgman (respetando huecos interiores) combinado con superficie geodésica elipsoidal WGS84 por fila de latitud.',
    officialPortalUrl: 'https://hub.worldpop.org/',
    updatedAt: '2026-12-24',
    availabilityStatus: 'available',
    openFormats: ['GeoTIFF', 'GeoJSON', 'CSV', 'JSON'],
    hostedManifestPath: './data/distribucion_espacial/manifest.json',
    status: 'active',
    joinKeyContract:
      'Coordenadas geográficas WGS84 (EPSG:4326) con intersección zonal fraccional sobre CVEGEO (entidades/municipios), ID_ANP (CONANP), CODIGO/CVE_SUBCUE (CONAGUA/CONABIO) y polígonos de usuario',
    thematicScope: [
      'Capas raster Cloud Optimized GeoTIFF (COG) de WorldPop (2000–2030) y EC JRC GHS-POP R2023A (2025) a 30" (~1 km) y 15" (~460 m)',
      'Verificación explícita de unidades físicas: habitantes por píxel frente a densidad poblacional (hab./km²)',
      'Delimitación de áreas de interés: entidades, municipios, cuencas, subcuencas, ANP federales, polígonos dibujados y archivos GeoJSON/KML',
      'Cálculo zonal exacto con píxeles fraccionales: población estimada, superficie geodésica WGS84, densidad, proporción de superficie habitada por umbral configurable y distribución por clases de densidad',
      'Exportación directa en CSV con metadatos, GeoTIFF Float32 recortado al AOI y reporte técnico PDF',
    ],
    methodologicalSeparationNote:
      'Cuadrículas poblacionales modeladas (WorldPop y Copernicus/EC JRC GHS-POP R2023A). Todos los resultados son estimaciones espaciales modeladas y NO constituyen conteos censales directos del INEGI.',
    expectedKeyColumns: ['CVEGEO', 'ID_ANP', 'CODIGO', 'CVE_SUBCUE'],
    plannedIndicators: [],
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
