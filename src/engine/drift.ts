import { type Layer, RANGES } from './settings';

/** Seconds for a line or dot layer to travel one spacing, after which the picture repeats. */
export const TRAVEL_SECONDS = 16;
/** Seconds for a ring layer to sway out and back. */
export const SWAY_SECONDS = 48;
/** Half the length of that sway, in spacings. */
const SWAY_RADIUS = 1.5;

/**
 * Position of a drifting layer after `seconds`.
 *
 * Distances scale with the spacing, so the rate at which light and dark pass any point is known: at
 * most 2 pi * 1.5 / 48, or about 0.2 cycles per second. WCAG 2.3.1 allows three flashes per second.
 */
export function drift(layer: Layer, seconds: number): Layer {
  if (layer.family === 'rings') return sway(layer, seconds);

  const angle = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const travelled = ((seconds / TRAVEL_SECONDS) % 1) * layer.spacing;
  const shiftX = layer.shiftX - sin * travelled;
  const shiftY = layer.shiftY + cos * travelled;
  if (inRange(shiftX) && inRange(shiftY)) return { ...layer, shiftX, shiftY };

  // At the end of the range, continue from the matching position near the center.
  const along = wrap(shiftX * cos + shiftY * sin, layer.spacing);
  const across = wrap(shiftY * cos - shiftX * sin, layer.spacing);
  return { ...layer, shiftX: along * cos - across * sin, shiftY: along * sin + across * cos };
}

/** Move the rings towards the center of the sheet and back, which keeps the shift within range. */
function sway(layer: Layer, seconds: number): Layer {
  const distance = Math.hypot(layer.shiftX, layer.shiftY);
  const x = distance === 0 ? 1 : -layer.shiftX / distance;
  const y = distance === 0 ? 0 : -layer.shiftY / distance;
  const turn = (seconds / SWAY_SECONDS) * 2 * Math.PI;
  const travelled = SWAY_RADIUS * layer.spacing * (1 - Math.cos(turn));
  return {
    ...layer,
    shiftX: layer.shiftX + x * travelled,
    shiftY: layer.shiftY + y * travelled,
  };
}

function inRange(shift: number): boolean {
  return shift >= RANGES.shiftX.min && shift <= RANGES.shiftX.max;
}

function wrap(offset: number, spacing: number): number {
  return offset - Math.round(offset / spacing) * spacing;
}
