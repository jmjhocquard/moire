import { toRgb } from './color';
import { type Composition, PLATE_IDS } from './composition';
import { markOf, sweep, sweepBetween } from './measure';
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
  runOf,
  type Shape,
  type Track,
  type Value,
  valueAt,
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

const fract = (value: number) => value - Math.floor(value);
const INSTANT = 1e-6;

/** Positions, in order, between which a track runs one way: its keys, its curves and its seam. */
function landmarks({ wave, keys, offset }: Track): number[] {
  const places = [0, INSTANT, 1 - INSTANT];
  if (wave) {
    const count = wave.cycles * 24;
    for (let i = 0; i <= count; i++) places.push(i / count, i / count - INSTANT);
  }
  keys.forEach(({ at }, i) => {
    const next = keys[i + 1]?.at ?? (keys[0]?.at ?? 0) + 1;
    for (let part = 0; part < 8; part++) places.push(at + ((next - at) * part) / 8);
    // A key that holds its value jumps to the next one.
    places.push(next - INSTANT);
  });
  const ends = offset === 0 ? [1] : [];
  return [...new Set(places.map((place) => fract(place - offset))), 0, ...ends].sort(
    (a, b) => a - b,
  );
}

/**
 * Times a second that a track goes there and back, which is how often a color or weight can flash.
 * In between, a value may rest for as long as it likes. `seconds` is the length of one run.
 */
function beatsOf(track: Track, seconds: number, composition: Composition): number {
  const { motion } = composition;
  if (!motion || !applies(track, composition)) return 0;
  const run = landmarks(track).map((position) => {
    const value = valueAt(track, position, motion.mode === 'loop') ?? 0;
    return { at: position * seconds, parts: typeof value === 'number' ? [value] : toRgb(value) };
  });
  const isOnce = motion.mode === 'once';
  const period =
    motion.mode === 'pingpong'
      ? [...run, ...run.toReversed().map(({ at, parts }) => ({ at: 2 * seconds - at, parts }))]
      : run;
  const length = motion.mode === 'pingpong' ? 2 * seconds : seconds;
  // Enough rounds to fill a second, and to see every way there and back once.
  const rounds = isOnce ? 1 : Math.ceil(1 / length) + 2;
  const parts = period[0]?.parts.length ?? 0;
  let most = 0;
  for (let part = 0; part < parts; part++) {
    const turns: number[] = [];
    let way = 0;
    let last = period[0] as (typeof period)[number];
    let start = 0;
    for (let round = 0; round < rounds; round++) {
      for (const { at, parts } of period) {
        const change = (parts[part] as number) - (last.parts[part] as number);
        // Every change starts where the last one ended, however long it rested there.
        if (Math.abs(change) > 1e-6) {
          if (Math.sign(change) !== way && (way !== 0 || isOnce)) turns.push(start);
          way = Math.sign(change);
        }
        last = { at, parts };
        start = round * length + at;
      }
    }
    if (isOnce) turns.push(start);
    for (let i = 0; i < turns.length; i++) {
      for (let pairs = 1; i + 2 * pairs < turns.length; pairs++) {
        const time = (turns[i + 2 * pairs] as number) - (turns[i] as number);
        most = Math.max(most, pairs / Math.max(1, time));
        if (time >= 1) break;
      }
    }
  }
  return most;
}

/** Repeats that pass a spot in each of `count` equal steps through the timeline. */
function sweeps(composition: Composition, count: number): number[] {
  let before = markOf(buildScene(evaluate(composition, 0), composition));
  return Array.from({ length: count }, (_, i) => {
    const after = markOf(buildScene(evaluate(composition, (i + 1) / count), composition));
    const passed = sweepBetween(before, after);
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
  const run = runOf(motion);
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

/**
 * The setting that jumps where it starts over, if there is one. A track that runs ahead starts over
 * somewhere on the way, in every mode. The others only do so where a loop closes.
 */
export function jumpsAt(composition: Composition): Track | null {
  const { motion } = composition;
  if (!motion) return null;
  return (
    motion.tracks.find((track) => {
      if (!applies(track, composition)) return false;
      if (track.offset === 0 && motion.mode !== 'loop') return false;
      const seam = 1 - track.offset;
      const only = { ...composition, motion: { ...motion, tracks: [track] } };
      return !alike(
        buildScene(evaluate(only, seam - INSTANT), composition),
        buildScene(evaluate(only, seam % 1), composition),
      );
    }) ?? null
  );
}

const stepsOf = (motion: Motion, fps: number) => Math.max(1, Math.round(periodOf(motion) * fps));

/** One frame of an export. The last frame of a loop is the one before the first comes round again. */
export function frameAt(composition: Composition, frame: number, fps: number): Composition {
  const { motion } = composition;
  if (!motion) return composition;
  // A period is rarely a whole number of frames. All of them give way a little, so that the last
  // step of a loop is as long as the others and a single run ends where it should.
  const steps = stepsOf(motion, fps);
  const seconds = (frame / steps) * periodOf(motion);
  return evaluate(composition, positionAt(motion, frame === steps ? periodOf(motion) : seconds));
}

/** Frames in one period. A run that plays once also shows where it ends. */
export function framesOf(motion: Motion, fps: number): number {
  return stepsOf(motion, fps) + (motion.mode === 'once' ? 1 : 0);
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
      // Solid bands stay solid. Thinner ones would only open gaps between them.
      ...printed(composition)
        .filter((id) => composition[id].weight <= 95)
        .flatMap((id) => around(composition, `${id}.weight`, 12, 0.25)),
    ],
  },
  {
    name: 'Zoom',
    note: 'The whole picture comes closer and moves away again.',
    make: ({ finish }, reach) => {
      const near = finish.zoom * (1 + 0.6 * reach);
      return [swing('finish.zoom', finish.zoom, Math.min(400, Math.round(near)))];
    },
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
/** Only for artworks where even the smallest movement would be too fast otherwise. */
const LONG = [30, 40, 60];
const REACHES = [1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.08];
/** Repeats a second that a preset may move past any spot. */
const CALM = 1.2;

/** A preset at the shortest length that stays calm, or null if this artwork cannot use it. */
export function presetFor(preset: Preset, composition: Composition): Motion | null {
  let last: { motion: Motion; fastest: number } | null = null;
  const lengthFor = (fastest: number, lengths: number[]) =>
    lengths.find((seconds) => seconds >= (preset.least ?? 0) && fastest / seconds <= CALM);
  for (const reach of REACHES) {
    const tracks = preset.make(composition, reach);
    if (tracks.length === 0) return null;
    const motion: Motion = { duration: 1, mode: 'loop', speed: 100, reverse: false, tracks };
    const count = 72;
    // At its fastest over one second. Any longer length is slower in proportion.
    const swept = Math.max(...sweeps({ ...composition, motion }, count)) * count;
    // Over a very long run nothing is averaged, so the rate scales with the length.
    const beats = tracks.map((track) => beatsOf(track, 1000, { ...composition, motion }) * 1000);
    const fastest = Math.max(swept, ...beats);
    const duration = lengthFor(fastest, LENGTHS);
    if (duration) return { ...motion, duration };
    if (!last || fastest < last.fastest) last = { motion, fastest };
  }
  const duration = last && lengthFor(last.fastest, LONG);
  return last && duration ? { ...last.motion, duration } : null;
}
