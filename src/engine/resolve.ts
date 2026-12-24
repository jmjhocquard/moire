import { rampOf } from './color';
import {
  BLENDS,
  type Composition,
  FORMS,
  type FormKind,
  PATTERNS,
  type Pattern,
  PLATE_IDS,
  type Plate,
  type PlateId,
} from './composition';
import { bend } from './field';
import { createRandom } from './random';

export const MAX_BODIES = 5;
export const SINES = 12;
/** Plane waves that make up a labyrinth or a crystal. */
export const WAVES = 14;
export const MAX_PLATES = 3;
/** Rays and tiles closer together than this, in units, leave the center open. */
const HUB_PITCH = 1.5;
/** Where a graded pattern has its own spacing, in units from its center. */
const GRADE_REACH = 500;

/** A plate with the values that are relative to plate A worked out. */
export interface ScenePlate {
  id: PlateId;
  /** Index into PATTERNS. */
  pattern: number;
  pitch: number;
  cos: number;
  sin: number;
  weight: number;
  follow: number;
  swell: number;
  x: number;
  y: number;
  /** Colors in drawing order: the inks themselves, or steps between them when they follow the form. */
  inks: string[];
  byForm: boolean;
  /** Index into BLENDS. */
  blend: number;
  /** Rays, arms, sides, petals, levels, bands or sectors. */
  count: number;
  depth: number;
  /** Growth and scale of the curve that packs repeats closer. A growth of 0 keeps them even. */
  growth: number;
  scale: number;
  /** How far the pattern moved along itself, in repeats. */
  shift: number;
  /** Radius of the open center of rays and tunnels, in units on the plate. */
  hub: number;
  /** Wave vector x and y, and phase, of a labyrinth or crystal. */
  waves: Float32Array;
  waveCount: number;
}

/**
 * Everything needed to draw a composition, as plain numbers. The shader receives these as uniforms
 * and `field.ts` does the same arithmetic in TypeScript, so both draw the same artwork.
 */
export interface Scene {
  ground: string;
  /** Index into FORMS. */
  form: number;
  amount: number;
  size: number;
  detail: number;
  cos: number;
  sin: number;
  x: number;
  y: number;
  /** Radians. */
  time: number;
  /** x, y, radius or sign, for lenses, folds, whirls, sources and wells. */
  bodies: Float32Array;
  bodyCount: number;
  /** Wave vector x and y, phase, and share, for silk. */
  sines: Float32Array;
  /** Turns a height into a position along the inks: `toneBase + toneScale * height`. */
  toneBase: number;
  toneScale: number;
  /** Turns and scales a point of the picture to where it lies on the sheet. */
  zoom: number;
  viewCos: number;
  viewSin: number;
  /** Mirrors through the center, or 0. */
  mirror: number;
  /** Repeats between the red and the blue print. */
  split: number;
  grain: number;
  plates: ScenePlate[];
}

const TURN = Math.PI * 2;

/** Whether a sphere would stay clear of the ones already placed. */
function isClear(bodies: Float32Array, placed: number, x: number, y: number, radius: number) {
  for (let i = 0; i < placed; i++) {
    const [bx = 0, by = 0, br = 0] = bodies.subarray(i * 3, i * 3 + 3);
    if (Math.hypot(x - bx, y - by) <= br + radius + 12) return false;
  }
  return true;
}

function placeBodies(
  composition: Composition,
  rest: Composition,
  bodies: Float32Array,
  time: number,
): number {
  const { form, seed } = composition;
  if (form.kind === 'marble' || form.kind === 'horizon') return 0;
  const count = Math.min(MAX_BODIES, Math.max(1, Math.round(form.detail)));
  const random = createRandom(seed);
  const set = (i: number, x: number, y: number, z: number) => bodies.set([x, y, z], i * 3);

  if (form.kind === 'fold') {
    // Creases share the sheet unevenly and sway in turn.
    const gap = 1200 / count;
    for (let i = 0; i < count; i++) {
      const uneven = count === 1 ? 0 : (random.next() - 0.5) * 0.4;
      const sway = Math.sin(time + i * 1.7) - Math.sin(i * 1.7);
      set(i, (i - (count - 1) / 2 + uneven + sway * 0.12) * gap, 0, 1);
    }
    return count;
  }

  if (form.kind === 'lens') {
    // Later spheres are smaller and never overlap earlier ones. Each has its own list of places to
    // try, so moving the first sphere only displaces the ones it runs into.
    const from = rest.form;
    set(0, from.x, from.y, from.size);
    let placed = 1;
    for (let i = 1; i < count; i++) {
      const own = createRandom(seed * 16 + i);
      let radius = from.size * (0.35 + own.next() * 0.45);
      for (let attempt = 0; attempt < 60; attempt++) {
        const x = (own.next() - 0.5) * 1300;
        const y = (own.next() - 0.5) * 1000;
        if (attempt % 12 === 11) radius *= 0.75;
        if (!isClear(bodies, placed, x, y, radius)) continue;
        set(placed++, x, y, radius);
        break;
      }
    }
    if (from === form) return placed;
    // An animated sphere pushes the others smaller, because finding them a new place would show as a
    // jump.
    set(0, form.x, form.y, form.size);
    for (let i = 1; i < placed; i++) {
      const [x = 0, y = 0, radius = 0] = bodies.subarray(i * 3, i * 3 + 3);
      const room = Math.hypot(x - form.x, y - form.y) - form.size - 12;
      set(i, x, y, Math.max(0.01, Math.min(radius, room)));
    }
    return placed;
  }

  set(0, form.x, form.y, 1);
  for (let i = 1; i < count; i++) {
    const angle = random.next() * TURN;
    const reach = 260 + random.next() * 260;
    const sign = form.kind === 'twist' && i % 2 === 1 ? -1 : 1;
    set(i, form.x + Math.cos(angle) * reach, form.y + Math.sin(angle) * reach, sign);
  }
  return count;
}

function placeSines(seed: number, sines: Float32Array, time: number): void {
  const random = createRandom(seed ^ 0x51b5);
  for (let i = 0; i < SINES; i++) {
    const angle = random.next() * TURN;
    // Each group of three goes from a broad swell to a finer one.
    const frequency = (0.55 + (i % 3) * 0.42) * (0.85 + random.next() * 0.3);
    const rate = random.next() < 0.5 ? -1 : 1;
    const phase = (random.next() * TURN + rate * time) % TURN;
    const share = [0.56, 0.29, 0.15][i % 3] ?? 0;
    sines.set([Math.cos(angle) * frequency, Math.sin(angle) * frequency, phase, share], i * 4);
  }
}

/** Evenly spread waves, which move in opposite directions so that they never drift together. */
function placeLattice(count: number, sines: Float32Array, time: number): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * i) / count;
    sines.set([Math.cos(angle), Math.sin(angle), i % 2 ? -time : time, 1 / count], i * 4);
  }
}

/** Heights run from -1 to 1, except where a form only rises from, or sinks into, flat ground. */
const TONE: Record<FormKind, [base: number, scale: number]> = {
  flat: [0, 0],
  wave: [0.5, 0.5],
  silk: [0.5, 0.75],
  lens: [0.5, 0.5],
  fold: [0, -1],
  twist: [0, 1],
  ripple: [0.5, 0.5],
  well: [0, 1],
  marble: [0.5, 0.75],
  lattice: [0.45, 0.9],
  horizon: [0.5, 0.5],
};

const CLOSES: readonly Pattern[] = ['spiral', 'rays'];

/** Waves of one length in random directions, or in evenly spread ones for a crystal. */
function placeWaves({ pattern, count }: Plate, seed: number): [Float32Array, number] {
  const waves = new Float32Array(WAVES * 3);
  if (pattern !== 'labyrinth' && pattern !== 'crystal') return [waves, 0];
  const random = createRandom(seed ^ 0x2c1b);
  const total = pattern === 'crystal' ? count : WAVES;
  for (let i = 0; i < total; i++) {
    // Spread out first, so that no direction is missing from a labyrinth.
    const angle = (Math.PI * (i + (pattern === 'crystal' ? 0 : random.next()))) / total;
    const phase = pattern === 'crystal' ? 0 : random.next() * TURN;
    waves.set([Math.cos(angle), Math.sin(angle), phase], i * 3);
  }
  return [waves, total];
}

/** Repeats after which a pattern looks the same, colors included. */
function cycleOf(pattern: Pattern, inks: number): number {
  if (pattern === 'checks' || pattern === 'tunnel') return 2 * inks;
  return pattern === 'cubes' ? 1 : inks;
}

function resolvePlate(
  id: PlateId,
  plate: Plate,
  a: Plate,
  slide: number,
  { seed, form }: Composition,
): ScenePlate {
  const { pattern } = plate;
  const pitch = id === 'a' ? plate.pitch : (a.pitch * plate.pitch) / 100;
  const degrees = id === 'a' ? plate.angle : a.angle + plate.angle;
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // A flat sheet has no height to follow, so there the inks take turns.
  const byForm = plate.tone === 'form' && form.kind !== 'flat';
  const turns = byForm ? 1 : plate.inks.length;
  const closed = Math.round(plate.count / turns) * turns || turns;
  const density = 4 ** (plate.grade / 100);
  const growth = (Math.log(density) / GRADE_REACH) * pitch;
  const [waves, waveCount] = placeWaves(plate, seed);
  return {
    id,
    pattern: PATTERNS.indexOf(pattern),
    pitch,
    cos,
    sin,
    weight: plate.weight / 100,
    follow: plate.follow / 100,
    swell: form.kind === 'flat' ? 0 : plate.swell / 100,
    x: plate.x - sin * slide * pitch,
    y: plate.y + cos * slide * pitch,
    inks: byForm ? rampOf(plate.inks) : plate.inks,
    byForm,
    blend: BLENDS.indexOf(plate.blend),
    count: CLOSES.includes(pattern) ? closed : plate.count,
    depth: plate.depth / (pattern === 'crystal' ? 1 : 100),
    growth,
    scale: density ** -0.5,
    shift: (plate.phase / 100) * cycleOf(pattern, turns),
    hub: 0,
    waves,
    waveCount,
  };
}

/**
 * How much the form enlarges the plate where its center lands on the sheet. The open center of rays
 * is measured with it, so that it keeps its size on the sheet.
 */
function stretchAtCenter(scene: Scene, plate: ScenePlate): number {
  const bent = { x: 0, y: 0, height: 0 };
  const read = (x: number, y: number): [number, number] => {
    bend(scene, x, y, bent);
    return [x + plate.follow * bent.x - plate.x, y + plate.follow * bent.y - plate.y];
  };
  let x = plate.x;
  let y = plate.y;
  for (let i = 0; i < 24; i++) {
    const [u, v] = read(x, y);
    const [ux, vx] = read(x + 0.5, y);
    const [uy, vy] = read(x, y + 0.5);
    const [a, b, c, d] = [(ux - u) * 2, (uy - u) * 2, (vx - v) * 2, (vy - v) * 2];
    const det = a * d - b * c;
    if (Math.hypot(u, v) < 0.5) return Math.min(4, Math.max(0.05, Math.sqrt(Math.abs(det))));
    if (Math.abs(det) < 1e-3) break;
    // Newton's method, in short steps because forms fold over.
    const [dx, dy] = [(d * u - b * v) / det, (a * v - c * u) / det];
    const step = Math.min(1, 60 / Math.hypot(dx, dy));
    x -= dx * step;
    y -= dy * step;
  }
  return 1;
}

const INDEX = Object.fromEntries(FORMS.map((kind, i) => [kind, i])) as Record<FormKind, number>;

/**
 * `rest` is the artwork before any animation. Bodies that find their own place find it there, so
 * they stay where they are while other settings move.
 */
export function buildScene(composition: Composition, rest: Composition = composition): Scene {
  const { form, a, finish, moment } = composition;
  const time = (moment % 1000) * TURN;
  const angle = (form.turn * Math.PI) / 180;
  const view = (finish.turn * Math.PI) / 180;
  const bodies = new Float32Array(MAX_BODIES * 3);
  const sines = new Float32Array(SINES * 4);
  const bodyCount = placeBodies(composition, rest, bodies, time);
  if (form.kind === 'silk' || form.kind === 'marble') placeSines(composition.seed, sines, time);
  if (form.kind === 'lattice') placeLattice(Math.round(form.detail), sines, time);
  // Nothing bends without a form, so the upper plates sway across plate A instead. They have to swing
  // back: rings and spirals do not repeat along the way, so starting over would show as a jump.
  const slide = form.kind === 'flat' ? 0.5 * Math.sin(time) : 0;

  // A single plate on a flat sheet has nothing to sway across, so its repeats move along instead.
  const printed = PLATE_IDS.filter((id) => composition[id].on);
  const alone = form.kind === 'flat' && printed.length === 1 ? moment % 1000 : 0;

  const [toneBase, toneScale] = TONE[form.kind];
  const scene: Scene = {
    ground: composition.ground,
    form: INDEX[form.kind],
    // Spheres breathe by swelling less and more. Their edges stay put, where the pattern is tightest.
    amount: (form.amount / 100) * (form.kind === 'lens' ? 1 - 0.2 * (1 - Math.cos(time)) : 1),
    size: form.size,
    detail: form.detail / 100,
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    x: form.x,
    y: form.y,
    time,
    bodies,
    bodyCount: form.kind === 'lattice' ? Math.round(form.detail) : bodyCount,
    sines,
    toneBase,
    toneScale,
    zoom: finish.zoom / 100,
    viewCos: Math.cos(view),
    viewSin: Math.sin(view),
    mirror: finish.mirror,
    split: finish.split / 100,
    grain: finish.grain / 100,
    plates: [],
  };
  for (const id of PLATE_IDS) {
    const plate = composition[id];
    // Contours of a flat sheet would be one level everywhere.
    if (!plate.on || (plate.pattern === 'contours' && form.kind === 'flat')) continue;
    const moved = id === 'a' ? 0 : id === 'b' ? slide : -slide;
    const made = resolvePlate(id, plate, a, moved, composition);
    if (alone) made.shift += alone * cycleOf(plate.pattern, made.byForm ? 1 : plate.inks.length);
    if (plate.pattern === 'rays' || plate.pattern === 'tunnel') {
      made.hub = ((HUB_PITCH * made.count) / TURN) * stretchAtCenter(scene, made);
    }
    scene.plates.push(made);
  }
  return scene;
}
