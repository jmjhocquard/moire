import { RotateCcw } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef } from 'react';
import { type Range, snap } from '../engine/composition';
import { NumberInput } from './NumberInput';
import { travelOf, valueAt } from './scale';

interface RowProps {
  /** Shown beside the slider. */
  label: string;
  /** Says which section the row belongs to, for screen readers. */
  subject: string;
  unit?: string | undefined;
  value: number;
  /** The value Reset returns to, marked on the slider. */
  origin: number;
  range: Range;
  onChange(value: number): void;
  /** Puts the original value back. Without it there is nothing to go back to. */
  onReset?: (() => void) | undefined;
  /** A button for the timeline. */
  mark?: ReactNode;
}

/**
 * One measure: a slider and the same number to type. The native range input underneath handles the
 * keyboard and assistive technology in real units, while the pointer follows the drawn scale, which
 * may give small values more room.
 */
export function Row(props: RowProps) {
  const { label, subject, unit = '', value, origin, range, onChange, onReset, mark } = props;
  const track = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { min, max, step } = range;
  const name = `${subject} ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  const travel = travelOf(value, range);
  // Between two keys a value may lie between two steps.
  const rounded = snap(value, range);
  // Fill from the point of rest: zero if the scale passes through it, 100% for a ratio.
  const rest = min < 0 ? 0 : min === 50 && max === 200 ? 100 : min;
  const from = travelOf(rest, range);

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    let place = (event.clientX - box.left) / box.width;
    // Settle on the point of rest and on the original value when close to them.
    for (const magnet of [from, travelOf(origin, range)]) {
      if (!event.shiftKey && Math.abs(place - magnet) * box.width < 4) place = magnet;
    }
    onChange(snap(valueAt(place, range), range));
  }

  function grab(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    input.current?.focus({ preventScroll: true });
    follow(event);
  }

  function press(event: KeyboardEvent<HTMLInputElement>) {
    const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'PageDown';
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'PageUp';
    if (event.key === 'Backspace' || event.key === 'Delete') onChange(origin);
    else if (back || forward) {
      const large = event.shiftKey || event.key.startsWith('Page');
      onChange(snap(value + (forward ? 1 : -1) * step * (large ? 10 : 1), range));
    } else return;
    event.preventDefault();
  }

  return (
    <div className="row" data-marked={mark ? true : undefined}>
      {onReset ? (
        <button
          type="button"
          className="row-label reset"
          aria-label={`Put ${name} back to ${origin}${unit}`}
          title={`Back to ${origin}${unit}`}
          onClick={() => {
            onReset();
            // This button is only here while there is something to go back to.
            input.current?.focus({ preventScroll: true });
          }}
        >
          {label}
          <RotateCcw aria-hidden="true" />
        </button>
      ) : (
        <span className="row-label" aria-hidden="true">
          {label}
        </span>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the range input inside is the control. */}
      <div
        className="slider"
        onPointerDown={grab}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
        }}
        onDoubleClick={() => onChange(origin)}
      >
        <input
          ref={input}
          type="range"
          aria-label={name}
          aria-valuetext={`${rounded}${unit}`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(event.target.valueAsNumber)}
          onKeyDown={press}
        />
        <div className="track" ref={track}>
          <span
            className="fill"
            style={{
              left: `${Math.min(from, travel) * 100}%`,
              width: `${Math.abs(travel - from) * 100}%`,
            }}
          />
          {origin !== value && (
            <span className="origin" style={{ left: `${travelOf(origin, range) * 100}%` }} />
          )}
          <span className="thumb" style={{ left: `${travel * 100}%` }} />
        </div>
      </div>
      <span className="reading" data-unit={unit}>
        <NumberInput
          label={`${name} value`}
          value={rounded}
          {...{ min, max, step }}
          onCommit={onChange}
        />
      </span>
      {mark}
    </div>
  );
}
