import { type Layer, type Settings, SHEET } from './settings';

export type Fringes =
  | { kind: 'hidden' }
  /** Two identical sets of rings. */
  | { kind: 'coincide' }
  /** Equal spacing and rotation. */
  | { kind: 'match' }
  | { kind: 'varies' }
  | { kind: 'wide' }
  | { kind: 'none' }
  | { kind: 'period'; period: number };

/**
 * Distance between fringes made by two gratings, from the difference of their frequency vectors:
 * P = p1 p2 / sqrt(p1^2 + p2^2 - 2 p1 p2 cos t).
 */
export function beatPeriod(p1: number, p2: number, degrees: number): number {
  const cos = Math.cos((degrees * Math.PI) / 180);
  const difference = Math.sqrt(Math.max(0, p1 * p1 + p2 * p2 - 2 * p1 * p2 * cos));
  return difference < 1e-9 ? Number.POSITIVE_INFINITY : (p1 * p2) / difference;
}

/** Smallest angle between two layers, given that dots look alike every 90 degrees and lines every 180. */
export function angleBetween(a: Layer, b: Layer): number {
  const symmetry = a.family === 'dots' || b.family === 'dots' ? 90 : 180;
  const turn = Math.abs(a.rotation - b.rotation) % symmetry;
  return Math.min(turn, symmetry - turn);
}

/**
 * Strongest repeats of a grating or dot grid, as frequency vectors: once and twice across the lines,
 * and for dots also along the diagonals.
 */
function frequencies(layer: Layer): [number, number][] {
  const orders = layer.family === 'dots' ? DOT_ORDERS : LINE_ORDERS;
  const angle = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(angle) / layer.spacing;
  const sin = Math.sin(angle) / layer.spacing;
  return orders.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
}

const LINE_ORDERS = [
  [0, 1],
  [0, 2],
] as const;
const DOT_ORDERS = [...LINE_ORDERS, [1, 0], [2, 0], [1, 1], [1, -1]] as const;

/** Widest fringe between the finer repeats of two layers, or 0 if none fits on the sheet. */
function harmonicPeriod(a: Layer, b: Layer): number {
  let widest = 0;
  for (const [ax, ay] of frequencies(a)) {
    for (const [bx, by] of frequencies(b)) {
      for (const sign of [1, -1]) {
        const period = 1 / Math.hypot(ax - sign * bx, ay - sign * by);
        if (period <= SHEET && period > widest) widest = period;
      }
    }
  }
  return widest;
}

/** Describe the fringes two layers produce, in terms a person can act on. */
export function describeFringes({ a, b }: Settings): Fringes {
  if (!a.visible || !b.visible) return { kind: 'hidden' };
  if (a.family === 'rings' || b.family === 'rings') {
    const identical =
      a.family === b.family &&
      a.spacing === b.spacing &&
      a.shiftX === b.shiftX &&
      a.shiftY === b.shiftY;
    return { kind: identical ? 'coincide' : 'varies' };
  }
  const legible = 2 * Math.max(a.spacing, b.spacing);
  const period = beatPeriod(a.spacing, b.spacing, angleBetween(a, b));
  if (period === Number.POSITIVE_INFINITY) return { kind: 'match' };
  if (period > SHEET) return { kind: 'wide' };
  if (period >= legible) return { kind: 'period', period };
  const harmonic = harmonicPeriod(a, b);
  return harmonic >= legible ? { kind: 'period', period: harmonic } : { kind: 'none' };
}
