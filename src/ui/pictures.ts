import type { Composition, FormKind, Pattern, Plate } from '../engine/composition';
import { drawSvg, traceSvg } from '../engine/export';
import { centered, createRenderer, type Renderer } from '../engine/renderer';
import { buildScene } from '../engine/resolve';
import { FIRST } from '../engine/studies';

/** Small pictures share one hidden canvas and are drawn one per frame, so the page stays smooth. */
let shared: { canvas: HTMLCanvasElement; renderer: Renderer | null } | undefined;
const urgent: (() => Promise<void>)[] = [];
const patient: (() => Promise<void>)[] = [];
let working = false;

function studio() {
  if (!shared) {
    const canvas = document.createElement('canvas');
    shared = { canvas, renderer: createRenderer(canvas, false) };
    canvas.addEventListener('webglcontextlost', () => {
      shared = undefined;
    });
  }
  return shared;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function work(): Promise<void> {
  if (working) return;
  working = true;
  for (let job = next(); job; job = next()) {
    await nextFrame();
    await job();
  }
  working = false;
}

const next = () => urgent.shift() ?? patient.shift();

/**
 * Draw a composition onto a small canvas. `zoom` above 1 shows less of the sheet, larger. Pictures
 * that controls depend on go first.
 */
export function drawPicture(
  target: HTMLCanvasElement,
  composition: Composition,
  zoom = 1,
  first = false,
): Promise<void> {
  const { width, height } = target;
  const draw = async (retry = true): Promise<void> => {
    const context = target.getContext('2d');
    if (!context) return;
    const { canvas, renderer } = studio();
    if (!renderer) {
      const svg = await traceSvg(composition, width / height, '');
      const [w, h] = [width * zoom, height * zoom];
      context.setTransform(1, 0, 0, 1, (width - w) / 2, (height - h) / 2);
      await drawSvg(context, svg, w, h);
      return;
    }
    canvas.width = width;
    canvas.height = height;
    const view = centered(width, height, 4);
    const scale = view.scale / zoom;
    const part = { ...view, scale, left: (-width * scale) / 2, top: (-height * scale) / 2 };
    renderer.draw(buildScene(composition), part);
    // Copying waits for the drawing, and would freeze the page for as long as that takes.
    await renderer.finished();
    if (renderer.isLost()) {
      if (shared?.renderer === renderer) shared = undefined;
      if (!retry) throw new Error('The drawing context was lost');
      await draw(false);
      return;
    }
    context.drawImage(canvas, 0, 0);
  };
  return new Promise((resolve, reject) => {
    (first ? urgent : patient).push(() => draw().then(resolve, reject));
    work();
  });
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
const GLYPH_PIXELS = 96;
const glyphs = new Map<string, Promise<string>>();

/** A form or pattern as a mask image, so that style sheets can color it. */
export function glyph(name: FormKind | Pattern): Promise<string> {
  const known = glyphs.get(name);
  if (known) return known;
  const composition =
    name in FORM_GLYPHS ? FORM_GLYPHS[name as FormKind] : PATTERN_GLYPHS[name as Pattern];
  const made = (async () => {
    const canvas = document.createElement('canvas');
    canvas.width = GLYPH_PIXELS;
    canvas.height = GLYPH_PIXELS;
    await drawPicture(canvas, composition, 1, true);
    const context = canvas.getContext('2d');
    if (!context) return '';
    // Turn white on black into opaque on transparent.
    const image = context.getImageData(0, 0, GLYPH_PIXELS, GLYPH_PIXELS);
    for (let i = 0; i < image.data.length; i += 4) image.data[i + 3] = image.data[i] as number;
    context.putImageData(image, 0, 0);
    return `url(${canvas.toDataURL()})`;
  })();
  glyphs.set(name, made);
  return made;
}
