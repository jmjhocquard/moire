import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import type { Composition, PlateId } from '../engine/composition';
import { describeArtwork } from './copy';
import { createStage, type Stage } from './stage';
import type { Studio } from './useStudio';

/** What a drag on the artwork moves. */
export type Target = 'form' | PlateId;

/** What a drag really moves: the wanted target if it shows on screen, otherwise one that does. */
export function targetOf(wanted: Target, { form, a, b }: Composition): Target | null {
  const shows = {
    form: form.kind !== 'flat' && (a.on || b.on),
    a: a.on,
    b: b.on,
  };
  return [wanted, 'form' as const, 'a' as const, 'b' as const].find((id) => shows[id]) ?? null;
}

interface ArtworkProps {
  studio: Studio;
  playing: boolean;
  calm: boolean;
  target: Target | null;
  stage: RefObject<Stage | null>;
  onFrame(shown: Composition): void;
}

/** Fingers on the artwork, and the values they started from. */
interface Hold {
  points: Map<number, { x: number; y: number }>;
  start: { x: number; y: number; spread: number; angle: number };
  from: { x: number; y: number; size: number; turn: number };
}

function read(composition: Composition, target: Target | null) {
  if (target === 'form' || !target) {
    const { x, y, size, turn } = composition.form;
    return { x, y, size, turn };
  }
  const { x, y, pitch, angle } = composition[target];
  return { x, y, size: pitch, turn: angle };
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

const TARGET_NAMES: Record<Target, string> = { form: 'Form', a: 'Plate A', b: 'Plate B' };

export function Artwork({ studio, playing, calm, target, stage, onFrame }: ArtworkProps) {
  const { composition, jumps, editForm, editPlate } = studio;
  const canvas = useRef<HTMLCanvasElement>(null);
  const shade = useRef<HTMLCanvasElement>(null);
  const hold = useRef<Hold | null>(null);
  const lastJump = useRef(jumps);
  const isCalm = useRef(calm);
  const report = useRef(onFrame);
  const [held, setHeld] = useState(false);
  isCalm.current = calm;
  report.current = onFrame;

  useEffect(() => {
    if (!canvas.current || !shade.current) return;
    const created = createStage(canvas.current, shade.current, {
      isCalm: () => isCalm.current,
      onFrame: (shown) => report.current(shown),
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

  useEffect(() => stage.current?.play(playing), [playing, stage]);

  function begin() {
    if (!hold.current) return;
    hold.current.start = gauge(hold.current.points);
    hold.current.from = read(composition, target);
  }

  function grab(event: PointerEvent<HTMLCanvasElement>) {
    if (!target || event.button !== 0 || (hold.current?.points.size ?? 0) >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current ??= {
      points: new Map(),
      start: gauge(new Map()),
      from: read(composition, target),
    };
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
    const x = Math.round(from.x + (now.x - start.x) * scale);
    const y = Math.round(from.y + (now.y - start.y) * scale);
    if (current.points.size === 1) {
      if (target === 'form') editForm({ x, y });
      else editPlate(target, { x, y });
      return;
    }
    const size = from.size * (now.spread / start.spread);
    const turned = from.turn + ((now.angle - start.angle + 540) % 360) - 180;
    if (target === 'form') editForm({ x, y, size, turn: ((turned + 540) % 360) - 180 });
    else editPlate(target, { x, y, pitch: size, angle: turned });
  }

  function release(event: PointerEvent<HTMLCanvasElement>) {
    if (!hold.current?.points.delete(event.pointerId)) return;
    if (hold.current.points.size === 0) {
      hold.current = null;
      setHeld(false);
    } else begin();
  }

  const spot = read(composition, target);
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
