import { useCallback, useSyncExternalStore } from 'react';

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');

/** `side`: controls beside the artwork. `stack`: below it, in columns. `tabs`: one group at a time. */
export type Layout = 'side' | 'stack' | 'tabs';

export function useLayout(): Layout {
  const side = useMedia('(min-width: 960px) and (min-height: 600px)');
  // The studies and both columns of controls take about 650 px, and the artwork needs the rest.
  const stack = useMedia('(min-width: 640px) and (min-height: 1040px)');
  return side ? 'side' : stack ? 'stack' : 'tabs';
}

/** Room for the library beside the artwork. */
export const useRoom = () => useMedia('(min-width: 1240px)');

/** Fingers, which need larger targets than a mouse. */
export const useTouch = () => useMedia('(pointer: coarse)');

function watchDensity(notify: () => void): () => void {
  let media: MediaQueryList;
  const watch = () => {
    media = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    media.addEventListener('change', change, { once: true });
  };
  const change = () => {
    watch();
    notify();
  };
  watch();
  // A zoom also changes the size of the window. A move to another screen may not.
  window.addEventListener('resize', notify);
  return () => {
    media.removeEventListener('change', change);
    window.removeEventListener('resize', notify);
  };
}

/** Pixels of the screen for each pixel of the page. More than two make no visible difference. */
export const density = () => Math.min(2, window.devicePixelRatio || 1);

export const useDensity = () => useSyncExternalStore(watchDensity, density);
