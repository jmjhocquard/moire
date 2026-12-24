import { mix } from './color';
import {
  type Composition,
  FINISH_RANGES,
  type FinishKey,
  FORM_RANGES,
  type FormKey,
  PLATE_IDS,
  PLATE_KEYS,
  type PlateId,
  type PlateKey,
  plateRange,
  type Range,
  snap,
} from './composition';
import { formKeys, plateKeys } from './controls';

/**
 * Animation of a composition. Everything here is a pure function of the composition and a position
 * in the cycle, so the screen, the timeline and every export show the same frames, however long each
 * one takes to draw.
 */

/** Names a setting: `moment`, `ground`, `form.amount`, `finish.split`, `b.angle` or `a.ink.2`. */
export type Path = string;
export type Value = number | string;

/** How a value leaves a key: evenly, not until the next one, or along a cubic Bézier curve. */
export type Ease = 'linear' | 'hold' | [x1: number, y1: number, x2: number, y2: number];

export interface Key {
  /** Place in the cycle, from 0 to 1. */
  at: number;
  value: Value;
  ease: Ease;
}

export const SHAPES = ['sine', 'triangle', 'saw', 'pulse', 'wander'] as const;
export type Shape = (typeof SHAPES)[number];

/** Swings between two values a whole number of times in each cycle, so it always loops. */
export interface Wave {
  shape: Shape;
  low: Value;
  high: Value;
  cycles: number;
}

export interface Track {
  path: Path;
  on: boolean;
  /** How far ahead of the others this track runs, as a share of the cycle. */
  offset: number;
  /** In order of time. Unused while there is a wave. */
  keys: Key[];
  wave: Wave | null;
}

export const MODES = ['loop', 'pingpong', 'once'] as const;
export type Mode = (typeof MODES)[number];

export interface Motion {
  /** Seconds from the first frame to the last at normal speed. */
  duration: number;
  mode: Mode;
  /** In percent. */
  speed: number;
  reverse: boolean;
  tracks: Track[];
}

export const DURATION: Range = { min: 1, max: 60, step: 0.1, scale: 'log' };
export const SPEED: Range = { min: 10, max: 400, step: 5, scale: 'log' };
export const MAX_CYCLES = 24;
export const MAX_KEYS = 48;
export const MAX_TRACKS = 24;

export const EASES = {
  Linear: 'linear',
  'Ease in': [0.5, 0, 0.9, 0.5],
  'Ease out': [0.1, 0.5, 0.5, 1],
  'Ease both': [0.45, 0, 0.55, 1],
  Hold: 'hold',
} satisfies Record<string, Ease>;

// Settings that can move

/** Limits of a setting, `color`, or null if it cannot move or does not apply here. */
export type Kind = Range | 'color' | null;

/** Counts of arms, spheres or mirrors only exist whole. Levels and zigzags can grow smoothly. */
const SMOOTH_COUNTS = ['contours', 'chevrons'];
const WHOLE_DETAILS = ['lens', 'fold', 'twist', 'ripple', 'well', 'lattice'];
const MOMENT: Range = { min: 0, max: 1, step: 0.01 };

export function kindOf(path: Path, composition: Composition): Kind {
  if (path === 'moment') return MOMENT;
  if (path === 'ground') return 'color';
  const [group = '', key = '', index = ''] = path.split('.');
  if (group === 'form') {
    const { kind } = composition.form;
    const moves = formKeys(composition).includes(key as FormKey);
    if (!moves || (key === 'detail' && WHOLE_DETAILS.includes(kind))) return null;
    return FORM_RANGES[kind][key as FormKey];
  }
  if (group === 'finish') {
    // Mirrors only exist whole.
    return key === 'mirror' ? null : (FINISH_RANGES[key as FinishKey] ?? null);
  }
  if (!PLATE_IDS.includes(group as PlateId)) return null;
  const id = group as PlateId;
  const plate = composition[id];
  if (!plate.on) return null;
  if (key === 'ink')
    return /^\d$/.test(index) && Number(index) < plate.inks.length ? 'color' : null;
  if (!plateKeys(id, composition).includes(key as PlateKey)) return null;
  if (key === 'count' && !SMOOTH_COUNTS.includes(plate.pattern)) return null;
  return plateRange(id, plate, key as PlateKey);
}

/** Every setting of this artwork that can move, in the order of the panel. */
export function pathsOf(composition: Composition): Path[] {
  const plates = PLATE_IDS.filter((id) => composition[id].on);
  return [
    'moment',
    ...formKeys(composition).map((key) => `form.${key}`),
    ...plates.flatMap((id) => plateKeys(id, composition).map((key) => `${id}.${key}`)),
    'finish.zoom',
    'finish.turn',
    'finish.split',
    'finish.grain',
    'ground',
    ...plates.flatMap((id) => composition[id].inks.map((_, i) => `${id}.ink.${i}`)),
  ].filter((path) => kindOf(path, composition) !== null);
}

export function read(composition: Composition, path: Path): Value {
  if (path === 'moment') return composition.moment;
  if (path === 'ground') return composition.ground;
  const [group, key = '', index] = path.split('.') as [PlateId, string, string?];
  if (key === 'ink') return composition[group].inks[Number(index)] ?? '#000000';
  return (composition[group] as unknown as Record<string, Value>)[key] ?? 0;
}

/** The composition with one setting changed. Values stay within limits, but not on their steps. */
export function write(composition: Composition, path: Path, value: Value): Composition {
  if (path === 'moment') return { ...composition, moment: Number(value) };
  if (path === 'ground') return { ...composition, ground: String(value) };
  const [group, key = '', index] = path.split('.') as [PlateId, string, string?];
  if (key === 'ink') {
    const inks = composition[group].inks.map((ink, i) => (i === Number(index) ? `${value}` : ink));
    return { ...composition, [group]: { ...composition[group], inks } };
  }
  return { ...composition, [group]: { ...composition[group], [key]: value } };
}

// Values in time

const fract = (value: number) => value - Math.floor(value);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Progress along an easing curve, from 0 to 1. The ends of a curve may overshoot. */
export function easeAt(ease: Ease, share: number): number {
  if (share <= 0) return 0;
  if (share >= 1) return 1;
  if (ease === 'linear') return share;
  if (ease === 'hold') return 0;
  const [x1, y1, x2, y2] = ease;
  const curve = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  // Time always moves forward along the curve, so halving finds the place.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (curve(middle, x1, x2) < share) low = middle;
    else high = middle;
  }
  return curve((low + high) / 2, y1, y2);
}

function blend(from: Value, to: Value, share: number): Value {
  if (typeof from === 'number' && typeof to === 'number') return from + (to - from) * share;
  return mix(String(from), String(to), clamp(share, 0, 1));
}

const TURN = Math.PI * 2;

/** A wave's place between its low and high value. */
export function shapeAt(shape: Shape, turns: number): number {
  const t = fract(turns);
  switch (shape) {
    case 'sine':
      return 0.5 - 0.5 * Math.cos(TURN * t);
    case 'triangle':
      return 1 - Math.abs(2 * t - 1);
    case 'saw':
      return t;
    case 'pulse': {
      // Rounded edges, since a sudden change could flash.
      const edge = clamp((0.25 - Math.abs(t - 0.5)) / 0.12 + 0.5, 0, 1);
      return edge * edge * (3 - 2 * edge);
    }
    case 'wander': {
      const sum =
        Math.sin(TURN * t) + Math.sin(2 * TURN * t + 1.9) + 0.6 * Math.sin(3 * TURN * t + 4.1);
      return clamp(0.5 + sum / 4.6, 0, 1);
    }
  }
}

/**
 * The value of a track at a position in the cycle. `loops` leads the last key back to the first. A
 * track that runs ahead passes its end on the way, so it always does.
 */
export function valueAt(track: Track, position: number, loops: boolean): Value | null {
  // The end of the cycle belongs to the last key, unless the track is moved in time.
  const at = track.offset === 0 ? clamp(position, 0, 1) : fract(position + track.offset);
  if (track.wave) {
    const { shape, low, high, cycles } = track.wave;
    // The last frame of a saw is its top, so that it can end where a full turn does.
    const share = shape === 'saw' && at === 1 ? 1 : shapeAt(shape, at * cycles);
    return blend(low, high, share);
  }
  const { keys } = track;
  const first = keys[0];
  const last = keys.at(-1);
  if (!first || !last) return null;
  let i = keys.length - 1;
  while (i >= 0 && (keys[i] as Key).at > at) i--;
  if (i >= 0 && i < keys.length - 1) {
    const from = keys[i] as Key;
    const to = keys[i + 1] as Key;
    return blend(from.value, to.value, easeAt(from.ease, (at - from.at) / (to.at - from.at)));
  }
  if (!loops && track.offset === 0) return i < 0 ? first.value : last.value;
  const gap = first.at + 1 - last.at;
  if (gap < 1e-6) return i < 0 ? first.value : last.value;
  const since = i < 0 ? at + 1 - last.at : at - last.at;
  return blend(last.value, first.value, easeAt(last.ease, since / gap));
}

/** Whether a track changes anything in this artwork. */
export const applies = (track: Track, composition: Composition) =>
  track.on &&
  (track.wave !== null || track.keys.length > 0) &&
  kindOf(track.path, composition) !== null;

/** Whether anything moves along the timeline. */
export const isAnimated = (composition: Composition) =>
  composition.motion?.tracks.some((track) => applies(track, composition)) ?? false;

/** The composition at a position from 0 to 1. This is the only way that anything moves. */
export function evaluate(composition: Composition, position: number): Composition {
  const { motion } = composition;
  if (!motion) return composition;
  let shown = composition;
  for (const track of motion.tracks) {
    const kind = kindOf(track.path, composition);
    if (!kind || !applies(track, composition)) continue;
    const value = valueAt(track, position, motion.mode === 'loop');
    if (value === null) continue;
    const safe =
      typeof value === 'number' && kind !== 'color' ? clamp(value, kind.min, kind.max) : value;
    shown = write(shown, track.path, safe);
  }
  return shown;
}

/** Seconds that one run of the timeline takes at the chosen speed. */
export const runOf = ({ duration, speed }: Motion) => duration / (speed / 100);

/** Seconds until everything repeats: there and back again for ping-pong. */
export const periodOf = (motion: Motion) => runOf(motion) * (motion.mode === 'pingpong' ? 2 : 1);

/** Where the playhead stands after some seconds of playing, from 0 to 1. */
export function positionAt(motion: Motion, seconds: number): number {
  const runs = seconds / runOf(motion);
  let position: number;
  if (motion.mode === 'once') position = clamp(runs, 0, 1);
  else if (motion.mode === 'loop') position = fract(runs);
  else position = 1 - Math.abs(1 - 2 * fract(runs / 2));
  return motion.reverse ? 1 - position : position;
}

/** The seconds of playing at which the playhead first stands at a position. */
export const secondsAt = (motion: Motion, position: number) =>
  (motion.reverse ? 1 - position : position) * runOf(motion);

// Editing

/** Two keys closer than this are one. */
const TOUCHING = 0.0005;
/** The playhead stands on a key when it is this close. */
const NEAR = 0.004;

export const sortKeys = (keys: Key[]) => [...keys].sort((a, b) => a.at - b.at);

/** Set the value of a track at a position, on the key there or on a new one. */
export function setKey(track: Track, at: number, value: Value): Track {
  const near = track.keys.find((key) => Math.abs(key.at - at) < TOUCHING);
  if (near) return { ...track, keys: track.keys.map((k) => (k === near ? { ...k, value } : k)) };
  if (track.keys.length >= MAX_KEYS) return track;
  const before = track.keys.findLast((key) => key.at < at);
  const ease = before?.ease ?? EASES['Ease both'];
  return { ...track, keys: sortKeys([...track.keys, { at, value, ease }]) };
}

/** Move both ends of a wave by the same amount, as far as the limits allow. */
function shiftWave(wave: Wave, change: number, kind: Kind): Wave {
  if (!kind || kind === 'color') return wave;
  const [low, high] = [Number(wave.low), Number(wave.high)];
  const room = clamp(change, kind.min - Math.min(low, high), kind.max - Math.max(low, high));
  return { ...wave, low: low + room, high: high + room };
}

/** A plate that lost or gained an ink, with the tracks of its inks renumbered to match. */
function matchInks(base: Composition, shown: Composition, changed: Composition): Composition {
  let made = base;
  for (const id of PLATE_IDS) {
    const { inks } = made[id];
    const [before, after] = [shown[id].inks, changed[id].inks];
    if (before.length === after.length) continue;
    if (after.length > before.length || changed[id].pattern !== base[id].pattern) {
      const kept = after.map((ink, i) => (ink === before[i] ? (inks[i] as string) : ink));
      made = { ...made, [id]: { ...made[id], inks: kept } };
      continue;
    }
    const gone = before.findIndex((ink, i) => ink !== after[i]);
    const tracks = (made.motion?.tracks ?? []).flatMap((track) => {
      const [group, key, index] = track.path.split('.');
      if (group !== id || key !== 'ink' || Number(index) < gone) return [track];
      return Number(index) === gone ? [] : [{ ...track, path: `${id}.ink.${Number(index) - 1}` }];
    });
    made = {
      ...made,
      [id]: { ...made[id], inks: inks.filter((_, i) => i !== gone) },
      motion: made.motion && { ...made.motion, tracks },
    };
  }
  return made;
}

/**
 * Bring a change to the picture at a position back into the artwork. What moves along keys gets a
 * key there, what swings moves its wave, and the rest changes for good.
 */
export function absorb(
  base: Composition,
  change: (shown: Composition) => Composition,
  position: number,
): Composition {
  if (!base.motion) return change(base);
  const shown = evaluate(base, position);
  const changed = change(shown);
  // Replacing the whole artwork or its colors one by one both end up here, so go path by path.
  const matched = matchInks(base, shown, changed);
  const motion = matched.motion as Motion;
  let made: Composition = { ...changed, motion };
  const tracks = motion.tracks.map((track) => {
    const { path } = track;
    const group = path.split('.')[0] as string;
    if (!applies(track, base) || kindOf(path, matched) === null) return track;
    const was = read(shown, path);
    const now = read(changed, path);
    made = write(made, path, read(matched, path));
    if (was === now) return track;
    // Another form or pattern brings its own starting values, which are not part of the motion.
    const isNew =
      group === 'form'
        ? changed.form.kind !== base.form.kind
        : PLATE_IDS.some((id) => id === group && changed[id].pattern !== base[id].pattern);
    if (isNew) return track;
    if (!track.wave) {
      // Change the key the playhead stands on, even if not to the last digit.
      const at = keyAt(track, position)?.at ?? localTime(track, Number(position.toFixed(4)));
      return setKey(track, at, now);
    }
    if (typeof now === 'string') {
      const nearHigh =
        shapeAt(track.wave.shape, (position + track.offset) * track.wave.cycles) > 0.5;
      return { ...track, wave: { ...track.wave, [nearHigh ? 'high' : 'low']: now } };
    }
    return { ...track, wave: shiftWave(track.wave, now - Number(was), kindOf(path, matched)) };
  });
  return { ...made, motion: { ...motion, tracks } };
}

/** Whether a change touches a setting that moves, and so has to be written at a fixed position. */
export function touches(
  base: Composition,
  change: (shown: Composition) => Composition,
  position: number,
): boolean {
  if (!isAnimated(base)) return false;
  const shown = evaluate(base, position);
  const changed = change(shown);
  return (base.motion as Motion).tracks.some(
    ({ path }) => kindOf(path, base) !== null && read(shown, path) !== read(changed, path),
  );
}

export const trackOf = ({ motion }: Composition, path: Path) =>
  motion?.tracks.find((track) => track.path === path);

/** A position in the cycle, in the time of a track that runs ahead. */
export const localTime = ({ offset }: Track, position: number) =>
  offset === 0 ? position : Number(((position + offset) % 1).toFixed(4));

export const keyAt = (track: Track | undefined, position: number) =>
  track?.keys.find((key) => Math.abs(key.at - localTime(track, position)) < NEAR);

export const withMotion = (composition: Composition, change: (motion: Motion) => Motion) => ({
  ...composition,
  motion: change(composition.motion ?? EMPTY),
});

export const withTrack = (motion: Motion, path: Path, change: (track: Track) => Track): Motion => ({
  ...motion,
  tracks: motion.tracks.map((track) => (track.path === path ? change(track) : track)),
});

/** Set a key for each path at the playhead, or take them away if they are all there. */
export function toggleKeys(composition: Composition, paths: Path[], position: number): Composition {
  const shown = evaluate(composition, position);
  const present = paths.every((path) => keyAt(trackOf(composition, path), position));
  return withMotion(composition, (motion) => {
    let tracks = motion.tracks;
    for (const path of paths) {
      const track = tracks.find((item) => item.path === path) ?? newTrack(path);
      const near = keyAt(track, position);
      const next = present
        ? { ...track, keys: track.keys.filter((key) => key !== near) }
        : setKey(
            { ...track, wave: null },
            near?.at ?? localTime(track, position),
            read(shown, path),
          );
      tracks = tracks.some((item) => item.path === path)
        ? tracks.map((item) => (item.path === path ? next : item))
        : [...tracks, next].slice(0, MAX_TRACKS);
    }
    return { ...motion, tracks: tracks.filter(({ keys, wave }) => keys.length > 0 || wave) };
  });
}

/** Move a key in time. Keys may pass each other, but never share a place. */
export function moveKey(track: Track, from: number, to: number): Track {
  const at = Number(clamp(to, 0, 1).toFixed(4));
  if (track.keys.some((key) => key.at !== from && Math.abs(key.at - at) < TOUCHING)) return track;
  return {
    ...track,
    keys: sortKeys(track.keys.map((key) => (key.at === from ? { ...key, at } : key))),
  };
}

export const EMPTY: Motion = {
  duration: 8,
  mode: 'loop',
  speed: 100,
  reverse: false,
  tracks: [],
};

export const newTrack = (path: Path): Track => ({
  path,
  on: true,
  offset: 0,
  keys: [],
  wave: null,
});

const HEX = /^#[0-9a-f]{6}$/;

/** Whether a path names a setting that could move in some artwork, if not in this one. */
function isSetting(path: string): boolean {
  if (path === 'moment' || path === 'ground' || /^[abc]\.ink\.[0-4]$/.test(path)) return true;
  const [group, key = '', ...rest] = path.split('.');
  if (rest.length > 0) return false;
  if (group === 'form') return Object.hasOwn(FORM_RANGES.flat, key);
  if (group === 'finish') return Object.hasOwn(FINISH_RANGES, key);
  return PLATE_IDS.includes(group as PlateId) && PLATE_KEYS.includes(key as PlateKey);
}

/** A place in time from 0 to 1, as exact as links and the timeline write it. */
const place = (value: unknown) => Number(clamp(Number(value) || 0, 0, 1).toFixed(4));

/** Make any motion safe to play, or null where there is none. */
export function normalizeMotion(input: unknown, composition: Composition): Motion | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<Motion>;
  const tracks: Track[] = [];
  for (const track of (Array.isArray(raw.tracks) ? raw.tracks : []).slice(0, MAX_TRACKS)) {
    const path = String(track?.path ?? '');
    // A track may wait for a pattern that has its setting, as long as the name could be one.
    if (!isSetting(path) || tracks.some((other) => other.path === path)) continue;
    const isColor = path === 'ground' || path.includes('.ink.');
    const kind = kindOf(path, composition);
    const safe = (value: unknown): Value | null => {
      if (isColor) return typeof value === 'string' && HEX.test(value) ? value : null;
      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
      const limits = kind && kind !== 'color' ? kind : { min: -1000, max: 1000 };
      return Number(clamp(value, limits.min, limits.max).toFixed(3));
    };
    const keys: Key[] = [];
    for (const key of (Array.isArray(track.keys) ? track.keys : []).slice(0, MAX_KEYS)) {
      const value = safe(key.value);
      const at = place(key.at);
      if (value === null || keys.some((other) => Math.abs(other.at - at) < TOUCHING)) continue;
      const ease =
        Array.isArray(key.ease) && key.ease.length === 4 && key.ease.every(Number.isFinite)
          ? (key.ease.map((v, i) =>
              Number(clamp(v, i % 2 ? -1 : 0, i % 2 ? 2 : 1).toFixed(2)),
            ) as Ease)
          : key.ease === 'hold'
            ? 'hold'
            : 'linear';
      keys.push({ at, value, ease });
    }
    const low = safe(track.wave?.low);
    const high = safe(track.wave?.high);
    const shape = SHAPES.find((name) => name === track.wave?.shape);
    const cycles = snap(Number(track.wave?.cycles), { min: 1, max: MAX_CYCLES, step: 1 }, 1);
    const wave = shape && low !== null && high !== null ? { shape, low, high, cycles } : null;
    const offset = place(track.offset) % 1;
    tracks.push({ path, on: Boolean(track.on), offset, keys: sortKeys(keys), wave });
  }
  return {
    duration: snap(Number(raw.duration), DURATION, EMPTY.duration),
    mode: MODES.find((mode) => mode === raw.mode) ?? 'loop',
    speed: snap(Number(raw.speed), SPEED, 100),
    reverse: Boolean(raw.reverse),
    tracks,
  };
}
