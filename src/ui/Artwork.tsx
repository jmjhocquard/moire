import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { drift, type Heading } from '../engine/drift';
import { buildScene } from '../engine/scene';
import { type Settings, SHEET } from '../engine/settings';
import { artworkDescription } from './copy';

export interface Motion {
  seconds: number;
  heading: Heading;
}

interface ArtworkProps {
  settings: Settings;
  drifting: boolean;
  /** Drift so far. Shared with the app so that pausing and saving use this exact frame. */
  motion: RefObject<Motion>;
  speed: number;
  onSlide(shiftX: number, shiftY: number): void;
  onSlidingChange(sliding: boolean): void;
}

/** Where a drag began. */
interface Grip {
  pointerId: number;
  x: number;
  y: number;
  shiftX: number;
  shiftY: number;
}

/** The sheet. Dragging it slides layer B, the loose one, over layer A. */
export function Artwork(props: ArtworkProps) {
  const { settings, drifting, motion, speed, onSlide, onSlidingChange } = props;
  const [, setFrame] = useState(0);
  const grip = useRef<Grip | null>(null);

  useEffect(() => {
    if (!drifting) return;
    let previous = performance.now();
    let request = requestAnimationFrame(function tick(now) {
      // A hidden tab stops the frames. Cap the gap so the picture resumes where it was.
      motion.current.seconds += (Math.min(100, Math.max(0, now - previous)) / 1000) * speed;
      previous = now;
      setFrame(now);
      request = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(request);
  }, [drifting, motion, speed]);

  const shown = drifting
    ? { ...settings, b: drift(settings.b, motion.current.seconds, motion.current.heading) }
    : settings;
  const scene = buildScene(shown);

  function grab(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary || !settings.b.visible) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      shiftX: settings.b.shiftX,
      shiftY: settings.b.shiftY,
    };
    onSlidingChange(true);
  }

  function slide(event: PointerEvent<SVGSVGElement>) {
    if (grip.current?.pointerId !== event.pointerId) return;
    const scale = SHEET / event.currentTarget.getBoundingClientRect().width;
    onSlide(
      grip.current.shiftX + (event.clientX - grip.current.x) * scale,
      grip.current.shiftY + (event.clientY - grip.current.y) * scale,
    );
  }

  function release(event: PointerEvent<SVGSVGElement>) {
    if (grip.current?.pointerId !== event.pointerId) return;
    grip.current = null;
    onSlidingChange(false);
  }

  return (
    <svg
      className="artwork"
      viewBox={`0 0 ${scene.size} ${scene.size}`}
      role="img"
      aria-label={artworkDescription(settings)}
      data-loose={settings.b.visible || undefined}
      onPointerDown={grab}
      onPointerMove={slide}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <rect width={scene.size} height={scene.size} fill={scene.background} />
      {scene.layers.map((layer) => (
        <path
          key={layer.id}
          data-layer={layer.id}
          transform={layer.transform}
          d={layer.d}
          fill="none"
          stroke={layer.stroke}
          strokeWidth={layer.strokeWidth}
          strokeDasharray={layer.dash}
          strokeLinecap={layer.dash ? 'round' : undefined}
        />
      ))}
    </svg>
  );
}
