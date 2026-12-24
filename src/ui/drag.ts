import type { Composition, Form, PlateId } from '../engine/composition';
import { FORM_FIELDS, plateFields } from './copy';

/** What a drag on the artwork moves. */
export type Target = 'form' | PlateId;

/** What a drag really moves: the wanted target if it shows on screen, otherwise one that does. */
export function targetOf(wanted: Target, { form, a, b }: Composition): Target | null {
  const shows = {
    form: form.kind !== 'flat' && (a.on || b.on),
    a: a.on,
    b: b.on,
  };
  return [wanted, 'form' as const, 'a' as const, 'b' as const].find((id) => shows[id]) ?? null;
}

/** How far the fingers went since they took hold. */
export interface Drag {
  /** In units. */
  x: number;
  y: number;
  /** With two fingers: how many times further apart they are, and how far they turned, in degrees. */
  pinch?: { spread: number; turn: number } | undefined;
}

/**
 * The direction in which a form looks the same everywhere: along the crests of a wave and the
 * creases of a fold.
 */
function grainOf({ kind, turn }: Form): { x: number; y: number } | null {
  const angle = (turn * Math.PI) / 180;
  if (kind === 'wave') return { x: Math.cos(angle), y: Math.sin(angle) };
  if (kind === 'fold') return { x: -Math.sin(angle), y: Math.cos(angle) };
  return null;
}

const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/**
 * The change a drag makes, worked out from the artwork as it was when the drag began. Moving a form
 * along its grain would show nothing, so the plates go with it in that direction.
 */
export function dragged(from: Composition, target: Target, { x, y, pinch }: Drag) {
  return (current: Composition): Composition => {
    const moved = (place: { x: number; y: number }, dx: number, dy: number) => ({
      x: Math.round(place.x + dx),
      y: Math.round(place.y + dy),
    });
    if (target !== 'form') {
      const plate = from[target];
      const turns = plateFields(target, plate.pattern).some(({ key }) => key === 'angle');
      return {
        ...current,
        [target]: {
          ...current[target],
          ...moved(plate, x, y),
          ...(pinch && { pitch: plate.pitch * pinch.spread }),
          ...(pinch && turns && { angle: plate.angle + pinch.turn }),
        },
      };
    }
    const { form } = from;
    const turns = FORM_FIELDS[form.kind].some(({ key }) => key === 'turn');
    const next = {
      ...current,
      form: {
        ...current.form,
        ...moved(form, x, y),
        ...(pinch && { size: form.size * pinch.spread }),
        ...(pinch && turns && { turn: wrap(form.turn + pinch.turn) }),
      },
    };
    const grain = grainOf(form);
    if (!grain) return next;
    const along = x * grain.x + y * grain.y;
    for (const id of ['a', 'b'] as const) {
      if (!from[id].on) continue;
      next[id] = { ...current[id], ...moved(from[id], along * grain.x, along * grain.y) };
    }
    return next;
  };
}
