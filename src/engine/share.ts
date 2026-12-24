import {
  type Composition,
  type Finish,
  type Form,
  type FormKey,
  PLATE_IDS,
  type Plate,
  type PlateId,
  type PlateKey,
} from './composition';
import { normalize } from './normalize';
import { STUDIES, type Study } from './studies';
import type { Ease, Motion, Shape, Track, Value } from './timeline';

/**
 * An address holds a list of short settings joined by `_`, such as `aw50` for the weight of plate A.
 * Settings equal to `ORIGIN` are left out, so `ORIGIN` must never change. Unknown settings are
 * skipped, which lets later versions add some.
 */
const VERSION = '3';

const PLATE: Plate = {
  on: false,
  pattern: 'lines',
  pitch: 100,
  angle: 0,
  weight: 50,
  follow: 100,
  swell: 0,
  count: 0,
  depth: 0,
  grade: 0,
  phase: 0,
  x: 0,
  y: 0,
  inks: ['#111111'],
  tone: 'turns',
  blend: 'cover',
};
const ORIGIN: Composition = {
  seed: 7,
  ground: '#ffffff',
  form: { kind: 'flat', amount: 60, size: 400, turn: 0, detail: 50, x: 0, y: 0 },
  a: { ...PLATE, on: true, pitch: 20 },
  b: PLATE,
  c: PLATE,
  finish: { mirror: 0, split: 0, grain: 0, zoom: 100, turn: 0 },
  moment: 0,
  motion: null,
};

const FORM_CODES: Record<FormKey | 'kind', string> = {
  kind: 'k',
  amount: 'a',
  size: 's',
  turn: 't',
  detail: 'd',
  x: 'x',
  y: 'y',
};
const PLATE_CODES: Record<keyof Plate, string> = {
  on: 'o',
  pattern: 'm',
  pitch: 'p',
  angle: 'a',
  weight: 'w',
  follow: 'f',
  swell: 's',
  count: 'n',
  depth: 'd',
  grade: 'g',
  phase: 'h',
  x: 'x',
  y: 'y',
  inks: 'i',
  tone: 't',
  blend: 'b',
};
const FINISH_CODES: Record<keyof Finish, string> = {
  mirror: 'm',
  split: 's',
  grain: 'g',
  zoom: 'z',
  turn: 't',
};

type Setting = string | number | boolean | string[];

function write(value: Setting): string {
  if (Array.isArray(value)) return value.map((color) => color.slice(1)).join('-');
  if (typeof value === 'boolean') return value ? '1' : '0';
  return String(value).replace('#', '');
}

/** Every setting under its code, in a fixed order. */
function* settings(composition: Composition): Generator<[code: string, value: string]> {
  yield ['s', write(composition.seed)];
  yield ['g', write(composition.ground)];
  yield ['m', write(composition.moment)];
  const groups: [string, object, Record<string, string>][] = [
    ['f', composition.form, FORM_CODES],
    ...PLATE_IDS.map((id): [string, object, Record<string, string>] => [
      id,
      composition[id],
      PLATE_CODES,
    ]),
    ['e', composition.finish, FINISH_CODES],
  ];
  for (const [letter, group, codes] of groups) {
    for (const [key, code] of Object.entries(codes)) {
      yield [`${letter}${code}.`, write((group as Record<string, Setting>)[key] as Setting)];
    }
  }
}

const bare = (value: Value | undefined) => String(value).replace('#', '');
const colored = (text = '') => (/^[0-9a-f]{6}$/.test(text) ? `#${text}` : '');

/** A track as one setting: its path, and its wave or its keys. */
function writeTrack({ path, on, offset, keys, wave }: Track): string {
  const wavy = wave ? `${wave.shape},${bare(wave.low)},${bare(wave.high)},${wave.cycles}` : '';
  const list = keys.map(({ at, value, ease }) => {
    const curve = typeof ease === 'string' ? ease.charAt(0) : ease.join(':');
    return `${at},${bare(value)},${curve}`;
  });
  return `z${path}~${on ? 1 : 0}~${offset}~${wavy}~${list.join(';')}`;
}

function readTrack(text: string): Track {
  const [path = '', on, offset, wavy = '', list = ''] = text.split('~');
  const isColor = path === 'ground' || path.includes('.ink.');
  const toValue = (raw?: string) => (isColor ? colored(raw) : toNumber(raw));
  const [shape, low, high, cycles] = wavy.split(',');
  const wave = {
    shape: shape as Shape,
    low: toValue(low),
    high: toValue(high),
    cycles: Number(cycles),
  };
  const keys = list
    .split(';')
    .filter(Boolean)
    .map((key) => {
      const [at, value, curve = ''] = key.split(',');
      const ease =
        curve === 'h' ? 'hold' : curve.includes(':') ? curve.split(':').map(Number) : 'linear';
      return { at: toNumber(at), value: toValue(value), ease: ease as Ease };
    });
  return { path, on: on === '1', offset: toNumber(offset), wave: wavy ? wave : null, keys };
}

const USUAL = new Map(settings(ORIGIN));

/** A whole composition as the end of a web address. */
export function encode(composition: Composition): string {
  const parts = [VERSION];
  for (const [code, value] of settings(composition)) {
    if (USUAL.get(code) !== value) parts.push(code + value);
  }
  const { motion } = composition;
  if (motion) {
    const { duration, mode, speed, reverse } = motion;
    parts.push(`t${duration},${mode},${speed},${reverse ? 1 : 0}`);
    parts.push(...motion.tracks.map(writeTrack));
  }
  return parts.join('_');
}

function readMotion(parts: string[]): Motion | null {
  const head = parts.find((part) => /^t\d/.test(part));
  if (!head) return null;
  const [duration, mode, speed, reverse] = head.slice(1).split(',');
  return {
    duration: toNumber(duration),
    mode: mode as Motion['mode'],
    speed: toNumber(speed),
    reverse: reverse === '1',
    tracks: parts.filter((part) => /^z.*~/.test(part)).map((part) => readTrack(part.slice(1))),
  };
}

function read(parts: string[]): Composition {
  const values = new Map(USUAL);
  for (const part of parts) {
    const code = part.includes('.') && /^[a-z]{2}\./.test(part) ? part.slice(0, 3) : part[0];
    if (code && USUAL.has(code)) values.set(code, part.slice(code.length));
  }
  const group = (letter: string, codes: Record<string, string>, origin: object) =>
    Object.fromEntries(
      Object.entries(codes).map(([key, code]) => {
        const text = values.get(`${letter}${code}.`) ?? '';
        const usual = (origin as Record<string, Setting>)[key];
        if (Array.isArray(usual)) return [key, text.split('-').map((color) => `#${color}`)];
        if (typeof usual === 'boolean') return [key, text === '1'];
        return [key, typeof usual === 'number' ? toNumber(text) : text];
      }),
    );
  return {
    seed: toNumber(values.get('s')),
    ground: `#${values.get('g')}`,
    moment: toNumber(values.get('m')),
    form: group('f', FORM_CODES, ORIGIN.form) as unknown as Form,
    ...(Object.fromEntries(
      PLATE_IDS.map((id) => [id, group(id, PLATE_CODES, ORIGIN[id])]),
    ) as unknown as Record<PlateId, Plate>),
    finish: group('e', FINISH_CODES, ORIGIN.finish) as unknown as Finish,
    motion: readMotion(parts),
  };
}

/** An empty text is no number, although JavaScript counts it as zero. */
const toNumber = (text = '') => (text === '' ? Number.NaN : Number(text));

const OLD_FORM: FormKey[] = ['amount', 'detail', 'size', 'turn', 'x', 'y'];
const OLD_PLATE: PlateKey[] = ['angle', 'follow', 'pitch', 'swell', 'weight', 'x', 'y'];

/** Addresses of version 1.1.0: every setting in a fixed order, without names. */
function readOld(parts: string[]): Composition | null {
  if (parts.length !== 5 + OLD_FORM.length + 2 * (5 + OLD_PLATE.length)) return null;
  const rest = parts.slice(1);
  const take = () => rest.shift() ?? '';
  const readPlate = (): Plate => {
    const plate = {
      on: take() === '1',
      pattern: take() as Plate['pattern'],
      blend: take() as Plate['blend'],
      tone: take() as Plate['tone'],
      inks: take()
        .split('-')
        .map((ink) => `#${ink}`),
    };
    const own = Object.fromEntries(OLD_PLATE.map((key) => [key, toNumber(take())]));
    return { ...PLATE, ...plate, ...own };
  };
  const seed = toNumber(take());
  const ground = `#${take()}`;
  const moment = toNumber(take());
  const kind = take() as Form['kind'];
  const form = {
    kind,
    ...Object.fromEntries(OLD_FORM.map((key) => [key, toNumber(take())])),
  } as Form;
  const a = readPlate();
  const b = readPlate();
  // Version 1.1.0 worked these out. Rays came from the spacing, and every spiral had three arms.
  const old = (plate: Plate, pitch: number): Plate => {
    const inks = plate.tone === 'turns' ? Math.min(5, plate.inks.length) : 1;
    const close = (wanted: number) => Math.max(1, Math.round(wanted / inks)) * inks;
    if (plate.pattern === 'rays') return { ...plate, count: close(Math.max(6, 2400 / pitch)) };
    if (plate.pattern === 'spiral') return { ...plate, count: close(3) };
    if (plate.pattern === 'chevrons') return { ...plate, count: 9, depth: 100 };
    return plate.pattern === 'frames' ? { ...plate, count: 4 } : plate;
  };
  return {
    ...ORIGIN,
    seed,
    ground,
    moment,
    form,
    a: old(a, a.pitch),
    b: old(b, (a.pitch * b.pitch) / 100),
  };
}

/** Read an address back. Anything missing or invalid falls back to the first study. */
export function decode(text: string): Study | Composition | null {
  const hash = text.replace(/^#/, '');
  const study = STUDIES.find(({ id }) => id === hash);
  if (study) return study;
  const parts = hash.split('_');
  const first = (STUDIES[0] as Study).composition;
  if (parts[0] === VERSION) return normalize(read(parts.slice(1)), first);
  const old = parts[0] === '2' ? readOld(parts) : null;
  return old && normalize(old, first);
}
