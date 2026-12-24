import { SHEET } from './composition';
import type { Scene, ScenePlate } from './resolve';

/**
 * The arithmetic of the artwork: how the form bends the sheet, and what each plate prints at a point.
 * `shader.ts` holds the same functions under the same names. A test compares the two.
 */

const TAU = Math.PI * 2;
/** Half the width of a hexagon of cubes, in repeats. */
const HEX = Math.sqrt(3) / 2;

/** Displacement and height at a point. Reused between calls to spare the garbage collector. */
export interface Bend {
  x: number;
  y: number;
  height: number;
}

const { sin, cos, tanh, exp, hypot, asin, sqrt, abs, floor, min, max } = Math;
const clamp = (value: number, low: number, high: number) => min(high, max(low, value));
const fract = (value: number) => value - floor(value);
const at = (list: Float32Array, index: number) => list[index] as number;

function wave(s: Scene, y: number, out: Bend): void {
  const squeeze = 3 * s.detail;
  const width = 0.55 * s.size;
  const t = tanh(y / width);
  const phase = (TAU * (y + squeeze * width * t)) / s.size + s.time;
  out.x = (s.amount * s.size * 0.35 * sin(phase)) / (1 + squeeze * (1 - t * t)) ** 0.8;
  out.y = 0;
  out.height = cos(phase);
}

/** Three sines from the scene's set, starting at `first`. */
function swell(s: Scene, first: number, x: number, y: number): number {
  let sum = 0;
  for (let i = first * 4; i < first * 4 + 12; i += 4) {
    sum +=
      at(s.sines, i + 3) *
      sin(TAU * (at(s.sines, i) * x + at(s.sines, i + 1) * y) + at(s.sines, i + 2));
  }
  return sum;
}

function silk(s: Scene, x: number, y: number, out: Bend): void {
  const u = x / s.size;
  const v = y / s.size;
  const u2 = u + s.detail * 0.6 * swell(s, 0, u, v);
  const v2 = v + s.detail * 0.6 * swell(s, 3, u, v);
  const across = swell(s, 6, u2, v2);
  out.x = s.amount * s.size * 0.35 * across;
  out.y = s.amount * s.size * 0.35 * swell(s, 9, u2, v2);
  out.height = across;
}

function lens(s: Scene, x: number, y: number, out: Bend): void {
  const a = s.amount * 0.95;
  for (let i = 0; i < s.bodyCount; i++) {
    const radius = at(s.bodies, i * 3 + 2);
    const qx = (x - at(s.bodies, i * 3)) / radius;
    const qy = (y - at(s.bodies, i * 3 + 1)) / radius;
    const r = hypot(qx, qy);
    if (r >= 1) continue;
    const curved = a > 0 ? (asin(r) * 2) / Math.PI : sin((r * Math.PI) / 2);
    const swollen = (r + (curved - r) * abs(a)) * (1 - 0.5 * max(a, 0) * (1 - r * r));
    const move = (swollen / max(r, 1e-4) - 1) * radius;
    out.x = qx * move;
    out.y = qy * move;
    // How squarely the surface faces a light in the direction of the turn.
    const facing = (qx * s.cos + qy * s.sin) * (a < 0 ? -0.8 : 0.8) + 0.6 * sqrt(1 - r * r);
    out.height = facing * min(1, (1 - r) * 12);
    return;
  }
}

function fold(s: Scene, x: number, out: Bend): void {
  const depth = s.amount > 0 ? s.amount * 3.5 : s.amount * 0.85;
  for (let i = 0; i < s.bodyCount; i++) {
    const t = tanh((x - at(s.bodies, i * 3)) / s.size);
    out.x += depth * s.size * t;
    out.height -= 1 - t * t;
  }
}

function twist(s: Scene, x: number, y: number, out: Bend): void {
  const turn = s.amount * Math.PI * (1 - 0.12 * (1 - cos(s.time)));
  for (let i = 0; i < s.bodyCount; i++) {
    const qx = x - at(s.bodies, i * 3);
    const qy = y - at(s.bodies, i * 3 + 1);
    const near = exp(-(qx * qx + qy * qy) / (s.size * s.size));
    const angle = turn * at(s.bodies, i * 3 + 2) * near;
    out.x += qx * cos(angle) - qy * sin(angle) - qx;
    out.y += qx * sin(angle) + qy * cos(angle) - qy;
    out.height += near;
  }
}

function ripple(s: Scene, x: number, y: number, out: Bend): void {
  for (let i = 0; i < s.bodyCount; i++) {
    const qx = x - at(s.bodies, i * 3);
    const qy = y - at(s.bodies, i * 3 + 1);
    const r = hypot(qx, qy);
    const fade = 1 / (1 + r / (s.size * 5));
    const phase = (TAU * r) / s.size - s.time;
    const reach = (s.amount * s.size * 0.25 * sin(phase) * fade) / (r + s.size * 0.25);
    out.x += qx * reach;
    out.y += qy * reach;
    out.height += (cos(phase) * fade) / sqrt(s.bodyCount);
  }
}

function well(s: Scene, x: number, y: number, out: Bend): void {
  const depth = (s.amount > 0 ? s.amount * 2.5 : s.amount * 0.9) * (1 - 0.1 * (1 - cos(s.time)));
  for (let i = 0; i < s.bodyCount; i++) {
    const qx = x - at(s.bodies, i * 3);
    const qy = y - at(s.bodies, i * 3 + 1);
    const r = hypot(qx, qy);
    const near = exp(-r / s.size);
    const reach = (depth * s.size * (1 - near)) / max(r, 1e-3);
    out.x += qx * reach;
    out.y += qy * reach;
    out.height += near;
  }
}

/** The sheet displaced by its own currents, three times over, until they curl. */
function marble(s: Scene, x: number, y: number, out: Bend): void {
  const u = x / s.size;
  const v = y / s.size;
  let u2 = u;
  let v2 = v;
  for (let i = 0; i < 3; i++) {
    const across = swell(s, 0, u2, v2);
    const down = swell(s, 3, u2, v2);
    u2 = u + s.detail * 0.8 * across;
    v2 = v + s.detail * 0.8 * down;
  }
  const height = swell(s, 6, u2, v2);
  out.x = s.amount * s.size * 0.4 * height;
  out.y = s.amount * s.size * 0.4 * swell(s, 9, u2, v2);
  out.height = height;
}

/** Bumps where evenly spread waves meet. */
function lattice(s: Scene, x: number, y: number, out: Bend): void {
  for (let i = 0; i < s.bodyCount * 4; i += 4) {
    const dx = at(s.sines, i);
    const dy = at(s.sines, i + 1);
    const phase = (TAU * (dx * x + dy * y)) / s.size + at(s.sines, i + 2);
    const push = s.amount * s.size * 0.6 * at(s.sines, i + 3) * sin(phase);
    out.x += dx * push;
    out.y += dy * push;
    out.height += cos(phase) * at(s.sines, i + 3);
  }
}

/** A floor and a ceiling that meet far away. `size` is how gently they do. */
function horizon(s: Scene, x: number, y: number, out: Bend): void {
  const near = sqrt(y * y + s.size * s.size);
  const far = (SHEET / 2 + s.size) / near;
  const sway = 0.15 * s.size * sin(s.time) * (far - 1);
  out.x = s.amount * (x * (far - 1) + sway);
  out.y = s.amount * ((SHEET / 2) * (far - 1) - y);
  out.height = 1 - (2 * s.size) / near;
}

/** Where a point of the picture lies on the sheet, folded into one wedge if there are mirrors. */
export function reflect(s: Scene, px: number, py: number, out: Point): void {
  const x = (px * s.viewCos + py * s.viewSin) / s.zoom;
  const y = (py * s.viewCos - px * s.viewSin) / s.zoom;
  out.x = x;
  out.y = y;
  if (s.mirror === 0) return;
  const wedge = Math.PI / s.mirror;
  const turned = Math.atan2(x, -y) + wedge;
  const angle = abs(turned - 2 * wedge * floor(turned / (2 * wedge)) - wedge);
  const r = hypot(x, y);
  out.x = r * sin(angle);
  out.y = -r * cos(angle);
}

/** Whether a form has a direction of its own. The others place round bodies on the sheet. */
const isTurned = (form: number) => form === 1 || form === 2 || form === 4 || form >= 8;

/** Order follows FORMS. */
export function bend(s: Scene, px: number, py: number, out: Bend): void {
  out.x = 0;
  out.y = 0;
  out.height = 0;
  if (isTurned(s.form)) {
    const dx = px - s.x;
    const dy = py - s.y;
    const x = dx * s.cos + dy * s.sin;
    const y = dy * s.cos - dx * s.sin;
    if (s.form === 1) wave(s, y, out);
    else if (s.form === 2) silk(s, x, y, out);
    else if (s.form === 4) fold(s, x, out);
    else if (s.form === 8) marble(s, x, y, out);
    else if (s.form === 9) lattice(s, x, y, out);
    else horizon(s, x, y, out);
    const across = out.x;
    out.x = across * s.cos - out.y * s.sin;
    out.y = across * s.sin + out.y * s.cos;
  } else if (s.form === 3) lens(s, px, py, out);
  else if (s.form === 5) twist(s, px, py, out);
  else if (s.form === 6) ripple(s, px, py, out);
  else if (s.form === 7) well(s, px, py, out);
  out.height = clamp(out.height, -1, 1);
}

/** Patterns of separate shapes, as opposed to stripes. Order follows PATTERNS. */
export const isCells = ({ pattern }: ScenePlate) => pattern === 6 || pattern === 7 || pattern >= 12;

/** Packs repeats closer from the center outwards. */
export function grade({ growth, scale }: ScenePlate, v: number): number {
  if (growth === 0) return v;
  return (Math.sign(v) * scale * (exp(growth * abs(v)) - 1)) / growth;
}

/** The place that `grade` moves to `u`. */
function ungrade({ growth, scale }: ScenePlate, u: number): number {
  if (growth === 0) return u;
  return (Math.sign(u) * Math.log(max(1 + (abs(u) * growth) / scale, 1e-4))) / growth;
}

/** Repeats around the center, after which the phase of a pattern that turns has closed. */
export const turnsOf = (plate: ScenePlate) =>
  plate.pattern === 3 || plate.pattern === 4 ? plate.count : 0;

/** Distance to the center of a frame with straight sides. */
function framed(x: number, y: number, sides: number): number {
  if (sides === 4) return max(abs(x), abs(y));
  const sector = TAU / sides;
  const angle = Math.atan2(x, -y) + sector / 2;
  return hypot(x, y) * cos(angle - sector * floor(angle / sector) - sector / 2);
}

/** Where a sum of waves ranks among all the values it takes, from 0 to 1. */
function rank(plate: ScenePlate, x: number, y: number): number {
  let sum = 0;
  for (let i = 0; i < plate.waveCount * 3; i += 3) {
    const along = at(plate.waves, i) * x + at(plate.waves, i + 1) * y;
    sum += cos(TAU * along + at(plate.waves, i + 2));
  }
  // The logistic curve stays within 0.01 of the normal distribution.
  return 1 / (1 + exp(-1.702 * sum * sqrt(2 / plate.waveCount)));
}

/** Which repeat a point falls on, for patterns made of stripes. */
export function phaseOf(plate: ScenePlate, x: number, y: number, height: number): number {
  const { count, depth, shift } = plate;
  switch (plate.pattern) {
    case 0:
      return grade(plate, y) + shift;
    case 1:
      return grade(plate, y) + depth * count * abs(fract(x / count) - 0.5) + shift;
    case 2:
      return grade(plate, hypot(x, y)) - shift;
    case 3:
      return grade(plate, hypot(x, y)) + (Math.atan2(y, x) / TAU) * count - shift;
    case 4:
      return (Math.atan2(y, x) / TAU) * count - shift;
    case 5:
      return grade(plate, framed(x, y, count)) - shift;
    case 8:
      return grade(plate, hypot(x, y) / (1 + depth * cos(count * Math.atan2(y, x)))) - shift;
    case 9:
      // Level ground lies in the middle of a level, never on the border between two.
      return height * 0.5 * count - shift;
    case 10:
      return count * 0.5 * (1 - rank(plate, x, y)) - shift;
    default:
      return depth * 0.5 * (1 - rank(plate, x, y)) - shift;
  }
}

export function weightAt(plate: ScenePlate, height: number): number {
  return clamp(plate.weight + plate.swell * height, 0, 1);
}

/** Position among the inks when they follow the form, before rounding down to a step. */
export function toneAt(s: Scene, plate: ScenePlate, height: number): number {
  return clamp(s.toneBase + s.toneScale * height, 0, 0.9999) * plate.inks.length;
}

export interface Point {
  x: number;
  y: number;
}

/** Where a point of the sheet falls on a plate, in repeats from the plate's own center. */
export function onPlate(plate: ScenePlate, x: number, y: number, bent: Bend, out: Point): void {
  const dx = x + plate.follow * bent.x - plate.x;
  const dy = y + plate.follow * bent.y - plate.y;
  out.x = (dx * plate.cos + dy * plate.sin) / plate.pitch;
  out.y = (dy * plate.cos - dx * plate.sin) / plate.pitch;
}

/** Where a point of the plate falls on its grid of cells. */
export function onGrid(plate: ScenePlate, x: number, y: number, out: Point): void {
  if (plate.pattern === 14) {
    out.x = (Math.atan2(y, x) / TAU) * plate.count;
    out.y = (-Math.log(max(hypot(x, y) * plate.pitch, 1e-3)) / TAU) * plate.count + plate.shift;
  } else if (plate.pattern === 13) {
    out.x = x;
    out.y = y + plate.shift * 1.5;
  } else {
    out.x = grade(plate, x);
    out.y = grade(plate, y) + plate.shift;
  }
}

const rest: Bend = { x: 0, y: 0, height: 0 };

/** Height of the form where the center of a cell rests. `x` and `y` are on the grid. */
function restingHeight(s: Scene, plate: ScenePlate, gridX: number, gridY: number): number {
  let x: number;
  let y: number;
  if (plate.pattern === 14) {
    const angle = (gridX * TAU) / plate.count;
    const r = exp(((plate.shift - gridY) * TAU) / plate.count) / plate.pitch;
    x = r * cos(angle);
    y = r * sin(angle);
  } else if (plate.pattern === 13) {
    x = gridX;
    y = gridY - plate.shift * 1.5;
  } else {
    x = ungrade(plate, gridX);
    y = ungrade(plate, gridY - plate.shift);
  }
  x *= plate.pitch;
  y *= plate.pitch;
  bend(s, plate.x + x * plate.cos - y * plate.sin, plate.y + x * plate.sin + y * plate.cos, rest);
  return rest.height;
}

/** One dot, check, needle or face of a cube. */
export interface Cell {
  /** Counts up by one from ink to ink. */
  turn: number;
  height: number;
  /** Distance to the edge of the shape, in repeats. Negative inside. */
  gap: number;
}

const EMPTY = 9;

/** The cell a point of the grid falls in, and how far it is from the shape there. */
export function cellAt(s: Scene, plate: ScenePlate, x: number, y: number, out: Cell): void {
  if (plate.pattern === 13) {
    cubeAt(s, plate, x, y, out);
    return;
  }
  const column = floor(x);
  const row = floor(y);
  const dx = x - column - 0.5;
  const dy = y - row - 0.5;
  const sum = column + row;
  out.turn = plate.pattern === 7 ? sum / 2 : plate.pattern === 14 ? row : sum;
  if ((plate.pattern === 7 || plate.pattern === 14) && sum - 2 * floor(sum / 2) > 0.5) {
    out.gap = EMPTY;
    out.height = 0;
    return;
  }
  out.height = restingHeight(s, plate, column + 0.5, row + 0.5);
  const reach = weightAt(plate, out.height) / 2;
  if (plate.pattern === 6) out.gap = hypot(dx, dy) - reach;
  else if (plate.pattern === 12) {
    // A needle turns half way round between the lowest and the highest place.
    const angle = (out.height * Math.PI) / 2;
    const along = dx * cos(angle) + dy * sin(angle);
    const aside = dy * cos(angle) - dx * sin(angle);
    const thick = min(reach, plate.depth / 2);
    out.gap = hypot(max(abs(along) - (plate.depth / 2 - thick), 0), aside) - thick;
  } else out.gap = max(abs(dx), abs(dy)) - reach;
  if (reach <= 0) out.gap = EMPTY;
}

/** Hexagons one repeat high, each split into the three faces of a cube. */
function cubeAt(s: Scene, plate: ScenePlate, x: number, y: number, out: Cell): void {
  // Two grids of rectangles hold the centers. The nearer center wins.
  const ax = floor(x / HEX + 0.5) * HEX;
  const ay = floor(y / 1.5 + 0.5) * 1.5;
  const bx = (floor(x / HEX) + 0.5) * HEX;
  const by = (floor(y / 1.5) + 0.5) * 1.5;
  const first = (x - ax) ** 2 + (y - ay) ** 2 < (x - bx) ** 2 + (y - by) ** 2;
  const cx = first ? ax : bx;
  const cy = first ? ay : by;
  const dx = x - cx;
  const dy = y - cy;
  // Face 0 is the top. The others follow clockwise.
  const turned = Math.atan2(dx, -dy) / TAU + 1 / 6;
  const face = floor((turned - floor(turned)) * 3);
  const angle = (face * TAU) / 3;
  // The face in the position of the top one: a diamond with its corners at the center and above.
  const u = dx * cos(angle) + dy * sin(angle);
  const v = dy * cos(angle) - dx * sin(angle) + 0.25;
  out.turn = face;
  out.height = restingHeight(s, plate, cx + 0.25 * sin(angle), cy - 0.25 * cos(angle));
  // One ink cannot shade the faces, so they shrink instead.
  const shade = plate.inks.length === 1 ? 1 - 0.32 * face : 1;
  const reach = weightAt(plate, out.height) * shade;
  // Full faces meet, so their edges belong to one of them.
  if (reach > 0.995) out.gap = -1;
  else out.gap = reach > 0 ? abs(u) * 0.5 + abs(v) * HEX - (HEX / 4) * reach : EMPTY;
}
