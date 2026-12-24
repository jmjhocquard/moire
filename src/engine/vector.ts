import { outline, simplify } from './contour';
import {
  bend,
  HUB_PITCH,
  isGrid,
  onPlate,
  phaseOf,
  restingHeight,
  toneAt,
  weightAt,
} from './field';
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
  step: number;
  columns: number;
  rows: number;
  /** Position on the plate, in repeats. */
  x: Float32Array;
  y: Float32Array;
  height: Float32Array;
}

function sample(scene: Scene, plate: ScenePlate, width: number, height: number): Samples {
  // Several samples across the thinnest regular feature. Squeezed areas share the lower limit.
  const thinnest = plate.pitch * Math.max(0.15, plate.weight - Math.abs(plate.swell) / 2);
  const step = Math.min(MAX_STEP, Math.max(MIN_STEP, thinnest / 4));
  // One extra sample on every side, always outside, closes the outlines beyond the sheet.
  const columns = Math.ceil(width / step) + 3;
  const rows = Math.ceil(height / step) + 3;
  const x = new Float32Array(columns * rows);
  const y = new Float32Array(columns * rows);
  const heights = new Float32Array(columns * rows);
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  for (let row = 0, i = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++, i++) {
      const px = (column - 1) * step - width / 2;
      const py = (row - 1) * step - height / 2;
      bend(scene, px, py, bent);
      onPlate(plate, px, py, bent, point);
      x[i] = point.x;
      y[i] = point.y;
      heights[i] = bent.height;
    }
  }
  return { step, columns, rows, x, y, height: heights };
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
  const wraps = plate.pattern === 3 || plate.pattern === 4 ? plate.arms : 0;
  const phase = Float32Array.from(x, (px, i) => phaseOf(plate, px, at(y, i)));
  const tone = Float32Array.from(height, (h) => toneAt(scene, plate, h));
  const hub = plate.pattern === 4 ? (HUB_PITCH * plate.arms) / (Math.PI * 2 * plate.pitch) : 0;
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

function cells(scene: Scene, plate: ScenePlate, { x, y }: Samples): Shape {
  const known = new Map<number, { reach: number; ink: number }>();
  const dots = plate.pattern === 6;
  const cellOf = (i: number) => {
    const column = Math.floor(at(x, i));
    const row = Math.floor(at(y, i));
    const key = (column + 4096) * 8192 + row + 4096;
    let cell = known.get(key);
    if (!cell) {
      const height = restingHeight(scene, plate, column, row);
      const empty = !dots && (column + row) % 2 !== 0;
      const turn = dots ? column + row : (column + row) / 2;
      const count = plate.inks.length;
      cell = {
        reach: empty ? 0 : weightAt(plate, height) / 2,
        ink: plate.byForm
          ? Math.floor(toneAt(scene, plate, height))
          : ((turn % count) + count) % count,
      };
      known.set(key, cell);
    }
    return cell;
  };
  /** Distance from the edge of the shape around `from`, seen from `i`. Positive inside. */
  const depth = (from: number, i: number) => {
    const dx = Math.abs(at(x, i) - Math.floor(at(x, from)) - 0.5);
    const dy = Math.abs(at(y, i) - Math.floor(at(y, from)) - 0.5);
    return cellOf(from).reach - (dots ? Math.hypot(dx, dy) : Math.max(dx, dy));
  };
  return (ink) => ({
    covers: (i) => cellOf(i).ink === ink && depth(i, i) > 0,
    cross: (a, b) => {
      const inner = depth(a, a);
      const outer = depth(a, b);
      return outer >= 0 ? 1 : inner / (inner - outer);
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

function platePaths(scene: Scene, plate: ScenePlate, width: number, height: number): string {
  const samples = sample(scene, plate, width, height);
  const { columns, rows, step } = samples;
  const shape = (isGrid(plate) ? cells : stripes)(scene, plate, samples);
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
    return data && `<path fill="${color}" d="${data}"/>`;
  });
  const left = -width / 2 - step;
  const top = -height / 2 - step;
  const blend = plate.blend ? ` style="mix-blend-mode:${BLEND_MODES[plate.blend]}"` : '';
  return `<g id="plate-${plate.id}"${blend}><g transform="translate(${left} ${top}) scale(${PRECISION})">${paths.join('')}</g></g>`;
}

/** The artwork as filled outlines, traced from the same arithmetic the screen uses. */
export function toSvg(scene: Scene, width: number, height: number, title: string): string {
  const name = title.replace(/[<>&]/g, '');
  const box = `${-width / 2} ${-height / 2} ${width} ${height}`;
  const plates = scene.plates.map((plate) => platePaths(scene, plate, width, height));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}"><title>${name}</title><rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" fill="${scene.ground}"/>${plates.join('')}</svg>\n`;
}
