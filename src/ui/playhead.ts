import { useSyncExternalStore } from 'react';
import { evaluate, isAnimated } from '../engine/timeline';
import type { Studio } from './useStudio';

type Listener = () => void;

/** How often the controls follow while the artwork plays, in milliseconds. */
const CALM_MS = 100;

/**
 * Where in its cycle the artwork stands, from 0 to 1. The stage moves it while playing, the timeline
 * moves it by hand, and it lives outside React so that neither redraws the whole page.
 */
export function createPlayhead() {
  let position = 0;
  let calm = 0;
  let last = 0;
  let timer = 0;
  const every = new Set<Listener>();
  const some = new Set<Listener>();
  const settle = () => {
    window.clearTimeout(timer);
    timer = 0;
    last = performance.now();
    calm = position;
    for (const listener of some) listener();
  };
  const subscribe = (listeners: Set<Listener>) => (listener: Listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => position,
    /** The position the controls show, which follows a little behind. */
    calm: () => calm,
    set(next: number) {
      if (next === position) return;
      position = next;
      for (const listener of every) listener();
      if (performance.now() - last > CALM_MS) settle();
      else if (!timer) timer = window.setTimeout(settle, CALM_MS);
    },
    /** Called on every change. */
    follow: subscribe(every),
    /** Called a few times a second, and once after the last change. */
    followCalmly: subscribe(some),
  };
}

export type Playhead = ReturnType<typeof createPlayhead>;

export const usePosition = ({ playhead }: Studio) =>
  useSyncExternalStore(playhead.followCalmly, playhead.calm);

/** The artwork as it stands at the playhead, for the controls. */
export function useShown(studio: Studio) {
  const { composition } = studio;
  const position = usePosition(studio);
  return isAnimated(composition) ? evaluate(composition, position) : composition;
}
