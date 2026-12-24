/**
 * A composition is one hidden form seen through up to three plates.
 *
 * The form bends space. Each plate is a flat periodic pattern that follows the form by its own
 * amount. No plate shows the form clearly; the moiré between them does, because its fringes are the
 * contour lines of the difference between two phases.
 *
 * Lengths are in units: the short side of the sheet is always 1000 units, with the origin at its
 * center.
 */

export const SHEET = 1000;

/** The order is part of the shader. New forms go at the end. */
export const FORMS = [
  'flat',
  'wave',
  'silk',
  'lens',
  'fold',
  'twist',
  'ripple',
  'well',
  'marble',
  'lattice',
  'horizon',
] as const;
export type FormKind = (typeof FORMS)[number];

/** The order is part of the shader. New patterns go at the end. */
export const PATTERNS = [
  'lines',
  'chevrons',
  'rings',
  'spiral',
  'rays',
  'frames',
  'dots',
  'checks',
  'rosette',
  'contours',
  'labyrinth',
  'crystal',
  'needles',
  'cubes',
  'tunnel',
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
  /** Squeeze or complexity in percent for wave, silk and marble, a count for the others. */
  detail: number;
  x: number;
  y: number;
}

export interface Plate {
  on: boolean;
  pattern: Pattern;
  /** Plate A: distance between repeats, in units. Other plates: percentage of plate A's pitch. */
  pitch: number;
  /** Plate A: degrees. Other plates: degrees away from plate A. */
  angle: number;
  /** Share of each repeat that is inked, in percent. */
  weight: number;
  /** How closely the plate follows the form, in percent. */
  follow: number;
  /** How much the form thickens and thins the pattern, in percent. */
  swell: number;
  /** Rays, arms, sides, petals, levels or bands, or the repeats between the points of a chevron. */
  count: number;
  /** Height of chevrons, depth of petals or length of needles, in percent. Bands of a crystal. */
  depth: number;
  /** How much closer the repeats get from the center to the edge, in percent. */
  grade: number;
  /** How far the pattern has moved along itself, in percent of one full turn of its inks. */
  phase: number;
  x: number;
  y: number;
  /** One to five inks. */
  inks: string[];
  tone: Tone;
  blend: Blend;
}

/** What happens to the finished sheet. */
export interface Finish {
  /** Mirrors through the center, as in a kaleidoscope. 0 leaves the sheet whole. */
  mirror: number;
  /** How far red, green and blue are printed apart, in percent of a repeat. */
  split: number;
  /** Bare specks in the ink, in percent. */
  grain: number;
}

export const PLATE_IDS = ['a', 'b', 'c'] as const;
export type PlateId = (typeof PLATE_IDS)[number];

export interface Composition {
  /** Places the bodies, folds and currents of a form, and the waves of a labyrinth. */
  seed: number;
  ground: string;
  form: Form;
  a: Plate;
  b: Plate;
  c: Plate;
  finish: Finish;
  /** How far the form has moved, in turns. */
  moment: number;
}

export type FormKey = 'amount' | 'size' | 'turn' | 'detail' | 'x' | 'y';
export type PlateKey =
  | 'pitch'
  | 'angle'
  | 'weight'
  | 'follow'
  | 'swell'
  | 'count'
  | 'depth'
  | 'grade'
  | 'phase'
  | 'x'
  | 'y';
export type FinishKey = keyof Finish;

export interface Range {
  min: number;
  max: number;
  step: number;
  /** Slider travel follows a curve: `log` for ratios, `fine` for more room around zero. */
  scale?: 'log' | 'fine';
}

export const MAX_SEED = 99999;
export const POSITION: Range = { min: -700, max: 700, step: 1 };

const PERCENT: Range = { min: 0, max: 100, step: 1 };
const SIGNED: Range = { min: -100, max: 100, step: 1 };
const count = (max: number, min = 1): Range => ({ min, max, step: 1 });
const length = (min: number, max: number): Range => ({ min, max, step: 5, scale: 'log' });

type Shared = Exclude<PlateKey, 'pitch' | 'angle' | 'count' | 'depth'>;
const PLATE_COMMON: Record<Shared, Range> = {
  weight: { min: 5, max: 100, step: 1 },
  follow: { min: -200, max: 200, step: 1 },
  swell: SIGNED,
  grade: SIGNED,
  phase: SIGNED,
  x: POSITION,
  y: POSITION,
};

/** What `count` and `depth` mean to a pattern, and what a new plate starts with. */
interface Special {
  count?: Range & { start: number };
  depth?: Range & { start: number };
}

export const SPECIALS: Record<Pattern, Special> = {
  lines: {},
  chevrons: {
    count: { min: 3, max: 40, step: 0.5, start: 9 },
    depth: { min: 10, max: 300, step: 5, start: 100 },
  },
  rings: {},
  spiral: { count: { min: -60, max: 60, step: 1, start: 24 } },
  rays: { count: { min: 6, max: 600, step: 1, scale: 'log', start: 96 } },
  frames: { count: { min: 3, max: 8, step: 1, start: 4 } },
  dots: {},
  checks: {},
  rosette: {
    count: { min: 3, max: 24, step: 1, start: 6 },
    depth: { min: 5, max: 80, step: 1, start: 18 },
  },
  contours: { count: { min: 4, max: 80, step: 1, scale: 'log', start: 24 } },
  labyrinth: { count: { min: 1, max: 12, step: 1, start: 1 } },
  crystal: {
    count: { min: 3, max: 12, step: 1, start: 5 },
    depth: { min: 1, max: 12, step: 1, start: 4 },
  },
  needles: { depth: { min: 15, max: 100, step: 1, start: 78 } },
  cubes: {},
  tunnel: { count: { min: 8, max: 96, step: 2, start: 32 } },
};

const NONE: Range = { min: 0, max: 0, step: 1 };

/** Whether each ink needs its own share of the count, so that colors meet where the circle closes. */
const CLOSES: readonly Pattern[] = ['spiral', 'rays'];

/** Limits of one setting. They depend on the pattern, and for counts on the number of inks. */
export function plateRange(id: PlateId, plate: Plate, key: PlateKey): Range {
  if (key === 'pitch') {
    return id === 'a'
      ? { min: 8, max: 160, step: 0.5, scale: 'log' }
      : { min: 50, max: 200, step: 0.5, scale: 'log' };
  }
  if (key === 'angle') {
    return id === 'a'
      ? { min: -90, max: 90, step: 0.5 }
      : { min: -90, max: 90, step: 0.1, scale: 'fine' };
  }
  if (key === 'count' || key === 'depth') {
    const special = SPECIALS[plate.pattern][key];
    if (!special) return NONE;
    const { start: _, ...range } = special;
    if (key === 'depth' || !CLOSES.includes(plate.pattern) || plate.tone === 'form') return range;
    const inks = Math.max(1, plate.inks.length);
    return {
      ...range,
      min: Math.ceil(range.min / inks) * inks,
      max: Math.floor(range.max / inks) * inks,
      step: inks,
    };
  }
  return PLATE_COMMON[key];
}

export const FINISH_RANGES: Record<FinishKey, Range> = {
  mirror: { min: 0, max: 12, step: 1 },
  split: PERCENT,
  grain: PERCENT,
};

const FORM_COMMON = {
  turn: { min: -180, max: 180, step: 1 },
  x: POSITION,
  y: POSITION,
} satisfies Partial<Record<FormKey, Range>>;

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
  marble: { ...FORM_COMMON, amount: PERCENT, size: length(300, 2000), detail: PERCENT },
  lattice: { ...FORM_COMMON, amount: SIGNED, size: length(80, 800), detail: count(7, 2) },
  horizon: { ...FORM_COMMON, amount: PERCENT, size: length(100, 600), detail: PERCENT },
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

function normalizeForm(form: Form, fallback: Form): Form {
  const kind = option(form.kind, FORMS, fallback.kind);
  return { kind, ...numbers<FormKey>(form, FORM_RANGES[kind], fallback) };
}

export const PLATE_KEYS: readonly PlateKey[] = [
  'pitch',
  'angle',
  'weight',
  'follow',
  'swell',
  'count',
  'depth',
  'grade',
  'phase',
  'x',
  'y',
];

function normalizePlate(id: PlateId, plate: Plate, fallback: Plate): Plate {
  const inks = (Array.isArray(plate.inks) ? plate.inks : fallback.inks).slice(0, MAX_INKS);
  const pattern = option(plate.pattern, PATTERNS, fallback.pattern);
  const safe: Plate = {
    ...fallback,
    on: Boolean(plate.on),
    pattern,
    inks: inks.length
      ? inks.map((ink, i) => color(ink, fallback.inks[i] ?? '#000000'))
      : fallback.inks,
    tone: option(plate.tone, TONES, fallback.tone),
    blend: option(plate.blend, BLENDS, fallback.blend),
  };
  for (const key of PLATE_KEYS) {
    const special = key === 'count' || key === 'depth' ? SPECIALS[pattern][key] : undefined;
    const range = plateRange(id, safe, key);
    const start = special ? snap(special.start, range) : fallback[key];
    safe[key] = snap(plate[key], range, pattern === fallback.pattern ? fallback[key] : start);
  }
  // A spiral without arms would be a set of rings.
  if (pattern === 'spiral' && safe.count === 0) {
    safe.count = plateRange(id, safe, 'count').step * (plate.count < 0 ? -1 : 1);
  }
  return safe;
}

export function toSeed(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.min(MAX_SEED, Math.max(0, Math.round(value))) : fallback;
}

/** Make any input safe to draw. Values that make no sense are taken from the fallback. */
export function normalize(input: Composition, fallback: Composition): Composition {
  const finish = numbers<FinishKey>(input.finish, FINISH_RANGES, fallback.finish);
  return {
    seed: toSeed(input.seed, fallback.seed),
    ground: color(input.ground, fallback.ground),
    form: normalizeForm(input.form, fallback.form),
    a: normalizePlate('a', input.a, fallback.a),
    b: normalizePlate('b', input.b, fallback.b),
    c: normalizePlate('c', input.c, fallback.c),
    // One mirror through the center only hides half of the sheet.
    finish: { ...finish, mirror: finish.mirror === 1 ? 2 : finish.mirror },
    moment: Number.isFinite(input.moment) ? Number(input.moment.toFixed(4)) : 0,
  };
}
