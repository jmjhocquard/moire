import type { Range } from '../engine/composition';

const FINE = 2.4;

/** Where a value sits along a slider, from 0 to 1. */
export function travelOf(value: number, { min, max, scale }: Range): number {
  if (scale === 'log') return Math.log(value / min) / Math.log(max / min);
  if (scale === 'fine') {
    // Equal room on both sides, with most of it for the smallest changes.
    const share = Math.abs(value / max) ** (1 / FINE);
    return 0.5 + (Math.sign(value) * share) / 2;
  }
  return (value - min) / (max - min);
}

/** The value at a place along a slider. */
export function valueAt(travel: number, { min, max, scale }: Range): number {
  const t = Math.min(1, Math.max(0, travel));
  if (scale === 'log') return min * (max / min) ** t;
  if (scale === 'fine') {
    const side = (t - 0.5) * 2;
    return Math.sign(side) * Math.abs(side) ** FINE * max;
  }
  return min + t * (max - min);
}
