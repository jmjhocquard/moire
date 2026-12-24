import { contrast } from './color';
import type { Composition, Form, FormKind, Pattern, Plate } from './composition';
import { armsFor, showInks } from './controls';
import { normalize } from './normalize';
import { createRandom, type Random } from './random';
import { FIRST, WHOLE } from './studies';

export interface Palette {
  name: string;
  ground: string;
  /** From the low places of a form to the high ones. */
  inks: string[];
}

export const PALETTES: Palette[] = [
  {
    name: 'tidewater',
    ground: '#ffffff',
    inks: ['#23246b', '#0f8f86', '#8fd6cf', '#ffb199', '#ff5a3c'],
  },
  { name: 'black on paper', ground: '#fbf9f2', inks: ['#0a0a0c'] },
  { name: 'white on black', ground: '#0c0d10', inks: ['#ffffff'] },
  { name: 'bathysphere', ground: '#140a3c', inks: ['#ff3d7f', '#6a2be0', '#1fb6ff', '#fff25a'] },
  { name: 'pink square', ground: '#ffb3c7', inks: ['#2a0a2e', '#a90f32', '#ff5a36', '#1f49e0'] },
  { name: 'sonar', ground: '#04123d', inks: ['#0a3cff', '#00c2ff', '#f2fff6'] },
  { name: 'shoal', ground: '#0f5c4a', inks: ['#ff4d8d', '#ffb3d1', '#fff7e0'] },
  { name: 'turnstile', ground: '#f6efe0', inks: ['#152a4e', '#0a7e8c', '#f7b32b', '#f04a23'] },
  { name: 'taxi', ground: '#ffd21f', inks: ['#1a1a5e', '#d7263d', '#ff7a1a'] },
  { name: 'coral reef', ground: '#ff5b3a', inks: ['#12204d', '#1e5bd9', '#7fd0ff', '#ffffff'] },
  { name: 'allotment', ground: '#dfe8e1', inks: ['#12372a', '#c1440e', '#f2a541'] },
  { name: 'ember', ground: '#2b0f1f', inks: ['#8f1d4f', '#f0503c', '#ffc48c', '#fff4de'] },
  { name: 'postcard', ground: '#cfe3f7', inks: ['#0b2a6f', '#2f6fed', '#e8433f'] },
  { name: 'pond', ground: '#10231c', inks: ['#1f7a4d', '#b6d94c', '#f8f4d8'] },
];

const FORM: Form = { ...FIRST.composition.form, x: 0, y: 0 };
const PLATE: Plate = { ...FIRST.composition.a, angle: 0, inks: ['#000000'] };
/** Patterns that need more numbers set their own. */
const SPECIAL = { count: 0, depth: 0, grade: 0, phase: 0 };
const HIDDEN: Plate = { ...PLATE, on: false, pitch: 100 };

function makeForm(random: Random, kind: FormKind, strength: number): Form {
  const between = (min: number, max: number) => random.range(min, max, 1);
  const settings: Record<FormKind, Partial<Form>> = {
    flat: {},
    wave: { amount: between(60, 95), size: between(480, 900), detail: between(40, 100) },
    silk: { amount: between(34, 56), size: between(850, 1300), detail: between(45, 80) },
    lens: {
      amount: between(75, 95),
      size: between(260, 430),
      detail: between(1, 5),
      turn: between(-150, -30),
    },
    fold: { amount: between(65, 100), size: between(70, 130), detail: between(1, 4) },
    twist: { amount: between(35, 85) * random.sign(), size: between(380, 600), detail: 1 },
    ripple: { amount: between(50, 85), size: between(200, 340), detail: between(1, 3) },
    well: { amount: between(60, 100), size: between(180, 340), detail: 1 },
    marble: { amount: between(30, 60), size: between(900, 1500), detail: between(40, 80) },
    lattice: { amount: between(30, 60), size: between(300, 520), detail: between(2, 6) },
    horizon: { amount: 100, size: between(100, 240) },
  };
  const form = { ...FORM, kind, x: between(-160, 160), y: between(-120, 120), ...settings[kind] };
  return { ...form, amount: form.amount * strength };
}

/** The inks that thin lines and small dots can show on this ground. */
function legible({ ground, inks }: Palette, least = 1.8): string[] {
  const clear = inks.filter((ink) => contrast(ink, ground) >= least);
  return clear.length ? clear : inks;
}

const isPale = (color: string) => contrast(color, '#000000') > 8;

/** Straight lines, one flat plate under one that follows the form, so only the moiré shows it. */
function cloth(random: Random, palette: Palette): Partial<Composition> {
  const { ground } = palette;
  // Half of each line is covered, so pale inks on a pale ground would wash out.
  const inks = legible(palette, isPale(ground) ? 3 : 1.8);
  const kind = random.pick(['silk', 'silk', 'silk', 'lens'] as const);
  const strength = { silk: 0.65, lens: 0.95 }[kind];
  const pattern = kind === 'silk' ? random.pick(['lines', 'lines', 'rings'] as const) : 'lines';
  const pitch = random.range(12, 17, 0.5);
  const angle = random.range(-90, 90, 1);
  const plain = palette.inks.length === 1;
  // Nothing bends around a sphere, so the plates need an angle of their own to show there.
  const apart = kind === 'lens' ? 2 * random.sign() : 0;
  return {
    form: makeForm(random, kind, strength),
    a: { ...PLATE, pattern, pitch, angle, weight: 60, follow: 0, inks, tone: 'form' },
    b: { ...PLATE, pattern, pitch: 100, angle: apart, weight: 52, inks: plain ? inks : [ground] },
  };
}

/** Dots, checks or lines that take their size and color from the form. */
function relief(random: Random, palette: Palette): Partial<Composition> {
  const inks = [...legible(palette)];
  // High places are thickest, so they carry the ink that stands out most.
  const clarity = (ink?: string) => contrast(ink ?? palette.ground, palette.ground);
  if (clarity(inks[0]) > clarity(inks.at(-1))) inks.reverse();
  const pattern = random.pick(['dots', 'dots', 'checks', 'lines'] as const);
  const kind = random.pick(
    pattern === 'lines'
      ? (['ripple', 'silk'] as const)
      : (['lens', 'silk', 'ripple', 'fold', 'well'] as const),
  );
  const [min, max] = { dots: [21, 33], checks: [44, 80], lines: [13, 18] }[pattern] as [
    number,
    number,
  ];
  const press = { dots: [64, 34], checks: [100, 0], lines: [44, 32] }[pattern] as [number, number];
  // Spheres and wells look best with every dot the same size, if color can model them.
  const even = inks.length > 1 && (kind === 'lens' || kind === 'well' || kind === 'fold');
  const angle = pattern === 'lines' ? 0 : random.pick([0, 15, 30, 45]);
  const form = makeForm(random, kind, 1);
  // Creases that cross the grid at a slant shear it, and a swelling fills the sheet better than a hole.
  if (kind === 'fold') form.turn = angle + 24 * random.sign();
  if (kind === 'well') form.amount = -form.amount;
  return {
    form,
    a: {
      ...PLATE,
      pattern,
      pitch: random.range(min, max, 1),
      angle,
      weight: even ? Math.max(86, press[0]) : press[0],
      swell: even ? 0 : press[1],
      inks,
      tone: 'form',
    },
    b: HIDDEN,
  };
}

/** Rays, arms and points in proportion to the spacing. */
function countFor(pattern: Pattern, pitch: number): Partial<Plate> {
  const counts: Partial<Record<Pattern, number>> = {
    rays: 2400 / pitch,
    spiral: armsFor(pitch),
    frames: 4,
    chevrons: 9,
  };
  return { count: counts[pattern] ?? 0, depth: pattern === 'chevrons' ? 100 : 0 };
}

/** Solid bands of every ink in turn. */
function bands(random: Random, palette: Palette): Partial<Composition> {
  const inks = [...palette.inks];
  if (inks.length < 4) inks.splice(random.range(0, inks.length, 1), 0, palette.ground);
  const pattern = random.pick([
    'lines',
    'lines',
    'rays',
    'frames',
    'chevrons',
    'spiral',
    'rings',
  ] as const);
  const kinds: Record<typeof pattern, FormKind[]> = {
    lines: ['wave', 'silk', 'wave'],
    rays: ['twist'],
    frames: ['twist', 'silk'],
    chevrons: ['silk', 'wave'],
    spiral: ['silk', 'twist'],
    rings: ['silk', 'ripple'],
  };
  const kind = random.pick(kinds[pattern]);
  const form = makeForm(random, kind, 1);
  // Waves run across the lines, so the lines must not lie along them.
  const angle = kind === 'wave' ? random.range(62, 90, 1) : random.range(-45, 45, 1);
  const pitch = random.range(20, 36, 1);
  const place = pattern === 'rays' ? { x: form.x, y: form.y } : {};
  return {
    form,
    a: {
      ...PLATE,
      pattern,
      pitch,
      angle,
      weight: 100,
      inks,
      ...place,
      ...countFor(pattern, pitch),
    },
    b: HIDDEN,
  };
}

/** Two simple figures, each reversing the other. */
function crossing(random: Random, { ground, inks }: Palette): Partial<Composition> {
  const pattern: Pattern = random.pick(['rings', 'rays', 'spiral', 'frames'] as const);
  const apart = pattern === 'rays' ? 0 : random.range(70, 160, 1);
  const lift = pattern === 'rays' ? 0 : random.range(-70, 70, 1);
  const kind = pattern === 'rays' ? 'twist' : 'flat';
  const last = inks.length - 1;
  const pitch = pattern === 'rays' ? random.range(30, 42, 1) : random.range(18, 26, 1);
  const plate = { ...PLATE, pattern, weight: 50, follow: 100, ...countFor(pattern, pitch) };
  // Reversing only gives clean colors between black and white. Other inks mix where they cross.
  const blend = isPale(ground) ? 'overprint' : 'light';
  const pair: Partial<Plate>[] =
    inks.length === 1
      ? [
          { inks: ['#ffffff'], blend: 'cover' },
          { inks: ['#ffffff'], blend: 'invert' },
        ]
      : [
          { inks: [inks[0] ?? ground], blend },
          { inks: [inks[last] ?? ground], blend },
        ];
  const dark = inks.length === 1 ? { ground: '#000000' } : {};
  return {
    ...dark,
    form: { ...makeForm(random, kind, 0.7), x: 0, y: 0 },
    a: { ...plate, pitch, x: -apart, y: lift, ...pair[0] },
    b: {
      ...plate,
      pitch: 100,
      x: apart,
      y: -lift,
      follow: kind === 'twist' ? -100 : 100,
      angle: pattern === 'frames' ? 12 : 0,
      ...pair[1],
    },
  };
}

/** Level lines, in thin lines colored by height or in solid bands. */
function strata(random: Random, palette: Palette): Partial<Composition> {
  const kind = random.pick(['silk', 'marble', 'marble', 'lattice', 'ripple'] as const);
  const solid = random.next() < 0.5;
  const inks = solid ? [...palette.inks, palette.ground] : legible(palette);
  const levels = kind === 'lattice' || kind === 'ripple' ? [10, 22] : [18, 44];
  const form = makeForm(random, kind, 1);
  // Centered, the level lines of a lattice are always the same target.
  if (kind === 'lattice') {
    form.x = random.range(180, 420, 1) * random.sign();
    form.y = random.range(120, 300, 1) * random.sign();
  }
  return {
    form,
    a: {
      ...PLATE,
      ...SPECIAL,
      pattern: 'contours',
      count: random.range(levels[0] as number, levels[1] as number, 1),
      weight: solid ? 100 : random.range(44, 66, 1),
      inks: inks.slice(0, 5),
      tone: solid ? 'turns' : 'form',
    },
    b: HIDDEN,
  };
}

/** A labyrinth, or a crystal that never repeats. */
function growth(random: Random, palette: Palette): Partial<Composition> {
  const pattern = random.pick(['labyrinth', 'crystal'] as const);
  const kind = random.pick(
    pattern === 'labyrinth'
      ? (['silk', 'lens', 'twist', 'marble'] as const)
      : (['flat', 'flat', 'twist', 'lens'] as const),
  );
  const solid = palette.inks.length > 1;
  const labyrinth = pattern === 'labyrinth';
  return {
    form: makeForm(random, kind, 0.6),
    a: showInks({
      ...PLATE,
      ...SPECIAL,
      pattern,
      pitch: random.range(solid ? 80 : 44, solid ? 130 : 80, 1),
      count: labyrinth ? (solid ? random.range(4, 8, 1) : 1) : random.range(4, 9, 1),
      depth: solid ? random.range(4, 7, 1) : random.range(1, 3, 1),
      weight: solid ? 100 : random.range(42, 58, 1),
      swell: solid || kind === 'flat' ? 0 : random.range(-30, 30, 1),
      inks: [...palette.inks, ...(solid ? [palette.ground] : [])].slice(0, 5),
    }),
    b: HIDDEN,
  };
}

/** Cubes, tunnels and needles. */
function tiles(random: Random, palette: Palette): Partial<Composition> {
  const pattern = random.pick(['cubes', 'cubes', 'tunnel', 'needles'] as const);
  const kinds: Record<typeof pattern, FormKind[]> = {
    cubes: ['silk', 'lattice', 'lens'],
    tunnel: ['twist', 'horizon', 'lattice'],
    needles: ['silk', 'marble', 'lattice'],
  };
  const inks = legible(palette);
  const form = makeForm(random, random.pick(kinds[pattern]), pattern === 'needles' ? 0.5 : 0.75);
  return {
    form,
    a: {
      ...PLATE,
      ...SPECIAL,
      pattern,
      pitch: pattern === 'cubes' ? random.range(64, 110, 1) : random.range(24, 36, 1),
      count: random.range(24, 44, 2),
      depth: 90,
      angle: pattern === 'cubes' ? 0 : random.range(-30, 30, 1),
      weight: pattern === 'needles' ? random.range(26, 42, 1) : 100,
      inks: pattern === 'cubes' ? inks.slice(0, 3) : inks,
      tone: pattern === 'cubes' ? 'turns' : 'form',
    },
    b: HIDDEN,
  };
}

/** Two or three halftone screens that mix where they cross, sometimes worn like a cheap print. */
function screens(random: Random, palette: Palette): Partial<Composition> {
  const inks = legible(palette);
  const pale = isPale(palette.ground);
  const kind = random.pick(['silk', 'ripple', 'lattice', 'well'] as const);
  const count = inks.length > 2 ? random.pick([2, 3]) : 2;
  const swell = random.range(36, 60, 1) * random.sign();
  const plate = (i: number): Plate => ({
    ...PLATE,
    on: i < count,
    pattern: 'dots',
    pitch: i ? 100 : random.range(24, 38, 1),
    angle: i ? 30 * i : 15,
    weight: 62,
    // One screen thins out where the next takes over.
    swell: i % 2 ? -swell : swell,
    inks: [inks[i % inks.length] as string],
    blend: pale ? 'overprint' : 'light',
  });
  return {
    form: makeForm(random, kind, 0.35),
    a: plate(0),
    b: plate(1),
    c: plate(2),
    finish: { ...WHOLE, grain: random.next() < 0.5 ? random.range(15, 45, 1) : 0 },
  };
}

/** Solid petals around one center, packed tighter towards the middle or the edge. */
function flower(random: Random, palette: Palette): Partial<Composition> {
  const inks = [...palette.inks];
  if (inks.length < 4) inks.push(palette.ground);
  const form = { ...makeForm(random, random.pick(['twist', 'flat'] as const), 0.6), x: 0, y: 0 };
  return {
    form,
    a: {
      ...PLATE,
      ...SPECIAL,
      pattern: 'rosette',
      pitch: random.range(26, 46, 1),
      count: random.range(5, 14, 1),
      depth: random.range(12, 34, 1),
      grade: random.range(-40, 50, 1),
      weight: 100,
      inks,
    },
    b: HIDDEN,
  };
}

/** White lines or rings with red, green and blue printed a little apart. */
function prism(random: Random): Partial<Composition> {
  const pattern = random.pick(['rings', 'lines', 'frames'] as const);
  const kind = random.pick(['silk', 'lens', 'twist'] as const);
  const pitch = random.range(28, 46, 1);
  return {
    ground: '#000000',
    form: makeForm(random, kind, 0.6),
    a: {
      ...PLATE,
      pattern,
      pitch,
      angle: random.range(-45, 45, 1),
      weight: random.range(44, 54, 1),
      inks: ['#ffffff'],
      ...countFor(pattern, pitch),
    },
    b: HIDDEN,
    finish: { ...WHOLE, split: random.range(30, 66, 1) },
  };
}

/** One wedge of level lines or bands, mirrored around the center. */
function window(random: Random, palette: Palette): Partial<Composition> {
  const made = (random.next() < 0.7 ? strata : bands)(random, palette);
  return { ...made, finish: { ...WHOLE, mirror: random.range(3, 9, 1) } };
}

/** A new artwork. The same seed always gives the same one. */
export function compose(seed: number): Composition {
  const random = createRandom(seed);
  const palette = random.pick(PALETTES);
  const recipe = random.pick([
    cloth,
    cloth,
    relief,
    relief,
    bands,
    bands,
    crossing,
    strata,
    strata,
    growth,
    tiles,
    tiles,
    screens,
    flower,
    prism,
    window,
  ]);
  const made = { ...FIRST.composition, seed, ground: palette.ground, ...recipe(random, palette) };
  return normalize(made, FIRST.composition);
}

/** Counts that belong together, such as petals or arms wound both ways, keep their difference. */
function follow(plate: Plate, key: 'count' | 'depth', from: Plate, to: number): number {
  const [was, own] = [from[key], plate[key]];
  if (plate.pattern !== from.pattern) return own;
  return Math.sign(own || 1) * (Math.abs(to) + Math.abs(own) - Math.abs(was));
}

/** The same idea, slightly displaced: every measure moves a little and the form may resettle. */
export function vary(source: Composition, seed: number): Composition {
  const random = createRandom(seed);
  const nudge = (reach: number) => (random.next() + random.next() - 1) * reach;
  const { form, a, b, c } = source;
  // Nothing bends without a form, so the plates move instead. Rays must keep a common center.
  const free = form.kind === 'flat' && a.pattern !== 'rays' ? 1 : 0;
  // Another symmetry would be another idea, and so would another number of sides.
  const isFixed = a.pattern === 'frames' || a.pattern === 'crystal';
  const count = isFixed ? a.count : Math.round(a.count * (1 + nudge(0.25)));
  const depth = a.depth * (1 + nudge(0.3));
  const settled = form.kind === 'wave' || random.next() < 0.5 ? source.seed : seed;
  return normalize(
    {
      ...source,
      seed: settled,
      form: {
        ...form,
        amount: form.amount * (1 + nudge(0.3)),
        size: form.size * (1 + nudge(0.3)),
        turn: form.turn + nudge(24),
        detail: form.detail + nudge(form.detail > 5 ? 24 : 1.6),
        x: form.x + nudge(140),
        y: form.y + nudge(110),
      },
      a: {
        ...a,
        pitch: a.pitch * (1 + nudge(0.25)),
        angle: Math.max(-90, Math.min(90, a.angle + nudge(18))),
        weight: a.weight > 95 ? a.weight : a.weight + nudge(12),
        count,
        depth,
        x: a.x + nudge(60 * free),
        y: a.y + nudge(60 * free),
      },
      b: {
        ...b,
        count: follow(b, 'count', a, count),
        depth: follow(b, 'depth', a, depth),
        pitch: b.pitch + nudge(2 + 2 * free),
        angle: b.angle + nudge(2),
        x: b.x + nudge(60 * free),
        y: b.y + nudge(60 * free),
      },
      c: {
        ...c,
        count: follow(c, 'count', a, count),
        depth: follow(c, 'depth', a, depth),
        pitch: c.pitch + nudge(2 + 2 * free),
        angle: c.angle + nudge(2),
        x: c.x + nudge(60 * free),
        y: c.y + nudge(60 * free),
      },
    },
    source,
  );
}

/** Recolor an artwork. Each plate keeps its number of inks as far as the palette allows. */
export function applyPalette(source: Composition, { ground, inks }: Palette): Composition {
  const { a, b, c } = source;
  const spread = (count: number) => {
    const wanted = Math.min(count, inks.length);
    const last = inks.length - 1;
    return Array.from({ length: wanted }, (_, i) =>
      wanted === 1 ? (inks[0] as string) : (inks[Math.round((i * last) / (wanted - 1))] as string),
    );
  };
  // A plate in the background color cuts through the other one, and should keep doing so.
  const recolor = (plate: Plate, fallback: number): Plate => {
    if (plate.inks.every((ink) => ink === source.ground)) return { ...plate, inks: [ground] };
    if (plate.inks.length === 1) return { ...plate, inks: [inks.at(fallback) as string] };
    return { ...plate, inks: spread(plate.inks.length) };
  };
  const same = a.inks.join() === b.inks.join();
  const middle = inks.length >> 1;
  return {
    ...source,
    ground,
    a: recolor(a, 0),
    b: recolor(b, same ? 0 : -1),
    c: recolor(c, middle),
  };
}
