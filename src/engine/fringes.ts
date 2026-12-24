import { type Layer, type Settings, SHEET } from './settings';

export type Fringes =
  | { kind: 'hidden' }
  | { kind: 'match' }
  | { kind: 'varies' }
  | { kind: 'wide' }
  | { kind: 'fine' }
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

/** Describe the fringes two layers produce, in terms a person can act on. */
export function describeFringes({ a, b }: Settings): Fringes {
  if (!a.visible || !b.visible) return { kind: 'hidden' };
  if (a.family === 'rings' || b.family === 'rings') {
    const identical =
      a.family === b.family &&
      a.spacing === b.spacing &&
      a.shiftX === b.shiftX &&
      a.shiftY === b.shiftY;
    return { kind: identical ? 'match' : 'varies' };
  }
  const period = beatPeriod(a.spacing, b.spacing, angleBetween(a, b));
  if (period === Number.POSITIVE_INFINITY) return { kind: 'match' };
  if (period > SHEET) return { kind: 'wide' };
  if (period < 2 * Math.max(a.spacing, b.spacing)) return { kind: 'fine' };
  return { kind: 'period', period };
}
