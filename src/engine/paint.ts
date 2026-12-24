import { type Rgb, toRgb } from './color';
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

const wrap = (index: number, count: number) => ((index % count) + count) % count;

/** The ink a plate leaves at a point of the sheet, or null where it leaves none. */
export function inkAt(scene: Scene, plate: ScenePlate, x: number, y: number): string | null {
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  bend(scene, x, y, bent);
  onPlate(plate, x, y, bent, point);
  const count = plate.inks.length;
  const inkOf = (turn: number, height: number) =>
    plate.inks[
      plate.byForm ? Math.floor(toneAt(scene, plate, height)) : wrap(turn, count)
    ] as string;
  if (isGrid(plate)) {
    const column = Math.floor(point.x);
    const row = Math.floor(point.y);
    const dx = Math.abs(point.x - column - 0.5);
    const dy = Math.abs(point.y - row - 0.5);
    const height = restingHeight(scene, plate, column, row);
    const reach = weightAt(plate, height) / 2;
    if (plate.pattern === 6) {
      return Math.hypot(dx, dy) < reach ? inkOf(column + row, height) : null;
    }
    if ((column + row) % 2 !== 0 || Math.max(dx, dy) >= reach) return null;
    return inkOf((column + row) / 2, height);
  }
  const phase = phaseOf(plate, point.x, point.y);
  const nearest = Math.round(phase);
  if (Math.abs(phase - nearest) >= weightAt(plate, bent.height) / 2) return null;
  const hub = plate.pattern === 4 ? (HUB_PITCH * plate.arms) / (Math.PI * 2 * plate.pitch) : 0;
  if (Math.hypot(point.x, point.y) < hub) return null;
  return inkOf(nearest, bent.height);
}

function press(blend: number, below: number, above: number): number {
  if (blend === 0) return above;
  if (blend === 1) return below * above;
  if (blend === 2) return 1 - (1 - below) * (1 - above);
  return Math.abs(below - above);
}

/** The color at one point of the sheet, without smoothing: what the shader averages. */
export function paint(scene: Scene, x: number, y: number): Rgb {
  let sheet = toRgb(scene.ground);
  for (const plate of scene.plates) {
    const ink = inkAt(scene, plate, x, y);
    if (!ink) continue;
    const above = toRgb(ink);
    sheet = sheet.map((below, i) => press(plate.blend, below, above[i] as number)) as Rgb;
  }
  return sheet;
}
