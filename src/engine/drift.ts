import { clampParameter, type Layer, RANGES, wrap } from './settings';

/** Seconds for a line or dot layer to travel one spacing, after which the picture repeats. */
export const TRAVEL_SECONDS = 16;
/** Seconds for a ring layer to sway out and back. */
export const SWAY_SECONDS = 48;
/** Half the length of that sway, in spacings. */
const SWAY_RADIUS = 1.5;

/** Direction in which rings sway, as a unit vector. */
export type Heading = readonly [number, number];

/** Point the rings towards the center of the sheet, which keeps the shift within its range. */
export function headingFor(layer: Layer): Heading {
  const distance = Math.hypot(layer.shiftX, layer.shiftY);
  return distance === 0 ? [1, 0] : [-layer.shiftX / distance, -layer.shiftY / distance];
}

/**
 * Position of a drifting layer after `seconds`. The heading is chosen once, when the drift starts, so
 * that moving the layer by hand meanwhile never turns it around.
 *
 * Distances scale with the spacing, so the rate at which light and dark pass any point is known: at
 * most 2 pi * 1.5 / 48, or about 0.2 cycles per second. WCAG 2.3.1 allows three flashes per second.
 */
export function drift(layer: Layer, seconds: number, heading: Heading): Layer {
  if (layer.family === 'rings') {
    const turn = (seconds / SWAY_SECONDS) * 2 * Math.PI;
    const travelled = SWAY_RADIUS * layer.spacing * (1 - Math.cos(turn));
    const shiftX = layer.shiftX + heading[0] * travelled;
    const shiftY = layer.shiftY + heading[1] * travelled;
    if (inRange(shiftX) && inRange(shiftY)) return { ...layer, shiftX, shiftY };
    return {
      ...layer,
      shiftX: clampParameter('shiftX', shiftX),
      shiftY: clampParameter('shiftY', shiftY),
    };
  }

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

function inRange(shift: number): boolean {
  return shift >= RANGES.shiftX.min && shift <= RANGES.shiftX.max;
}
