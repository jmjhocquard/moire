import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { Composition, FormKind, Pattern } from '../engine/composition';
import { drawPicture, glyph } from './pictures';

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
  const ratio = Math.min(2, window.devicePixelRatio || 1);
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

export function Glyph({ name }: { name: FormKind | Pattern }) {
  const [mask, setMask] = useState('');
  useEffect(() => {
    let current = true;
    glyph(name).then((image) => current && setMask(image), console.error);
    return () => {
      current = false;
    };
  }, [name]);
  return (
    <span
      className="glyph"
      style={{ '--mask': mask || 'linear-gradient(#0002, #0002)' } as CSSProperties}
    />
  );
}
