import {
  BLENDS,
  type Composition,
  FINISH_RANGES,
  type FinishKey,
  FORM_RANGES,
  FORMS,
  type Form,
  type FormKey,
  MAX_INKS,
  PATTERNS,
  PLATE_KEYS,
  type Plate,
  type PlateId,
  plateRange,
  type Range,
  SPECIALS,
  snap,
  TONES,
  toSeed,
} from './composition';
import { normalizeMotion } from './timeline';

const HEX = /^#[0-9a-f]{6}$/;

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

/** Make any input safe to draw. Values that make no sense are taken from the fallback. */
export function normalize(input: Composition, fallback: Composition): Composition {
  const finish = numbers<FinishKey>(input.finish, FINISH_RANGES, fallback.finish);
  const safe: Composition = {
    seed: toSeed(input.seed, fallback.seed),
    ground: color(input.ground, fallback.ground),
    form: normalizeForm(input.form, fallback.form),
    a: normalizePlate('a', input.a, fallback.a),
    b: normalizePlate('b', input.b, fallback.b),
    c: normalizePlate('c', input.c, fallback.c),
    // One mirror through the center only hides half of the sheet.
    finish: { ...finish, mirror: finish.mirror === 1 ? 2 : finish.mirror },
    moment: Number.isFinite(input.moment) ? Number(input.moment.toFixed(4)) : 0,
    motion: null,
  };
  return { ...safe, motion: normalizeMotion(input.motion, safe) };
}
