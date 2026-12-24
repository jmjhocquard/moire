import type { Composition } from './composition';
import { sweep } from './measure';
import { buildScene } from './resolve';

/** WCAG 2.3.1 allows three flashes a second. Nothing here passes a spot more than once. */
const MAX_REPEATS_PER_SECOND = 1;
const MAX_TURNS_PER_SECOND = 1 / 12;
/** A sudden change may sweep at most this many repeats past any spot. */
const MAX_SWEEP = 2;
const PROBES = 24;

/** How fast the form may move, in turns per second, so that light and dark never alternate quickly. */
export function paceOf(composition: Composition): number {
  const step = 1 / 720;
  let fastest = 0;
  for (let i = 0; i < PROBES; i++) {
    const moment = composition.moment + i / PROBES;
    const from = buildScene({ ...composition, moment });
    const to = buildScene({ ...composition, moment: moment + step });
    fastest = Math.max(fastest, sweep(from, to) / step);
  }
  return Math.min(MAX_TURNS_PER_SECOND, MAX_REPEATS_PER_SECOND / Math.max(fastest, 1e-6));
}

/** Where a new artwork starts to unfold from: as flat as possible without sweeping too far. */
export function unfoldFrom(composition: Composition): number {
  const { form } = composition;
  if (form.kind === 'flat' || form.amount === 0) return form.amount;
  const target = buildScene(composition);
  // Start closer until the way to go is short enough.
  for (let missing = 1; missing > 0.01; missing *= 0.8) {
    const amount = form.amount * (1 - missing);
    if (sweep(buildScene({ ...composition, form: { ...form, amount } }), target) <= MAX_SWEEP) {
      return amount;
    }
  }
  return form.amount;
}
