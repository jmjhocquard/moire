import type { Composition } from './composition';
import { bend, onPlate, type Point, phaseOf } from './field';
import { buildScene, type Scene, type ScenePlate } from './resolve';

const COLUMNS = 15;
const ROWS = 11;

function pointOn(scene: Scene, plate: ScenePlate, x: number, y: number): Point {
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  bend(scene, x, y, bent);
  onPlate(plate, x, y, bent, point);
  return point;
}

/** Which repeats a point falls on. Dots and checks repeat in two directions. */
function phases(scene: Scene, plate: ScenePlate, x: number, y: number): number[] {
  const point = pointOn(scene, plate, x, y);
  if (plate.pattern === 6) return [point.x, point.y];
  if (plate.pattern === 7) return [(point.x + point.y) / 2, (point.x - point.y) / 2];
  return [phaseOf(plate, point.x, point.y)];
}

/** Points spread over the sheet, avoiding the exact center where rings and rays converge. */
function* spots(): Generator<[number, number]> {
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      yield [(column / (COLUMNS - 1) - 0.5) * 1500 + 7, (row / (ROWS - 1) - 0.5) * 960 + 5];
    }
  }
}

/** Phases jump by a whole number where rays and spirals close. */
const wrapped = (change: number) => change - Math.round(change);

/**
 * Typical distance between fringes, in units: the pace at which one plate gains a repeat on the
 * other. Null when one plate is hidden or the plates run in step.
 */
export function fringeSpacing(composition: Composition): number | null {
  const scene = buildScene(composition);
  const [a, b] = scene.plates;
  if (!a || !b) return null;
  const step = 0.5;
  const found: number[] = [];
  for (const [x, y] of spots()) {
    const read = (px: number, py: number) => [phases(scene, a, px, py), phases(scene, b, px, py)];
    const [a0, b0] = read(x, y) as [number[], number[]];
    const [ax, bx] = read(x + step, y) as [number[], number[]];
    const [ay, by] = read(x, y + step) as [number[], number[]];
    let slowest = Number.POSITIVE_INFINITY;
    a0.forEach((a00, i) => {
      b0.forEach((b00, j) => {
        const slope = (p: number[], q: number[], sign: number) =>
          wrapped((p[i] as number) - a00) - sign * wrapped((q[j] as number) - b00);
        for (const sign of [1, -1]) {
          slowest = Math.min(slowest, Math.hypot(slope(ax, bx, sign), slope(ay, by, sign)) / step);
        }
      });
    });
    found.push(1 / Math.max(slowest, 1e-6));
  }
  found.sort((p, q) => p - q);
  const middle = found[found.length >> 1] as number;
  return middle > 2000 ? null : middle;
}

/**
 * Around their centers, spiral arms and rays turn past at any speed, but over too little to count as
 * a flash in WCAG 2.3.1. For a spiral that is a disc smaller than the area it sets. For rays it is
 * where they are finer than 0.1 degrees of view a side, or about 7 units a repeat.
 */
const SPIRAL_EYE = 0.5;
const FINE_RAYS = 7;

function inEye(scene: Scene, plate: ScenePlate, x: number, y: number): boolean {
  if (plate.pattern !== 3 && plate.pattern !== 4) return false;
  const point = pointOn(scene, plate, x, y);
  const reach = Math.hypot(point.x, point.y);
  if (plate.pattern === 3) return reach < SPIRAL_EYE;
  return reach * plate.pitch * Math.PI * 2 < FINE_RAYS * plate.arms;
}

/** The most repeats that pass any one spot, for either plate or their fringes, between two scenes. */
export function sweep(from: Scene, to: Scene): number {
  let most = 0;
  for (const [x, y] of spots()) {
    const changes = from.plates.map((plate, i) => {
      if (inEye(from, plate, x, y)) return [];
      const before = phases(from, plate, x, y);
      return phases(to, to.plates[i] as ScenePlate, x, y).map((after, k) => {
        const change = after - (before[k] as number);
        const turn = plate.pattern === 3 || plate.pattern === 4 ? plate.arms : 0;
        return turn ? change - turn * Math.round(change / turn) : change;
      });
    });
    for (const change of changes.flat()) most = Math.max(most, Math.abs(change));
    for (const a of changes[0] ?? []) {
      for (const b of changes[1] ?? []) most = Math.max(most, Math.abs(a - b));
    }
  }
  return most;
}
