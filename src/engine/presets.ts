export interface Preset {
  name: string;
  seed: number;
}

/** Seeds chosen by eye. Each one goes through the same generator as Randomize. */
export const PRESETS: readonly Preset[] = [
  { name: 'Three degrees', seed: 47208 },
  { name: 'Two centers', seed: 28257 },
  { name: 'Loose halftone', seed: 36946 },
  { name: 'Red interval', seed: 33651 },
  { name: 'Slow lens', seed: 41852 },
  { name: 'Shoreline', seed: 10845 },
  { name: 'Shutter', seed: 8918 },
  { name: 'Heavy crossing', seed: 28663 },
];

export const DEFAULT_SEED = 47208;

export function presetFor(seed: number): Preset | undefined {
  return PRESETS.find((preset) => preset.seed === seed);
}

/** For example `moire-three-degrees` or, for an unnamed seed, `moire-48213`. */
export function fileStem(seed: number, edited: boolean): string {
  const name = presetFor(seed)?.name.toLowerCase().replaceAll(' ', '-') ?? String(seed);
  return `moire-${name}${edited ? '-edited' : ''}`;
}
