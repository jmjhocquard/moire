import { describeFringes } from '../engine/fringes';
import { INK, type NumericKey, PAPER, RED, type Settings, SHEET } from '../engine/settings';

export const PARAMETERS: readonly {
  key: NumericKey;
  label: string;
  unit: string;
  /** Slider increments: arrow keys, then Shift or Page Up and Page Down. */
  step: number;
  largeStep: number;
}[] = [
  { key: 'rotation', label: 'Rotation', unit: 'degrees', step: 0.1, largeStep: 1 },
  { key: 'spacing', label: 'Spacing', unit: 'units', step: 0.1, largeStep: 1 },
  { key: 'stroke', label: 'Stroke', unit: 'units', step: 0.1, largeStep: 1 },
  { key: 'shiftX', label: 'Shift x', unit: 'units', step: 1, largeStep: 10 },
  { key: 'shiftY', label: 'Shift y', unit: 'units', step: 1, largeStep: 10 },
];

export const SWATCHES = [
  { name: 'Black', value: INK },
  { name: 'Paper', value: PAPER },
  { name: 'Red', value: RED },
] as const;

export function colorName(color: string): string {
  return SWATCHES.find((swatch) => swatch.value === color)?.name.toLowerCase() ?? color;
}

/** The one-sentence reading at the top of the panel. */
export function fringeReading(settings: Settings): string {
  const fringes = describeFringes(settings);
  switch (fringes.kind) {
    case 'hidden':
      return 'Show both layers to see fringes.';
    case 'coincide':
      return 'The rings coincide. Change one set to see fringes.';
    case 'match':
      return 'Spacing and rotation match. Change either to see fringes.';
    case 'varies':
      return 'Fringes vary across the sheet.';
    case 'wide':
      return 'Fringes are wider than the sheet.';
    case 'none':
      return 'No clear fringes. Match spacing and rotation more closely.';
    case 'period':
      return `Fringes repeat every ${Math.round(fringes.period)} units on a sheet of ${SHEET}.`;
  }
}

export function artworkDescription(settings: Settings): string {
  const layers = [settings.b, settings.a]
    .filter((layer) => layer.visible)
    .map((layer) => `${colorName(layer.color)} ${layer.family}`);
  const subject = layers.length === 0 ? 'Empty sheet' : layers.join(' over ');
  return `Artwork: ${subject} on ${colorName(settings.background)}. ${fringeReading(settings)}`;
}
