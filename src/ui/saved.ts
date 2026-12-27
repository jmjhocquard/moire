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
export const MOST = 200;
const listeners = new Set<() => void>();
/** `others` are entries that this version cannot read. They stay where they are. */
let known: { text: string | null; list: Saved[]; others: unknown[] } = {
  text: null,
  list: [],
  others: [],
};

const isSaved = (item: Partial<Saved> | null): item is Saved =>
  typeof item?.id === 'string' &&
  typeof item.name === 'string' &&
  typeof item.code === 'string' &&
  decode(item.code) !== null;

function parse(text: string | null): { list: Saved[]; others: unknown[] } {
  try {
    const all: unknown = JSON.parse(text ?? '[]');
    if (!Array.isArray(all)) return { list: [], others: [] };
    return { list: all.filter(isSaved), others: all.filter((item) => !isSaved(item)) };
  } catch {
    return { list: [], others: [] };
  }
}

function load(): Saved[] {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    // Storage can be turned off. Then there is nothing to show.
  }
  if (text !== known.text) known = { text, ...parse(text) };
  return known.list;
}

/** Returns whether the browser let it be stored. */
function store(list: Saved[]): boolean {
  load();
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...list, ...known.others]));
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

/**
 * The kept artwork that is open, if it is one. `chosen` is the one that was picked, since several
 * may look the same.
 */
export function ownOf(list: Saved[], base: Composition, chosen?: string): Saved | undefined {
  const picked = list.find((item) => item.id === chosen);
  if (picked) return picked;
  const code = encode(base);
  return list.find((item) => {
    if (item.code === code) return true;
    // Another version may have written its code.
    const made = compositionOf(item);
    return made !== null && encode(made) === code;
  });
}

export function useSaved() {
  const list = useSyncExternalStore(subscribe, load);
  return {
    list,
    add: useCallback((name: string, composition: Composition): 'kept' | 'full' | 'refused' => {
      if (load().length >= MOST) return 'full';
      const item = { id: crypto.randomUUID(), name, code: encode(composition) };
      return store([item, ...load()]) ? 'kept' : 'refused';
    }, []),
    rename: useCallback(
      (id: string, name: string) =>
        store(load().map((item) => (item.id === id ? { ...item, name } : item))),
      [],
    ),
    /** Puts back what was deleted, where it was. */
    restore: useCallback((item: Saved, at: number) => {
      const list = load();
      return store([...list.slice(0, at), item, ...list.slice(at)]);
    }, []),
    remove: useCallback((id: string) => store(load().filter((item) => item.id !== id)), []),
  };
}
