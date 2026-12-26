import {
  CLASSIFICATION_METHODS,
  formatIndicatorValue,
  isDensityOrSurfaceIndicator,
} from '../statistics';
import { TERRITORIAL_LEVELS } from '../../config';
import type {
  ClassBreak,
  ClassificationMethod,
  DescriptiveStatistics,
  IndicatorDefinition,
  IndicatorValueFormat,
  IndicatorValueMode,
  InstitutionalSourceSpec,
  InterpretiveSummaryResult,
  ScopePrecisionSummary,
  TerritorialLevel,
  TerritorialRankingEntry,
} from '../../types';

export interface InterpretiveSummaryInput {
  indicator: IndicatorDefinition;
  effectiveValueMode: IndicatorValueMode;
  effectiveFormat: IndicatorValueFormat;
  effectiveUnit: string;
  territorialLevel: TerritorialLevel;
  scopeLabel: string;
  statistics: DescriptiveStatistics;
  scopeWeightedMetric: number | null;
  ranking: TerritorialRankingEntry[];
  classBreaks: ClassBreak[];
  classificationMethod: ClassificationMethod;
  stateReference?: { label: string; value: number } | null;
  nationalReference?: { label: string; value: number } | null;
  selectedUnit?: { cvegeo: string; name: string; value: number | null } | null;
  activeFilterCount: number;
  cartographyEditionLabel: string;
  dataSource?: InstitutionalSourceSpec;
  isSurveySource?: boolean;
  scopePrecisionSummary?: ScopePrecisionSummary | null;
  isProjectionsSource?: boolean;
  projectionYear?: number;
  projectionGrowthFromYear?: number;
  projectionGrowthToYear?: number;
  isMigracionSource?: boolean;
  migracionYear?: number;
  isDiversidadSource?: boolean;
  isVitalesSource?: boolean;
  vitalesYear?: number;
  vitalesGeoBasis?: string;
  vitalesTimeBasis?: string;
  vitalesSex?: string;
  vitalesAgeGroup?: string;
  isInfraSource?: boolean;
  isDistribucionSource?: boolean;
}

function fmt(value: number | null, format: IndicatorValueFormat): string {
  return formatIndicatorValue(value, format, undefined, false);
}

function getDomainMethodologicalNote(
  indicator: IndicatorDefinition,
  sourceLabel: string,
  isSurveySource: boolean,
): string {
  if (isDensityOrSurfaceIndicator(indicator.code)) {
    return `Las superficies territoriales se calculan mediante método geodésico elipsoidal WGS84 a partir de los polígonos originales sin simplificar del Marco Geoestadístico INEGI (sin EPSG:3857). Para conjuntos de municipios, la densidad regional se obtiene como población acumulada entre superficie total (Σ POBTOT / Σ Superficie), diferenciada del promedio aritmético simple.${isSurveySource ? ' Al emplear población estimada por la Encuesta Intercensal 2025, la densidad poblacional hereda el coeficiente de variación (CV %) de POBTOT.' : ''} Las localidades puntuales sin polígono oficial conservan valor N/D.`;
  }
  switch (indicator.domain) {
    case 'salud':
      return `La afiliación a servicios de salud declarada en ${sourceLabel} refleja derechohabiencia o adscripción institucional, por lo que no constituye una medición directa de calidad, capacidad instalada ni disponibilidad efectiva de atención médica.`;
    case 'economia':
      return `Los indicadores económicos de ${sourceLabel} miden exclusivamente condición de actividad y ocupación laboral; no permiten inferir niveles de ingreso, salarios, pobreza multidimensional ni producto interno bruto.`;
    case 'vivienda':
    case 'servicios':
    case 'conectividad':
    case 'hogares':
      return `Los indicadores de vivienda, servicios básicos, bienes, conectividad y hogares de ${sourceLabel} deben interpretarse exclusivamente respecto a su universo oficial (viviendas particulares habitadas o hogares censales), evitando equiparar viviendas deshabitadas o de uso temporal con déficit habitacional.`;
    case 'fecundidad':
      return `Los indicadores de fecundidad de ${sourceLabel} corresponden a la población femenina en el grupo de edad de referencia oficial del INEGI y describen la fecundidad acumulada declarada.`;
    case 'migracion':
      return `Los indicadores de migración integran los Índices de Intensidad Migratoria México–Estados Unidos (CONAPO, 2000–2020, metodología DP2) con los tabulados oficiales de migración interna, internacional y de retorno del Censo de Población y Vivienda 2020 (INEGI) y el seguimiento probabilístico de la Encuesta Intercensal 2025 (IC 90%). En el índice DP2 de CONAPO, valores numéricos menores representan mayor intensidad migratoria; los seis grados oficiales (Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto) se conservan íntegros sin recálculo por cuantiles. Los saldos y tasas netas de migración interna interestatal se publican a nivel entidad federativa y utilizan rampa divergente centrada en cero.`;
    case 'indigena_afromexicana':
      return `Los indicadores de diversidad cultural distinguen estrictamente cuatro criterios oficiales no equivalentes: (1) población hablante de lengua indígena de 3 años y más (criterio lingüístico censal, INEGI Censo 2020), (2) población indígena en hogares (criterio de hogar, INPI / INEGI Censo 2020), (3) población indígena por autoadscripción de 3 años y más (INPI con base en la Muestra Censal 2020, estimación probabilística con IC 90%, EE y CV %, preservando «MI» en municipios con muestra insuficiente como 04012, 07125 y 29048 sin sustituir por cero) y (4) población afromexicana o afrodescendiente (Censo 2020). Las tipologías municipales oficiales del INPI (4 categorías indígenas y 5 afromexicanas) se conservan íntegras sin recálculo por cuantiles. Las tasas educativas, económicas y de vivienda por grupo poblacional provienen de tabulados directos del INEGI a nivel nacional y estatal, mientras que a nivel municipal se contrastan brechas agregadas ponderadas por tipología INPI y contexto habitacional ITER.`;
    case 'discapacidad':
      return `Las categorías de discapacidad y limitación en la actividad registradas en ${sourceLabel} no son excluyentes entre sí, ya que una misma persona puede declarar más de una condición.`;
    case 'marginacion_rezago':
      return `Los índices y grados de marginación (CONAPO) y de rezago social (CONEVAL) constituyen clasificaciones institucionales oficiales. Los cinco grados publicados (Muy bajo, Bajo, Medio, Alto y Muy alto) se conservan íntegros sin recálculo por cuantiles. Los índices sintéticos (IM/IMN DP2 e IRS por ACP) no deben restarse directamente entre ediciones; la evolución temporal se analiza mediante carencias porcentuales comparables (Δ pp) y matrices 5×5 de transición de grados.`;
    case 'pobreza_carencias':
      return `La medición multidimensional de la pobreza combina el espacio de bienestar económico (líneas de pobreza por ingresos LPI y LPEI) con seis carencias sociales (rezago educativo, servicios de salud, seguridad social, calidad y espacios de la vivienda, servicios básicos y alimentación nutritiva). Las ediciones 2010, 2015 y 2020 corresponden a estimaciones oficiales de CONEVAL a nivel nacional, estatal y municipal; las ediciones 2022 y 2024 corresponden a la publicación oficial del INEGI (ENIGH) disponible únicamente a nivel nacional y estatal (sin desagregación municipal oficial). Para obtener porcentajes regionales se suman estrictamente numeradores y denominadores compatibles (Σ personas / Σ población de referencia × 100), evitando sumar porcentajes municipales.`;
    case 'desarrollo_humano':
      return `Los indicadores provienen del Informe de Desarrollo Humano Municipal 2010–2020 publicado por el Programa de las Naciones Unidas para el Desarrollo (PNUD) en México. El Índice de Desarrollo Humano (IDH) es la media geométrica de los subíndices de salud, educación e ingreso (escala 0 a 1). Las categorías oficiales del PNUD (Bajo < 0.550, Medio 0.550–0.699, Alto 0.700–0.799 y Muy alto >= 0.800) se conservan íntegras sin recálculo por cuantiles. Los valores estatales y regionales se calculan exclusivamente como promedio ponderado por población (Σ índice × Población / Σ Población) y estadísticos de distribución; nunca mediante la suma de índices municipales. Para Oaxaca, el PNUD estima el IDH y sus subíndices en 30 distritos oficiales, mientras que el Índice de Desigualdad de Género (IDG 2020) se estima por municipio individual.`;
    case 'analisis_historico':
      return `El análisis histórico y temporal combina censos y conteos exhaustivos oficiales del INEGI (1990, 1995, 2000, 2005, 2010 y 2020) con estimaciones probabilísticas de las Encuestas Intercensales (2015 y 2025). La tasa media anual de crecimiento (TMAC) emplea el intervalo exacto entre fechas censales oficiales. Los municipios creados, segregados, suprimidos o con delimitación modificada entre los dos años comparados se excluyen automáticamente del cálculo de variaciones y densidad para evitar sesgos territoriales, al igual que los indicadores con cambios conceptuales sustantivos entre cortes.`;
    case 'proyecciones_demograficas':
      return `Los datos provienen exclusivamente de la base oficial «Reconstrucción y proyecciones de la población de los municipios de México, 1990–2040» publicada por la Secretaría General del Consejo Nacional de Población (SGCONAPO, 2024), con referencia a mitad de año (1 de julio). El periodo 1990–2019 corresponde a población reconstruida derivada de la Conciliación Demográfica 1950–2019, mientras que el periodo 2020–2040 corresponde a proyecciones demográficas prospectivas (Proyecciones 2020–2070) que no deben interpretarse ni presentarse como conteos censales observados del INEGI. La densidad proyectada se calcula sobre superficies geodésicas WGS84 del Marco Geoestadístico oficial. La edición CONAPO 2024 cubre 2,475 municipios con marco territorial al corte 2022; los 3 municipios creados posteriormente en 2024 (24059, 25019 y 25020) carecen de serie independiente en esta publicación.`;
    case 'estadisticas_vitales':
      return `Los indicadores provienen de las bases anuales oficiales de Estadísticas Vitales del INEGI — Nacimientos Registrados (ENR), Defunciones Registradas (EDR), Matrimonios (EMAT) y Divorcios (ED), periodo 2019–2025 — emparejadas con denominadores poblacionales a mitad de año compatibles de CONAPO (Reconstrucción y Proyecciones Municipales 1990–2040). Todas las tasas demográficas (natalidad, mortalidad general y crecimiento natural por 1,000 hab.; mortalidad infantil por 1,000 nacimientos vivos; causas específicas CIE-10 por 100,000 hab.) se calculan estrictamente según el municipio o entidad de residencia habitual para evitar sesgos de atracción hospitalaria o de oficialías civiles, diferenciándolo explícitamente del municipio de ocurrencia y del municipio de registro. Asimismo, se distingue entre año de registro y año de ocurrencia (considerando registros extemporáneos en 2020 y carácter preliminar por ocurrencia en 2025). En municipios con poblaciones pequeñas (< 10,000 habitantes) o bajo conteo de eventos (< 20), las tasas presentan alta varianza estadística evaluada mediante Error Estándar Relativo de Poisson (RSE = 100 / √eventos) y deben interpretarse con cautela o mediante promedios multianuales.`;
    case 'infraestructura_economia':
      return `Los indicadores integran exclusivamente fuentes oficiales descargables sin API Key: Catálogo CLUES 2026-11 de la DGIS/Secretaría de Salud (unidades médicas en operación), Catálogo Nacional de Centros de Trabajo de la SEP (escuelas activas con distinción de sostenimiento público, privado y no especificado), Directorio Estadístico Nacional de Unidades Económicas (DENUE 11/2026) y Censos Económicos 2024 del INEGI (resultados definitivos con referencia económica 2023, preservando confidencialidad estadística Art. 38 Ley SNIEG sin imputar ceros), vinculadas con la población base y las 189,432 localidades habitadas del ITER 2020. Todas las distancias al establecimiento más cercano y las coberturas poblacionales por áreas de influencia (buffers de 1 a 50 km) se calculan mediante fórmula geodésica en línea recta (Haversine WGS84) y NO deben interpretarse como distancias viales ni tiempos reales de desplazamiento por carretera.`;
    case 'distribucion_espacial':
      return `Los resultados provienen de cuadrículas poblacionales modeladas en formato Cloud Optimized GeoTIFF (COG) de WorldPop (Global 2000–2020 UN-adjusted, Population Density y Global 2015–2030 R2024B Constrained) y Copernicus / EC JRC (GHS-POP R2023A E2025). Antes de calcular estadísticas zonales se verifican explícitamente las unidades físicas de cada raster (habitantes por píxel frente a densidad en hab./km²) y se aplica ponderación exacta por píxel fraccional mediante recorte geométrico de Sutherland–Hodgman combinado con superficie geodésica elipsoidal WGS84. Todos los valores constituyen ESTIMACIONES POBLACIONALES MODELADAS y NO equivalen a conteos censales directos del INEGI.`;
    default:
      return isSurveySource
        ? `Los valores corresponden a estimaciones estadísticas de la ${sourceLabel} (INEGI), con intervalos de confianza al 90% y medidas oficiales de precisión muestral, sin implicar relaciones de causalidad.`
        : `Los valores corresponden al conteo censal del ${sourceLabel} (INEGI) y describen la situación observada en la fecha censal sin implicar relaciones de causalidad.`;
  }
}

/**
 * Deterministic, rule-based statistical interpreter running 100% locally in the browser
 * with zero API key requirements. Strictly factual: never fabricates numbers, never claims
 * causality, and never asserts statistically significant spatial clustering without testing.
 */
export function buildRuleBasedInterpretiveSummary(
  input: InterpretiveSummaryInput,
): InterpretiveSummaryResult {
  const {
    indicator,
    effectiveValueMode,
    effectiveFormat,
    effectiveUnit,
    territorialLevel,
    scopeLabel,
    statistics,
    scopeWeightedMetric,
    ranking,
    classBreaks,
    classificationMethod,
    stateReference,
    nationalReference,
    selectedUnit,
    activeFilterCount,
    cartographyEditionLabel,
    dataSource,
    isSurveySource = false,
    scopePrecisionSummary,
    isProjectionsSource = false,
    projectionYear,
    projectionGrowthFromYear,
    projectionGrowthToYear,
    isMigracionSource = false,
    migracionYear,
    isDiversidadSource = false,
    isVitalesSource = false,
    vitalesYear,
    vitalesGeoBasis,
    vitalesTimeBasis,
    vitalesSex,
    vitalesAgeGroup,
    isInfraSource = false,
    isDistribucionSource = false,
  } = input;

  const isMarginacion = indicator.domain === 'marginacion_rezago';
  const isPobreza = indicator.domain === 'pobreza_carencias';
  const isIdh = indicator.domain === 'desarrollo_humano';
  const isHistorical = indicator.domain === 'analisis_historico';
  const isProjections = isProjectionsSource || indicator.domain === 'proyecciones_demograficas';
  const isMigracion = isMigracionSource;
  const isDiversidad = isDiversidadSource;
  const isVitales = isVitalesSource || indicator.domain === 'estadisticas_vitales';
  const isInfra = isInfraSource || indicator.domain === 'infraestructura_economia';
  const isDistribucion = isDistribucionSource || indicator.domain === 'distribucion_espacial';
  const isIdhOfficialCat = indicator.format === 'categorical_idh';
  const isIimOfficialCat = indicator.format === 'categorical_iim';
  const isInpiIndOfficialCat = indicator.format === 'categorical_inpi_ind';
  const isInpiAfroOfficialCat = indicator.format === 'categorical_inpi_afro';
  const isOfficialGrade = Boolean(indicator.isOfficialGrade || classBreaks[0]?.isOfficialGrade);
  const sourceFullName = dataSource?.fullName ?? 'Censo de Población y Vivienda 2020 (ITER)';
  const sourceNaturePhrase = isSurveySource
    ? 'estimaciones derivadas de una encuesta probabilística (con intervalos de confianza al 90% y criterios oficiales de precisión del INEGI)'
    : isMarginacion
      ? 'indicadores y clasificaciones institucionales oficiales (CONAPO / CONEVAL)'
      : isPobreza
        ? 'mediciones oficiales de pobreza multidimensional y carencias sociales (CONEVAL 2010–2020; INEGI 2022–2024)'
        : isIdh
          ? 'índices compuestos oficiales de desarrollo humano y desigualdad publicados por el PNUD México (2010–2020)'
          : isHistorical
            ? 'series históricas oficiales del INEGI (censos, conteos y encuestas intercensales 1990–2025) con control de compatibilidad territorial y metodológica'
            : isProjections
              ? `reconstrucción demográfica (1990–2019) y proyecciones poblacionales prospectivas (2020–2040) publicadas por CONAPO (SGCONAPO 2024, mitad de año; no equivalen a conteos censales observados)`
              : isMigracion
                ? `índices oficiales de intensidad migratoria CONAPO (2000–2020, método DP2) integrados con tabulados censales de migración INEGI 2020 y seguimiento EIC 2025`
                : isDiversidad
                  ? `indicadores socioeconómicos oficiales de los pueblos indígenas y afromexicano (INPI 2020, INEGI Censo 2020, Muestra Censal IC 90% y catálogo INALI)`
                  : isVitales
                    ? `registros administrativos oficiales de estadísticas vitales del INEGI (ENR, EDR, EMAT y ED 2019–2025) con denominadores poblacionales CONAPO`
                    : isInfra
                      ? `directorios oficiales de infraestructura y actividad económica (INEGI DENUE y Censos Económicos 2024, DGIS CLUES y SEP CCT)`
                      : isDistribucion
                        ? `cuadrículas poblacionales raster modeladas en formato COG (WorldPop y Copernicus / EC JRC GHS-POP R2023A; estimaciones modeladas, no conteos censales directos)`
                        : 'datos de conteo censal exhaustivo';

  const levelLabel = TERRITORIAL_LEVELS[territorialLevel].pluralLabel.toLowerCase();
  const isPercentage = effectiveFormat === 'percentage' || effectiveValueMode === 'percentage';
  const isSummableAbsolute = effectiveFormat === 'integer' && effectiveValueMode === 'absolute';
  const methodLabel = isOfficialGrade
    ? isIdhOfficialCat
      ? 'Clasificación oficial PNUD (4 categorías: Bajo, Medio, Alto y Muy alto; sin recálculo por cuantiles)'
      : isIimOfficialCat
        ? 'Clasificación oficial CONAPO IIM (6 grados: Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto; sin recálculo por cuantiles)'
        : isInpiIndOfficialCat
          ? 'Tipología municipal oficial INPI de población indígena (4 categorías institucionales; sin recálculo por cuantiles)'
          : isInpiAfroOfficialCat
            ? 'Tipología municipal oficial INPI de presencia afromexicana (5 categorías institucionales; sin recálculo por cuantiles)'
            : 'Clasificación oficial institucional (5 grados publicados; sin recálculo por cuantiles)'
    : (CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod)?.label ??
      classificationMethod);

  const validRanking = ranking.filter((r) => r.value !== null && Number.isFinite(r.value));
  const sortedDesc = [...validRanking].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const sortedAsc = [...validRanking].sort((a, b) => (a.value ?? 0) - (b.value ?? 0));

  const sections: Array<{ id: string; heading: string; body: string }> = [];

  // 1. Contextualización
  const filterNote =
    activeFilterCount > 0
      ? ` Se aplicaron ${activeFilterCount} filtro(s) analítico(s) activos sobre el universo base.`
      : '';
  const denominatorNote =
    isPercentage && indicator.denominatorCode
      ? ` El porcentaje se calcula oficialmente respecto al universo denominador ${indicator.denominatorCode}.`
      : '';
  const localitySurveyNote =
    isSurveySource && territorialLevel === 'localidad'
      ? ' En la Encuesta Intercensal 2025, la desagregación por localidad se limita exclusivamente a las 233 localidades publicadas de 50,000 y más habitantes, por lo que no equivale a la cobertura exhaustiva del Censo 2020.'
      : '';
  const projectionPhaseNote =
    isProjections && projectionYear
      ? ` El corte temporal activo corresponde al año ${projectionYear} a mitad de año (1 de julio), clasificado como ${
          projectionYear <= 2019
            ? 'población reconstruida (Conciliación Demográfica 1950–2019)'
            : 'proyección demográfica futura (Proyecciones 2020–2070; no es un dato censal observado)'
        }${
          projectionGrowthFromYear && projectionGrowthToYear
            ? `, con ventana de análisis de crecimiento ${projectionGrowthFromYear}–${projectionGrowthToYear}`
            : ''
        }.`
      : '';
  const migracionContextNote = isMigracion
    ? ` Corte activo de intensidad migratoria CONAPO: ${migracionYear ?? 2020}.${
        indicator.code === 'IIM_DP2'
          ? ' Polaridad DP2: un valor numérico menor indica mayor intensidad migratoria.'
          : indicator.code === 'SALDO_NETO_MIG' || indicator.code === 'TASA_NETA_MIG'
            ? ' Indicador estatal con signo: rampa divergente centrada en cero (negativo = expulsión neta, positivo = atracción neta).'
            : ''
      }`
    : '';
  const diversidadContextNote = isDiversidad
    ? ' En todo el análisis se distinguen de manera no intercambiable hablantes de lengua indígena (3+ años), población indígena en hogares (INPI), autoadscripción indígena (Muestra Censal 2020, IC 90%) y población afromexicana.'
    : '';
  const vitalesContextNote = isVitales
    ? ` Año de análisis: ${vitalesYear ?? 2024} (${vitalesTimeBasis === 'ocurrencia' ? 'año de ocurrencia del hecho' : 'año de registro oficial'}). Criterio geográfico de conteo: ${vitalesGeoBasis === 'ocurrencia' ? 'municipio de ocurrencia' : vitalesGeoBasis === 'registro' ? 'municipio de registro civil' : 'residencia habitual'}; todas las tasas se calculan por residencia habitual sobre población media CONAPO${vitalesSex && vitalesSex !== 'total' ? ` · Sexo: ${vitalesSex}` : ''}${vitalesAgeGroup && vitalesAgeGroup !== 'all' ? ` · Grupo de edad: ${vitalesAgeGroup}` : ''}. En municipios de baja población se advierte posible inestabilidad estadística (RSE Poisson).`
    : '';
  sections.push({
    id: 'contexto',
    heading: '1. Contextualización del indicador y ámbito territorial',
    body: `El presente análisis examina el indicador «${indicator.label}» (${indicator.code}, expresado en ${effectiveUnit}) con información de «${sourceFullName}» (${sourceNaturePhrase}) en el nivel de ${levelLabel} para el ámbito «${scopeLabel}». Se analizaron ${statistics.validCount.toLocaleString('es-MX')} unidades territoriales con registro numérico válido de un total de ${statistics.totalUnits.toLocaleString('es-MX')} unidades contempladas.${projectionPhaseNote}${migracionContextNote}${diversidadContextNote}${vitalesContextNote}${denominatorNote}${filterNote}${localitySurveyNote}`,
  });

  // 2. Tendencia central y dispersión
  const meanFmt = fmt(statistics.mean, isPercentage ? 'percentage' : 'decimal');
  const medianFmt = fmt(statistics.median, isPercentage ? 'percentage' : 'decimal');
  const sdFmt = fmt(statistics.standardDeviation, isPercentage ? 'percentage' : 'decimal');
  const iqrFmt = fmt(statistics.iqr, isPercentage ? 'percentage' : 'decimal');

  let centralText = '';
  if (isPercentage) {
    const weightedPart =
      scopeWeightedMetric !== null
        ? ` El porcentaje agregado ponderado del ámbito (calculado a partir de numeradores y denominadores oficiales) es de ${fmt(scopeWeightedMetric, 'percentage')}, en contraste con la media territorial simple de ${meanFmt} (que otorga igual peso a cada unidad sin ponderar por tamaño poblacional o habitacional).`
        : ` La media territorial simple se ubica en ${meanFmt}.`;
    centralText = `${weightedPart} La mediana es de ${medianFmt}, la desviación estándar alcanza ${sdFmt} y el rango intercuartílico (P75 - P25) es de ${iqrFmt}.`;
  } else if (isSummableAbsolute) {
    centralText = `El total acumulado entre las unidades con registro válido asciende a ${fmt(statistics.sum, effectiveFormat)} (${effectiveUnit}). La media aritmética por unidad territorial es de ${meanFmt} y la mediana es de ${medianFmt}, con una desviación estándar de ${sdFmt} y un rango intercuartílico de ${iqrFmt}.`;
  } else {
    const weightedPart =
      scopeWeightedMetric !== null
        ? ` El valor agregado ponderado del ámbito se estima en ${fmt(scopeWeightedMetric, effectiveFormat)}.`
        : '';
    centralText = `La media territorial simple es de ${meanFmt} y la mediana de ${medianFmt}, con una desviación estándar de ${sdFmt} y un rango intercuartílico de ${iqrFmt}.${weightedPart}`;
  }

  if (statistics.coefficientOfVariation !== null && statistics.mean > 0) {
    const cv = statistics.coefficientOfVariation;
    const cvQual =
      cv < 20
        ? 'una dispersión relativa baja'
        : cv < 50
          ? 'una dispersión relativa moderada'
          : 'una dispersión relativa elevada';
    centralText += ` El coeficiente de variación (${cv.toFixed(1)}%) indica ${cvQual} entre las unidades analizadas.`;
  }

  sections.push({
    id: 'tendencia',
    heading: '2. Tendencia central y dispersión',
    body: centralText.trim(),
  });

  // 3. Diferencias entre unidades territoriales
  const p25Fmt = fmt(statistics.p25, effectiveFormat);
  const p75Fmt = fmt(statistics.p75, effectiveFormat);
  const diffRatio =
    statistics.min > 0 && statistics.max > statistics.min
      ? ` El valor máximo equivale a ${(statistics.max / statistics.min).toFixed(2)} veces el mínimo observado.`
      : '';
  const skewNote =
    statistics.median > 0
      ? statistics.mean > statistics.median * 1.15
        ? ' La media supera apreciablemente a la mediana, lo que evidencia asimetría positiva impulsada por unidades con valores altos.'
        : statistics.mean < statistics.median * 0.85
          ? ' La media se ubica por debajo de la mediana, sugiriendo asimetría negativa influida por unidades con valores bajos.'
          : ' La cercanía entre la media y la mediana sugiere una distribución relativamente balanceada alrededor del centro.'
      : '';

  sections.push({
    id: 'diferencias',
    heading: '3. Diferencias entre unidades territoriales',
    body: `El 50% central de las unidades territoriales se concentra entre ${p25Fmt} (P25) y ${p75Fmt} (P75), dentro de un recorrido total que va de ${fmt(statistics.min, effectiveFormat)} a ${fmt(statistics.max, effectiveFormat)}.${diffRatio}${skewNote}`,
  });

  // 4. Valores extremos
  const highestList = sortedDesc
    .slice(0, 3)
    .map((e) => `${e.name} (${e.cvegeo}: ${fmt(e.value, effectiveFormat)})`)
    .join('; ');
  const lowestList = sortedAsc
    .slice(0, 3)
    .map((e) => `${e.name} (${e.cvegeo}: ${fmt(e.value, effectiveFormat)})`)
    .join('; ');

  let extremesText = `Los registros válidos más elevados corresponden a ${highestList || 'N/D'}. En el extremo inferior se sitúan ${lowestList || 'N/D'}.`;
  if (selectedUnit && selectedUnit.value !== null) {
    const rankPos = sortedDesc.findIndex((r) => r.cvegeo === selectedUnit.cvegeo);
    const rankStr =
      rankPos >= 0
        ? ` (posición ${rankPos + 1} de ${sortedDesc.length} en orden descendente)`
        : '';
    extremesText += ` La unidad actualmente seleccionada, ${selectedUnit.name} (${selectedUnit.cvegeo}), registra ${fmt(selectedUnit.value, effectiveFormat)}${rankStr}.`;
  }

  sections.push({
    id: 'extremos',
    heading: '4. Identificación de valores extremos',
    body: extremesText,
  });

  // 5. Comparación con referencias estatal y nacional
  const refParts: string[] = [];
  const scopeAnchor =
    selectedUnit && selectedUnit.value !== null
      ? { label: selectedUnit.name, value: selectedUnit.value }
      : scopeWeightedMetric !== null
        ? { label: `el valor ponderado de ${scopeLabel}`, value: scopeWeightedMetric }
        : { label: `la media territorial de ${scopeLabel}`, value: statistics.mean };

  if (stateReference) {
    const delta = scopeAnchor.value - stateReference.value;
    const dir =
      Math.abs(delta) < 1e-6
        ? 'coincide con'
        : delta > 0
          ? `supera en ${fmt(Math.abs(delta), isPercentage ? 'percentage' : 'decimal')} a`
          : `se ubica ${fmt(Math.abs(delta), isPercentage ? 'percentage' : 'decimal')} por debajo de`;
    refParts.push(
      `Respecto a la referencia estatal de ${stateReference.label} (${fmt(stateReference.value, effectiveFormat)}), ${scopeAnchor.label} (${fmt(scopeAnchor.value, effectiveFormat)}) ${dir} dicho referente.`,
    );
  }

  if (nationalReference) {
    const delta = scopeAnchor.value - nationalReference.value;
    const dir =
      Math.abs(delta) < 1e-6
        ? 'coincide con'
        : delta > 0
          ? `supera en ${fmt(Math.abs(delta), isPercentage ? 'percentage' : 'decimal')} a`
          : `se ubica ${fmt(Math.abs(delta), isPercentage ? 'percentage' : 'decimal')} por debajo de`;
    refParts.push(
      `Frente a la referencia nacional (${fmt(nationalReference.value, effectiveFormat)}), ${scopeAnchor.label} ${dir} el referente del país.`,
    );
  }

  if (refParts.length === 0) {
    refParts.push(
      'No se cuenta simultáneamente con un referente estatal o nacional comparable para este indicador o modo de cálculo en la consulta activa.',
    );
  }

  sections.push({
    id: 'referencias',
    heading: '5. Comparación con referencias estatal y nacional',
    body: refParts.join(' '),
  });

  // 6. Notas descriptivas sobre distribución territorial (sin inferir autocorrelación no probada)
  let spatialBody = '';
  if (isOfficialGrade && statistics.validCount > 0 && classBreaks.length > 0) {
    const countsByGrade = classBreaks.map((brk) => ({
      label: brk.label,
      code: brk.min,
      count: validRanking.filter((r) => r.value !== null && Math.round(r.value) === brk.min).length,
    }));
    const highThreshold = isIdhOfficialCat
      ? 3
      : isInpiIndOfficialCat
        ? 3
        : isInpiAfroOfficialCat
          ? 4
          : 4;
    const lowThreshold = isIdhOfficialCat
      ? 1
      : isIimOfficialCat
        ? 2
        : isInpiIndOfficialCat
          ? 1
          : isInpiAfroOfficialCat
            ? 2
            : 2;
    const highCount = countsByGrade
      .filter((g) => g.code >= highThreshold)
      .reduce((sum, g) => sum + g.count, 0);
    const lowCount = countsByGrade
      .filter((g) => g.code <= lowThreshold)
      .reduce((sum, g) => sum + g.count, 0);
    const breakdownText = countsByGrade
      .map(
        (g) =>
          `${g.label}: ${g.count.toLocaleString('es-MX')} (${((g.count / statistics.validCount) * 100).toFixed(1)}%)`,
      )
      .join('; ');
    spatialBody = isIdhOfficialCat
      ? `Bajo la ${methodLabel}, ${highCount.toLocaleString('es-MX')} unidades (${((highCount / statistics.validCount) * 100).toFixed(1)}%) se ubican en las categorías Alto o Muy alto, mientras que ${lowCount.toLocaleString('es-MX')} unidades (${((lowCount / statistics.validCount) * 100).toFixed(1)}%) corresponden a desarrollo humano Bajo. Desglose completo: ${breakdownText}. Esta descripción refleja únicamente la clasificación oficial del PNUD sin implicar pruebas formales de autocorrelación espacial.`
      : isIimOfficialCat
        ? `Bajo la ${methodLabel}, ${highCount.toLocaleString('es-MX')} unidades (${((highCount / statistics.validCount) * 100).toFixed(1)}%) se clasifican en los grados de intensidad migratoria Alto o Muy alto, mientras que ${lowCount.toLocaleString('es-MX')} unidades (${((lowCount / statistics.validCount) * 100).toFixed(1)}%) se ubican en Nulo, Muy bajo o Bajo. Desglose completo: ${breakdownText}. Esta descripción refleja exclusivamente los seis grados publicados por CONAPO sin implicar pruebas formales de autocorrelación espacial.`
        : isInpiIndOfficialCat
          ? `Bajo la ${methodLabel}, ${highCount.toLocaleString('es-MX')} municipios (${((highCount / statistics.validCount) * 100).toFixed(1)}%) corresponden a municipios indígenas (>= 40% PI en hogares) o con presencia concentrada (< 40% y >= 5,000 PI o agrupaciones < 5,000), mientras que ${lowCount.toLocaleString('es-MX')} municipios (${((lowCount / statistics.validCount) * 100).toFixed(1)}%) no registran población indígena en hogares. Desglose completo: ${breakdownText}. Esta descripción refleja únicamente la tipología oficial del INPI sin implicar pruebas formales de autocorrelación espacial.`
          : isInpiAfroOfficialCat
            ? `Bajo la ${methodLabel}, ${highCount.toLocaleString('es-MX')} municipios (${((highCount / statistics.validCount) * 100).toFixed(1)}%) registran 30% o más de población afromexicana o afrodescendiente, mientras que ${lowCount.toLocaleString('es-MX')} municipios (${((lowCount / statistics.validCount) * 100).toFixed(1)}%) tienen menos de 30% y menos de 5,000 personas o ausencia registrada. Desglose completo: ${breakdownText}. Esta descripción refleja únicamente la tipología oficial del INPI sin implicar pruebas formales de autocorrelación espacial.`
            : `Bajo la ${methodLabel}, ${highCount.toLocaleString('es-MX')} unidades (${((highCount / statistics.validCount) * 100).toFixed(1)}%) se clasifican en los grados Alto o Muy alto, mientras que ${lowCount.toLocaleString('es-MX')} unidades (${((lowCount / statistics.validCount) * 100).toFixed(1)}%) corresponden a Bajo o Muy bajo. Desglose completo: ${breakdownText}. Esta descripción refleja únicamente la clasificación oficial vigente sin implicar pruebas formales de autocorrelación espacial.`;
  } else if (statistics.validCount >= 5 && classBreaks.length > 0) {
    const topClass = classBreaks[classBreaks.length - 1];
    const bottomClass = classBreaks[0];
    const topClassCount = validRanking.filter(
      (r) => r.value !== null && r.value >= topClass.min && r.value <= topClass.max,
    ).length;
    const bottomClassCount = validRanking.filter(
      (r) => r.value !== null && r.value >= bottomClass.min && r.value < bottomClass.max,
    ).length;

    spatialBody = `Bajo el método de clasificación «${methodLabel}» (${classBreaks.length} clases), ${topClassCount.toLocaleString('es-MX')} unidades (${((topClassCount / statistics.validCount) * 100).toFixed(1)}%) se ubican en la clase superior (${topClass.label}) y ${bottomClassCount.toLocaleString('es-MX')} unidades (${((bottomClassCount / statistics.validCount) * 100).toFixed(1)}%) en la clase inferior (${bottomClass.label}). Esta descripción sintetiza la distribución cartográfica observada en el mapa temático y no implica la existencia de agrupamientos espaciales estadísticamente significativos, ya que no se ha aplicado una prueba formal de autocorrelación espacial (como el índice I de Moran).`;
  } else {
    spatialBody = `El conjunto activo cuenta con ${statistics.validCount} unidad(es) territorial(es) con dato válido, por lo que no procede describir patrones espaciales agregados ni inferir agrupamientos territoriales.`;
  }

  sections.push({
    id: 'espacial',
    heading: '6. Notas descriptivas sobre distribución territorial',
    body: spatialBody,
  });

  // 7. Conclusiones principales
  const primaryAnchorSummary = isOfficialGrade
    ? isIdhOfficialCat
      ? 'una clasificación oficial en cuatro niveles publicada por el PNUD México sin recálculo por cuantiles'
      : isIimOfficialCat
        ? 'una clasificación oficial en seis grados publicada por CONAPO (Nulo a Muy alto) sin recálculo estadístico'
        : isInpiIndOfficialCat
          ? 'la tipología municipal oficial del INPI en cuatro categorías sin recálculo por cuantiles'
          : isInpiAfroOfficialCat
            ? 'la tipología municipal oficial del INPI de presencia afromexicana en cinco categorías sin recálculo por cuantiles'
            : `una clasificación oficial en cinco grados publicada por ${dataSource?.institution ?? 'CONAPO / CONEVAL'} sin recálculo estadístico`
    : isPercentage && scopeWeightedMetric !== null
      ? `un porcentaje agregado ponderado de ${fmt(scopeWeightedMetric, 'percentage')} y una mediana territorial de ${medianFmt}`
      : isSummableAbsolute
        ? `un acumulado de ${fmt(statistics.sum, effectiveFormat)} y una mediana de ${medianFmt}`
        : isIdh && scopeWeightedMetric !== null
          ? `un promedio regional ponderado por población de ${fmt(scopeWeightedMetric, effectiveFormat)} (sin suma de índices) y una mediana territorial de ${medianFmt}`
          : `una mediana territorial de ${medianFmt} y media de ${meanFmt}`;

  sections.push({
    id: 'conclusiones',
    heading: '7. Conclusiones principales',
    body: isOfficialGrade
      ? isIdhOfficialCat
        ? `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, abarcando desde «${fmt(statistics.min, effectiveFormat)}» hasta «${fmt(statistics.max, effectiveFormat)}». La distribución oficial permite identificar brechas territoriales y complementar el análisis con los subíndices de salud, educación, ingreso y el IDG municipal.`
        : isIimOfficialCat
          ? `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, abarcando desde «${fmt(statistics.min, effectiveFormat)}» hasta «${fmt(statistics.max, effectiveFormat)}». La distribución oficial permite focalizar los municipios de alta y muy alta intensidad migratoria y contrastarlos con los cuatro componentes de hogares (remesas, emigrantes, circulares y retorno) y los flujos censales del INEGI.`
          : isInpiIndOfficialCat || isInpiAfroOfficialCat
            ? `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, abarcando desde «${fmt(statistics.min, effectiveFormat)}» hasta «${fmt(statistics.max, effectiveFormat)}». Esta tipología territorial debe analizarse en conjunto con los cuatro criterios poblacionales diferenciados (lengua indígena 3+, hogares indígenas INPI, autoadscripción IC 90% y población afromexicana) y las brechas educativas, económicas y habitacionales.`
            : `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, abarcando desde «${fmt(statistics.min, effectiveFormat)}» hasta «${fmt(statistics.max, effectiveFormat)}». La distribución oficial permite focalizar las unidades en grados Alto y Muy alto y complementar el análisis con los indicadores porcentuales de carencias estructurales.`
      : `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, con una amplitud observada entre ${fmt(statistics.min, effectiveFormat)} y ${fmt(statistics.max, effectiveFormat)}. Los resultados permiten identificar de manera precisa las unidades en los extremos de la distribución y contrastarlas con la mediana y las referencias territoriales disponibles.`,
  });

  // 8. Limitaciones estadísticas y metodológicas
  const qualityCounts: string[] = [];
  if (statistics.zeroCount > 0) {
    qualityCounts.push(`${statistics.zeroCount.toLocaleString('es-MX')} registros con valor cero real (0)`);
  }
  if (statistics.confidentialCount > 0) {
    qualityCounts.push(
      `${statistics.confidentialCount.toLocaleString('es-MX')} registros suprimidos por confidencialidad censal (*)`,
    );
  }
  const insufficientCount = statistics.insufficientSampleCount ?? 0;
  if (insufficientCount > 0) {
    qualityCounts.push(
      `${insufficientCount.toLocaleString('es-MX')} registros con muestra insuficiente (MI / **)`,
    );
  }
  if (statistics.unavailableCount > 0) {
    qualityCounts.push(
      `${statistics.unavailableCount.toLocaleString('es-MX')} registros sin dato disponible (${isSurveySource ? 'NA' : 'N/D'})`,
    );
  }
  const qualitySentence =
    qualityCounts.length > 0
      ? ` En la cobertura analizada se identificaron ${qualityCounts.join(', ')}; los valores reservados (*), con muestra insuficiente (MI) o no disponibles se excluyen de los cálculos estadísticos y en ningún caso se sustituyen por cero.`
      : ' Todas las unidades del ámbito activo cuentan con registro numérico válido sin supresiones ni valores no disponibles.';

  const precisionSentence =
    isSurveySource && scopePrecisionSummary
      ? ` Respecto a la precisión muestral oficial de la EIC 2025 (IC 90%), en este ámbito se registran ${scopePrecisionSummary.altaCount.toLocaleString('es-MX')} unidades con precisión alta (CV < 15%), ${scopePrecisionSummary.moderadaCount.toLocaleString('es-MX')} con precisión moderada (CV 15%–30%), ${scopePrecisionSummary.bajaCount.toLocaleString('es-MX')} con precisión baja (CV >= 30%, interpretar con cautela), ${scopePrecisionSummary.censadoCount.toLocaleString('es-MX')} municipios censados (*) y ${scopePrecisionSummary.insufficientSampleCount.toLocaleString('es-MX')} con muestra insuficiente (MI).`
      : '';

  sections.push({
    id: 'limitaciones',
    heading: '8. Limitaciones estadísticas y metodológicas',
    body: `${getDomainMethodologicalNote(indicator, sourceFullName, isSurveySource)}${qualitySentence}${precisionSentence} La base geométrica corresponde a ${cartographyEditionLabel} vinculada estrictamente mediante claves oficiales CVEGEO de longitud fija con ceros iniciales preservados.`,
  });

  const fullText = sections.map((s) => `${s.heading}\n${s.body}`).join('\n\n');

  return {
    fullText,
    sections,
    source: 'rules',
    generatedAtIso: new Date().toISOString(),
    warningNote: null,
  };
}

/**
 * Optional secondary adapter: ONLY invokes an external AI text synthesis endpoint if the
 * administrator explicitly configured VITE_AI_SUMMARY_ENDPOINT in build environment variables.
 * Never requests or exposes API keys in the client UI, and cleanly falls back to the
 * deterministic rule-based summary if unconfigured or unavailable.
 */
export async function generateInterpretiveSummary(
  input: InterpretiveSummaryInput,
  signal?: AbortSignal,
): Promise<InterpretiveSummaryResult> {
  const baseline = buildRuleBasedInterpretiveSummary(input);
  const configuredEndpoint =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_AI_SUMMARY_ENDPOINT === 'string'
      ? import.meta.env.VITE_AI_SUMMARY_ENDPOINT.trim()
      : '';

  if (!configuredEndpoint) {
    return baseline;
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    const onParentAbort = () => controller.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    const response = await fetch(configuredEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        language: 'es-MX',
        constraints: [
          'No inventar datos ni atribuir causalidad.',
          'No afirmar agrupamientos espaciales estadísticamente significativos sin prueba de autocorrelación.',
          'Respetar estrictamente la distinción entre 0 real, * confidencial y N/D.',
        ],
        baselineSummary: baseline.fullText,
        metrics: {
          indicatorCode: input.indicator.code,
          indicatorLabel: input.indicator.label,
          unit: input.effectiveUnit,
          scopeLabel: input.scopeLabel,
          statistics: input.statistics,
          scopeWeightedMetric: input.scopeWeightedMetric,
          stateReference: input.stateReference ?? null,
          nationalReference: input.nationalReference ?? null,
        },
      }),
    });

    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);

    if (!response.ok) return baseline;
    const json = (await response.json()) as { summary?: string };
    if (typeof json.summary === 'string' && json.summary.trim().length > 80) {
      return {
        ...baseline,
        fullText: json.summary.trim(),
        source: 'ai',
        generatedAtIso: new Date().toISOString(),
        warningNote: null,
      };
    }
    return baseline;
  } catch {
    return baseline;
  }
}
