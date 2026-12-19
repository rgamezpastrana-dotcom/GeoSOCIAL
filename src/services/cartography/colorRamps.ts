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
];

export const DEFAULT_COLOR_RAMP_ID = 'petroleum-blue';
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
