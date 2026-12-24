import { type Layer, type Settings, SHEET } from './settings';

/** One layer as a single stroked path. Preview, SVG export and PNG export all draw this. */
export interface LayerShape {
  id: 'a' | 'b';
  transform: string;
  d: string;
  stroke: string;
  strokeWidth: number;
  /** Dots are zero-length dashes with round caps: exact circles without a node for each one. */
  dash?: string;
}

export interface Scene {
  size: number;
  background: string;
  layers: LayerShape[];
}

const CENTER = SHEET / 2;
const HALF_DIAGONAL = Math.SQRT2 * CENTER;

/** Fixed precision keeps output short and byte-identical between runs. */
export function format(value: number): string {
  return String(Number(value.toFixed(3)) + 0);
}

/** Nearest equivalent offset of a repeating pattern, within half a spacing of zero. */
function phase(offset: number, spacing: number): number {
  return offset - Math.round(offset / spacing) * spacing;
}

function ringsPath(layer: Layer): string {
  // Reach the corner farthest from the center of the rings.
  const reach = Math.hypot(CENTER + Math.abs(layer.shiftX), CENTER + Math.abs(layer.shiftY));
  const count = Math.ceil((reach + layer.stroke / 2) / layer.spacing);
  let d = '';
  for (let i = 1; i <= count; i++) {
    const r = format(i * layer.spacing);
    d += `M${r} 0A${r} ${r} 0 1 1 -${r} 0A${r} ${r} 0 1 1 ${r} 0Z`;
  }
  return d;
}

/** Parallel rows centered on the sheet. They cover it at any angle, whatever the shift. */
function rowsPath(layer: Layer): string {
  const angle = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Express the shift in the rotated frame, then drop whole periods.
  const along = phase(layer.shiftX * cos + layer.shiftY * sin, layer.spacing);
  const across = phase(layer.shiftY * cos - layer.shiftX * sin, layer.spacing);
  const count = Math.ceil(HALF_DIAGONAL / layer.spacing) + 1;
  const start = layer.family === 'dots' ? along : 0;
  const left = format(start - count * layer.spacing);
  const right = format(start + count * layer.spacing);
  let d = '';
  for (let i = -count; i <= count; i++) {
    d += `M${left} ${format(across + i * layer.spacing)}H${right}`;
  }
  return d;
}

function buildLayer(id: 'a' | 'b', layer: Layer): LayerShape {
  const base = { id, stroke: layer.color, strokeWidth: layer.stroke };
  if (layer.family === 'rings') {
    const x = format(CENTER + layer.shiftX);
    const y = format(CENTER + layer.shiftY);
    return { ...base, transform: `translate(${x} ${y})`, d: ringsPath(layer) };
  }
  const shape: LayerShape = {
    ...base,
    transform: `translate(${CENTER} ${CENTER}) rotate(${format(layer.rotation)})`,
    d: rowsPath(layer),
  };
  if (layer.family === 'dots') shape.dash = `0 ${format(layer.spacing)}`;
  return shape;
}

/** Turn settings into drawable shapes, bottom layer first. Hidden layers are left out. */
export function buildScene(settings: Settings): Scene {
  const layers: LayerShape[] = [];
  if (settings.a.visible) layers.push(buildLayer('a', settings.a));
  if (settings.b.visible) layers.push(buildLayer('b', settings.b));
  return { size: SHEET, background: settings.background, layers };
}
