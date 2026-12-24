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
  const stack = useMedia('(min-width: 640px) and (min-height: 600px)');
  return side ? 'side' : stack ? 'stack' : 'tabs';
}
