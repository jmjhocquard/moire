import { outline, simplify } from './contour';
import { bend, isCells, onPlate, phaseOf, reflect, toneAt, turnsOf, weightAt } from './field';
import { inkOn, slipOf } from './paint';
import type { Scene, ScenePlate } from './resolve';

/** Units per step of the numbers written to the file. */
const PRECISION = 0.05;
const TOLERANCE = 0.06;
const MIN_STEP = 0.8;
const MAX_STEP = 2.5;
/** Neighboring colors overlap by this share of a tone step, so no gap shows between them. */
const TRAP = 0.06;
const BLEND_MODES = ['normal', 'multiply', 'screen', 'difference'];

interface Samples {
  /** Corner of the first sample, in units. */
  left: number;
  top: number;
  step: number;
  columns: number;
  rows: number;
  /** Position on the plate, in repeats. */
  x: Float32Array;
  y: Float32Array;
  height: Float32Array;
}

/** Units between repeats, for patterns whose pitch does not say it. */
function repeatOf(plate: ScenePlate): number {
  if (plate.pattern === 4 || plate.pattern === 14) return 1500 / plate.count;
  if (plate.pattern === 9) return 600 / plate.count;
  if (plate.pattern === 10 || plate.pattern === 11) {
    return (plate.pitch * 2) / (plate.pattern === 10 ? plate.count : plate.depth);
  }
  return plate.pitch;
}

function sample(scene: Scene, plate: ScenePlate, width: number, height: number): Samples {
  // Several samples across the thinnest regular feature. Squeezed areas share the lower limit.
  const share = Math.max(0.15, plate.weight - Math.abs(plate.swell) / 2);
  const small = plate.pattern >= 12 ? 0.5 : 1;
  const thinnest = repeatOf(plate) * share * small * scene.zoom;
  const step = Math.min(MAX_STEP, Math.max(MIN_STEP, thinnest / 4));
  // One extra sample on every side, always outside, closes the outlines beyond the sheet.
  const columns = Math.ceil(width / step) + 3;
  const rows = Math.ceil(height / step) + 3;
  const x = new Float32Array(columns * rows);
  const y = new Float32Array(columns * rows);
  const heights = new Float32Array(columns * rows);
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  const spot = { x: 0, y: 0 };
  for (let row = 0, i = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++, i++) {
      const px = (column - 1) * step - width / 2;
      const py = (row - 1) * step - height / 2;
      reflect(scene, px, py, spot);
      bend(scene, spot.x, spot.y, bent);
      onPlate(plate, spot.x, spot.y, bent, point);
      x[i] = point.x;
      y[i] = point.y;
      heights[i] = bent.height;
    }
  }
  const [left, top] = [-width / 2 - step, -height / 2 - step];
  return { left, top, step, columns, rows, x, y, height: heights };
}

const at = (list: Float32Array, i: number) => list[i] as number;

/** Mark the samples a color covers, then find its outlines. */
type Shape = (ink: number) => {
  covers: (i: number) => boolean;
  cross: (inner: number, outer: number) => number;
};

function stripes(scene: Scene, plate: ScenePlate, samples: Samples): Shape {
  const { x, y, height } = samples;
  const count = plate.inks.length;
  const turns = plate.byForm ? 1 : count;
  const wraps = turnsOf(plate);
  const phase = Float32Array.from(x, (px, i) => phaseOf(plate, px, at(y, i), at(height, i)));
  const tone = Float32Array.from(height, (h) => toneAt(scene, plate, h));
  const hub = plate.hub / plate.pitch;
  const radius = (i: number) => Math.hypot(at(x, i), at(y, i));
  const share = (from: number, to: number, target: number) =>
    from === to ? 0.5 : Math.min(1, Math.max(0, (target - from) / (to - from)));

  return (ink) => {
    const offset = (i: number) => {
      const from = at(phase, i) - (plate.byForm ? 0 : ink);
      return from - turns * Math.round(from / turns);
    };
    // Full stripes in several colors meet exactly, so let each one spread a little.
    const half = (i: number) => {
      const w = weightAt(plate, at(height, i));
      return w / 2 + (w > 0.995 && count > 1 && !plate.byForm ? 0.004 : 0);
    };
    const low = ink === 0 ? Number.NEGATIVE_INFINITY : ink - TRAP;
    const high = ink === count - 1 ? Number.POSITIVE_INFINITY : ink + 1 + TRAP;
    const inBand = (i: number) => !plate.byForm || (at(tone, i) >= low && at(tone, i) < high);
    return {
      covers: (i) => {
        const w = half(i);
        // At full weight a single color has no gaps left.
        if (!(w >= turns / 2 || Math.abs(offset(i)) < w) || w <= 0) return false;
        return inBand(i) && (hub === 0 || radius(i) > hub);
      },
      cross: (a, b) => {
        let nearest = 1;
        const wa = half(a);
        const wb = half(b);
        const from = offset(a);
        let change = at(phase, b) - at(phase, a);
        if (wraps) change -= wraps * Math.round(change / wraps);
        // The edge of the stripe, moving as its width changes from one sample to the next.
        const side = change > 0 ? 1 : -1;
        const closing = change * side - (wb - wa);
        if (wa < turns / 2 && closing > 0) {
          const edge = (wa - from * side) / closing;
          if (edge < nearest) nearest = Math.max(0, edge);
        }
        if (plate.byForm && !inBand(b)) {
          const edge = at(tone, b) < low ? low : high;
          nearest = Math.min(nearest, share(at(tone, a), at(tone, b), edge));
        }
        if (hub > 0 && radius(b) <= hub) {
          nearest = Math.min(nearest, share(radius(a), radius(b), hub));
        }
        return nearest;
      },
    };
  };
}

/** Separate shapes: which ink is where decides the outline, found by halving the step across it. */
function cells(scene: Scene, plate: ScenePlate, { x, y }: Samples): Shape {
  const point = { x: 0, y: 0 };
  const inks = Int8Array.from(x, (px, i) => {
    point.x = px;
    point.y = at(y, i);
    return inkOn(scene, plate, point, 0);
  });
  return (ink) => ({
    covers: (i) => inks[i] === ink,
    cross: (a, b) => {
      let inside = 0;
      let outside = 1;
      for (let i = 0; i < 7; i++) {
        const middle = (inside + outside) / 2;
        point.x = at(x, a) + (at(x, b) - at(x, a)) * middle;
        point.y = at(y, a) + (at(y, b) - at(y, a)) * middle;
        if (inkOn(scene, plate, point, 0) === ink) inside = middle;
        else outside = middle;
      }
      return (inside + outside) / 2;
    },
  });
}

function pathData(loops: Float64Array[], step: number): string {
  const scale = step / PRECISION;
  const parts: string[] = [];
  for (const loop of loops) {
    const points = simplify(loop, TOLERANCE / step);
    if (points.length < 6) continue;
    let lastX = 0;
    let lastY = 0;
    for (let i = 0; i < points.length; i += 2) {
      const x = Math.round((points[i] as number) * scale);
      const y = Math.round((points[i + 1] as number) * scale);
      if (i === 0) parts.push(`M${x} ${y}l`);
      else if (x !== lastX || y !== lastY) {
        const dy = y - lastY;
        parts.push(`${i > 2 ? ' ' : ''}${x - lastX}${dy < 0 ? '' : ' '}${dy}`);
      }
      lastX = x;
      lastY = y;
    }
    parts.push('z');
  }
  return parts.join('');
}

type Paint = (color: string) => string;

function platePaths(scene: Scene, plate: ScenePlate, samples: Samples, paint: Paint): string {
  const { columns, rows, step } = samples;
  const shape = (isCells(plate) ? cells : stripes)(scene, plate, samples);
  const inside = new Uint8Array(columns * rows);
  const paths = plate.inks.map((color, ink) => {
    const { covers, cross } = shape(ink);
    inside.fill(0);
    for (let row = 1; row < rows - 1; row++) {
      for (let i = row * columns + 1, end = i + columns - 2; i < end; i++) {
        if (covers(i)) inside[i] = 1;
      }
    }
    const data = pathData(outline({ columns, rows, inside, cross }), step);
    return data && `<path fill="${paint(color)}" d="${data}"/>`;
  });
  const blend = plate.blend ? ` style="mix-blend-mode:${BLEND_MODES[plate.blend]}"` : '';
  return `<g${blend}><g transform="translate(${samples.left} ${samples.top}) scale(${PRECISION})">${paths.join('')}</g></g>`;
}

const MASKS = [0xff0000, 0x00ff00, 0x0000ff];

/** The artwork as filled outlines, traced from the same arithmetic the screen uses. */
export function toSvg(scene: Scene, width: number, height: number, title: string): string {
  const name = title.replace(/[<>&]/g, '');
  const box = `${-width / 2} ${-height / 2} ${width} ${height}`;
  const samples = scene.plates.map((plate) => sample(scene, plate, width, height));
  const sheet = (slip: number, paint: Paint) => {
    const plates = scene.plates.map((plate, i) => {
      const slipped = slip ? { ...plate, shift: plate.shift + slip } : plate;
      return platePaths(scene, slipped, samples[i] as Samples, paint);
    });
    return `<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" fill="${paint(scene.ground)}"/>${plates.join('')}`;
  };
  // Red, green and blue are printed apart as three sheets of light, added up with Screen.
  const channels = MASKS.map((mask, channel) => {
    const only: Paint = (color) =>
      `#${(Number.parseInt(color.slice(1), 16) & mask).toString(16).padStart(6, '0')}`;
    return `<g style="isolation:isolate;mix-blend-mode:screen">${sheet(slipOf(scene, channel), only)}</g>`;
  });
  const content = scene.split > 0 ? channels.join('') : sheet(0, (color) => color);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}"><title>${name}</title>${content}</svg>\n`;
}
