import { HYPSOMETRIC_ELEVATION_BANDS, TERRITORIAL_LEVELS } from '../../config';
import type { ReportFormat, ReportPayload } from '../../types';
import { HECTARES_PER_KM2 } from '../cartography/geodesicArea';
import {
  CLASSIFICATION_METHODS,
  formatIndicatorValue,
  isDensityOrSurfaceIndicator,
} from '../statistics';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvReport(payload: ReportPayload): string {
  const includeSurfaceColumns = Boolean(
    payload.areaKm2Lookup &&
      (isDensityOrSurfaceIndicator(payload.indicator.code) ||
        payload.indicator.domain === 'demografia'),
  );
  const includePrecisionColumns = Boolean(payload.isSurveySource);

  const header = [
    'Posicion',
    'CVEGEO',
    'CVE_ENT',
    'Unidad_Territorial',
    'Entidad',
    'Municipio',
    payload.indicator.code,
    'Estado_Dato',
    'Participacion_Porcentual',
    payload.indicator.denominatorCode
      ? `Porcentaje_sobre_${payload.indicator.denominatorCode}`
      : 'Porcentaje_Universo',
    ...(includePrecisionColumns
      ? [
          'Error_Estandar',
          'IC90_Limite_Inferior',
          'IC90_Limite_Superior',
          'CV_Porcentaje',
          'Nivel_Precision_INEGI',
          'Condicion_Muestral',
        ]
      : []),
    ...(includeSurfaceColumns ? ['Superficie_Geodesica_WGS84_km2', 'Superficie_Geodesica_WGS84_ha'] : []),
  ];

  const rows = payload.ranking
    .slice(0, payload.options.maxTableRows)
    .map((entry) => {
      const displayVal =
        entry.cellStatus === 'confidential'
          ? '*'
          : entry.cellStatus === 'insufficient_sample'
            ? 'MI'
            : entry.cellStatus === 'unavailable'
              ? payload.isSurveySource
                ? 'NA'
                : 'N/D'
              : entry.value;
      const statusLabel =
        entry.cellStatus === 'confidential'
          ? 'Confidencial (*)'
          : entry.cellStatus === 'insufficient_sample'
            ? 'Muestra insuficiente (MI)'
            : entry.cellStatus === 'unavailable'
              ? payload.isSurveySource
                ? 'No disponible (NA)'
                : 'No disponible (N/D)'
              : entry.cellStatus === 'zero'
                ? 'Cero (0)'
                : 'Dato valido';

      const precisionCols = includePrecisionColumns
        ? [
            entry.precision?.standardError !== null && entry.precision?.standardError !== undefined
              ? entry.precision.standardError.toFixed(2)
              : entry.samplingStatus === 'censado'
                ? '0'
                : 'N/D',
            entry.precision?.ciLower90 !== null && entry.precision?.ciLower90 !== undefined
              ? entry.precision.ciLower90.toFixed(2)
              : 'N/D',
            entry.precision?.ciUpper90 !== null && entry.precision?.ciUpper90 !== undefined
              ? entry.precision.ciUpper90.toFixed(2)
              : 'N/D',
            entry.precision?.cvPercent !== null && entry.precision?.cvPercent !== undefined
              ? entry.precision.cvPercent.toFixed(2)
              : entry.samplingStatus === 'censado'
                ? '0.00'
                : 'N/D',
            entry.precision?.tierLabel ?? (entry.samplingStatus === 'censado' ? 'Censado (*)' : 'N/D'),
            entry.samplingStatus === 'censado'
              ? 'Municipio censado (*)'
              : entry.samplingStatus === 'muestra_insuficiente'
                ? 'Muestra insuficiente (**)'
                : 'Estimacion por muestra',
          ]
        : [];

      const areaKm2 = includeSurfaceColumns ? payload.areaKm2Lookup?.[entry.cvegeo] : undefined;
      const areaCols = includeSurfaceColumns
        ? [
            typeof areaKm2 === 'number' && areaKm2 > 0 ? areaKm2.toFixed(4) : 'N/D',
            typeof areaKm2 === 'number' && areaKm2 > 0
              ? (areaKm2 * HECTARES_PER_KM2).toFixed(2)
              : 'N/D',
          ]
        : [];

      return [
        entry.rank,
        entry.cvegeo,
        entry.cveEnt,
        entry.name,
        entry.entityName ?? '',
        entry.municipalityName ?? '',
        displayVal,
        statusLabel,
        entry.shareOfTotal !== null ? entry.shareOfTotal.toFixed(2) : 'N/D',
        entry.denominatorPercentage !== null ? entry.denominatorPercentage.toFixed(2) : 'N/D',
        ...precisionCols,
        ...areaCols,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  return `\uFEFF${header.join(',')}\n${rows.join('\n')}\n`;
}

export function buildJsonReport(payload: ReportPayload): string {
  const isSurvey = Boolean(payload.isSurveySource);
  const sourceFullName = payload.dataSource
    ? `${payload.dataSource.institution} — ${payload.dataSource.fullName}`
    : 'INEGI — Censo de Población y Vivienda 2020 (ITER)';

  const output = {
    plataforma: 'GeoSOCIAL México',
    fuenteOficial: sourceFullName,
    urlOficialFuente: payload.dataSource?.officialPortalUrl ?? 'https://www.inegi.org.mx/programas/ccpv/2020/',
    naturalezaEstadistica: isSurvey
      ? 'Estimación por encuesta probabilística (no es conteo censal exhaustivo)'
      : 'Conteo censal exhaustivo',
    nivelConfianzaPorcentaje: isSurvey ? payload.dataSource?.confidenceLevelPercent ?? 90 : undefined,
    advertenciaCoberturaLocalidades:
      isSurvey && payload.territorialLevel === 'localidad'
        ? payload.dataSource?.localityCoverageDisclaimer ??
          'La EIC 2025 publica únicamente 233 localidades de 50,000 y más habitantes; no equivale a la cobertura exhaustiva del Censo 2020.'
        : undefined,
    generadoEn: payload.generatedAtIso,
    reporte: {
      titulo: payload.options.title,
      autor: payload.options.author,
      notas: payload.options.notes,
    },
    consulta: {
      nivelTerritorial: payload.territorialLevel,
      ambitoGeografico: payload.scopeLabel,
      indicador: {
        clave: payload.indicator.code,
        nombre: payload.indicator.label,
        unidad: payload.indicator.unit,
        universoReferencia: payload.indicator.referenceUniverse,
        denominadorPorcentaje: payload.indicator.denominatorCode,
      },
      metodoClasificacion: payload.indicator.isOfficialGrade
        ? 'clasificacion_oficial_institucional_5_grados'
        : payload.classificationMethod,
      mapaBase: payload.basemapLabel ?? 'OpenStreetMap',
      atribucionCartografica: payload.basemapAttribution ?? '© OpenStreetMap contributors',
      archivoFuente: payload.datasetFileName ?? 'Sin archivo cargado',
      notaMetodologicaTematica:
        isDensityOrSurfaceIndicator(payload.indicator.code)
          ? `Superficies calculadas mediante método geodésico elipsoidal WGS84 sobre polígonos originales sin simplificar del Marco Geoestadístico INEGI (sin EPSG:3857). En conjuntos municipales la densidad regional se calcula como Σ POBTOT / Σ Superficie y nunca como promedio simple.${isSurvey ? ' La densidad poblacional hereda el coeficiente de variación (CV %) de la estimación de población total (POBTOT).' : ''} Las localidades puntuales sin polígono válido permanecen como N/D.`
          : payload.indicator.domain === 'marginacion_rezago'
            ? `Clasificación oficial publicada por ${payload.dataSource?.institution ?? 'CONAPO / CONEVAL'}. Los cinco grados (Muy bajo, Bajo, Medio, Alto y Muy alto) se conservan íntegros sin recálculo por cuantiles. Los índices sintéticos IM/IMN e IRS no deben restarse directamente entre ediciones; la evolución temporal se analiza mediante carencias porcentuales comparables (Δ pp) y matrices 5×5 de transición.`
            : payload.indicator.domain === 'salud'
              ? `La afiliación a servicios de salud en ${sourceFullName} mide derechohabiencia declarada; no constituye una medición directa de calidad ni de disponibilidad efectiva de atención médica. Las instituciones no son mutuamente excluyentes.`
              : payload.indicator.domain === 'economia'
                ? `Los indicadores económicos de ${sourceFullName} miden exclusivamente condición de actividad económica y ocupación laboral. No se infieren ni estiman ingresos, salarios, pobreza multidimensional ni PIB.`
                : undefined,
    },
    estadisticaDescriptiva: payload.options.includeDescriptiveStats ? payload.statistics : undefined,
    resumenPrecisionEstadistica: isSurvey ? payload.scopePrecisionSummary ?? undefined : undefined,
    agregacionDensidadRegional: payload.densitySummary ?? undefined,
    compatibilidadTemporal: payload.temporalCompatibility ?? undefined,
    unidadesTerritoriales: payload.options.includeRankingTable
      ? payload.ranking.slice(0, payload.options.maxTableRows)
      : undefined,
  };

  return JSON.stringify(output, null, 2);
}

export function buildHtmlReport(payload: ReportPayload): string {
  const isSurvey = Boolean(payload.isSurveySource);
  const sourceFullName = payload.dataSource
    ? `${payload.dataSource.institution} — ${payload.dataSource.fullName}`
    : 'Principales resultados por localidad (ITER) del Censo de Población y Vivienda 2020 (INEGI)';
  const levelSpec = TERRITORIAL_LEVELS[payload.territorialLevel];
  const methodSpec = CLASSIFICATION_METHODS.find((m) => m.id === payload.classificationMethod);
  const formattedDate = new Date(payload.generatedAtIso).toLocaleString('es-MX', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const hypsometricLegendHtml = payload.isHypsometricBasemap
    ? `<div class="hypso-legend">
        <strong>Leyenda altitudinal (m s.n.m.):</strong>
        <div class="hypso-grid">
          ${HYPSOMETRIC_ELEVATION_BANDS.map(
            (band) =>
              `<span class="hypso-item"><span class="swatch" style="background:${band.color}"></span>${escapeHtml(band.label)}</span>`,
          ).join('')}
        </div>
      </div>`
    : '';

  const surveyNoticeHtml = isSurvey
    ? `<div class="survey-banner">
        <strong>Estimación por encuesta probabilística (IC ${payload.dataSource?.confidenceLevelPercent ?? 90}%):</strong>
        Los valores de la ${escapeHtml(payload.dataSource?.fullName ?? 'Encuesta Intercensal 2025')} provienen de una muestra probabilística (excepto municipios censados marcados con *), por lo que incluyen error estándar (EE), intervalos de confianza al 90% y coeficiente de variación (CV %).
        ${
          payload.territorialLevel === 'localidad'
            ? `<div style="margin-top:6px;"><strong>Cobertura de localidades:</strong> ${escapeHtml(payload.dataSource?.localityCoverageDisclaimer ?? 'Únicamente 233 localidades de 50,000 y más habitantes; no equivale a la cobertura exhaustiva del Censo 2020.')}</div>`
            : ''
        }
      </div>`
    : '';

  const mapSection = payload.mapSnapshotDataUrl
    ? `
      <section>
        <h2>Vista cartográfica del análisis</h2>
        <figure class="map-figure">
          <img src="${payload.mapSnapshotDataUrl}" alt="Mapa temático generado en GeoSOCIAL México" />
          <figcaption>
            Mapa base: <strong>${escapeHtml(payload.basemapLabel ?? 'OpenStreetMap')}</strong> · ${escapeHtml(payload.basemapAttribution ?? '© OpenStreetMap contributors')}
          </figcaption>
        </figure>
        ${hypsometricLegendHtml}
      </section>`
    : payload.basemapLabel
      ? `
      <section>
        <h2>Configuración cartográfica</h2>
        <p><strong>Mapa base activo:</strong> ${escapeHtml(payload.basemapLabel)} (${escapeHtml(payload.basemapAttribution ?? '')}).</p>
        ${hypsometricLegendHtml}
      </section>`
      : '';

  const isDensityInd = isDensityOrSurfaceIndicator(payload.indicator.code);
  const precisionBlockHtml =
    isSurvey && payload.scopePrecisionSummary
      ? `<div class="precision-strip">
          <strong>Precisión estadística en el ámbito (criterios oficiales INEGI · IC 90%):</strong>
          Alta (CV &lt; 15%): <strong>${payload.scopePrecisionSummary.altaCount.toLocaleString('es-MX')}</strong> ·
          Moderada (15%–30%): <strong>${payload.scopePrecisionSummary.moderadaCount.toLocaleString('es-MX')}</strong> ·
          Baja (≥ 30%): <strong>${payload.scopePrecisionSummary.bajaCount.toLocaleString('es-MX')}</strong> ·
          Censados (*): <strong>${payload.scopePrecisionSummary.censadoCount.toLocaleString('es-MX')}</strong> ·
          Muestra insuficiente (MI): <strong>${payload.scopePrecisionSummary.insufficientSampleCount.toLocaleString('es-MX')}</strong>
        </div>`
      : '';

  const statsSection =
    payload.options.includeDescriptiveStats && payload.statistics
      ? `
      <section>
        <h2>Resumen estadístico descriptivo</h2>
        <div class="kpi-grid">
          <div class="kpi"><span class="label">Unidades con dato válido</span><strong>${payload.statistics.validCount.toLocaleString('es-MX')}</strong></div>
          <div class="kpi"><span class="label">Valores cero (0)</span><strong>${payload.statistics.zeroCount.toLocaleString('es-MX')}</strong></div>
          <div class="kpi"><span class="label">${isSurvey ? 'Muestra insuficiente (MI)' : 'Reservados confidencial (*)'}</span><strong>${(isSurvey ? (payload.statistics.insufficientSampleCount ?? 0) : payload.statistics.confidentialCount).toLocaleString('es-MX')}</strong></div>
          <div class="kpi"><span class="label">No disponibles (${isSurvey ? 'NA' : 'N/D'})</span><strong>${payload.statistics.unavailableCount.toLocaleString('es-MX')}</strong></div>
          <div class="kpi"><span class="label">${isDensityInd ? 'Valor regional ponderado (Σ Pob / Σ Sup)' : 'Suma acumulada'}</span><strong>${isDensityInd && payload.scopeWeightedMetric != null ? formatIndicatorValue(payload.scopeWeightedMetric, payload.indicator.format) : formatIndicatorValue(payload.statistics.sum, payload.indicator.format)}</strong></div>
          <div class="kpi"><span class="label">Media aritmética simple</span><strong>${formatIndicatorValue(payload.statistics.mean, 'decimal')}</strong></div>
          <div class="kpi"><span class="label">Mediana (P50)</span><strong>${formatIndicatorValue(payload.statistics.median, 'decimal')}</strong></div>
          <div class="kpi"><span class="label">Desviación estándar</span><strong>${formatIndicatorValue(payload.statistics.standardDeviation, 'decimal')}</strong></div>
        </div>
        ${precisionBlockHtml}
      </section>`
      : '';

  const rowsHtml = payload.ranking
    .slice(0, payload.options.maxTableRows)
    .map(
      (item) => `
      <tr>
        <td class="num">${item.rank}</td>
        <td class="mono">${escapeHtml(item.cvegeo)}</td>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.entityName ?? '')}</td>
        <td class="num">${escapeHtml(formatIndicatorValue(item.value, payload.indicator.format, item.cellStatus, true))}</td>
        <td class="num">${item.shareOfTotal !== null ? `${item.shareOfTotal.toFixed(2)}%` : 'N/D'}</td>
        ${
          isSurvey
            ? `<td class="num">${item.precision?.standardError != null ? item.precision.standardError.toLocaleString('es-MX', { maximumFractionDigits: 1 }) : item.samplingStatus === 'censado' ? '0' : 'N/D'}</td>
               <td class="num">${item.precision?.cvPercent != null ? `${item.precision.cvPercent.toFixed(2)}%` : item.samplingStatus === 'censado' ? '0.00%' : 'N/D'}</td>
               <td>${escapeHtml(item.precision?.tierLabel ?? (item.samplingStatus === 'censado' ? 'Censado (*)' : 'N/D'))}</td>`
            : ''
        }
      </tr>`,
    )
    .join('');

  const tableSection =
    payload.options.includeRankingTable && payload.ranking.length > 0
      ? `
      <section>
        <h2>Desglose territorial (${Math.min(payload.ranking.length, payload.options.maxTableRows).toLocaleString('es-MX')} registros)</h2>
        <table>
          <thead>
            <tr>
              <th class="num">#</th>
              <th>CVEGEO</th>
              <th>Unidad territorial</th>
              <th>Entidad</th>
              <th class="num">${escapeHtml(payload.indicator.code)}</th>
              <th class="num">Participación</th>
              ${
                isSurvey
                  ? `<th class="num">EE</th>
                     <th class="num">CV (%)</th>
                     <th>Precisión</th>`
                  : ''
              }
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </section>`
      : '';

  const domainMethodologyHtml = isDensityInd
    ? `<p><strong>Metodología de superficie y densidad poblacional:</strong> Las superficies territoriales se calculan mediante método geodésico elipsoidal WGS84 a partir de los polígonos originales sin simplificar del Marco Geoestadístico INEGI (sin emplear geometrías simplificadas ni Web Mercator EPSG:3857). Para conjuntos de municipios o regiones, la densidad regional se obtiene dividiendo la población acumulada entre la superficie territorial total (Σ POBTOT / Σ Superficie) y nunca promediando densidades municipales. Las localidades representadas únicamente mediante puntos geográficos conservan valor N/D.</p>`
    : payload.indicator.domain === 'marginacion_rezago'
      ? `<p><strong>Metodología oficial (Marginación y rezago social):</strong> Se conservan las cinco categorías cartográficas oficiales publicadas por CONAPO y CONEVAL (Muy bajo, Bajo, Medio, Alto y Muy alto) sin recálculo mediante cuantiles. Los puntajes sintéticos (IM/IMN DP2 e IRS por ACP) no deben restarse aritméticamente entre ediciones; la evolución temporal se analiza mediante porcentajes de carencias comparables (Δ pp) y matrices 5×5 de transición.</p>`
      : payload.indicator.domain === 'salud'
        ? `<p><strong>Precaución metodológica (Salud):</strong> Las variables de afiliación a servicios de salud registran derechohabiencia declarada y <strong>no deben interpretarse como una medición directa de la calidad ni de la disponibilidad efectiva de atención médica</strong>. Una persona puede declarar afiliación a más de una institución.</p>`
        : payload.indicator.domain === 'economia'
          ? `<p><strong>Alcance metodológico (Economía y empleo):</strong> Los cálculos emplean denominadores oficiales de la fuente seleccionada. No contienen ni permiten inferir ingresos, salarios, pobreza o PIB; dichas temáticas corresponden a fuentes institucionales independientes (CONEVAL, Censos Económicos).</p>`
          : '';

  const methodologySection = payload.options.includeMethodologyNotes
    ? `
    <section>
      <h2>Notas metodológicas y procedencia</h2>
      <p><strong>Fuente estadística oficial:</strong> ${escapeHtml(sourceFullName)} (${
        isSurvey
          ? 'Estimación por encuesta probabilística · IC 90%'
          : payload.indicator.domain === 'marginacion_rezago'
            ? 'Clasificación e índices oficiales institucionales'
            : 'Conteo censal exhaustivo'
      }).</p>
      <p><strong>Archivo fuente procesado:</strong> ${escapeHtml(payload.datasetFileName ?? 'Datos oficiales precargados')}.</p>
      <p><strong>Universo de referencia:</strong> ${escapeHtml(payload.indicator.referenceUniverse)}.</p>
      <p><strong>Denominador para porcentajes:</strong> ${escapeHtml(payload.indicator.denominatorCode ?? (payload.indicator.derivedFormula ? `Fórmula oficial: ${payload.indicator.derivedFormula}` : 'No aplica (variable de total o promedio)'))}.</p>
      <p><strong>Método de clasificación cartográfica:</strong> ${escapeHtml(
        payload.indicator.isOfficialGrade
          ? 'Clasificación oficial institucional (5 grados publicados; sin recálculo por cuantiles)'
          : (methodSpec?.label ?? payload.classificationMethod),
      )}.</p>
      <p><strong>Tratamiento de valores especiales:</strong> ${
        isSurvey
          ? 'Los valores cero reales (0) se conservan; los municipios censados (*) tienen error de muestreo cero; los registros con muestra insuficiente (MI / **) y no disponibles (NA) jamás se convierten a cero. Rangos oficiales INEGI de coeficiente de variación: Alta (<15%), Moderada (15%–30%) y Baja (≥30%).'
          : 'Los valores cero reales (0) se conservan en los cálculos; los asteriscos (*) reservados por confidencialidad estadística del INEGI jamás se convierten a cero y se reportan de forma diferenciada respecto a los datos no disponibles (N/D).'
      }</p>
      ${domainMethodologyHtml}
      ${payload.options.notes ? `<p><strong>Observaciones del analista:</strong> ${escapeHtml(payload.options.notes)}</p>` : ''}
    </section>`
    : '';

  return `<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(payload.options.title)} — GeoSOCIAL México</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px auto; max-width: 960px; line-height: 1.5; }
    header { border-bottom: 2px solid #0e4d64; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { margin: 0 0 6px; font-size: 24px; color: #0f172a; }
    .meta { font-size: 13px; color: #475569; }
    .survey-banner { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 6px; padding: 12px 14px; font-size: 12.5px; color: #78350f; margin-bottom: 20px; }
    .precision-strip { margin-top: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 12px; font-size: 12px; color: #334155; }
    h2 { font-size: 16px; margin: 28px 0 12px; color: #0e4d64; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
    .kpi { border: 1px solid #e2e8f0; padding: 10px 12px; border-radius: 6px; }
    .kpi .label { display: block; font-size: 12px; color: #64748b; }
    .kpi strong { font-size: 17px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; }
    th { background: #f8fafc; font-weight: 600; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .map-figure { margin: 0; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; background: #f8fafc; }
    .map-figure img { display: block; width: 100%; height: auto; max-height: 460px; object-fit: contain; background: #edf1f4; }
    .map-figure figcaption { padding: 8px 12px; font-size: 12px; color: #475569; border-top: 1px solid #e2e8f0; background: #ffffff; }
    .hypso-legend { margin-top: 10px; font-size: 12px; color: #334155; }
    .hypso-grid { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 6px; }
    .hypso-item { display: inline-flex; align-items: center; gap: 6px; }
    .swatch { display: inline-block; width: 14px; height: 10px; border: 1px solid rgba(15,23,42,0.25); border-radius: 2px; }
    footer { margin-top: 36px; padding-top: 12px; border-top: 1px solid #cbd5e1; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(payload.options.title)}</h1>
    <div class="meta">
      GeoSOCIAL México · Fuente: ${escapeHtml(payload.dataSource?.acronym ?? 'Censo 2020 (ITER)')} (${isSurvey ? 'Encuesta · IC 90%' : 'Conteo censal'}) · Nivel: ${escapeHtml(levelSpec.label)} · Ámbito: ${escapeHtml(payload.scopeLabel)} · Indicador: ${escapeHtml(payload.indicator.label)} (${escapeHtml(payload.indicator.code)})
      ${payload.options.author ? ` · Elaboró: ${escapeHtml(payload.options.author)}` : ''}
      · Generado: ${escapeHtml(formattedDate)}
    </div>
  </header>
  ${surveyNoticeHtml}
  ${mapSection}
  ${statsSection}
  ${tableSection}
  ${methodologySection}
  <footer>
    Documento generado localmente por GeoSOCIAL México con base en ${escapeHtml(sourceFullName)}.
  </footer>
</body>
</html>`;
}

export function downloadGeneratedReport(payload: ReportPayload, format: ReportFormat): void {
  const safeIndicator = payload.indicator.code.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const timestamp = payload.generatedAtIso.slice(0, 10);
  let content = '';
  let mimeType = 'text/plain;charset=utf-8';
  let extension = 'txt';

  if (format === 'csv') {
    content = buildCsvReport(payload);
    mimeType = 'text/csv;charset=utf-8';
    extension = 'csv';
  } else if (format === 'json') {
    content = buildJsonReport(payload);
    mimeType = 'application/json;charset=utf-8';
    extension = 'json';
  } else {
    content = buildHtmlReport(payload);
    mimeType = 'text/html;charset=utf-8';
    extension = 'html';
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `geosocial_mexico_${payload.territorialLevel}_${safeIndicator}_${timestamp}.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
