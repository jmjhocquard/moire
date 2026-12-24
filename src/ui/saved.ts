import { useCallback, useSyncExternalStore } from 'react';
import type { Composition } from '../engine/composition';
import { decode, encode } from '../engine/share';

/** Artworks that someone keeps in this browser, as names and links. They go nowhere else. */
export interface Saved {
  id: string;
  name: string;
  /** What a link to it says after `#`. */
  code: string;
}

const KEY = 'moire.saved';
const MOST = 200;
const listeners = new Set<() => void>();
let known: { text: string | null; list: Saved[] } = { text: null, list: [] };

function parse(text: string | null): Saved[] {
  try {
    const list: unknown = JSON.parse(text ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item): item is Saved =>
        typeof item?.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.code === 'string' &&
        decode(item.code) !== null,
    );
  } catch {
    return [];
  }
}

function load(): Saved[] {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    // Storage can be turned off. Then there is nothing to show.
  }
  if (text !== known.text) known = { text, list: parse(text) };
  return known.list;
}

/** Returns whether the browser let it be stored. */
function store(list: Saved[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab may have saved something.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function compositionOf({ code }: Saved): Composition | null {
  const found = decode(code);
  return found && 'composition' in found ? found.composition : found;
}

export function useSaved() {
  const list = useSyncExternalStore(subscribe, load);
  return {
    list,
    add: useCallback((name: string, composition: Composition) => {
      const item = { id: crypto.randomUUID(), name, code: encode(composition) };
      return load().length < MOST && store([item, ...load()]);
    }, []),
    rename: useCallback(
      (id: string, name: string) =>
        store(load().map((item) => (item.id === id ? { ...item, name } : item))),
      [],
    ),
    remove: useCallback((id: string) => store(load().filter((item) => item.id !== id)), []),
  };
}
