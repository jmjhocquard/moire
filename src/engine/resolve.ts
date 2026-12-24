import { rampOf } from './color';
import {
  BLENDS,
  type Composition,
  FORMS,
  type FormKind,
  PATTERNS,
  type Plate,
  type PlateId,
} from './composition';
import { createRandom } from './random';

export const MAX_BODIES = 5;
export const SINES = 12;

/** A plate with plate B's relative values worked out. */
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
  /** Number of rays, or arms of a spiral. */
  arms: number;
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

function placeBodies(composition: Composition, bodies: Float32Array, time: number): number {
  const { form, seed } = composition;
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
    set(0, form.x, form.y, form.size);
    let placed = 1;
    for (let i = 1; i < count; i++) {
      const own = createRandom(seed * 16 + i);
      let radius = form.size * (0.35 + own.next() * 0.45);
      for (let attempt = 0; attempt < 60; attempt++) {
        const x = (own.next() - 0.5) * 1300;
        const y = (own.next() - 0.5) * 1000;
        if (attempt % 12 === 11) radius *= 0.75;
        if (!isClear(bodies, placed, x, y, radius)) continue;
        set(placed++, x, y, radius);
        break;
      }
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
};

/** Rays and spiral arms come in multiples of the inks, so colors meet where the circle closes. */
function armsOf(plate: Plate, pitch: number): number {
  const inks = plate.tone === 'turns' ? plate.inks.length : 1;
  const wanted = plate.pattern === 'rays' ? Math.max(6, 2400 / pitch) : 3;
  return Math.max(1, Math.round(wanted / inks)) * inks;
}

function resolvePlate(id: PlateId, plate: Plate, a: Plate, slide: number): ScenePlate {
  const pitch = id === 'a' ? plate.pitch : (a.pitch * plate.pitch) / 100;
  const degrees = id === 'a' ? plate.angle : a.angle + plate.angle;
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    id,
    pattern: PATTERNS.indexOf(plate.pattern),
    pitch,
    cos,
    sin,
    weight: plate.weight / 100,
    follow: plate.follow / 100,
    swell: plate.swell / 100,
    x: plate.x - sin * slide * pitch,
    y: plate.y + cos * slide * pitch,
    inks: plate.tone === 'form' ? rampOf(plate.inks) : plate.inks,
    byForm: plate.tone === 'form',
    blend: BLENDS.indexOf(plate.blend),
    arms: armsOf(plate, pitch),
  };
}

const INDEX = Object.fromEntries(FORMS.map((kind, i) => [kind, i])) as Record<FormKind, number>;

export function buildScene(composition: Composition): Scene {
  const { form, a, b, moment } = composition;
  const time = (moment % 1000) * TURN;
  const angle = (form.turn * Math.PI) / 180;
  const bodies = new Float32Array(MAX_BODIES * 3);
  const sines = new Float32Array(SINES * 4);
  const bodyCount = placeBodies(composition, bodies, time);
  if (form.kind === 'silk') placeSines(composition.seed, sines, time);
  // Nothing bends without a form, so plate B sways across plate A instead. It has to swing back:
  // rings and spirals do not repeat along the way, so starting over would show as a jump.
  const slide = form.kind === 'flat' ? 0.5 * Math.sin(time) : 0;

  const plates: ScenePlate[] = [];
  if (a.on) plates.push(resolvePlate('a', a, a, 0));
  if (b.on) plates.push(resolvePlate('b', b, a, slide));
  const [toneBase, toneScale] = TONE[form.kind];
  return {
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
    bodyCount,
    sines,
    toneBase,
    toneScale,
    plates,
  };
}
