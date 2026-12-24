import type { Composition, FormKind, Pattern, Plate } from '../engine/composition';
import type { Frame } from '../engine/paint';
import type { PictureRequest } from '../engine/picture.worker';
import { buildScene } from '../engine/resolve';
import { FIRST } from '../engine/studies';
import { evaluate } from '../engine/timeline';

interface Job extends PictureRequest {
  wanted(): boolean;
  resolve(pixels: Uint8ClampedArray<ArrayBuffer> | null): void;
  reject(error: Error): void;
}

/**
 * Small pictures are drawn one at a time by a worker, which needs no graphics card and never holds
 * up the page or the artwork.
 */
let worker: Worker | undefined;
let current: Job | undefined;
const urgent: Job[] = [];
const patient: Job[] = [];

function next(): void {
  if (current) return;
  let job = urgent.shift() ?? patient.shift();
  while (job && !job.wanted()) {
    job.resolve(null);
    job = urgent.shift() ?? patient.shift();
  }
  if (!job) return;
  current = job;
  start().postMessage({ scene: job.scene, frame: job.frame } satisfies PictureRequest);
}

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../engine/picture.worker.ts', import.meta.url), { type: 'module' });
  const finish = (act: (job: Job) => void) => {
    const done = current;
    current = undefined;
    if (done) act(done);
    next();
  };
  worker.onmessage = ({ data }: MessageEvent<Uint8ClampedArray<ArrayBuffer>>) =>
    finish((job) => job.resolve(data));
  worker.onerror = (event) => {
    worker?.terminate();
    worker = undefined;
    finish((job) => job.reject(new Error(event.message || 'The picture could not be drawn')));
  };
  return worker;
}

const pixelsFor = (
  composition: Composition,
  position: number,
  frame: Frame,
  queue: Job[],
  wanted: () => boolean,
): Promise<Uint8ClampedArray<ArrayBuffer> | null> =>
  new Promise((resolve, reject) => {
    const scene = buildScene(evaluate(composition, position), composition);
    queue.push({ scene, frame, wanted, resolve, reject });
    next();
  });

/**
 * Draw a composition onto a small canvas. Returns false if it was no longer `wanted` when its turn
 * came.
 */
export async function drawPicture(
  target: HTMLCanvasElement,
  composition: Composition,
  { zoom, position }: { zoom: number; position: number },
  wanted: () => boolean,
): Promise<boolean> {
  const { width, height } = target;
  // Pixels on dense screens are too small for anyone to see how smooth each one is.
  const samples = width > 120 ? 2 : 3;
  const frame = { width, height, zoom, samples };
  const pixels = await pixelsFor(composition, position, frame, patient, wanted);
  if (!pixels || !wanted()) return false;
  target.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0);
  return true;
}

const BASE: Composition = {
  ...FIRST.composition,
  seed: 3,
  ground: '#000000',
  form: { kind: 'flat', amount: 0, size: 400, turn: 0, detail: 0, x: 0, y: 0 },
};
const WHITE: Partial<Plate> = {
  inks: ['#ffffff'],
  tone: 'turns',
  weight: 50,
  angle: 0,
  x: 0,
  y: 0,
};
const withPlate = (plate: Partial<Plate>): Composition => ({
  ...BASE,
  a: { ...BASE.a, ...WHITE, ...plate },
});
const lines = (pitch: number, form: Partial<Composition['form']>, angle = 0): Composition => {
  const base = withPlate({ pattern: 'lines', pitch, angle });
  return { ...base, form: { ...base.form, ...form } };
};

/** Each form, shown on plain lines. */
const FORM_GLYPHS: Record<FormKind, Composition> = {
  flat: lines(145, {}),
  wave: lines(145, { kind: 'wave', amount: 60, size: 760 }, 90),
  silk: lines(130, { kind: 'silk', amount: 46, size: 1100, detail: 60 }),
  lens: lines(118, { kind: 'lens', amount: 90, size: 440, detail: 1 }),
  fold: lines(160, { kind: 'fold', amount: 80, size: 110, detail: 1 }, 90),
  twist: lines(145, { kind: 'twist', amount: 52, size: 430, detail: 1 }),
  ripple: lines(125, { kind: 'ripple', amount: 70, size: 420, detail: 1 }),
  well: withPlate({ pattern: 'frames', count: 4, pitch: 210 }),
  marble: lines(120, { kind: 'marble', amount: 60, size: 1300, detail: 75 }),
  lattice: lines(118, { kind: 'lattice', amount: 62, size: 520, detail: 3 }),
  horizon: withPlate({ pattern: 'checks', pitch: 330, weight: 100 }),
};
FORM_GLYPHS.well.form = { ...BASE.form, kind: 'well', amount: 90, size: 170, detail: 1 };

FORM_GLYPHS.horizon.form = { ...BASE.form, kind: 'horizon', amount: 100, size: 260 };

const PATTERN_GLYPHS: Record<Pattern, Composition> = {
  lines: withPlate({ pattern: 'lines', pitch: 160, angle: -45 }),
  chevrons: withPlate({ pattern: 'chevrons', pitch: 118, count: 5, depth: 100 }),
  rings: withPlate({ pattern: 'rings', pitch: 170 }),
  spiral: withPlate({ pattern: 'spiral', pitch: 230, count: 5 }),
  rays: withPlate({ pattern: 'rays', count: 16 }),
  frames: withPlate({ pattern: 'frames', count: 4, pitch: 170 }),
  dots: withPlate({ pattern: 'dots', pitch: 250, weight: 68 }),
  checks: withPlate({ pattern: 'checks', pitch: 250, weight: 100 }),
  rosette: withPlate({ pattern: 'rosette', pitch: 170, count: 6, depth: 22 }),
  contours: withPlate({ pattern: 'contours', count: 9 }),
  labyrinth: withPlate({ pattern: 'labyrinth', pitch: 260, count: 1 }),
  crystal: withPlate({ pattern: 'crystal', pitch: 420, count: 5, depth: 3 }),
  needles: withPlate({ pattern: 'needles', pitch: 250, weight: 28, depth: 90 }),
  cubes: withPlate({ pattern: 'cubes', pitch: 500, weight: 100 }),
  tunnel: withPlate({ pattern: 'tunnel', count: 12, weight: 100 }),
};

PATTERN_GLYPHS.contours.form = { ...BASE.form, kind: 'silk', amount: 40, size: 1000, detail: 60 };
PATTERN_GLYPHS.needles.form = { ...BASE.form, kind: 'silk', amount: 1, size: 900, detail: 20 };
const GLYPH_PIXELS = 72;
const glyphs = new Map<string, Promise<string>>();

/** A form or pattern as a mask image, so that style sheets can color it. */
export function glyph(name: FormKind | Pattern): Promise<string> {
  const known = glyphs.get(name);
  if (known) return known;
  const composition =
    name in FORM_GLYPHS ? FORM_GLYPHS[name as FormKind] : PATTERN_GLYPHS[name as Pattern];
  const made = (async () => {
    const frame = { width: GLYPH_PIXELS, height: GLYPH_PIXELS, zoom: 1, samples: 3 };
    // Controls depend on these, so they go before the studies.
    const pixels = await pixelsFor(composition, 0, frame, urgent, () => true);
    const canvas = document.createElement('canvas');
    canvas.width = GLYPH_PIXELS;
    canvas.height = GLYPH_PIXELS;
    const context = canvas.getContext('2d');
    if (!context || !pixels) return '';
    // Turn white on black into opaque on transparent.
    for (let i = 0; i < pixels.length; i += 4) pixels[i + 3] = pixels[i] as number;
    context.putImageData(new ImageData(pixels, GLYPH_PIXELS, GLYPH_PIXELS), 0, 0);
    return `url(${canvas.toDataURL()})`;
  })();
  glyphs.set(name, made);
  return made;
}
