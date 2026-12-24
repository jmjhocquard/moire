export type Family = 'lines' | 'rings' | 'dots';
export type LayerId = 'a' | 'b';

export interface Layer {
  family: Family;
  /** Degrees, clockwise. Lines repeat every 180, dots every 90, so -90 to 90 covers every look. */
  rotation: number;
  spacing: number;
  /** Line thickness, or dot diameter. See `drawnStroke` for the limit set by the spacing. */
  stroke: number;
  shiftX: number;
  shiftY: number;
  color: string;
  visible: boolean;
}

export interface Settings {
  background: string;
  a: Layer;
  b: Layer;
}

export type NumericKey = 'rotation' | 'spacing' | 'stroke' | 'shiftX' | 'shiftY';

/** The square artboard measures 1000 units, with the origin of every layer at its center. */
export const SHEET = 1000;

export const RANGES: Record<NumericKey, { min: number; max: number; step: number }> = {
  rotation: { min: -90, max: 90, step: 0.1 },
  spacing: { min: 6, max: 80, step: 0.1 },
  stroke: { min: 0.5, max: 40, step: 0.1 },
  shiftX: { min: -500, max: 500, step: 0.1 },
  shiftY: { min: -500, max: 500, step: 0.1 },
};

/** Strokes stay below this share of the spacing so a layer can never close up into a solid. */
export const MAX_FILL = 0.9;

export const INK = '#000000';
export const PAPER = '#f5f6f3';
export const RED = '#d81b12';

const NUMERIC_KEYS = Object.keys(RANGES) as NumericKey[];
const HEX = /^#[0-9a-f]{6}$/;

function snap(value: number, step: number): number {
  const decimals = step < 1 ? 1 : 0;
  return Number((Math.round(value / step) * step).toFixed(decimals)) + 0;
}

export function maxStroke(spacing: number): number {
  const limit = Math.min(RANGES.stroke.max, spacing * MAX_FILL);
  return Math.floor(limit * 10 + 1e-6) / 10;
}

/** Clamp and snap one parameter. A value that is not a finite number falls back to `fallback`. */
export function clampParameter(key: NumericKey, value: number, fallback = RANGES[key].min): number {
  const { min, max, step } = RANGES[key];
  const finite = Number.isFinite(value) ? value : fallback;
  return snap(Math.min(max, Math.max(min, finite)), step);
}

/** The stroke as drawn. Closing up the spacing thins it, and opening the spacing brings it back. */
export function drawnStroke(layer: Layer): number {
  return Math.min(layer.stroke, maxStroke(layer.spacing));
}

/** Apply a change made by hand. A new stroke is held to what the spacing allows. */
export function editLayer(layer: Layer, change: Partial<Layer>): Layer {
  const next = normalizeLayer({ ...layer, ...change }, layer);
  if (change.stroke !== undefined) next.stroke = drawnStroke(next);
  return next;
}

/** Offset of a repeating pattern, moved by whole periods to within half a period of zero. */
export function wrap(offset: number, period: number): number {
  return offset - Math.round(offset / period) * period;
}

/** Return a layer in which every parameter is within its range. */
export function normalizeLayer(layer: Layer, previous: Layer = layer): Layer {
  const next = { ...layer };
  for (const key of NUMERIC_KEYS) next[key] = clampParameter(key, layer[key], previous[key]);
  next.color = normalizeColor(layer.color, previous.color);
  return next;
}

export function normalizeColor(color: string, fallback: string = INK): string {
  const lower = color.toLowerCase();
  if (HEX.test(lower)) return lower;
  return HEX.test(fallback) ? fallback : INK;
}

/** Fold any angle into the -90 (exclusive) to 90 (inclusive) range used by the controls. */
export function foldAngle(degrees: number): number {
  const folded = ((degrees % 180) + 180) % 180;
  return folded > 90 ? folded - 180 : folded;
}
