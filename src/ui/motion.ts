import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/** These go with the tokens of the same name in styles.css. */
const MOVE_MS = 200;
const LEAVE_MS = 160;
const PRINT_MS = 320;
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

/** What is done with the keyboard comes often and in quick succession, so it is not animated. */
const isStill = () => reduced.matches || document.documentElement.dataset.by === 'keyboard';

/**
 * Notes on the root element whether the last input came from the keyboard or from a pointer, and brings
 * what gets focus from the keyboard into full view.
 */
export function watchInput(): void {
  const note = (by: 'keyboard' | 'pointer') => () => {
    const { dataset } = document.documentElement;
    if (dataset.by !== by) dataset.by = by;
  };
  // Before anything answers to them.
  window.addEventListener('keydown', note('keyboard'), true);
  window.addEventListener('pointerdown', note('pointer'), true);
  // Firefox leaves what gets focus where it is as soon as a part of it shows, even below a bar.
  window.addEventListener('focusin', ({ target }) => {
    if (document.documentElement.dataset.by !== 'keyboard' || !(target instanceof Element)) return;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

let printing = 0;
/**
 * For a moment, sliders travel to the values of another artwork instead of jumping there. Its colors do
 * not: every element inherits them, and working out all styles in each frame took four times as long.
 */
export function print(): void {
  if (reduced.matches) return;
  const { dataset } = document.documentElement;
  dataset.print = 'true';
  clearTimeout(printing);
  printing = window.setTimeout(() => delete dataset.print, PRINT_MS + 30);
}

/** Slides the mark of the chosen option from where it was, whenever the value changes. */
export function useSlidingMark(group: RefObject<HTMLElement | null>, value: string): void {
  const last = useRef<{ value: string; chosen: Element | null }>({ value, chosen: null });
  useLayoutEffect(() => {
    const chosen = group.current?.querySelector('[data-checked] :is(.tile, .option-name)') ?? null;
    const before = last.current;
    last.current = { value, chosen };
    if (before.value === value || !before.chosen?.isConnected || !chosen || isStill()) return;
    const [from, to] = [before.chosen.getBoundingClientRect(), chosen.getBoundingClientRect()];
    if (!from.width || !to.width) return;
    const x = from.left - to.left;
    // Lines hang from the bottom of a word, and grounds start at the top of a picture. Both are as high.
    const y = from.top - to.top;
    chosen.animate(
      [
        { transform: `translate(${x}px, ${y}px) scaleX(${from.width / to.width})` },
        { transform: 'none' },
      ],
      { duration: MOVE_MS, easing: EASE_IN_OUT, pseudoElement: '::before' },
    );
  }, [group, value]);
}

export interface Moves {
  /** Whether it is on its way in or out. Nothing moves when the page opens. */
  'data-moves': 'in' | 'out' | undefined;
  /** What is leaving takes no more input. */
  inert: boolean;
}

/** Keeps a panel on the page until it has left. With `leaves` false it goes at once. */
export function usePresence(open: boolean, leaves: boolean): { present: boolean; moves: Moves } {
  const [present, setPresent] = useState(open);
  const [moved, setMoved] = useState(false);
  if (open && !present) {
    setPresent(true);
    setMoved(true);
  }
  useLayoutEffect(() => {
    if (open || !present) return;
    if (!leaves || isStill()) setPresent(false);
  }, [open, present, leaves]);
  useEffect(() => {
    if (open || !present) return;
    const timer = setTimeout(() => setPresent(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [open, present]);
  const moves = useMemo<Moves>(
    () => ({ 'data-moves': open ? (moved ? 'in' : undefined) : 'out', inert: !open }),
    [open, moved],
  );
  return { present: open || present, moves };
}
