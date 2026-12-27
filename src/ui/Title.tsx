import { type CSSProperties, type Ref, useImperativeHandle, useRef } from 'react';
import type { Composition } from '../engine/composition';
import { bend } from '../engine/field';
import { buildScene } from '../engine/resolve';

/** Narrower than this, an o looks like a zero. */
const NARROW = 80;
const WIDE = 125;
/** Names with more letters than this would become too small to read on a phone. */
const LONG = 20;

/** Width of each letter: the form's height where the letter would sit on the sheet. */
function widths(name: string, composition: Composition): number[] {
  const scene = buildScene(composition);
  const bent = { x: 0, y: 0, height: 0 };
  const count = [...name].length;
  const read = Array.from({ length: count }, (_, i) => {
    const across = ((i + 0.5) / count - 0.5) * 900;
    // Waves run down the sheet, so read them along the diagonal.
    bend(scene, across, across * 0.5, bent);
    return bent.height;
  });
  // Neighbors share some of their width, so that a narrow o beside a wide h is not read as a zero.
  const heights = read.map(
    (height, i) => height / 2 + ((read[i - 1] ?? height) + (read[i + 1] ?? height)) / 4,
  );
  const low = Math.min(...heights);
  const reach = Math.max(...heights) - low;
  return heights.map((height) =>
    reach < 0.05 ? 94 : NARROW + ((height - low) / reach) * (WIDE - NARROW),
  );
}

export interface TitleHandle {
  show(composition: Composition): void;
}

interface TitleProps {
  name: string;
  composition: Composition;
  ref: Ref<TitleHandle>;
}

/** The name of the artwork, set in letters that the hidden form presses narrow and wide. */
export function Title({ name, composition, ref }: TitleProps) {
  const word = useRef<HTMLSpanElement>(null);
  const shown = widths(name, composition);
  useImperativeHandle(ref, () => ({
    show(next) {
      const letters = word.current?.children;
      if (!letters) return;
      widths(name, next).forEach((width, i) => {
        (letters[i] as HTMLElement | undefined)?.style.setProperty('--width', width.toFixed(1));
      });
    },
  }));
  const count = [...name].length;
  const isLong = count > LONG;
  return (
    <h2
      className="title"
      data-long={isLong || undefined}
      title={isLong ? name : undefined}
      style={{ '--letters': count } as CSSProperties}
    >
      <span className="visually-hidden">{name}</span>
      <span ref={word} aria-hidden="true">
        {[...name].map((letter, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: letters are places in a word.
            key={i}
            style={{ '--width': shown[i]?.toFixed(1) } as CSSProperties}
          >
            {letter === ' ' ? '\u00a0' : letter}
          </span>
        ))}
      </span>
    </h2>
  );
}
