import { type Composition, type Form, PLATE_IDS, type PlateId } from '../engine/composition';
import { formKeys, plateKeys } from '../engine/controls';

/** What a drag on the artwork moves. */
export type Target = 'form' | PlateId;

/** What a drag really moves: the wanted target if it shows on screen, otherwise one that does. */
export function targetOf(wanted: Target, composition: Composition): Target | null {
  const moves = (id: Target) =>
    id === 'form'
      ? PLATE_IDS.some((plate) => composition[plate].on) && formKeys(composition).includes('x')
      : composition[id].on && plateKeys(id, composition).includes('x');
  return [wanted, 'form' as const, ...PLATE_IDS].find(moves) ?? null;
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
export function dragged(from: Composition, target: Target, { x: right, y: down, pinch }: Drag) {
  // The picture may be turned and enlarged, and the fingers go along with what they see.
  const angle = (from.finish.turn * Math.PI) / 180;
  const share = 100 / from.finish.zoom;
  const x = (right * Math.cos(angle) + down * Math.sin(angle)) * share;
  const y = (down * Math.cos(angle) - right * Math.sin(angle)) * share;
  return (current: Composition): Composition => {
    const moved = (place: { x: number; y: number }, dx: number, dy: number) => ({
      x: Math.round(place.x + dx),
      y: Math.round(place.y + dy),
    });
    if (target !== 'form') {
      const plate = from[target];
      const keys = plateKeys(target, from);
      const turns = keys.includes('angle');
      return {
        ...current,
        [target]: {
          ...current[target],
          ...moved(plate, x, y),
          ...(pinch && keys.includes('pitch') && { pitch: plate.pitch * pinch.spread }),
          ...(pinch && turns && { angle: plate.angle + pinch.turn }),
        },
      };
    }
    const { form } = from;
    const turns = formKeys(from).includes('turn');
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
    for (const id of PLATE_IDS) {
      if (!from[id].on) continue;
      next[id] = { ...current[id], ...moved(from[id], along * grain.x, along * grain.y) };
    }
    return next;
  };
}
