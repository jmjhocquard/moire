import type { Scene, ScenePlate } from './resolve';

/**
 * The arithmetic of the artwork: how the form bends the sheet, and what each plate prints at a point.
 * `shader.ts` holds the same functions under the same names. A test compares the two.
 */

const TAU = Math.PI * 2;
/** Repeats between the points of a chevron. */
export const CHEVRON = 9;
/** Below this distance between rays, in units, the center is left open. */
export const HUB_PITCH = 1.5;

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

/** Order follows FORMS. */
export function bend(s: Scene, px: number, py: number, out: Bend): void {
  out.x = 0;
  out.y = 0;
  out.height = 0;
  // Wave, silk and fold have a direction of their own; the others place round bodies on the sheet.
  if (s.form === 1 || s.form === 2 || s.form === 4) {
    const dx = px - s.x;
    const dy = py - s.y;
    const x = dx * s.cos + dy * s.sin;
    const y = dy * s.cos - dx * s.sin;
    if (s.form === 1) wave(s, y, out);
    else if (s.form === 2) silk(s, x, y, out);
    else fold(s, x, out);
    const across = out.x;
    out.x = across * s.cos - out.y * s.sin;
    out.y = across * s.sin + out.y * s.cos;
  } else if (s.form === 3) lens(s, px, py, out);
  else if (s.form === 5) twist(s, px, py, out);
  else if (s.form === 6) ripple(s, px, py, out);
  else if (s.form === 7) well(s, px, py, out);
  out.height = clamp(out.height, -1, 1);
}

/** Dots and checks repeat in two directions, the other patterns in one. Order follows PATTERNS. */
export const isGrid = (plate: ScenePlate) => plate.pattern >= 6;

/** Which repeat a point falls on, for patterns that repeat in one direction. */
export function phaseOf(plate: ScenePlate, x: number, y: number): number {
  switch (plate.pattern) {
    case 0:
      return y;
    case 1:
      return y + CHEVRON * abs(fract(x / CHEVRON) - 0.5);
    case 2:
      return hypot(x, y);
    case 3:
      return hypot(x, y) + (Math.atan2(y, x) / TAU) * plate.arms;
    case 4:
      return (Math.atan2(y, x) / TAU) * plate.arms;
    default:
      return max(abs(x), abs(y));
  }
}

/** Whether a point lies in the open center of a set of rays. */
export function inHub(plate: ScenePlate, x: number, y: number): boolean {
  return plate.pattern === 4 && hypot(x, y) * plate.pitch * TAU < HUB_PITCH * plate.arms;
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

/** Height of the form where the center of a dot or check rests. */
export function restingHeight(s: Scene, plate: ScenePlate, column: number, row: number): number {
  const x = (column + 0.5) * plate.pitch;
  const y = (row + 0.5) * plate.pitch;
  const bent = { x: 0, y: 0, height: 0 };
  const sheetX = plate.x + x * plate.cos - y * plate.sin;
  bend(s, sheetX, plate.y + x * plate.sin + y * plate.cos, bent);
  return bent.height;
}
