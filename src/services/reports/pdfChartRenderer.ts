import { formatIndicatorValue, type DensityTimeSeriesPoint } from '../statistics';
import type {
  ClassBreak,
  DescriptiveStatistics,
  IndicatorDefinition,
  IndicatorValueFormat,
  TerritorialRankingEntry,
} from '../../types';

export interface RenderedPdfChart {
  id: string;
  title: string;
  subtitle: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface TerritorialReferencePoint {
  label: string;
  value: number;
  accentColor: string;
}

export interface PdfChartsInput {
  indicator: IndicatorDefinition;
  effectiveFormat: IndicatorValueFormat;
  effectiveUnit: string;
  scopeLabel: string;
  statistics: DescriptiveStatistics;
  ranking: TerritorialRankingEntry[];
  classBreaks: ClassBreak[];
  referencePoints: TerritorialReferencePoint[];
  /** Valid numeric values of filtered units for histogram */
  validValues: number[];
  /** Optional official 2000-2020 population density time series for Demografía density reports */
  densityTimeSeries?: DensityTimeSeriesPoint[];
}

const CHART_W = 960;
const CHART_H = 540;

function createHiDpiChartCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = CHART_W;
  canvas.height = CHART_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible inicializar el lienzo para gráficos estadísticos.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CHART_W, CHART_H);
  return { canvas, ctx };
}

function drawChartFrameHeader(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
): void {
  // Subtle border around chart card
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, CHART_W - 2, CHART_H - 2);

  // Top accent strip
  ctx.fillStyle = '#0e4d64';
  ctx.fillRect(1, 1, CHART_W - 2, 5);

  ctx.fillStyle = '#072c3a';
  ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 24, 18);

  ctx.fillStyle = '#475569';
  ctx.font = '500 13.5px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, 24, 46);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, 70);
  ctx.lineTo(CHART_W - 24, 70);
  ctx.stroke();
}

function shortFmt(val: number, fmt: IndicatorValueFormat): string {
  if (fmt === 'percentage') return `${val.toFixed(1)}%`;
  if (fmt === 'integer') {
    if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (Math.abs(val) >= 10_000) return `${(val / 1_000).toFixed(0)}k`;
    return Math.round(val).toLocaleString('es-MX');
  }
  return val.toLocaleString('es-MX', { maximumFractionDigits: 2 });
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

function renderHistogramChart(input: PdfChartsInput): RenderedPdfChart | null {
  const { validValues, effectiveFormat, effectiveUnit, indicator } = input;
  if (validValues.length < 3) return null;

  const { canvas, ctx } = createHiDpiChartCanvas();
  const title = 'Histograma de frecuencias';
  const subtitle = `${indicator.shortLabel} (${indicator.code}) · Unidad: ${effectiveUnit} · n = ${validValues.length.toLocaleString('es-MX')}`;
  drawChartFrameHeader(ctx, title, subtitle);

  const min = Math.min(...validValues);
  const max = Math.max(...validValues);
  const binCount =
    min === max
      ? 1
      : Math.max(5, Math.min(12, Math.ceil(1 + 3.322 * Math.log10(validValues.length))));
  const span = max === min ? 1 : max - min;
  const binWidth = span / binCount;
  const counts = new Array<number>(binCount).fill(0);

  for (const v of validValues) {
    const idx =
      min === max ? 0 : Math.min(binCount - 1, Math.floor((v - min) / binWidth));
    counts[idx] += 1;
  }

  const maxCount = Math.max(1, ...counts);
  const plotX = 76;
  const plotY = 96;
  const plotW = CHART_W - plotX - 34;
  const plotH = CHART_H - plotY - 92;

  // Horizontal gridlines & Y ticks
  const yTicks = 5;
  ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (let i = 0; i <= yTicks; i += 1) {
    const frac = i / yTicks;
    const y = plotY + plotH - frac * plotH;
    ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = i === 0 ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(frac * maxCount)), plotX - 10, y);
  }

  // Y axis title
  ctx.save();
  ctx.translate(22, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#334155';
  ctx.font = '600 12.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Unidades territoriales', 0, 0);
  ctx.restore();

  // Bars
  const slotW = plotW / binCount;
  const barGap = Math.min(10, slotW * 0.14);
  for (let i = 0; i < binCount; i += 1) {
    const c = counts[i];
    const barH = (c / maxCount) * plotH;
    const bx = plotX + i * slotW + barGap / 2;
    const bw = Math.max(8, slotW - barGap);
    const by = plotY + plotH - barH;

    ctx.fillStyle = '#0e4d64';
    ctx.fillRect(bx, by, bw, barH);
    ctx.strokeStyle = '#072c3a';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, barH);

    if (c > 0) {
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(c), bx + bw / 2, by - 5);
    }

    // X bin label
    const low = min + i * binWidth;
    const high = min + (i + 1) * binWidth;
    ctx.fillStyle = '#475569';
    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const label = min === max ? shortFmt(min, effectiveFormat) : shortFmt(low, effectiveFormat);
    ctx.fillText(label, bx + bw / 2, plotY + plotH + 10);
    if (i === binCount - 1 && min !== max) {
      ctx.fillText(shortFmt(high, effectiveFormat), plotX + plotW, plotY + plotH + 26);
    }
  }

  // X axis title
  ctx.fillStyle = '#334155';
  ctx.font = '600 12.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`Intervalos de ${indicator.shortLabel} (${effectiveUnit})`, plotX + plotW / 2, CHART_H - 14);

  return {
    id: 'histogram',
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

function renderBoxPlotChart(input: PdfChartsInput): RenderedPdfChart | null {
  const { statistics, effectiveFormat, effectiveUnit, indicator } = input;
  if (statistics.validCount < 3) return null;

  const { canvas, ctx } = createHiDpiChartCanvas();
  const title = 'Diagrama de caja y bigotes';
  const subtitle = `Dispersión y cuartiles de ${indicator.shortLabel} (${effectiveUnit}) · Mediana, RIC y media`;
  drawChartFrameHeader(ctx, title, subtitle);

  const min = statistics.min;
  const max = statistics.max;
  const span = max === min ? Math.max(1, Math.abs(min) * 0.1 || 1) : max - min;
  const padDomain = span * 0.08;
  const domainMin = min - padDomain;
  const domainMax = max + padDomain;

  const plotX = 72;
  const plotW = CHART_W - 144;
  const centerY = 250;
  const boxH = 84;
  const mapX = (v: number) => plotX + ((v - domainMin) / (domainMax - domainMin)) * plotW;

  // Background reference axis & ticks
  const axisY = 365;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plotX, axisY);
  ctx.lineTo(plotX + plotW, axisY);
  ctx.stroke();

  const ticks = 5;
  ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (let i = 0; i <= ticks; i += 1) {
    const val = min + (i / ticks) * (max - min);
    const tx = mapX(val);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx, 108);
    ctx.lineTo(tx, axisY);
    ctx.stroke();

    ctx.strokeStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(tx, axisY);
    ctx.lineTo(tx, axisY + 7);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(shortFmt(val, effectiveFormat), tx, axisY + 12);
  }

  const xMin = mapX(statistics.min);
  const xP25 = mapX(statistics.p25);
  const xMed = mapX(statistics.median);
  const xMean = mapX(statistics.mean);
  const xP75 = mapX(statistics.p75);
  const xMax = mapX(statistics.max);

  // Whiskers
  ctx.strokeStyle = '#072c3a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(xMin, centerY);
  ctx.lineTo(xP25, centerY);
  ctx.moveTo(xP75, centerY);
  ctx.lineTo(xMax, centerY);
  ctx.stroke();

  // Whisker caps
  ctx.beginPath();
  ctx.moveTo(xMin, centerY - 26);
  ctx.lineTo(xMin, centerY + 26);
  ctx.moveTo(xMax, centerY - 26);
  ctx.lineTo(xMax, centerY + 26);
  ctx.stroke();

  // IQR Box
  const boxW = Math.max(4, xP75 - xP25);
  ctx.fillStyle = 'rgba(14, 77, 100, 0.22)';
  ctx.fillRect(xP25, centerY - boxH / 2, boxW, boxH);
  ctx.strokeStyle = '#0e4d64';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(xP25, centerY - boxH / 2, boxW, boxH);

  // Median vertical line
  ctx.strokeStyle = '#072c3a';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(xMed, centerY - boxH / 2);
  ctx.lineTo(xMed, centerY + boxH / 2);
  ctx.stroke();

  // Mean diamond marker
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(xMean, centerY - 10);
  ctx.lineTo(xMean + 10, centerY);
  ctx.lineTo(xMean, centerY + 10);
  ctx.lineTo(xMean - 10, centerY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Summary metric cards cleanly along bottom (prevents colliding callouts on skewed data)
  const cards: Array<{ label: string; value: string; color: string }> = [
    {
      label: 'Mínimo',
      value: formatIndicatorValue(statistics.min, effectiveFormat),
      color: '#475569',
    },
    {
      label: 'Cuartil 1 (P25)',
      value: formatIndicatorValue(statistics.p25, effectiveFormat),
      color: '#0e4d64',
    },
    {
      label: 'Mediana (P50)',
      value: formatIndicatorValue(statistics.median, effectiveFormat),
      color: '#072c3a',
    },
    {
      label: 'Media simple',
      value: formatIndicatorValue(
        statistics.mean,
        effectiveFormat === 'percentage' ? 'percentage' : 'decimal',
      ),
      color: '#d97706',
    },
    {
      label: 'Cuartil 3 (P75)',
      value: formatIndicatorValue(statistics.p75, effectiveFormat),
      color: '#0e4d64',
    },
    {
      label: 'Máximo',
      value: formatIndicatorValue(statistics.max, effectiveFormat),
      color: '#475569',
    },
  ];

  const cardGap = 10;
  const totalCardW = CHART_W - 48;
  const cardW = (totalCardW - cardGap * (cards.length - 1)) / cards.length;
  const cardY = 432;
  cards.forEach((card, idx) => {
    const cx = 24 + idx * (cardW + cardGap);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx, cardY, cardW, 74, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = card.color;
    ctx.fillRect(cx, cardY, cardW, 4);

    ctx.fillStyle = '#475569';
    ctx.font = '600 11.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(card.label, cx + cardW / 2, cardY + 14);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 14.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(card.value, cx + cardW / 2, cardY + 38);
  });

  // Legend top-right
  ctx.fillStyle = '#072c3a';
  ctx.fillRect(CHART_W - 310, 96, 16, 4);
  ctx.fillStyle = '#334155';
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Mediana', CHART_W - 286, 98);

  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(CHART_W - 196, 92);
  ctx.lineTo(CHART_W - 190, 98);
  ctx.lineTo(CHART_W - 196, 104);
  ctx.lineTo(CHART_W - 202, 98);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillText('Media simple', CHART_W - 182, 98);

  return {
    id: 'boxplot',
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

function renderHorizontalRankingChart(
  entries: TerritorialRankingEntry[],
  id: string,
  title: string,
  subtitle: string,
  barColor: string,
  effectiveFormat: IndicatorValueFormat,
): RenderedPdfChart | null {
  if (entries.length === 0) return null;

  const { canvas, ctx } = createHiDpiChartCanvas();
  drawChartFrameHeader(ctx, title, subtitle);

  const labelAreaW = 285;
  const valueAreaW = 128;
  const plotX = 24 + labelAreaW;
  const plotY = 92;
  const plotW = CHART_W - plotX - valueAreaW - 20;
  const plotH = CHART_H - plotY - 34;

  const maxAbs = Math.max(
    1e-9,
    ...entries.map((e) => Math.abs(e.value ?? 0)),
  );

  const rowH = plotH / Math.max(1, entries.length);
  const barH = Math.min(28, rowH * 0.62);

  // Vertical subtle gridlines
  for (let i = 0; i <= 4; i += 1) {
    const gx = plotX + (i / 4) * plotW;
    ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = i === 0 ? 1.3 : 1;
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotY + plotH);
    ctx.stroke();
  }

  entries.forEach((entry, idx) => {
    const cy = plotY + idx * rowH + rowH / 2;
    const val = entry.value ?? 0;
    const bw = Math.max(3, (Math.abs(val) / maxAbs) * plotW);

    // Label
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const displayName = truncateText(`${entry.name} (${entry.cvegeo})`, 32);
    ctx.fillText(displayName, plotX - 12, cy);

    // Bar
    ctx.fillStyle = barColor;
    ctx.beginPath();
    ctx.roundRect(plotX, cy - barH / 2, bw, barH, [0, 4, 4, 0]);
    ctx.fill();

    // Formatted value
    ctx.fillStyle = '#072c3a';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      formatIndicatorValue(entry.value, effectiveFormat, entry.cellStatus, true),
      plotX + bw + 10,
      cy,
    );
  });

  return {
    id,
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

function renderReferenceComparisonChart(input: PdfChartsInput): RenderedPdfChart | null {
  const { referencePoints, indicator, effectiveFormat, effectiveUnit } = input;
  if (referencePoints.length < 2) return null;

  const { canvas, ctx } = createHiDpiChartCanvas();
  const title = 'Comparación territorial con referencias';
  const subtitle = `${indicator.shortLabel} (${indicator.code}) · Unidad: ${effectiveUnit}`;
  drawChartFrameHeader(ctx, title, subtitle);

  const plotX = 88;
  const plotY = 104;
  const plotW = CHART_W - plotX - 44;
  const plotH = CHART_H - plotY - 108;

  const maxVal = Math.max(1e-9, ...referencePoints.map((p) => Math.abs(p.value)));

  // Horizontal gridlines
  for (let i = 0; i <= 4; i += 1) {
    const frac = i / 4;
    const y = plotY + plotH - frac * plotH;
    ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = i === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortFmt(frac * maxVal, effectiveFormat), plotX - 12, y);
  }

  const slotW = plotW / referencePoints.length;
  const barW = Math.min(130, slotW * 0.48);

  referencePoints.forEach((pt, idx) => {
    const cx = plotX + idx * slotW + slotW / 2;
    const barH = (Math.abs(pt.value) / maxVal) * plotH;
    const by = plotY + plotH - barH;

    ctx.fillStyle = pt.accentColor;
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, by, barW, barH, [6, 6, 0, 0]);
    ctx.fill();

    // Value above bar
    ctx.fillStyle = '#072c3a';
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(formatIndicatorValue(pt.value, effectiveFormat), cx, by - 8);

    // Label below axis (wrapped 2 lines max)
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const words = pt.label.split(' ');
    const line1: string[] = [];
    const line2: string[] = [];
    for (const w of words) {
      if (line1.join(' ').length < 18) line1.push(w);
      else line2.push(w);
    }
    ctx.fillText(line1.join(' '), cx, plotY + plotH + 14);
    if (line2.length > 0) {
      ctx.fillText(truncateText(line2.join(' '), 24), cx, plotY + plotH + 34);
    }
  });

  return {
    id: 'territorial-comparison',
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

function renderClassDistributionChart(input: PdfChartsInput): RenderedPdfChart | null {
  const { classBreaks, validValues, indicator } = input;
  if (classBreaks.length === 0 || validValues.length === 0) return null;

  const isOfficialGrade = Boolean(indicator.isOfficialGrade || classBreaks[0]?.isOfficialGrade);
  const counts = classBreaks.map((brk, idx) => {
    const isLast = idx === classBreaks.length - 1;
    let c = 0;
    for (const v of validValues) {
      if (isOfficialGrade || brk.isOfficialGrade) {
        if (Math.round(v) === brk.min) c += 1;
      } else if (isLast ? v >= brk.min && v <= brk.max : v >= brk.min && v < brk.max) {
        c += 1;
      }
    }
    return c;
  });

  const maxCount = Math.max(1, ...counts);
  const { canvas, ctx } = createHiDpiChartCanvas();
  const isIdhOfficialCat = indicator.format === 'categorical_idh';
  const title = isOfficialGrade
    ? isIdhOfficialCat
      ? 'Distribución por categoría oficial PNUD (4 niveles)'
      : 'Distribución por grado oficial (5 categorías)'
    : 'Distribución por clase cartográfica';
  const subtitle = isOfficialGrade
    ? `Categorías oficiales publicadas sin recálculo por cuantiles (${indicator.code} · n = ${validValues.length.toLocaleString('es-MX')})`
    : `Conteo y proporción de unidades según los intervalos temáticos activos (${indicator.code})`;
  drawChartFrameHeader(ctx, title, subtitle);

  const labelAreaW = 265;
  const valueAreaW = 138;
  const plotX = 24 + labelAreaW;
  const plotY = 98;
  const plotW = CHART_W - plotX - valueAreaW - 20;
  const plotH = CHART_H - plotY - 40;

  const rowH = plotH / classBreaks.length;
  const barH = Math.min(34, rowH * 0.56);

  for (let i = 0; i <= 4; i += 1) {
    const gx = plotX + (i / 4) * plotW;
    ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = i === 0 ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotY + plotH);
    ctx.stroke();
  }

  classBreaks.forEach((brk, idx) => {
    const c = counts[idx];
    const pct = (c / validValues.length) * 100;
    const cy = plotY + idx * rowH + rowH / 2;
    const bw = Math.max(4, (c / maxCount) * plotW);

    // Swatch + interval label
    ctx.fillStyle = brk.color;
    ctx.fillRect(28, cy - 8, 16, 16);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(28, cy - 8, 16, 16);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 12.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(brk.label, 27), 52, cy);

    // Colored bar matching choropleth palette
    ctx.fillStyle = brk.color;
    ctx.beginPath();
    ctx.roundRect(plotX, cy - barH / 2, bw, barH, [0, 5, 5, 0]);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Count + percentage
    ctx.fillStyle = '#072c3a';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${c.toLocaleString('es-MX')} (${pct.toFixed(1)}%)`, plotX + bw + 10, cy);
  });

  return {
    id: 'class-distribution',
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

function renderDensityTimeSeriesChart(input: PdfChartsInput): RenderedPdfChart | null {
  const series = input.densityTimeSeries;
  if (!series || series.length < 2) return null;
  const validMain = series.filter((pt) => pt.densityKm2 !== null && Number.isFinite(pt.densityKm2));
  if (validMain.length < 2) return null;

  const { canvas, ctx } = createHiDpiChartCanvas();
  const title = 'Serie temporal de densidad poblacional (INEGI 2000–2020)';
  const subtitle = `Evolución en hab./km² (Σ POBTOT / Σ Superficie geodésica WGS84) · Ámbito: ${input.scopeLabel}`;
  drawChartFrameHeader(ctx, title, subtitle);

  const plotX = 96;
  const plotY = 104;
  const plotW = CHART_W - plotX - 42;
  const plotH = CHART_H - plotY - 96;

  const allVals = series.flatMap((pt) =>
    [pt.densityKm2, pt.stateDensityKm2, pt.nationalDensityKm2].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    ),
  );
  const maxVal = Math.max(1, ...allVals) * 1.15;
  const minVal = 0;

  const getX = (idx: number) =>
    series.length <= 1 ? plotX + plotW / 2 : plotX + (idx / (series.length - 1)) * plotW;
  const getY = (val: number) => plotY + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  // Grid & Y labels
  const gridLines = 5;
  for (let i = 0; i <= gridLines; i += 1) {
    const frac = i / gridLines;
    const y = plotY + plotH - frac * plotH;
    const val = minVal + frac * (maxVal - minVal);
    ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = i === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortFmt(val, 'decimal'), plotX - 10, y);
  }

  const drawCurve = (
    getter: (pt: DensityTimeSeriesPoint) => number | null,
    color: string,
    lineWidth: number,
    dash: number[] = [],
  ) => {
    const pts = series
      .map((pt, idx) => ({ x: getX(idx), v: getter(pt) }))
      .filter((p): p is { x: number; v: number } => p.v !== null && Number.isFinite(p.v));
    if (pts.length < 2) return false;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, getY(p.v));
      else ctx.lineTo(p.x, getY(p.v));
    });
    ctx.stroke();
    ctx.restore();
    return true;
  };

  const hasNational = drawCurve((pt) => pt.nationalDensityKm2, '#64748b', 2.4, [6, 4]);
  const hasState = drawCurve((pt) => pt.stateDensityKm2, '#1b7a56', 2.8, [10, 4]);
  drawCurve((pt) => pt.densityKm2, '#0e4d64', 4, []);

  // Points, value labels, and X year ticks
  series.forEach((pt, idx) => {
    const x = getX(idx);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 13.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(pt.year), x, plotY + plotH + 12);

    if (pt.densityKm2 !== null && Number.isFinite(pt.densityKm2)) {
      const y = getY(pt.densityKm2);
      ctx.fillStyle = '#0e4d64';
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = '#072c3a';
      ctx.font = '700 12.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${pt.densityKm2.toLocaleString('es-MX', { maximumFractionDigits: 1 })}`, x, y - 10);
    }
  });

  // Legend row
  const legendY = CHART_H - 34;
  let lx = plotX;
  const legendItems: Array<{ label: string; color: string; dashed?: boolean }> = [
    { label: 'Ámbito / territorio activo', color: '#0e4d64' },
    ...(hasState ? [{ label: 'Referencia estatal', color: '#1b7a56', dashed: true }] : []),
    ...(hasNational ? [{ label: 'Referencia nacional', color: '#64748b', dashed: true }] : []),
  ];
  for (const item of legendItems) {
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3;
    if (item.dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(lx, legendY);
    ctx.lineTo(lx + 24, legendY);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#334155';
    ctx.font = '600 12.5px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, lx + 30, legendY);
    lx += ctx.measureText(item.label).width + 58;
  }

  return {
    id: 'density-time-series',
    title,
    subtitle,
    dataUrl: canvas.toDataURL('image/png'),
    width: CHART_W,
    height: CHART_H,
  };
}

/**
 * Generates adaptive, high-resolution statistical charts matching the active indicator,
 * territorial scope, and classification breaks.
 */
export function renderEditorialPdfCharts(input: PdfChartsInput): RenderedPdfChart[] {
  const charts: RenderedPdfChart[] = [];

  const validRanking = input.ranking.filter((r) => r.value !== null && Number.isFinite(r.value));
  const sortedDesc = [...validRanking].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const sortedAsc = [...validRanking].sort((a, b) => (a.value ?? 0) - (b.value ?? 0));

  if (input.indicator.isOfficialGrade || input.classBreaks[0]?.isOfficialGrade) {
    const gradeDist = renderClassDistributionChart(input);
    if (gradeDist) charts.push(gradeDist);
    return charts;
  }

  const densitySeries = renderDensityTimeSeriesChart(input);
  if (densitySeries) charts.push(densitySeries);

  const hist = renderHistogramChart(input);
  if (hist) charts.push(hist);

  const box = renderBoxPlotChart(input);
  if (box) charts.push(box);

  const top10 = renderHorizontalRankingChart(
    sortedDesc.slice(0, 10),
    'top-10-high',
    `Top ${Math.min(10, sortedDesc.length)} unidades con valores más altos`,
    `${input.indicator.shortLabel} (${input.indicator.code}) · Ámbito: ${input.scopeLabel}`,
    '#0e4d64',
    input.effectiveFormat,
  );
  if (top10) charts.push(top10);

  // Only include Bottom 10 when enough distinct units exist so Top 10 & Bottom 10 don't duplicate
  if (sortedAsc.length >= 6) {
    const bottomCount = Math.min(10, Math.floor(sortedAsc.length / 2) >= 5 ? 10 : sortedAsc.length);
    const bottomChart = renderHorizontalRankingChart(
      sortedAsc.slice(0, bottomCount),
      'top-10-low',
      `Top ${bottomCount} unidades con valores más bajos`,
      `Unidades con registro numérico válido en ${input.scopeLabel}`,
      '#2a6f97',
      input.effectiveFormat,
    );
    if (bottomChart) charts.push(bottomChart);
  }

  const refChart = renderReferenceComparisonChart(input);
  if (refChart) charts.push(refChart);

  const classDist = renderClassDistributionChart(input);
  if (classDist) charts.push(classDist);

  return charts;
}
