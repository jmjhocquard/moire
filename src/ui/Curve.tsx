import { type PointerEvent, useRef } from 'react';
import type { Ease } from '../engine/timeline';
import { NumberInput } from './NumberInput';

/** Room above and below for curves that overshoot, as a share of the height. */
const ROOM = 0.35;

const HANDLES = [
  { x: 0, y: 1, name: 'Start' },
  { x: 2, y: 3, name: 'End' },
] as const;

interface CurveProps {
  ease: Exclude<Ease, 'hold'>;
  onChange(ease: Ease): void;
}

/** How a value gets from one key to the next: time runs across, the value runs up. */
export function Curve({ ease, onChange }: CurveProps) {
  const box = useRef<SVGSVGElement>(null);
  const points = ease === 'linear' ? [0.33, 0.33, 0.67, 0.67] : ease;
  const [x1, y1, x2, y2] = points as [number, number, number, number];

  function set(index: number, value: number, other?: number) {
    const next = [...points] as [number, number, number, number];
    next[index] = Number(value.toFixed(2));
    if (other !== undefined) next[index + 1] = Number(other.toFixed(2));
    onChange(next);
  }

  function drag(event: PointerEvent<SVGCircleElement>, index: number) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !box.current) return;
    // The drawing keeps its shape inside a box of any other, so ask where it really is.
    const toDrawing = box.current.getScreenCTM()?.inverse();
    if (!toDrawing) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(toDrawing);
    set(index, Math.min(1, Math.max(0, x)), Math.min(1 + ROOM, Math.max(-ROOM, 1 - y)));
  }

  return (
    <div className="curve">
      <svg ref={box} viewBox={`0 ${-ROOM} 1 ${1 + 2 * ROOM}`} aria-hidden="true">
        <path className="curve-frame" d="M0 0H1M0 1H1" />
        <path className="curve-arm" d={`M0 1L${x1} ${1 - y1}M1 0L${x2} ${1 - y2}`} />
        <path d={`M0 1C${x1} ${1 - y1} ${x2} ${1 - y2} 1 0`} />
        {HANDLES.map(({ x, y, name }) => (
          <circle
            key={name}
            cx={points[x]}
            cy={1 - (points[y] as number)}
            r="0.055"
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={(event) => drag(event, x)}
          />
        ))}
      </svg>
      <div className="curve-numbers">
        <span aria-hidden="true" />
        <span aria-hidden="true">Time</span>
        <span aria-hidden="true">Value</span>
        {HANDLES.flatMap(({ x, y, name }) => [
          <span key={name} aria-hidden="true">
            {name}
          </span>,
          <NumberInput
            key={`${name} time`}
            label={`${name} of the curve, time`}
            value={points[x] as number}
            min={0}
            max={1}
            step={0.05}
            onCommit={(value) => set(x, value)}
          />,
          <NumberInput
            key={`${name} value`}
            label={`${name} of the curve, value`}
            value={points[y] as number}
            min={-1}
            max={2}
            step={0.05}
            onCommit={(value) => set(y, value)}
          />,
        ])}
      </div>
    </div>
  );
}
