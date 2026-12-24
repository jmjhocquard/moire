import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import type { Composition } from '../engine/composition';
import { describeArtwork } from './copy';
import { dragged, type Target } from './drag';
import { createStage, type Stage } from './stage';
import type { Studio } from './useStudio';

interface ArtworkProps {
  studio: Studio;
  playing: boolean;
  calm: boolean;
  target: Target | null;
  stage: RefObject<Stage | null>;
  onFrame(shown: Composition): void;
  onFail(): void;
}

/** Fingers on the artwork, and the artwork they took hold of. */
interface Hold {
  points: Map<number, { x: number; y: number }>;
  start: { x: number; y: number; spread: number; angle: number };
  from: Composition;
}

function gauge(points: Hold['points']) {
  const [a, b = a] = [...points.values()];
  if (!a || !b) return { x: 0, y: 0, spread: 1, angle: 0 };
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    spread: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
  };
}

const TARGET_NAMES: Record<Target, string> = {
  form: 'Form',
  a: 'Plate A',
  b: 'Plate B',
  c: 'Plate C',
};

export function Artwork({ studio, playing, calm, target, stage, onFrame, onFail }: ArtworkProps) {
  const { composition, jumps, edit } = studio;
  const canvas = useRef<HTMLCanvasElement>(null);
  const shade = useRef<HTMLCanvasElement>(null);
  const hold = useRef<Hold | null>(null);
  const lastJump = useRef(jumps);
  const isCalm = useRef(calm);
  const report = useRef({ onFrame, onFail });
  const [held, setHeld] = useState(false);
  isCalm.current = calm;
  report.current = { onFrame, onFail };

  useEffect(() => {
    if (!canvas.current || !shade.current) return;
    const created = createStage(canvas.current, shade.current, {
      isCalm: () => isCalm.current,
      onFrame: (shown) => report.current.onFrame(shown),
      onFail: () => report.current.onFail(),
    });
    stage.current = created;
    const observer = new ResizeObserver(created.resize);
    observer.observe(canvas.current);
    return () => {
      observer.disconnect();
      created.dispose();
      stage.current = null;
    };
  }, [stage]);

  useEffect(() => {
    stage.current?.show(composition, jumps !== lastJump.current);
    lastJump.current = jumps;
  }, [composition, jumps, stage]);

  // After `show`, because stopping takes the moment from the composition.
  useEffect(() => stage.current?.play(playing), [playing, stage]);

  function begin() {
    if (!hold.current) return;
    hold.current.start = gauge(hold.current.points);
    hold.current.from = composition;
  }

  function grab(event: PointerEvent<HTMLCanvasElement>) {
    if (!target || event.button !== 0 || (hold.current?.points.size ?? 0) >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current ??= { points: new Map(), start: gauge(new Map()), from: composition };
    hold.current.points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    begin();
    setHeld(true);
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const current = hold.current;
    if (!target || !current?.points.has(event.pointerId)) return;
    current.points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { width, height } = event.currentTarget.getBoundingClientRect();
    const scale = 1000 / Math.min(width, height);
    const now = gauge(current.points);
    const { start, from } = current;
    const change = {
      x: (now.x - start.x) * scale,
      y: (now.y - start.y) * scale,
      pinch:
        current.points.size > 1
          ? { spread: now.spread / start.spread, turn: now.angle - start.angle }
          : undefined,
    };
    edit(`drag ${target}`, dragged(from, target, change));
  }

  function release(event: PointerEvent<HTMLCanvasElement>) {
    if (!hold.current?.points.delete(event.pointerId)) return;
    if (hold.current.points.size === 0) {
      hold.current = null;
      setHeld(false);
    } else begin();
  }

  const spot = composition[target ?? 'form'];
  return (
    <div className="artwork" data-held={held || undefined} data-fixed={!target || undefined}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Artwork: ${describeArtwork(composition)}`}
        onPointerDown={grab}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      />
      <canvas ref={shade} className="shade" />
      <div
        className="spot"
        aria-hidden="true"
        style={{
          left: `calc(50% + ${spot.x / 1000} * min(100cqw, 100cqh))`,
          top: `calc(50% + ${spot.y / 1000} * min(100cqw, 100cqh))`,
        }}
      >
        <span>{target && TARGET_NAMES[target]}</span>
      </div>
    </div>
  );
}
