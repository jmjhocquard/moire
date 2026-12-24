import {
  type Composition,
  type Form,
  type FormKey,
  type FormKind,
  type Pattern,
  PLATE_IDS,
  type Plate,
  type PlateId,
  type PlateKey,
  plateRange,
  SPECIALS,
  snap,
} from './composition';
import { paint } from './paint';
import { buildScene } from './resolve';

/**
 * Which settings mean something for a pattern and a form, what they start from, and how to tell when
 * something chosen does not show. The panel offers exactly these, and `audit.test.ts` checks both
 * that each one changes the picture and that the missing ones would not.
 */

const EVERY: PlateKey[] = ['angle', 'weight', 'follow', 'swell', 'phase', 'x', 'y'];

const PATTERN_KEYS: Record<Pattern, PlateKey[]> = {
  lines: ['pitch', 'grade', ...EVERY],
  chevrons: ['pitch', 'count', 'depth', 'grade', ...EVERY],
  rings: ['pitch', 'grade', ...EVERY.filter((key) => key !== 'angle')],
  spiral: ['pitch', 'count', 'grade', ...EVERY],
  rays: ['count', ...EVERY],
  frames: ['pitch', 'count', 'grade', ...EVERY],
  dots: ['pitch', 'grade', ...EVERY],
  checks: ['pitch', 'grade', ...EVERY],
  rosette: ['pitch', 'count', 'depth', 'grade', ...EVERY],
  contours: ['count', 'weight', 'swell', 'phase'],
  labyrinth: ['pitch', 'count', ...EVERY],
  crystal: ['pitch', 'count', 'depth', ...EVERY],
  needles: ['pitch', 'depth', 'grade', ...EVERY],
  cubes: ['pitch', ...EVERY],
  tunnel: ['count', ...EVERY],
};

/** The settings of a plate that change the picture. */
export function plateKeys(id: PlateId, composition: Composition): PlateKey[] {
  const plate = composition[id];
  const keys = PATTERN_KEYS[plate.pattern];
  const flat = composition.form.kind === 'flat';
  // A flat sheet has no levels to trace.
  if (flat && plate.pattern === 'contours') return [];
  const shown = keys.filter((key) => !flat || (key !== 'follow' && key !== 'swell'));
  // The other plates measure their spacing against plate A, even if its own pattern has none.
  const isMeasure = id === 'a' && !keys.includes('pitch');
  const measured = (other: PlateId) =>
    composition[other].on && PATTERN_KEYS[composition[other].pattern].includes('pitch');
  return isMeasure && (measured('b') || measured('c')) ? ['pitch', ...shown] : shown;
}

const FORM_KEYS: Record<FormKind, FormKey[]> = {
  flat: [],
  wave: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  silk: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  lens: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  fold: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  twist: ['amount', 'size', 'detail', 'x', 'y'],
  ripple: ['amount', 'size', 'detail', 'x', 'y'],
  well: ['amount', 'size', 'detail', 'x', 'y'],
  marble: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  lattice: ['amount', 'size', 'detail', 'turn', 'x', 'y'],
  horizon: ['amount', 'size', 'turn', 'x', 'y'],
};

/** Whether a plate takes its thickness, color or direction from the height of the form. */
const readsHeight = ({ on, pattern, swell, tone, inks }: Plate) =>
  on &&
  (swell !== 0 ||
    (tone === 'form' && inks.length > 1) ||
    pattern === 'contours' ||
    pattern === 'needles');

/** The settings of the form that change the picture. Light only shows on plates that read heights. */
export function formKeys(composition: Composition): FormKey[] {
  const keys = FORM_KEYS[composition.form.kind];
  const lit = PLATE_IDS.some((id) => readsHeight(composition[id]));
  // Contours trace the height of the form, which its strength does not change.
  const bends = PLATE_IDS.some(
    (id) => composition[id].on && composition[id].pattern !== 'contours',
  );
  return keys.filter(
    (key) =>
      (key !== 'turn' || composition.form.kind !== 'lens' || lit) && (key !== 'amount' || bends),
  );
}

/** Whether the seed changes anything. */
export function usesSeed(composition: Composition): boolean {
  const { kind, detail } = composition.form;
  const placed = ['lens', 'fold', 'twist', 'ripple', 'well'].includes(kind) && detail > 1;
  const labyrinth = PLATE_IDS.some(
    (id) => composition[id].on && composition[id].pattern === 'labyrinth',
  );
  return kind === 'silk' || kind === 'marble' || placed || labyrinth;
}

/** Sensible starting values when a form is chosen, since a percentage or count may not carry over. */
export const FORM_DEFAULTS: Record<FormKind, Partial<Form>> = {
  flat: {},
  wave: { amount: 75, size: 640, detail: 70, turn: 0 },
  silk: { amount: 40, size: 1000, detail: 60, turn: 0 },
  lens: { amount: 90, size: 380, detail: 1, turn: -130 },
  fold: { amount: 85, size: 100, detail: 2, turn: 0 },
  twist: { amount: 50, size: 480, detail: 1 },
  ripple: { amount: 65, size: 250, detail: 2 },
  well: { amount: 60, size: 260, detail: 1 },
  marble: { amount: 45, size: 1200, detail: 60, turn: 0 },
  lattice: { amount: 45, size: 420, detail: 3, turn: 0 },
  horizon: { amount: 100, size: 260, detail: 0, turn: 0 },
};

/** Points spread evenly but not in rows, so that no pattern can hide between them. */
const PROBES = Array.from({ length: 420 }, (_, i) => [
  ((i * 0.7548776662) % 1) * 1500 - 750,
  ((i * 0.569840291) % 1) * 1000 - 500,
]) as [number, number][];

/** Whether two artworks differ anywhere worth mentioning. */
export function differs(one: Composition, other: Composition): boolean {
  const a = buildScene(one);
  const b = buildScene(other);
  let changed = 0;
  for (const [x, y] of PROBES) {
    const from = paint(a, x, y);
    const to = paint(b, x, y);
    if (from.some((channel, i) => Math.abs(channel - (to[i] as number)) > 0.02)) changed++;
    if (changed > 4) return true;
  }
  return false;
}

const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export const formShows = (composition: Composition) =>
  differs(composition, { ...composition, form: { ...composition.form, kind: 'flat' } });

/** Changes that may let a form show that leaves the plates as they are, gentlest first. */
function wake(composition: Composition): Composition[] {
  const { form } = composition;
  const set = (change: Partial<Form>) => ({ ...composition, form: { ...form, ...change } });
  const bent = Object.fromEntries(
    PLATE_IDS.map((id) => [id, { ...composition[id], follow: composition[id].follow || 100 }]),
  );
  return [
    set({ turn: wrap(form.turn + 68) }),
    set({ x: form.x > 0 ? form.x - 190 : form.x + 190, y: form.y + 70 }),
    set({ amount: FORM_DEFAULTS[form.kind].amount ?? 50 }),
    { ...composition, ...bent },
  ];
}

/** Something that is chosen but does not show, and a composition in which it does. */
export interface Hidden {
  what: 'form' | PlateId;
  fixed: Composition | null;
}

export function hiddenParts(composition: Composition): Hidden[] {
  const found: Hidden[] = [];
  const on = PLATE_IDS.filter((id) => composition[id].on);
  if (composition.form.kind !== 'flat' && on.length > 0 && !formShows(composition)) {
    found.push({ what: 'form', fixed: wake(composition).find(formShows) ?? null });
  }
  for (const id of on) {
    const shows = (made: Composition) =>
      differs(made, { ...made, [id]: { ...made[id], on: false } });
    if (shows(composition)) continue;
    const plate = composition[id];
    const tries: Composition[] = [
      { ...composition, [id]: { ...plate, blend: 'cover' } },
      { ...composition, [id]: { ...plate, blend: 'invert', inks: ['#ffffff'] } },
    ];
    const needsForm = plate.pattern === 'contours' && composition.form.kind === 'flat';
    found.push({ what: id, fixed: needsForm ? null : (tries.find(shows) ?? null) });
  }
  return found;
}

/** Choose a form with fitting values, placed so that it shows on the plates as they are. */
export function chooseForm(composition: Composition, kind: FormKind): Composition {
  const form = { ...composition.form, ...FORM_DEFAULTS[kind], kind };
  const made = { ...composition, form };
  if (kind === 'flat' || !PLATE_IDS.some((id) => composition[id].on) || formShows(made))
    return made;
  return wake(made).find(formShows) ?? made;
}

/** Weight and spacing that suit a pattern. Stripes share theirs, so they can be compared. */
const PRESS: Partial<Record<Pattern, { weight: number; pitch: number }>> = {
  dots: { weight: 70, pitch: 26 },
  checks: { weight: 100, pitch: 44 },
  needles: { weight: 26, pitch: 40 },
  cubes: { weight: 100, pitch: 90 },
  tunnel: { weight: 100, pitch: 24 },
  labyrinth: { weight: 50, pitch: 48 },
  crystal: { weight: 50, pitch: 90 },
};

/** Give a labyrinth or a crystal as many bands as it takes for each of its inks to be seen. */
export function showInks(plate: Plate): Plate {
  const key = { labyrinth: 'count', crystal: 'depth' }[plate.pattern as string] as
    | 'count'
    | 'depth'
    | undefined;
  if (!key || plate.tone === 'form') return plate;
  return { ...plate, [key]: Math.max(plate[key], 2 * (plate.inks.length - 1)) };
}

/** Arms that lean by some thirty degrees half way out, so that a spiral looks like one. */
export const armsFor = (pitch: number) => Math.min(60, Math.round(1200 / pitch));

/** Choose a pattern with fitting values. */
export function choosePattern(
  composition: Composition,
  id: PlateId,
  pattern: Pattern,
): Composition {
  const plate = composition[id];
  if (plate.pattern === pattern) return composition;
  const special = SPECIALS[pattern];
  const next: Plate = { ...plate, pattern };
  const press = PRESS[pattern];
  const was = PRESS[plate.pattern];
  if (press || was) {
    const solid = plate.inks.length > 2 && plate.tone === 'turns';
    next.weight = press?.weight ?? (solid ? 100 : 50);
    if (id === 'a') next.pitch = press?.pitch ?? 22;
  }
  let count = special.count?.start ?? plate.count;
  const pitch = id === 'a' ? next.pitch : (composition.a.pitch * plate.pitch) / 100;
  if (pattern === 'spiral') count = armsFor(pitch);
  // Rays over rays show the difference between their numbers.
  if (pattern === 'rays' && id !== 'a' && composition.a.pattern === 'rays') {
    count = composition.a.count + 6;
  }
  next.count = snap(count, plateRange(id, next, 'count'));
  next.depth = special.depth?.start ?? plate.depth;
  return { ...composition, [id]: showInks(next) };
}
