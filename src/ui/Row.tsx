import { RotateCcw } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, memo, type PointerEvent, useRef } from 'react';
import { type Range, snap } from '../engine/composition';
import type { Path } from '../engine/timeline';
import { KeyButton } from './KeyButton';
import { NumberInput } from './NumberInput';
import { travelOf, valueAt } from './scale';

/** How far a finger goes across before it moves the slider, in pixels. Until then it may be scrolling. */
const ACROSS = 6;

interface RowProps extends Range {
  /** Which setting this is, for `onSet`. */
  field: string;
  /** Shown beside the slider. */
  label: string;
  /** Says which section the row belongs to, for screen readers. */
  subject: string;
  unit?: string | undefined;
  value: number;
  /** The value Reset returns to, marked on the slider. */
  origin: number;
  /** Whether there is an original value to go back to. */
  canReset: boolean;
  /** Has to stay the same function, or every row is drawn again whenever one changes. */
  onSet(field: string, value: number): void;
  /** Where the setting is on the timeline, and what it is called there. */
  path: Path;
  pathLabel: string;
}

/**
 * One measure: a slider and the same number to type. The native range input underneath handles the
 * keyboard and assistive technology in real units, while the pointer follows the drawn scale, which
 * may give small values more room.
 */
export const Row = memo(function Row(props: RowProps) {
  const { field, label, subject, unit = '', value, origin, canReset, onSet } = props;
  const { min, max, step, path, pathLabel } = props;
  const range: Range = props;
  const onChange = (next: number) => onSet(field, next);
  const track = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** The pointer on the slider, where it came down, and the value to go back to. */
  const hold = useRef<{ id: number; x: number; y: number; from: number; moves: boolean } | null>(
    null,
  );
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

  function take(event: PointerEvent<HTMLDivElement>) {
    if (hold.current) hold.current.moves = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.held = 'true';
    input.current?.focus({ preventScroll: true });
    follow(event);
  }

  function grab(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || hold.current) return;
    event.preventDefault();
    const { pointerId: id, clientX: x, clientY: y } = event;
    hold.current = { id, x, y, from: value, moves: false };
    if (event.pointerType === 'mouse') take(event);
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const held = hold.current;
    if (held?.id !== event.pointerId) return;
    const across = Math.abs(event.clientX - held.x);
    if (held.moves) follow(event);
    else if (across >= ACROSS && across > Math.abs(event.clientY - held.y)) take(event);
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    const held = hold.current;
    if (held?.id !== event.pointerId) return;
    // A tap sets the value where it lands.
    const far = Math.hypot(event.clientX - held.x, event.clientY - held.y);
    if (!held.moves && far < ACROSS) take(event);
    hold.current = null;
    delete event.currentTarget.dataset.held;
  }

  /** The browser took the pointer over, for example to scroll. */
  function cancel(event: PointerEvent<HTMLDivElement>) {
    const held = hold.current;
    if (held?.id !== event.pointerId) return;
    hold.current = null;
    delete event.currentTarget.dataset.held;
    if (held.moves) onChange(held.from);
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
    <div className="row">
      <KeyButton paths={[path]} name={pathLabel} />
      {canReset ? (
        <button
          type="button"
          className="row-label reset"
          aria-label={`Put ${name} back to ${origin}${unit}`}
          title={`Back to ${origin}${unit}`}
          onClick={() => {
            onChange(origin);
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
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={cancel}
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
        <div className="track" ref={track} style={{ '--at': travel } as CSSProperties}>
          <span
            className="fill"
            style={{
              transform: `translateX(${Math.min(from, travel) * 100}%) scaleX(${Math.abs(travel - from)})`,
            }}
          />
          {origin !== value && (
            <span className="origin" style={{ left: `${travelOf(origin, range) * 100}%` }} />
          )}
          <span className="vernier" />
          <span className="thumb" />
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
    </div>
  );
});
