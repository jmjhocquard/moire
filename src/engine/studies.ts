import type { Composition, Finish, Form, Plate } from './composition';

export interface Study {
  id: string;
  name: string;
  /** What makes the picture, in one sentence. */
  note: string;
  composition: Composition;
}

const FORM: Form = { kind: 'flat', amount: 60, size: 400, turn: 0, detail: 50, x: 0, y: 0 };
const PLATE: Plate = {
  on: true,
  pattern: 'lines',
  pitch: 20,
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
export const WHOLE: Finish = { mirror: 0, split: 0, grain: 0 };
const BACK: Plate = { ...PLATE, pitch: 100, on: false };

function study(
  name: string,
  note: string,
  ground: string,
  seed: number,
  form: Partial<Form>,
  a: Partial<Plate>,
  b?: Partial<Plate>,
  rest: { c?: Partial<Plate>; finish?: Partial<Finish> } = {},
): Study {
  const over = (plate?: Partial<Plate>): Plate =>
    plate ? { ...BACK, on: true, ...plate } : { ...BACK, inks: a.inks ?? PLATE.inks };
  return {
    id: name.toLowerCase().replace(/[^a-z]+/g, '-'),
    name,
    note,
    composition: {
      seed,
      ground,
      form: { ...FORM, ...form },
      a: { ...PLATE, ...a },
      b: over(b),
      c: over(rest.c),
      finish: { ...WHOLE, ...rest.finish },
      moment: 0,
    },
  };
}

export const STUDIES: Study[] = [
  study(
    'Tidewater',
    'Five inks take turns along one set of waves.',
    '#ffffff',
    7,
    { kind: 'wave', amount: 84, size: 760, detail: 80, y: -90 },
    {
      pitch: 20,
      angle: 68,
      weight: 100,
      inks: ['#ff5a3c', '#ffb199', '#0f8f86', '#8fd6cf', '#23246b'],
    },
  ),
  study(
    'Watermark',
    'Two identical sets of lines. Only the upper one is bent.',
    '#fbf9f2',
    8,
    { kind: 'silk', amount: 26, size: 1200, detail: 70 },
    { pitch: 13, angle: 78, weight: 52, follow: 0, inks: ['#0a0a0c'] },
    { weight: 52, inks: ['#0a0a0c'] },
  ),
  study(
    'Bathysphere',
    'Every dot is the same size until the surface swells beneath it.',
    '#140a3c',
    12,
    { kind: 'lens', amount: 92, size: 390, detail: 4, turn: -130, x: 60, y: 20 },
    {
      pattern: 'dots',
      pitch: 33,
      weight: 88,
      inks: ['#ff3d7f', '#6a2be0', '#1fb6ff', '#fff25a'],
      tone: 'form',
    },
  ),
  study(
    'Parallax',
    'Two sets of rings, each reversing the other.',
    '#000000',
    7,
    { kind: 'flat' },
    { pattern: 'rings', pitch: 22, x: -130, inks: ['#ffffff'] },
    { pattern: 'rings', x: 130, inks: ['#ffffff'], blend: 'invert' },
  ),
  study(
    'Slipped square',
    'Nested squares, wound up from the center.',
    '#ffb3c7',
    7,
    { kind: 'twist', amount: 46, size: 540, detail: 1 },
    {
      pattern: 'frames',
      count: 4,
      pitch: 36,
      angle: 14,
      weight: 100,
      inks: ['#ffb3c7', '#ff5a36', '#a90f32', '#2a0a2e', '#1f49e0'],
    },
  ),
  study(
    'Sonar',
    'Waves from three sources cross, and the dots grow where they agree.',
    '#04123d',
    18,
    { kind: 'ripple', amount: 60, size: 240, detail: 3, x: -230, y: 60 },
    {
      pattern: 'dots',
      pitch: 22,
      angle: 45,
      weight: 58,
      swell: 46,
      inks: ['#0a3cff', '#00c2ff', '#f2fff6'],
      tone: 'form',
    },
  ),
  study(
    'Concertina',
    'One checkerboard pressed into three creases.',
    '#fdf4e3',
    11,
    { kind: 'fold', amount: 88, size: 95, detail: 3, turn: 24, x: 40 },
    {
      pattern: 'checks',
      pitch: 60,
      weight: 100,
      inks: ['#14213d', '#d7263d', '#ff9f1c'],
      tone: 'form',
    },
  ),
  study(
    'Iris',
    'Two sets of rays wound in opposite directions, each reversing the other.',
    '#ffffff',
    7,
    { kind: 'twist', amount: 38, size: 420, detail: 1 },
    { pattern: 'rays', pitch: 36, count: 67, follow: -100, inks: ['#000000'] },
    { pattern: 'rays', count: 67, follow: 100, inks: ['#ffffff'], blend: 'invert' },
  ),
  study(
    'Night side',
    'Straight colored lines under dark ones that wrap a sphere.',
    '#03102e',
    21,
    { kind: 'lens', amount: 80, size: 420, detail: 1, turn: -120 },
    {
      pitch: 14,
      angle: 30,
      weight: 60,
      follow: 0,
      inks: ['#003bff', '#00d0c6', '#eaff6b'],
      tone: 'form',
    },
    { angle: 2, weight: 52, inks: ['#03102e'] },
  ),
  study(
    'Shoal',
    'Dots stretch and thin as the cloth beneath them moves.',
    '#0f5c4a',
    13,
    { kind: 'silk', amount: 55, size: 1000, detail: 60 },
    {
      pattern: 'dots',
      pitch: 25,
      angle: 12,
      weight: 58,
      swell: 42,
      inks: ['#ff4d8d', '#ffb3d1', '#fff7e0'],
      tone: 'form',
    },
  ),
  study(
    'Turnstile',
    'Straight rays in four inks, turned most at the center.',
    '#f6efe0',
    7,
    { kind: 'twist', amount: 85, size: 460, detail: 1 },
    {
      pattern: 'rays',
      pitch: 44,
      count: 56,
      weight: 100,
      inks: ['#f04a23', '#f7b32b', '#0a7e8c', '#152a4e'],
    },
  ),
  study(
    'Phosphor',
    'Dark lines cover bright ones, and let them through where the cloth bends.',
    '#0b0618',
    21,
    { kind: 'silk', amount: 30, size: 1200, detail: 75 },
    {
      pitch: 13,
      angle: 78,
      weight: 56,
      follow: 0,
      inks: ['#6d28ff', '#ff2d8d', '#ff7a1a', '#ffe14d'],
      tone: 'form',
    },
    { weight: 52, inks: ['#0b0618'] },
  ),
  study(
    'Misregister',
    'Two halftone screens thirty degrees apart, one swelling where the other shrinks.',
    '#ffffff',
    9,
    { kind: 'ripple', amount: 0, size: 420, detail: 2, x: -260, y: 120 },
    {
      pattern: 'dots',
      pitch: 24,
      weight: 74,
      swell: 40,
      inks: ['#ffd400'],
      blend: 'overprint',
    },
    {
      pattern: 'dots',
      angle: 30,
      weight: 66,
      swell: -50,
      inks: ['#0a5cff'],
      blend: 'overprint',
    },
  ),
  study(
    'Herringbone',
    'Zigzags in three inks, crumpled like paper.',
    '#f3efe4',
    6,
    { kind: 'silk', amount: 42, size: 1100, detail: 50 },
    {
      pattern: 'chevrons',
      count: 9,
      depth: 100,
      pitch: 34,
      angle: 90,
      weight: 100,
      inks: ['#f3efe4', '#1c6b52', '#f3efe4', '#e8b400', '#17352c'],
    },
  ),
  study(
    'Two stones',
    'Level lines on water, a moment after two stones fall in.',
    '#0c0620',
    3,
    { kind: 'ripple', amount: 70, size: 200, detail: 2, x: -420, y: -260 },
    {
      pitch: 14,
      weight: 44,
      swell: 34,
      inks: ['#2b3cff', '#c23bff', '#ff5d73', '#ffd166'],
      tone: 'form',
    },
  ),
  study(
    'Kiln',
    'A checkerboard pushed out from behind, palest where it comes nearest.',
    '#12062b',
    7,
    { kind: 'well', amount: -100, size: 250, detail: 1, x: 150, y: -40 },
    {
      pattern: 'checks',
      pitch: 36,
      angle: 28,
      weight: 100,
      inks: ['#5b1a8b', '#d81e5b', '#ff8a5c', '#ffeedd'],
      tone: 'form',
    },
  ),
];

export const FIRST = STUDIES[0] as Study;
