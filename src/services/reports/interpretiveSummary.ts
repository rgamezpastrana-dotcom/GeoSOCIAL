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
    case 'indigena_afromexicana':
      return `Los indicadores de población indígena y afromexicana en ${sourceLabel} responden a criterios específicos de autoadscripción o condición de habla definidos por el INEGI y no son mutuamente excluyentes.`;
    case 'discapacidad':
      return `Las categorías de discapacidad y limitación en la actividad registradas en ${sourceLabel} no son excluyentes entre sí, ya que una misma persona puede declarar más de una condición.`;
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
  } = input;

  const sourceFullName = dataSource?.fullName ?? 'Censo de Población y Vivienda 2020 (ITER)';
  const sourceNaturePhrase = isSurveySource
    ? 'estimaciones derivadas de una encuesta probabilística (con intervalos de confianza al 90% y criterios oficiales de precisión del INEGI)'
    : 'datos de conteo censal exhaustivo';

  const levelLabel = TERRITORIAL_LEVELS[territorialLevel].pluralLabel.toLowerCase();
  const isPercentage = effectiveFormat === 'percentage' || effectiveValueMode === 'percentage';
  const isSummableAbsolute = effectiveFormat === 'integer' && effectiveValueMode === 'absolute';
  const methodLabel =
    CLASSIFICATION_METHODS.find((m) => m.id === classificationMethod)?.label ??
    classificationMethod;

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
  sections.push({
    id: 'contexto',
    heading: '1. Contextualización del indicador y ámbito territorial',
    body: `El presente análisis examina el indicador «${indicator.label}» (${indicator.code}, expresado en ${effectiveUnit}) con información de «${sourceFullName}» (${sourceNaturePhrase}) en el nivel de ${levelLabel} para el ámbito «${scopeLabel}». Se analizaron ${statistics.validCount.toLocaleString('es-MX')} unidades territoriales con registro numérico válido de un total de ${statistics.totalUnits.toLocaleString('es-MX')} unidades contempladas.${denominatorNote}${filterNote}${localitySurveyNote}`,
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
  if (statistics.validCount >= 5 && classBreaks.length > 0) {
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
  const primaryAnchorSummary = isPercentage && scopeWeightedMetric !== null
    ? `un porcentaje agregado ponderado de ${fmt(scopeWeightedMetric, 'percentage')} y una mediana territorial de ${medianFmt}`
    : isSummableAbsolute
      ? `un acumulado de ${fmt(statistics.sum, effectiveFormat)} y una mediana de ${medianFmt}`
      : `una mediana territorial de ${medianFmt} y media de ${meanFmt}`;

  sections.push({
    id: 'conclusiones',
    heading: '7. Conclusiones principales',
    body: `En el ámbito «${scopeLabel}», el indicador ${indicator.shortLabel} (${indicator.code}) presenta ${primaryAnchorSummary}, con una amplitud observada entre ${fmt(statistics.min, effectiveFormat)} y ${fmt(statistics.max, effectiveFormat)}. Los resultados permiten identificar de manera precisa las unidades en los extremos de la distribución y contrastarlas con la mediana y las referencias territoriales disponibles.`,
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
