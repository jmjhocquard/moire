import { type Composition, PLATE_IDS } from './composition';
import { sweep } from './measure';
import { paint } from './paint';
import { buildScene, type Scene } from './resolve';
import {
  applies,
  evaluate,
  kindOf,
  type Motion,
  newTrack,
  periodOf,
  positionAt,
  read,
  type Shape,
  type Track,
  type Value,
} from './timeline';

/** WCAG 2.3.1 allows three flashes a second. */
export const FLASH_LIMIT = 3;
/** Without a timeline, nothing passes a spot more than once a second. */
const MAX_REPEATS_PER_SECOND = 1;
const MAX_TURNS_PER_SECOND = 1 / 12;
/** A sudden change may sweep at most this many repeats past any spot. */
const MAX_SWEEP = 2;
const PROBES = 24;

/** How fast the form may move, in turns per second, so that light and dark never alternate quickly. */
export function paceOf(composition: Composition): number {
  const step = 1 / 720;
  let fastest = 0;
  for (let i = 0; i < PROBES; i++) {
    const moment = i / PROBES;
    const from = buildScene({ ...composition, moment });
    const to = buildScene({ ...composition, moment: moment + step });
    fastest = Math.max(fastest, sweep(from, to) / step);
  }
  return Math.min(MAX_TURNS_PER_SECOND, MAX_REPEATS_PER_SECOND / Math.max(fastest, 1e-6));
}

/** Where a new artwork starts to unfold from: as flat as possible without sweeping too far. */
export function unfoldFrom(composition: Composition): number {
  const { form } = composition;
  if (form.kind === 'flat' || form.amount === 0) return form.amount;
  const target = buildScene(composition);
  // Start closer until the way to go is short enough.
  for (let missing = 1; missing > 0.01; missing *= 0.8) {
    const amount = form.amount * (1 - missing);
    if (sweep(buildScene({ ...composition, form: { ...form, amount } }), target) <= MAX_SWEEP) {
      return amount;
    }
  }
  return form.amount;
}

/** Times a second that a track goes there and back, which is how often a color or weight can flash. */
function beatsOf(track: Track, seconds: number, composition: Composition): number {
  if (!applies(track, composition)) return 0;
  if (track.wave) return (track.wave.cycles * (track.wave.shape === 'wander' ? 3 : 1)) / seconds;
  const { keys } = track;
  let closest = Number.POSITIVE_INFINITY;
  for (let i = 2; i < keys.length; i++) {
    const [a, b, c] = keys.slice(i - 2, i + 1).map((key) => key.value) as [Value, Value, Value];
    const returns = typeof a === 'number' ? (Number(b) - a) * (Number(c) - Number(b)) < 0 : a !== b;
    if (returns) closest = Math.min(closest, (keys[i]?.at ?? 1) - (keys[i - 2]?.at ?? 0));
  }
  return 1 / (closest * seconds);
}

/** Repeats that pass a spot in each of `count` equal steps through the timeline. */
function sweeps(composition: Composition, count: number): number[] {
  let before = buildScene(evaluate(composition, 0), composition);
  return Array.from({ length: count }, (_, i) => {
    const after = buildScene(evaluate(composition, (i + 1) / count), composition);
    const passed = sweep(before, after);
    before = after;
    return passed;
  });
}

/**
 * The most times that light and dark may trade places at any spot within a second. It follows the
 * pattern across the sheet in small steps of time, for one whole period.
 */
export function flashRate(composition: Composition): number {
  const known = rates.get(composition);
  if (known !== undefined) return known;
  const rate = measureFlashes(composition);
  rates.set(composition, rate);
  return rate;
}

const rates = new WeakMap<Composition, number>();

function measureFlashes(composition: Composition): number {
  const { motion } = composition;
  if (!motion) return 0;
  const period = periodOf(motion);
  const run = period / (motion.mode === 'pingpong' ? 2 : 1);
  const count = Math.min(360, Math.max(24, Math.ceil(run * 12)));
  const step = run / count;
  const moves = motion.tracks.some((track) => applies(track, composition));
  if (!moves) return 0;
  // However far something jumps, it changes a spot once.
  const swept = sweeps(composition, count).map((passed) => Math.min(1, passed));
  const window = Math.max(1, Math.round(1 / step));
  let most = 0;
  let sum = 0;
  for (let i = 0; i < swept.length; i++) {
    sum += (swept[i] as number) - (i >= window ? (swept[i - window] as number) : 0);
    most = Math.max(most, sum);
  }
  // Coarse steps cannot hold a whole second, so scale up to one.
  const rate = most / Math.min(1, window * step, run);
  return Math.max(rate, ...motion.tracks.map((track) => beatsOf(track, run, composition)));
}

/** Whether two scenes print the same picture, but for a few points that lie on an edge. */
function alike(first: Scene, second: Scene): boolean {
  const side = 32;
  let different = 0;
  for (let i = 0; i < side * side; i++) {
    const x = (((i % side) + 0.37) / side - 0.5) * 1400;
    const y = ((Math.floor(i / side) + 0.61) / side - 0.5) * 1000;
    const other = paint(second, x, y);
    if (paint(first, x, y).some((part, k) => Math.abs(part - (other[k] as number)) > 0.025)) {
      different++;
    }
  }
  return different <= side * side * 0.005;
}

/** The share of its speed at which a motion can play without flashing. */
export const safePace = (composition: Composition) =>
  Math.min(1, FLASH_LIMIT / Math.max(flashRate(composition), 1e-6));

/** The setting that starts over with a jump when a loop closes, if there is one. */
export function jumpsAt(composition: Composition): Track | null {
  const { motion } = composition;
  if (motion?.mode !== 'loop') return null;
  return (
    motion.tracks.find((track) => {
      if (!applies(track, composition)) return false;
      const only = { ...composition, motion: { ...motion, tracks: [track] } };
      return !alike(
        buildScene(evaluate(only, 1 - 1e-6), composition),
        buildScene(evaluate(only, 0), composition),
      );
    }) ?? null
  );
}

/** One frame of an export. The last frame of a loop is the one before the first comes round again. */
export function frameAt(composition: Composition, frame: number, fps: number): Composition {
  const { motion } = composition;
  return motion ? evaluate(composition, positionAt(motion, frame / fps)) : composition;
}

/** Frames in one period. A run that plays once also shows where it ends. */
export function framesOf(motion: Motion, fps: number): number {
  return Math.max(1, Math.round(periodOf(motion) * fps) + (motion.mode === 'once' ? 1 : 0));
}

// Presets

interface Preset {
  name: string;
  note: string;
  /** The shortest length that suits it, in seconds. */
  least?: number;
  /** `reach` is how far to move, up to 1, for artworks where the whole way would be too fast. */
  make(composition: Composition, reach: number): Track[];
}

const swing = (
  path: string,
  low: Value,
  high: Value,
  offset = 0,
  shape: Shape = 'sine',
  cycles = 1,
): Track => ({ ...newTrack(path), offset, wave: { shape, low, high, cycles } });

/** Swing around the value a setting has now, as far as its limits allow. */
function around(composition: Composition, path: string, reach: number, offset = 0): Track[] {
  const kind = kindOf(path, composition);
  if (!kind || kind === 'color') return [];
  const value = Number(read(composition, path));
  const room = Math.min(reach, Math.max(value - kind.min, 0), Math.max(kind.max - value, 0));
  // At a limit there is only one way to go.
  const [low, high] =
    room < reach / 4
      ? value - kind.min < reach
        ? [value, Math.min(kind.max, value + reach)]
        : [value, Math.max(kind.min, value - reach)]
      : [value - room, value + room];
  return [swing(path, low, high, offset)];
}

const printed = (composition: Composition) => PLATE_IDS.filter((id) => composition[id].on);

export const PRESETS: Preset[] = [
  {
    name: 'Drift',
    note: 'The form moves once around.',
    make: (_, reach) => [
      // Less than a turn does not close, so it goes back the way it came.
      reach === 1 ? swing('moment', 0, 1, 0, 'saw') : swing('moment', 0, reach / 2),
    ],
  },
  {
    name: 'Travel',
    note: 'The repeats run through each plate, each against the last.',
    make: (composition) =>
      printed(composition).flatMap((id, i) =>
        kindOf(`${id}.phase`, composition)
          ? [swing(`${id}.phase`, i % 2 ? 100 : 0, i % 2 ? 0 : 100, 0, 'saw')]
          : [],
      ),
  },
  {
    name: 'Breathe',
    note: 'The form rises and falls, and the ink with it.',
    make: (composition, reach) => [
      ...around(composition, 'form.amount', 22 * reach),
      ...printed(composition).flatMap((id) => around(composition, `${id}.weight`, 12, 0.25)),
    ],
  },
  {
    name: 'Orbit',
    note: 'The form, or the upper plate, moves in a circle.',
    make: (composition, reach) => {
      const top = printed(composition).at(-1);
      const what = kindOf('form.x', composition) ? 'form' : top;
      if (!what) return [];
      const radius = (what === 'form' ? 130 : 60) * reach;
      return [
        ...around(composition, `${what}.x`, radius),
        ...around(composition, `${what}.y`, radius, 0.25),
      ];
    },
  },
  {
    name: 'Tilt',
    note: 'The plates lean to and fro, so the fringes open and close.',
    make: (composition, reach) =>
      printed(composition).flatMap((id, i) =>
        around(composition, `${id}.angle`, (i ? 4 : 8) * reach, i / 3),
      ),
  },
  {
    name: 'Bloom',
    note: 'The artwork unfolds from a flat sheet, rests, and folds up again.',
    make: (composition, reach) => {
      if (!kindOf('form.amount', composition)) return [];
      const ease: [number, number, number, number] = [0.45, 0, 0.2, 1];
      const { amount } = composition.form;
      return [
        {
          ...newTrack('form.amount'),
          keys: [
            { at: 0, value: amount * (1 - reach), ease },
            { at: 0.42, value: amount, ease: 'linear' },
            { at: 0.58, value: amount, ease },
          ],
        },
      ];
    },
  },
  {
    name: 'Recolor',
    note: 'Every ink turns slowly into the next.',
    least: 12,
    make: (composition) =>
      printed(composition).flatMap((id) => {
        const { inks } = composition[id];
        if (inks.length < 2) return [];
        return inks.map((_, i) => ({
          ...newTrack(`${id}.ink.${i}`),
          keys: inks.map((__, k) => ({
            at: Number((k / inks.length).toFixed(4)),
            value: inks[(i + k) % inks.length] as string,
            ease: [0.45, 0, 0.55, 1] as [number, number, number, number],
          })),
        }));
      }),
  },
];

const LENGTHS = [4, 6, 8, 10, 12, 16, 20, 24];
const REACHES = [1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.08];
/** Repeats a second that a preset may move past any spot. */
const CALM = 1.2;

/** A preset at the shortest length that stays calm, or null if this artwork cannot use it. */
export function presetFor(preset: Preset, composition: Composition): Motion | null {
  for (const reach of REACHES) {
    const tracks = preset.make(composition, reach);
    if (tracks.length === 0) return null;
    const motion: Motion = { duration: 1, mode: 'loop', speed: 100, reverse: false, tracks };
    const count = 72;
    // At its fastest over one second. Any longer length is slower in proportion.
    const fastest = Math.max(...sweeps({ ...composition, motion }, count)) * count;
    const beats = Math.max(...tracks.map((track) => beatsOf(track, 1, composition)));
    const length = LENGTHS.find(
      (seconds) => seconds >= (preset.least ?? 0) && Math.max(fastest, beats) / seconds <= CALM,
    );
    if (length) return { ...motion, duration: length };
  }
  return null;
}
