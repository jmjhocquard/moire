import glyphs from 'virtual:glyphs';
import { type CSSProperties, useEffect, useRef } from 'react';
import type { Composition, FormKind, Pattern } from '../engine/composition';
import { drawPicture } from './pictures';
import { useDensity } from './useMedia';

interface PictureProps {
  composition: Composition;
  width: number;
  height: number;
  zoom?: number;
  /** Where in its motion an animated artwork is shown, from 0 to 1. */
  position?: number;
}

/** Calls back once when an element is on screen, or about to scroll there. */
function whenNear(element: Element, act: () => void): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      act();
    },
    { rootMargin: '160px' },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

/** A small, still rendering of a composition, drawn once it comes into view. */
export function Picture({ composition, width, height, zoom = 1, position = 0 }: PictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ratio = useDensity();
  const across = Math.round(width * ratio);
  const down = Math.round(height * ratio);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size clears the canvas.
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    delete target.dataset.drawn;
    let current = true;
    const leave = whenNear(target, () => {
      drawPicture(target, composition, { zoom, position }, () => current).then((drawn) => {
        if (drawn) target.dataset.drawn = 'true';
      }, console.error);
    });
    return () => {
      current = false;
      leave();
    };
  }, [composition, zoom, position, across, down]);
  return (
    <canvas
      ref={canvas}
      className="picture"
      width={across}
      height={down}
      style={{ '--width': `${width}px`, backgroundColor: composition.ground } as CSSProperties}
    />
  );
}

/** The picture of a form or pattern, as a mask, so that style sheets can color it. */
export const Glyph = ({ name }: { name: FormKind | Pattern }) => (
  <span className="glyph" style={{ '--mask': `url(${glyphs[name]})` } as CSSProperties} />
);
