import type { Composition, FormKind, Pattern, Plate } from './composition';
import { pixelsOf } from './paint';
import { buildScene } from './resolve';
import { FIRST } from './studies';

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

/** The picture of every form and pattern, as how much ink lies on each pixel, from 0 to 255. */
export function drawGlyphs(): Map<FormKind | Pattern, Uint8Array> {
  const frame = { width: GLYPH_PIXELS, height: GLYPH_PIXELS, zoom: 1, samples: 3 };
  return new Map(
    Object.entries({ ...FORM_GLYPHS, ...PATTERN_GLYPHS }).map(([name, composition]) => {
      const pixels = pixelsOf(buildScene(composition), frame);
      // White on black, so any of its colors tells.
      return [
        name as FormKind | Pattern,
        Uint8Array.from({ length: pixels.length / 4 }, (_, i) => pixels[i * 4] as number),
      ];
    }),
  );
}
