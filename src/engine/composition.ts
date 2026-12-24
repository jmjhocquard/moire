/**
 * A composition is one hidden form seen through two plates.
 *
 * The form bends space. Each plate is a flat periodic pattern that follows the form by its own
 * amount. Neither plate shows the form clearly; the moiré between them does, because its fringes are
 * the contour lines of the difference between the two phases.
 *
 * Lengths are in units: the short side of the sheet is always 1000 units, with the origin at its
 * center.
 */

export const SHEET = 1000;

export const FORMS = ['flat', 'wave', 'silk', 'lens', 'fold', 'twist', 'ripple', 'well'] as const;
export type FormKind = (typeof FORMS)[number];

export const PATTERNS = [
  'lines',
  'chevrons',
  'rings',
  'spiral',
  'rays',
  'frames',
  'dots',
  'checks',
] as const;
export type Pattern = (typeof PATTERNS)[number];

export const BLENDS = ['cover', 'overprint', 'light', 'invert'] as const;
export type Blend = (typeof BLENDS)[number];

/** `turns`: repeats take the inks in turn. `form`: inks run in steps from the low to the high. */
export const TONES = ['turns', 'form'] as const;
export type Tone = (typeof TONES)[number];

export const MAX_INKS = 5;

export interface Form {
  kind: FormKind;
  /** Strength of the distortion, in percent. Negative values turn it inside out. */
  amount: number;
  /** Wavelength, radius or width, in units. */
  size: number;
  /** Direction, in degrees. For a lens, the direction of the light. */
  turn: number;
  /** Squeeze or complexity in percent for wave and silk, a count for the others. */
  detail: number;
  x: number;
  y: number;
}

export interface Plate {
  on: boolean;
  pattern: Pattern;
  /** Plate A: distance between repeats, in units. Plate B: percentage of plate A's pitch. */
  pitch: number;
  /** Plate A: degrees. Plate B: degrees away from plate A. */
  angle: number;
  /** Share of each repeat that is inked, in percent. */
  weight: number;
  /** How closely the plate follows the form, in percent. */
  follow: number;
  /** How much the form thickens and thins the pattern, in percent. */
  swell: number;
  x: number;
  y: number;
  /** One to five inks. */
  inks: string[];
  tone: Tone;
  blend: Blend;
}

export interface Composition {
  /** Places the bodies, folds and currents of a form. */
  seed: number;
  ground: string;
  form: Form;
  a: Plate;
  b: Plate;
  /** How far the form has moved, in turns. */
  moment: number;
}

export type PlateId = 'a' | 'b';
export type FormKey = 'amount' | 'size' | 'turn' | 'detail' | 'x' | 'y';
export type PlateKey = 'pitch' | 'angle' | 'weight' | 'follow' | 'swell' | 'x' | 'y';

export interface Range {
  min: number;
  max: number;
  step: number;
  /** Slider travel follows a curve: `log` for ratios, `fine` for more room around zero. */
  scale?: 'log' | 'fine';
}

export const MAX_SEED = 99999;
const POSITION: Range = { min: -700, max: 700, step: 1 };

const PLATE_COMMON = {
  weight: { min: 5, max: 100, step: 1 },
  follow: { min: -200, max: 200, step: 1 },
  swell: { min: -100, max: 100, step: 1 },
  x: POSITION,
  y: POSITION,
} satisfies Partial<Record<PlateKey, Range>>;

export const PLATE_RANGES: Record<PlateId, Record<PlateKey, Range>> = {
  a: {
    ...PLATE_COMMON,
    pitch: { min: 8, max: 160, step: 0.5, scale: 'log' },
    angle: { min: -90, max: 90, step: 0.5 },
  },
  b: {
    ...PLATE_COMMON,
    pitch: { min: 50, max: 200, step: 0.5, scale: 'log' },
    angle: { min: -90, max: 90, step: 0.1, scale: 'fine' },
  },
};

const FORM_COMMON = {
  turn: { min: -180, max: 180, step: 1 },
  x: POSITION,
  y: POSITION,
} satisfies Partial<Record<FormKey, Range>>;

const PERCENT: Range = { min: 0, max: 100, step: 1 };
const SIGNED: Range = { min: -100, max: 100, step: 1 };
const count = (max: number): Range => ({ min: 1, max, step: 1 });
const length = (min: number, max: number): Range => ({ min, max, step: 5, scale: 'log' });

/** Each form reads the same six numbers in its own way, within its own limits. */
export const FORM_RANGES: Record<FormKind, Record<FormKey, Range>> = {
  flat: { ...FORM_COMMON, amount: PERCENT, size: length(100, 1000), detail: PERCENT },
  wave: { ...FORM_COMMON, amount: PERCENT, size: length(100, 1200), detail: PERCENT },
  silk: { ...FORM_COMMON, amount: PERCENT, size: length(200, 1600), detail: PERCENT },
  lens: { ...FORM_COMMON, amount: SIGNED, size: length(80, 700), detail: count(5) },
  fold: { ...FORM_COMMON, amount: SIGNED, size: length(30, 300), detail: count(5) },
  twist: { ...FORM_COMMON, amount: SIGNED, size: length(80, 800), detail: count(4) },
  ripple: { ...FORM_COMMON, amount: PERCENT, size: length(60, 600), detail: count(4) },
  well: { ...FORM_COMMON, amount: SIGNED, size: length(60, 600), detail: count(3) },
};

const HEX = /^#[0-9a-f]{6}$/;

/** Clamp to the range and snap to its step. Anything that is not a number gives the fallback. */
export function snap(value: number, { min, max, step }: Range, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  const snapped = min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;
  return Number(Math.min(max, snapped).toFixed(3)) + 0;
}

function color(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.toLowerCase() : '';
  return HEX.test(text) ? text : fallback;
}

function option<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function numbers<K extends string>(
  value: Record<K, number>,
  ranges: Record<K, Range>,
  fallback: Record<K, number>,
): Record<K, number> {
  const keys = Object.keys(ranges) as K[];
  return Object.fromEntries(
    keys.map((key) => [key, snap(value[key], ranges[key], fallback[key])]),
  ) as Record<K, number>;
}

export function normalizeForm(form: Form, fallback: Form): Form {
  const kind = option(form.kind, FORMS, fallback.kind);
  return { kind, ...numbers<FormKey>(form, FORM_RANGES[kind], fallback) };
}

export function normalizePlate(id: PlateId, plate: Plate, fallback: Plate): Plate {
  const inks = (Array.isArray(plate.inks) ? plate.inks : fallback.inks).slice(0, MAX_INKS);
  return {
    ...numbers<PlateKey>(plate, PLATE_RANGES[id], fallback),
    on: Boolean(plate.on),
    pattern: option(plate.pattern, PATTERNS, fallback.pattern),
    inks: inks.length
      ? inks.map((ink, i) => color(ink, fallback.inks[i] ?? '#000000'))
      : fallback.inks,
    tone: option(plate.tone, TONES, fallback.tone),
    blend: option(plate.blend, BLENDS, fallback.blend),
  };
}

export function toSeed(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.min(MAX_SEED, Math.max(0, Math.round(value))) : fallback;
}

/** Make any input safe to draw. Values that make no sense are taken from the fallback. */
export function normalize(input: Composition, fallback: Composition): Composition {
  return {
    seed: toSeed(input.seed, fallback.seed),
    ground: color(input.ground, fallback.ground),
    form: normalizeForm(input.form, fallback.form),
    a: normalizePlate('a', input.a, fallback.a),
    b: normalizePlate('b', input.b, fallback.b),
    moment: Number.isFinite(input.moment) ? Number(input.moment.toFixed(4)) : 0,
  };
}
