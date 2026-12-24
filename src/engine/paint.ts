import { type Rgb, toRgb } from './color';
import { SHEET } from './composition';
import {
  bend,
  type Cell,
  cellAt,
  isCells,
  onGrid,
  onPlate,
  type Point,
  phaseOf,
  reflect,
  toneAt,
  weightAt,
} from './field';
import type { Scene, ScenePlate } from './resolve';

const wrap = (index: number, count: number) => ((index % count) + count) % count;

// Reused between calls to spare the garbage collector.
const spotOn: Point = { x: 0, y: 0 };
const cell: Cell = { turn: 0, height: 0, gap: 0 };

/** Which of its inks a plate leaves at a point of the plate, or -1 where it leaves none. */
export function inkOn(scene: Scene, plate: ScenePlate, point: Point, height: number): number {
  const inkOf = (turn: number, at: number) =>
    plate.byForm ? Math.floor(toneAt(scene, plate, at)) : wrap(turn, plate.inks.length);
  if (Math.hypot(point.x, point.y) * plate.pitch < plate.hub) return -1;
  if (isCells(plate)) {
    onGrid(plate, point.x, point.y, spotOn);
    cellAt(scene, plate, spotOn.x, spotOn.y, cell);
    return cell.gap < 0 ? inkOf(cell.turn, cell.height) : -1;
  }
  const phase = phaseOf(plate, point.x, point.y, height);
  const nearest = Math.round(phase);
  const weight = weightAt(plate, height);
  const isInked = weight === 1 || Math.abs(phase - nearest) < weight / 2;
  return isInked ? inkOf(nearest, height) : -1;
}

/** Side of a speck of bare paper, in units. */
export const SPECK = 1.6;
/** Share of the ink that full grain takes away. */
export const BARE = 0.55;

/** The same whole-number hash as in the shader, from 0 to 1. */
function speck(x: number, y: number, plate: number): number {
  let h =
    Math.imul(Math.floor(x / SPECK), 0x8da6b343) ^
    Math.imul(Math.floor(y / SPECK), 0xd8163841) ^
    Math.imul(plate + 1, 0xcb1ab31f);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 16)) >>> 8) / 16777216;
}

function press(blend: number, below: number, above: number): number {
  if (blend === 0) return above;
  if (blend === 1) return below * above;
  if (blend === 2) return 1 - (1 - below) * (1 - above);
  return Math.abs(below - above);
}

/** How far the print of one color channel is shifted, in repeats. */
export const slipOf = (scene: Scene, channel: number) => ((channel - 1) * scene.split) / 2;

/** The color at one point of the sheet, without smoothing: what the shader averages. */
export function paint(scene: Scene, x: number, y: number): Rgb {
  const spot = { x: 0, y: 0 };
  const bent = { x: 0, y: 0, height: 0 };
  const point = { x: 0, y: 0 };
  reflect(scene, x, y, spot);
  bend(scene, spot.x, spot.y, bent);
  const sheet = toRgb(scene.ground);
  scene.plates.forEach((plate, i) => {
    if (scene.grain > 0 && speck(x, y, i) < scene.grain * BARE) return;
    onPlate(plate, spot.x, spot.y, bent, point);
    let ink = -1;
    for (let channel = 0; channel < 3; channel++) {
      if (scene.split > 0) {
        const slipped = { ...plate, shift: plate.shift + slipOf(scene, channel) };
        ink = inkOn(scene, slipped, point, bent.height);
      } else if (channel === 0) ink = inkOn(scene, plate, point, bent.height);
      if (ink < 0) continue;
      const above = toRgb(plate.inks[ink] as string)[channel] as number;
      sheet[channel] = press(plate.blend, sheet[channel] as number, above);
    }
  });
  return sheet;
}

/** A part of the middle of the sheet, as the pixels of a picture. */
export interface Frame {
  width: number;
  height: number;
  /** Above 1 it shows less of the sheet, larger. */
  zoom: number;
  /** Each pixel averages this many samples squared. */
  samples: number;
}

/** Small pictures. For large ones the shader is far quicker, but only with a graphics card. */
export function pixelsOf(scene: Scene, frame: Frame): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, zoom, samples } = frame;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const scale = SHEET / Math.min(width, height) / zoom;
  const step = scale / samples;
  const left = -(width * scale) / 2 + step / 2;
  const top = -(height * scale) / 2 + step / 2;
  const share = 255 / samples ** 2;
  for (let i = 0; i < width * height; i++) {
    const x = left + (i % width) * scale;
    const y = top + Math.floor(i / width) * scale;
    let [red, green, blue] = [0, 0, 0];
    for (let k = 0; k < samples ** 2; k++) {
      const [r, g, b] = paint(scene, x + (k % samples) * step, y + Math.floor(k / samples) * step);
      red += r;
      green += g;
      blue += b;
    }
    pixels[i * 4] = red * share;
    pixels[i * 4 + 1] = green * share;
    pixels[i * 4 + 2] = blue * share;
    pixels[i * 4 + 3] = 255;
  }
  return pixels;
}
