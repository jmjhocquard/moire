import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { Composition, FormKind, Pattern } from '../engine/composition';
import { drawPicture, glyph } from './pictures';

interface PictureProps {
  composition: Composition;
  width: number;
  height: number;
  zoom?: number;
}

/** A small, still rendering of a composition. */
export function Picture({ composition, width, height, zoom = 1 }: PictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const across = Math.round(width * ratio);
  const down = Math.round(height * ratio);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size clears the canvas.
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    delete target.dataset.drawn;
    drawPicture(target, composition, zoom).then(() => {
      target.dataset.drawn = 'true';
    }, console.error);
  }, [composition, zoom, across, down]);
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
      style={{ '--mask': mask || 'linear-gradient(transparent)' } as CSSProperties}
    />
  );
}
