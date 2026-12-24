import type { ColorRampOption } from '../../types';

export const CHOROPLETH_COLOR_RAMPS: ColorRampOption[] = [
  {
    id: 'petroleum-blue',
    label: 'Azul petróleo secuencial',
    colors: ['#e6f2f5', '#bddce4', '#86becd', '#4c9cb2', '#237992', '#0e5870', '#083b4d'],
  },
  {
    id: 'scientific-green',
    label: 'Verde cartográfico',
    colors: ['#e9f5f0', '#c0e3d4', '#8bc9b0', '#54ac89', '#2b8b66', '#1b6d4e', '#0f4c35'],
  },
  {
    id: 'petroleum-green-div',
    label: 'Petróleo a verde',
    colors: ['#0e4d64', '#2d768d', '#6fa6b6', '#e2e8f0', '#83c2a6', '#33946c', '#146244'],
  },
  {
    id: 'ochre-sienna',
    label: 'Ocre secuencial',
    colors: ['#fbf3e4', '#f3d9b1', '#e5b677', '#d18e44', '#b26825', '#884a18', '#5e310e'],
  },
  {
    id: 'density-amber-crimson',
    label: 'Ámbar a carmesí secuencial (densidad)',
    colors: ['#fef9e7', '#fde2a7', '#f7b267', '#eb7a44', '#d1493f', '#9e2334', '#630e24'],
  },
  {
    id: 'density-teal-indigo',
    label: 'Turquesa a índigo secuencial',
    colors: ['#eef8f6', '#c5e6e2', '#8bc8c9', '#53a2b4', '#31769c', '#264d7e', '#1a2a57'],
  },
  {
    id: 'divergent-growth-crimson-teal',
    label: 'Divergente cambio temporal (carmesí ↔ verde petróleo)',
    colors: ['#991b1b', '#dc2626', '#f87171', '#f1f5f9', '#5eead4', '#0d9488', '#0f4c5c'],
  },
  {
    id: 'divergent-amber-petrol',
    label: 'Divergente variación (terracota ↔ azul petróleo)',
    colors: ['#9a3412', '#ea580c', '#fdba74', '#f1f5f9', '#7dd3fc', '#0284c7', '#0c4a6e'],
  },
];

export const DEFAULT_COLOR_RAMP_ID = 'petroleum-blue';
export const DEFAULT_HISTORICAL_DIVERGENT_RAMP_ID = 'divergent-growth-crimson-teal';
export const NO_DATA_FILL_COLOR = '#e2e8f0';

/**
 * Samples N evenly spaced colors from a sequential ramp.
 */
export function sampleRampColors(rampId: string, classCount: number): string[] {
  const ramp =
    CHOROPLETH_COLOR_RAMPS.find((item) => item.id === rampId) ?? CHOROPLETH_COLOR_RAMPS[0];
  const palette = ramp.colors;
  const count = Math.max(2, Math.min(classCount, palette.length));

  if (count === palette.length) {
    return [...palette];
  }

  const sampled: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const position = (i / (count - 1)) * (palette.length - 1);
    sampled.push(palette[Math.round(position)]);
  }
  return sampled;
}
