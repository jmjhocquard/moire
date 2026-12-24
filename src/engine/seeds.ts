import { angleBetween, beatPeriod } from './fringes';
import { createRandom, type Random } from './random';
import {
  type Family,
  foldAngle,
  INK,
  type Layer,
  normalizeLayer,
  PAPER,
  RED,
  type Settings,
} from './settings';

export const MAX_SEED = 99999;

/** Background, layer A, layer B. */
type Palette = readonly [string, string, string];

type Draft = Partial<Omit<Layer, 'family' | 'color' | 'visible'>>;

const QUARTERS = [0, 90, 45, -45, 30, -30, 60, -60, 15, -15, 75, -75] as const;

const PALETTES: readonly Palette[] = [
  [PAPER, INK, INK],
  [INK, PAPER, PAPER],
  [PAPER, INK, RED],
  [INK, PAPER, RED],
  [RED, INK, PAPER],
  [RED, INK, INK],
  [PAPER, RED, INK],
];

function layer(family: Family, color: string, draft: Draft): Layer {
  const spacing = draft.spacing ?? 20;
  return normalizeLayer({
    family,
    color,
    visible: true,
    spacing,
    stroke: draft.stroke ?? spacing / 2,
    rotation: foldAngle(draft.rotation ?? 0),
    shiftX: draft.shiftX ?? 0,
    shiftY: draft.shiftY ?? 0,
  });
}

/** Turn away from `rotation` without crossing 90 degrees, so the two sliders stay side by side. */
function turned(rotation: number, turn: number): number {
  return Math.abs(rotation + turn) > 90 ? rotation - turn : rotation + turn;
}

/**
 * Each recipe is one way to set up interference. It draws every value from the random source, inside
 * limits that keep two to eight fringes on the sheet.
 */
const RECIPES: readonly ((random: Random) => Settings)[] = [
  // Two equal fine gratings, a few degrees apart: broad bands across the lines.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const rotation = r.pick(QUARTERS);
    const spacing = r.range(12, 18, 1);
    const turn = r.sign() * r.range(2, 6, 0.5);
    return {
      background,
      a: layer('lines', first, { rotation, spacing }),
      b: layer('lines', second, { rotation: turned(rotation, turn), spacing }),
    };
  },
  // Two equal sets of rings, pulled apart: hyperbolas.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const spacing = r.range(14, 22, 1);
    const direction = (r.pick([0, 45, 90, -45]) * Math.PI) / 180;
    const distance = r.range(40, 120, 10);
    const shiftX = Math.round(Math.cos(direction) * distance);
    const shiftY = Math.round(Math.sin(direction) * distance);
    return {
      background,
      a: layer('rings', first, { spacing, shiftX: -shiftX, shiftY: -shiftY }),
      b: layer('rings', second, { spacing, shiftX, shiftY }),
    };
  },
  // Two equal dot grids, slightly turned: rosettes.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const rotation = r.pick([0, 15, 30, 45]);
    const spacing = r.range(20, 30, 1);
    const turn = r.sign() * r.range(5, 10, 0.5);
    const stroke = Math.round(spacing * r.range(0.45, 0.6, 0.05));
    return {
      background,
      a: layer('dots', first, { rotation, spacing, stroke }),
      b: layer('dots', second, { rotation: turned(rotation, turn), spacing, stroke }),
    };
  },
  // Parallel gratings with nearly equal spacing: a beat along one axis.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const rotation = r.pick(QUARTERS);
    const spacing = r.range(18, 30, 1);
    const difference = r.range(1.5, 3, 0.5);
    return {
      background,
      a: layer('lines', first, { rotation, spacing }),
      b: layer('lines', second, { rotation, spacing: spacing - difference }),
    };
  },
  // Rings of unequal spacing, slightly off center: a slow spiral pull.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const spacing = r.range(16, 26, 1);
    const difference = r.range(1.5, 3, 0.5);
    return {
      background,
      a: layer('rings', first, { spacing }),
      b: layer('rings', second, {
        spacing: spacing - difference,
        shiftX: r.sign() * r.range(10, 50, 10),
        shiftY: r.sign() * r.range(0, 40, 10),
      }),
    };
  },
  // Lines crossed by rings centered on an edge: parabolas.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const spacing = r.range(12, 20, 1);
    const edge = r.pick([
      [0, -500],
      [0, 500],
      [-500, 0],
      [500, 0],
      [-500, -500],
      [500, 500],
    ] as const);
    return {
      background,
      a: layer('lines', first, { rotation: r.pick([0, 90, 45]), spacing }),
      b: layer('rings', second, { spacing, shiftX: edge[0], shiftY: edge[1] }),
    };
  },
  // Dots behind lines in the background color: the lines act as a shutter.
  (r) => {
    const [background, first] = r.pick(PALETTES);
    const rotation = r.pick([0, 15, 30, 45, -30]);
    const spacing = r.range(24, 34, 1);
    const turn = r.sign() * r.range(3, 6, 0.5);
    return {
      background,
      a: layer('dots', first, { rotation, spacing, stroke: Math.round(spacing * 0.72) }),
      b: layer('lines', background, {
        rotation: turned(rotation, turn),
        spacing,
        stroke: Math.round(spacing * 0.56),
      }),
    };
  },
  // Heavy bars at poster scale: long wedges.
  (r) => {
    const [background, first, second] = r.pick(PALETTES);
    const rotation = r.pick(QUARTERS);
    const spacing = r.range(36, 56, 2);
    const turn = r.sign() * r.range(5, 9, 0.5);
    const difference = r.range(0, 6, 1);
    return {
      background,
      a: layer('lines', first, { rotation, spacing }),
      b: layer('lines', second, {
        rotation: turned(rotation, turn),
        spacing: spacing - difference,
      }),
    };
  },
];

/** True when the fringes are neither too fine to read nor wider than about half the sheet. */
export function isLegible({ a, b }: Settings): boolean {
  if (a.family === 'rings' || b.family === 'rings') return true;
  const period = beatPeriod(a.spacing, b.spacing, angleBetween(a, b));
  return period >= 120 && period <= 600;
}

/** The artwork a seed stands for. The same seed gives the same settings, always. */
export function fromSeed(seed: number): Settings {
  const random = createRandom(seed);
  const recipe = RECIPES[seed % RECIPES.length] as (typeof RECIPES)[number];
  let settings = recipe(random);
  for (let attempt = 0; attempt < 50 && !isLegible(settings); attempt++) settings = recipe(random);
  return settings;
}

/** The nearest valid seed to any number. */
export function toSeed(value: number): number {
  return Number.isFinite(value) ? Math.min(MAX_SEED, Math.max(0, Math.round(value))) : 0;
}

/** Pick a seed other than `current`, so that Randomize always changes the artwork. */
export function nextSeed(current: number, random: () => number = Math.random): number {
  const seed = Math.floor(random() * MAX_SEED);
  return seed >= current ? seed + 1 : seed;
}
