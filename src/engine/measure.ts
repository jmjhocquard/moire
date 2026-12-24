import type { Composition, PlateId } from './composition';
import { bend, onGrid, onPlate, type Point, phaseOf, reflect, turnsOf } from './field';
import { buildScene, type Scene, type ScenePlate } from './resolve';

const COLUMNS = 15;
const ROWS = 11;

interface Place extends Point {
  height: number;
}

function placeOn(scene: Scene, plate: ScenePlate, x: number, y: number): Place {
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  reflect(scene, x, y, point);
  const spot = { ...point };
  bend(scene, spot.x, spot.y, bent);
  onPlate(plate, spot.x, spot.y, bent, point);
  return { ...point, height: bent.height };
}

/** Which repeats a point falls on. Separate shapes repeat in two directions. */
function phases(scene: Scene, plate: ScenePlate, x: number, y: number): number[] {
  const { x: px, y: py, height } = placeOn(scene, plate, x, y);
  if (plate.pattern < 6 || (plate.pattern > 7 && plate.pattern < 12)) {
    return [phaseOf(plate, px, py, height)];
  }
  const grid = { x: 0, y: 0 };
  onGrid(plate, px, py, grid);
  const diagonal = plate.pattern === 7 || plate.pattern === 14;
  if (diagonal) return [(grid.x + grid.y) / 2, (grid.x - grid.y) / 2];
  // The corners of cubes lie on three sets of lines.
  if (plate.pattern === 13) return [(grid.y * 2) / 1.5, grid.x / 0.866 + grid.y / 1.5];
  return [grid.x, grid.y];
}

/** After how many repeats a value of `phases` is back where it was, or 0. */
const closesAfter = (plate: ScenePlate) =>
  plate.pattern === 14 ? plate.count / 2 : Math.abs(turnsOf(plate));

/** The step to a phase, without the jump where a circle closes. */
function stepOf(plate: ScenePlate, change: number): number {
  const turn = closesAfter(plate);
  return turn ? change - turn * Math.round(change / turn) : change;
}

/** Points spread over the sheet, avoiding the exact center where rings and rays converge. */
function* spots(): Generator<[number, number]> {
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      yield [(column / (COLUMNS - 1) - 0.5) * 1500 + 7, (row / (ROWS - 1) - 0.5) * 960 + 5];
    }
  }
}

/**
 * Typical distance between fringes, in units: the pace at which one plate gains a repeat on the
 * other. Null when one plate is hidden or the plates run in step.
 */
export function fringeSpacing(
  composition: Composition,
  first: PlateId = 'a',
  second: PlateId = 'b',
): number | null {
  const scene = buildScene(composition);
  const a = scene.plates.find(({ id }) => id === first);
  const b = scene.plates.find(({ id }) => id === second);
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
          stepOf(a, (p[i] as number) - a00) - sign * stepOf(b, (q[j] as number) - b00);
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
/** Many arms meet over a larger disc, still finer than the eye resolves as separate flashes. */
const SPIRAL_CORE = 1 / 24;
const FINE_RAYS = 7;

function inEye(scene: Scene, plate: ScenePlate, x: number, y: number): boolean {
  const turns = closesAfter(plate);
  if (!turns) return false;
  const point = placeOn(scene, plate, x, y);
  const reach = Math.hypot(point.x, point.y);
  if (plate.pattern === 3) return reach < Math.max(SPIRAL_EYE, turns * SPIRAL_CORE);
  return reach * plate.pitch * scene.zoom * Math.PI * 2 < FINE_RAYS * turns;
}

/** Which repeats every plate shows at every spot, so that a scene is only worked out once. */
export interface Mark {
  plates: ScenePlate[];
  spots: { found: number[]; inEye: boolean }[][];
}

export const markOf = (scene: Scene): Mark => ({
  plates: scene.plates,
  spots: Array.from(spots(), ([x, y]) =>
    scene.plates.map((plate) => ({
      found: phases(scene, plate, x, y),
      inEye: inEye(scene, plate, x, y),
    })),
  ),
});

/** The most repeats that pass any one spot, for a plate or for its fringes, between two scenes. */
export const sweep = (from: Scene, to: Scene) => sweepBetween(markOf(from), markOf(to));

export function sweepBetween(from: Mark, to: Mark): number {
  const partners = from.plates.map(({ id }) => to.plates.findIndex((plate) => plate.id === id));
  let most = 0;
  from.spots.forEach((before, spot) => {
    const after = to.spots[spot] as Mark['spots'][number];
    const changes = from.plates.map((plate, i) => {
      const was = before[i];
      const now = after[partners[i] as number];
      if (!was || !now || was.inEye) return [];
      return now.found.map((phase, k) => stepOf(plate, phase - (was.found[k] as number)));
    });
    changes.forEach((own, i) => {
      for (const a of own) {
        most = Math.max(most, Math.abs(a));
        for (const others of changes.slice(i + 1)) {
          for (const b of others) most = Math.max(most, Math.abs(a - b));
        }
      }
    });
  });
  return most;
}
