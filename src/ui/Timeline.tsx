import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';
import { Diamond, Eye, EyeOff, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Composition } from '../engine/composition';
import { FLASH_LIMIT, flashRate, jumpsAt, PRESETS, presetFor } from '../engine/motion';
import {
  applies,
  DURATION,
  EASES,
  type Ease,
  type Key,
  keyAt,
  kindOf,
  localTime,
  MAX_CYCLES,
  MAX_KEYS,
  MAX_TRACKS,
  MODES,
  type Mode,
  type Motion,
  moveKey,
  type Path,
  pathsOf,
  read,
  SHAPES,
  type Shape,
  SPEED,
  setKey,
  type Track,
  toggleKeys,
  type Value,
  valueAt,
  withTrack,
} from '../engine/timeline';
import { Choice } from './Choice';
import { Curve } from './Curve';
import { pathName, pathUnit } from './copy';
import { focusLater } from './focus';
import { Ink, usedColors } from './Inks';
import { NumberInput } from './NumberInput';
import type { Studio } from './useStudio';

const MODE_NAMES: Record<Mode, string> = { loop: 'Loop', pingpong: 'Ping-pong', once: 'Once' };
const SHAPE_NAMES: Record<Shape, string> = {
  sine: 'Sine',
  triangle: 'Triangle',
  saw: 'Saw',
  pulse: 'Pulse',
  wander: 'Wander',
};
const EASE_NAMES = Object.keys(EASES) as (keyof typeof EASES)[];
const PERCENT = { min: 0, max: 100, step: 1 };

/** The key or track being edited. `at` is null when the whole track is. */
export interface Selection {
  path: Path;
  at: number | null;
}

/** Kept between artworks, so that a motion can be used again on another one. */
let copied: Motion | null = null;

const secondsText = (seconds: number) => `${seconds.toFixed(1)} s`;

/** Where a key of a track that runs ahead shows in the cycle. */
const placeOf = (track: Track, at: number) =>
  track.offset === 0 ? at : (((at - track.offset) % 1) + 1) % 1;

const laneOf = (path: Path) => document.querySelector(`.lane-row[data-path="${path}"]`);
const labelOf = (path: Path) => laneOf(path)?.querySelector('.lane-label');

/** Take a key away and move on to its neighbor. A track keeps its last key. */
function removeKey(studio: Studio, { path, keys }: Track, at: number) {
  if (keys.length < 2) return;
  const place = keys.findIndex((key) => key.at === at);
  const next = keys[place + 1] ?? keys[place - 1];
  studio.editMotion(`remove ${path} ${at}`, (current) =>
    withTrack(current, path, (own) => ({ ...own, keys: own.keys.filter((key) => key.at !== at) })),
  );
  focusLater(() => laneOf(path)?.querySelector(`[data-at="${next?.at}"]`) ?? labelOf(path));
}

function eased(ease: Ease): string {
  const name = EASE_NAMES.find((key) => JSON.stringify(EASES[key]) === JSON.stringify(ease));
  return name ?? 'Custom';
}

/** The run of a value over the cycle, drawn behind its keys. */
function Trace({ track, composition }: { track: Track; composition: Composition }) {
  const path = useMemo(() => {
    const loops = composition.motion?.mode === 'loop';
    const kind = kindOf(track.path, composition);
    if (!kind || kind === 'color') return null;
    const steps = 96;
    const values = Array.from({ length: steps + 1 }, (_, i) =>
      Number(valueAt(track, i / steps, loops)),
    );
    const low = Math.min(...values);
    const reach = Math.max(...values) - low;
    // A small movement still shows as one, and none is a line through the middle.
    const place = (value: number) => (reach < 1e-6 ? 0.5 : 0.86 - ((value - low) / reach) * 0.72);
    return values.map((value, i) => `${i ? 'L' : 'M'}${i / steps} ${place(value)}`).join('');
  }, [track, composition]);
  if (!path) return null;
  return (
    <svg className="trace" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** The colors a track runs through. */
function gradientOf(track: Track, loops: boolean): string {
  const stops = Array.from({ length: 33 }, (_, i) => valueAt(track, i / 32, loops));
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

interface LaneProps {
  studio: Studio;
  track: Track;
  selection: Selection | null;
  onSelect(selection: Selection | null): void;
}

function Lane({ studio, track, selection, onSelect }: LaneProps) {
  const { composition, editMotion, playhead } = studio;
  const motion = composition.motion as Motion;
  const lane = useRef<HTMLDivElement>(null);
  /** The key under the pointer, which changes its name as it moves. */
  const held = useRef<number | null>(null);
  /** Whether the pointer moved a key, so that the click at the end is not one on a key. */
  const moved = useRef(false);
  /** The key to put focus on. Keys stay in the order of time, so one that passes another trades buttons. */
  const following = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (following.current === null) return;
    const key = lane.current?.querySelector<HTMLElement>(`[data-at="${following.current}"]`);
    following.current = null;
    key?.focus({ preventScroll: true });
  });
  const name = pathName(track.path, composition);
  const works = kindOf(track.path, composition) !== null;
  const isSelected = selection?.path === track.path;
  const loops = motion.mode === 'loop';
  /** The keys as they come along, which differs from their own times in a track with an offset. */
  const inTime = track.keys
    .map((key) => ({ key, place: placeOf(track, key.at) }))
    .sort((a, b) => a.place - b.place);

  /** The track after the last move, since the pointer can move twice before it is drawn. */
  const latest = useRef(track);
  useLayoutEffect(() => {
    latest.current = track;
  }, [track]);

  /** Returns where the key went. */
  function shift(from: number, to: number): number {
    const before = latest.current;
    const next = moveKey(before, from, to);
    if (next === before) return from;
    const at = next.keys.find((key) => !before.keys.some((old) => old.at === key.at))?.at ?? from;
    latest.current = next;
    editMotion(`move ${track.path}`, (current) =>
      withTrack(current, track.path, (own) => moveKey(own, from, at)),
    );
    return at;
  }

  function drag(event: PointerEvent) {
    const box = lane.current?.getBoundingClientRect();
    if (held.current === null || !box) return;
    const place = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    // Snap to the playhead, then to hundredths, unless Shift is held.
    const near = Math.abs(place - playhead.get()) * box.width < 5;
    const at = event.shiftKey ? place : near ? playhead.get() : Math.round(place * 100) / 100;
    const next = shift(held.current, localTime(track, at));
    if (next !== held.current) moved.current = true;
    held.current = next;
  }

  function press(event: KeyboardEvent, key: Key) {
    const step = event.shiftKey ? 0.1 : 0.01;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const to = key.at + (event.key === 'ArrowLeft' ? -step : step);
      const at = shift(key.at, to);
      // At once, since a held arrow key comes again before the next frame.
      if (at !== key.at) following.current = at;
      onSelect({ path: track.path, at });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      removeKey(studio, track, key.at);
      onSelect({ path: track.path, at: null });
    } else return;
    event.preventDefault();
  }

  return (
    <li
      className="lane-row"
      data-path={track.path}
      data-selected={isSelected || undefined}
      data-idle={!works || undefined}
    >
      <div className="lane-name">
        <button
          type="button"
          className="lane-toggle"
          aria-label={`Animate ${name}`}
          aria-pressed={track.on}
          onClick={() =>
            editMotion(`on ${track.path}`, (current) =>
              withTrack(current, track.path, (own) => ({ ...own, on: !own.on })),
            )
          }
        >
          {track.on ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="lane-label"
          aria-pressed={isSelected}
          onClick={() => onSelect({ path: track.path, at: null })}
        >
          {name}
          {!works && <span className="quiet"> not used now</span>}
        </button>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for "Add a key" beside it. */}
      <div
        ref={lane}
        className="lane"
        onDoubleClick={(event) => {
          if (!works || track.wave || event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          const place = Math.round(((event.clientX - box.left) / box.width) * 100) / 100;
          const at = localTime(track, place);
          const value = valueAt(track, place, loops);
          if (value === null) return;
          editMotion(`add ${track.path}`, (current) =>
            withTrack(current, track.path, (own) => setKey(own, at, value)),
          );
          onSelect({ path: track.path, at });
        }}
      >
        {kindOf(track.path, composition) === 'color' ? (
          <span className="tint" style={{ background: gradientOf(track, loops) }} />
        ) : (
          <Trace track={track} composition={composition} />
        )}
        {!track.wave &&
          inTime.map(({ key, place }, order) => {
            const chosen = isSelected && selection?.at === key.at;
            return (
              <button
                type="button"
                // biome-ignore lint/suspicious/noArrayIndexKey: a button that moved would let go of the pointer.
                key={order}
                className="key"
                data-at={key.at}
                data-hold={key.ease === 'hold' || undefined}
                aria-pressed={chosen}
                aria-label={`${name}, key at ${secondsText(place * motion.duration)}`}
                style={{ left: `${place * 100}%` }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  // Choosing it opens the details, which narrows the lane, so that waits for the end.
                  held.current = key.at;
                  moved.current = false;
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event);
                }}
                onPointerUp={() => {
                  const at = held.current;
                  held.current = null;
                  if (at === null) return;
                  if (moved.current) {
                    following.current = at;
                    playhead.set(placeOf(track, at));
                  }
                  onSelect({ path: track.path, at });
                }}
                onPointerCancel={() => {
                  held.current = null;
                }}
                onClick={(event) => {
                  // Keys on the keyboard click too, with no pointer to count.
                  if (moved.current && event.detail > 0) return;
                  onSelect({ path: track.path, at: key.at });
                  playhead.set(place);
                }}
                onKeyDown={(event) => press(event, key)}
              />
            );
          })}
      </div>
    </li>
  );
}

/** A value of any setting: a number with its limits, or a color. */
function ValueInput(props: {
  composition: Composition;
  path: Path;
  label: string;
  value: Value;
  onChange(value: Value): void;
}) {
  const { composition, path, label, value, onChange } = props;
  const kind = kindOf(path, composition);
  if (!kind) return null;
  if (kind === 'color') {
    const used = usedColors(composition);
    return <Ink subject={label} value={String(value)} used={used} onChange={onChange} />;
  }
  return (
    <span className="reading" data-unit={pathUnit(path, composition)}>
      <NumberInput
        label={label}
        value={Number(Number(value).toFixed(2))}
        min={kind.min}
        max={kind.max}
        step={kind.step}
        onCommit={onChange}
      />
    </span>
  );
}

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setting">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

interface DetailProps extends LaneProps {
  onClose(): void;
}

/** Everything about the chosen track, and the chosen key in it. */
function Detail({ studio, track, selection, onSelect, onClose }: DetailProps) {
  const { composition, editMotion, playhead } = studio;
  const motion = composition.motion as Motion;
  const { path, wave } = track;
  const name = pathName(path, composition);
  const key = track.keys.find(({ at }) => at === selection?.at);
  const kind = kindOf(path, composition);
  const change = (gesture: string, next: Partial<Track>) =>
    editMotion(`${gesture} ${path}`, (current) =>
      withTrack(current, path, (own) => ({ ...own, ...next })),
    );
  const changeKey = (gesture: string, next: Partial<Key>) =>
    change(`${gesture} ${key?.at}`, {
      keys: track.keys.map((item) => (item === key ? { ...item, ...next } : item)),
    });

  function swing(on: boolean) {
    if (on === (wave !== null)) return;
    const values = track.keys.map((item) => item.value);
    const now = read(composition, path);
    if (!on) {
      const keys = track.keys.length
        ? track.keys
        : [
            { at: 0, value: wave?.low ?? now, ease: EASES['Ease both'] as Ease },
            { at: 0.5, value: wave?.high ?? now, ease: EASES['Ease both'] as Ease },
          ];
      change('kind', { wave: null, keys });
      return;
    }
    const numbers = values.map(Number);
    const [low, high] =
      kind === 'color' || values.length < 2
        ? [
            values[0] ?? now,
            values[1] ?? (kind && kind !== 'color' ? kind.max : composition.ground),
          ]
        : [Math.min(...numbers), Math.max(...numbers)];
    change('kind', { wave: { shape: 'sine', low, high, cycles: 1 } });
    onSelect({ path, at: null });
  }

  return (
    <section className="detail" aria-label={`${name}, motion`}>
      <div className="detail-head">
        <h4>{name}</h4>
        <button
          type="button"
          className="icon-button"
          aria-label={`Remove the motion of ${name}`}
          onClick={() => {
            editMotion(`remove ${path}`, (current) => ({
              ...current,
              tracks: current.tracks.filter((item) => item.path !== path),
            }));
            onSelect(null);
            const { tracks } = motion;
            const place = tracks.findIndex((item) => item.path === path);
            const next = tracks[place + 1] ?? tracks[place - 1];
            focusLater(() =>
              next ? labelOf(next.path) : document.querySelector('.timeline .add-track'),
            );
          }}
        >
          <Trash2 aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </div>
      <Choice
        label={`${name} moves by`}
        value={wave ? 'wave' : 'keys'}
        options={[
          { value: 'keys', label: 'Keys' },
          { value: 'wave', label: 'Wave' },
        ]}
        onChange={(next) => swing(next === 'wave')}
      />
      {wave ? (
        <>
          <Choice
            label="Wave shape"
            value={wave.shape}
            options={SHAPES.map((value) => ({ value, label: SHAPE_NAMES[value] }))}
            onChange={(shape: Shape) => change('shape', { wave: { ...wave, shape } })}
          />
          {(['low', 'high'] as const).map((end) => (
            <Setting key={end} label={end === 'low' ? 'From' : 'To'}>
              <ValueInput
                composition={composition}
                path={path}
                label={`${name}, ${end === 'low' ? 'from' : 'to'}`}
                value={wave[end]}
                onChange={(value) => change(end, { wave: { ...wave, [end]: value } })}
              />
            </Setting>
          ))}
          <Setting label="Times a cycle">
            <span className="reading">
              <NumberInput
                label="Times a cycle"
                value={wave.cycles}
                min={1}
                max={MAX_CYCLES}
                step={1}
                onCommit={(cycles) => change('cycles', { wave: { ...wave, cycles } })}
              />
            </span>
          </Setting>
        </>
      ) : key ? (
        <div className="key-detail">
          <div>
            <Setting label="Time">
              <span className="reading" data-unit="s">
                <NumberInput
                  label="Key time"
                  value={Number((placeOf(track, key.at) * motion.duration).toFixed(2))}
                  min={0}
                  max={motion.duration}
                  step={0.05}
                  onCommit={(seconds) => {
                    const next = moveKey(
                      track,
                      key.at,
                      localTime(track, seconds / motion.duration),
                    );
                    const at = next.keys.find(
                      (item) => !track.keys.some((k) => k.at === item.at),
                    )?.at;
                    if (at === undefined) return;
                    change('time', { keys: next.keys });
                    onSelect({ path, at });
                    playhead.set(placeOf(track, at));
                  }}
                />
              </span>
            </Setting>
            <Setting label="Value">
              <ValueInput
                composition={composition}
                path={path}
                label="Key value"
                value={key.value}
                onChange={(value) => changeKey('value', { value })}
              />
            </Setting>
            <label className="setting">
              <span>Easing</span>
              <select
                value={eased(key.ease)}
                onChange={(event) => {
                  const next = event.target.value;
                  const ease = next in EASES ? EASES[next as keyof typeof EASES] : [0.3, 0, 0.3, 1];
                  changeKey('ease', { ease: ease as Ease });
                }}
              >
                {EASE_NAMES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
                <option>Custom</option>
              </select>
            </label>
            <button
              type="button"
              className="button"
              disabled={track.keys.length < 2}
              onClick={() => {
                removeKey(studio, track, key.at);
                onSelect({ path, at: null });
              }}
            >
              Delete this key
            </button>
          </div>
          {key.ease !== 'hold' && (
            <Curve ease={key.ease} onChange={(ease) => changeKey('curve', { ease })} />
          )}
        </div>
      ) : (
        <p className="hint">Choose a key to edit it, or add one at the playhead.</p>
      )}
      <Setting label="Phase offset">
        <span className="reading" data-unit="%">
          <NumberInput
            label="Phase offset"
            value={Math.round(track.offset * 100)}
            {...PERCENT}
            onCommit={(percent) => {
              change('offset', { offset: (percent % 100) / 100 });
            }}
          />
        </span>
      </Setting>
    </section>
  );
}

/** Time from the start to the end of the cycle. Drag, click or use the arrow keys. */
function Ruler({ studio, onScrub }: { studio: Studio; onScrub(): void }) {
  const { composition, playhead } = studio;
  const duration = composition.motion?.duration ?? 0;
  const ruler = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => {
      const position = playhead.get();
      hand.current?.style.setProperty('--at', `${position}`);
      const time = secondsText(position * duration);
      hand.current?.setAttribute('aria-valuenow', (position * duration).toFixed(2));
      hand.current?.setAttribute('aria-valuetext', `${time} of ${secondsText(duration)}`);
    };
    show();
    return playhead.follow(show);
  }, [playhead, duration]);
  const scrub = (event: PointerEvent) => {
    const box = ruler.current?.getBoundingClientRect();
    if (!box) return;
    onScrub();
    playhead.set(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ruler.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(ruler.current);
    return () => observer.disconnect();
  }, []);
  // Whole seconds, or fewer marks where those would crowd.
  const most = Math.max(1, Math.min(12, width / 32));
  const gap = [1, 2, 5, 10, 20, 30].find((step) => duration / step <= most) ?? 60;
  const marks = Array.from({ length: Math.ceil(duration / gap) }, (_, i) => i * gap);
  return (
    <div
      ref={ruler}
      className="ruler"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        hand.current?.focus({ preventScroll: true });
        event.preventDefault();
        scrub(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event);
      }}
    >
      {marks.map((mark) => (
        <span key={mark} className="mark" style={{ left: `${(mark / duration) * 100}%` }}>
          {mark}
        </span>
      ))}
      <div
        ref={hand}
        className="hand"
        role="slider"
        tabIndex={0}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={0}
        onKeyDown={(event) => {
          const step = (event.shiftKey ? 1 : 0.1) / duration;
          const now = playhead.get();
          const next = {
            ArrowLeft: now - step,
            ArrowDown: now - step,
            ArrowRight: now + step,
            ArrowUp: now + step,
            PageDown: now - 0.1,
            PageUp: now + 0.1,
            Home: 0,
            End: 1,
          }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          onScrub();
          playhead.set(Math.min(1, Math.max(0, next)));
        }}
      />
    </div>
  );
}

interface TimelineProps {
  studio: Studio;
  selection: Selection | null;
  onSelect(selection: Selection | null): void;
  /** Called before the playhead is moved by hand. */
  onScrub(): void;
  /** Play at full speed although it flashes. */
  full: boolean;
  onFull(full: boolean): void;
  onMessage(text: string): void;
  /** Show a preset at once by playing it. */
  onPlay(): void;
}

/** What needs attention before this motion is shared, worked out once changes pause. */
function useWarnings(composition: Composition) {
  const [found, setFound] = useState<{ rate: number; jump: Track | null }>({ rate: 0, jump: null });
  useEffect(() => {
    const timer = setTimeout(
      () => setFound({ rate: flashRate(composition), jump: jumpsAt(composition) }),
      300,
    );
    return () => clearTimeout(timer);
  }, [composition]);
  return found;
}

export function MotionMenu(props: Pick<TimelineProps, 'studio' | 'onMessage' | 'onPlay'>) {
  const { studio, onMessage, onPlay } = props;
  const { composition, editWhole, playhead } = studio;
  const use = (name: string, motion: Motion | null) => {
    playhead.set(0);
    editWhole(`preset ${name}`, (current) => ({ ...current, motion }));
    if (motion) onPlay();
    if (motion && composition.motion?.tracks.length) {
      onMessage('This replaced the motion that was there. Undo brings it back.');
    }
  };
  return (
    <Menu.Root>
      <Menu.Trigger className="tool">
        <Sparkles aria-hidden="true" />
        Presets
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          className="positioner"
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={8}
        >
          <Menu.Popup className="popup menu">
            {(composition.motion || copied) && (
              <>
                <Menu.Item
                  className="menu-item"
                  disabled={!composition.motion?.tracks.length}
                  onClick={() => {
                    copied = composition.motion;
                    onMessage('Motion copied. Open another artwork and paste it there.');
                  }}
                >
                  <strong>Copy motion</strong>
                </Menu.Item>
                <Menu.Item
                  className="menu-item"
                  disabled={!copied}
                  onClick={() => copied && use('paste', copied)}
                >
                  <strong>Paste motion</strong>
                </Menu.Item>
                <Menu.Item
                  className="menu-item"
                  disabled={!composition.motion}
                  onClick={() => use('none', null)}
                >
                  <strong>Remove all motion</strong>
                </Menu.Item>
                <Menu.Separator className="menu-line" />
              </>
            )}
            {PRESETS.map((preset) => (
              <Menu.Item
                key={preset.name}
                className="menu-item"
                onClick={() => {
                  const motion = presetFor(preset, composition);
                  if (motion) use(preset.name, motion);
                  else if (preset.make(composition, 1).length === 0)
                    onMessage(`${preset.name} has nothing to move in this artwork.`);
                  else onMessage(`${preset.name} would flash in this artwork, however slow.`);
                }}
              >
                <strong>{preset.name}</strong>
                <span>{preset.note}</span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Choose a setting that should move. It starts with a key where the playhead stands. */
function AddTrack({ studio, onSelect }: Pick<TimelineProps, 'studio' | 'onSelect'>) {
  const { composition, playhead, editWhole } = studio;
  const free = pathsOf(composition).filter(
    (path) => !composition.motion?.tracks.some((track) => track.path === path),
  );
  const isFull = (composition.motion?.tracks.length ?? 0) >= MAX_TRACKS;
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="tool add-track">
        <Plus aria-hidden="true" />
        Add a setting
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="positioner"
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
        >
          <Popover.Popup className="popup menu">
            <Popover.Title className="popup-title">What should move?</Popover.Title>
            {isFull && <p className="hint">Up to {MAX_TRACKS} settings can move at once.</p>}
            {(isFull ? [] : free).map((path) => (
              <button
                type="button"
                key={path}
                className="menu-item"
                onClick={() => {
                  const position = playhead.get();
                  editWhole(`add ${path}`, (current) => toggleKeys(current, [path], position));
                  onSelect({ path, at: Number(position.toFixed(4)) });
                  setOpen(false);
                  focusLater(() => labelOf(path));
                }}
              >
                {pathName(path, composition)}
              </button>
            ))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The tracks of a motion, with everything that sets its pace. */
export function Timeline(props: TimelineProps) {
  const { studio, selection, onSelect, onScrub, full, onFull, onMessage, onPlay } = props;
  const { composition, editMotion, editWhole, playhead } = studio;
  const { motion } = composition;
  const { rate, jump } = useWarnings(composition);
  const chosen = motion?.tracks.find(({ path }) => path === selection?.path);

  if (!motion || motion.tracks.length === 0) {
    return (
      <section className="timeline empty" aria-label="Timeline">
        <p>
          Nothing moves along the timeline yet. Start from a preset, or add a setting and give it
          keys.
        </p>
        <div className="timeline-tools">
          <AddTrack studio={studio} onSelect={onSelect} />
          <MotionMenu studio={studio} onMessage={onMessage} onPlay={onPlay} />
        </div>
      </section>
    );
  }

  const canKey = chosen && !chosen.wave && applies(chosen, composition);
  const isFull = chosen && chosen.keys.length >= MAX_KEYS;
  return (
    <section className="timeline" aria-label="Timeline">
      <div className="timeline-tools">
        <Choice
          label="Playback"
          value={motion.mode}
          options={MODES.map((value) => ({ value, label: MODE_NAMES[value] }))}
          onChange={(mode: Mode) => editMotion('mode', (current) => ({ ...current, mode }))}
        />
        <Setting label="Length">
          <span className="reading" data-unit="s">
            <NumberInput
              label="Length in seconds"
              value={motion.duration}
              {...DURATION}
              onCommit={(duration) => editMotion('duration', (now) => ({ ...now, duration }))}
            />
          </span>
        </Setting>
        <Setting label="Speed">
          <span className="reading" data-unit="%">
            <NumberInput
              label="Speed"
              value={motion.speed}
              {...SPEED}
              onCommit={(speed) => editMotion('speed', (now) => ({ ...now, speed }))}
            />
          </span>
        </Setting>
        <button
          type="button"
          className="tool"
          aria-pressed={motion.reverse}
          onClick={() => editMotion('reverse', (now) => ({ ...now, reverse: !now.reverse }))}
        >
          Backwards
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="tool"
          disabled={!canKey}
          onClick={() => {
            if (!chosen) return;
            const position = playhead.get();
            const near = keyAt(chosen, position);
            if (!near && isFull) {
              onMessage(`A setting takes up to ${MAX_KEYS} keys.`);
              return;
            }
            if (near) onMessage('There is a key here already, and it is chosen now.');
            else editWhole(`add ${chosen.path}`, (now) => toggleKeys(now, [chosen.path], position));
            onSelect({
              path: chosen.path,
              at: near?.at ?? localTime(chosen, Number(position.toFixed(4))),
            });
          }}
        >
          <Diamond aria-hidden="true" />
          Add a key
        </button>
        <AddTrack studio={studio} onSelect={onSelect} />
        <MotionMenu studio={studio} onMessage={onMessage} onPlay={onPlay} />
      </div>
      {/* Always there, because only a change inside it is read out. */}
      <div aria-live="polite">
        {rate > FLASH_LIMIT && (
          <p className="warning">
            {full
              ? `Light and dark may trade places ${rate.toFixed(0)} times a second. That can harm people with photosensitive epilepsy.`
              : `Played at ${Math.round((FLASH_LIMIT / rate) * 100)}% speed so that it does not flash. Lengthen it, or move less.`}
            <button type="button" className="link" onClick={() => onFull(!full)}>
              {full ? 'Play safely' : 'Play at full speed'}
            </button>
          </p>
        )}
        {jump && (
          <p className="warning">
            {pathName(jump.path, composition)} jumps where{' '}
            {jump.offset ? 'it starts over, because of its phase offset' : 'the loop starts over'}.
            <button
              type="button"
              className="link"
              onClick={() =>
                editMotion('mode', (now) => ({
                  ...withTrack(now, jump.path, (track) => ({ ...track, offset: 0 })),
                  mode: now.mode === 'loop' ? 'pingpong' : now.mode,
                }))
              }
            >
              {motion.mode === 'loop' ? 'Go back and forth instead' : 'Remove the offset'}
            </button>
          </p>
        )}
      </div>
      <div className="timeline-body">
        <div className="lanes" style={{ '--tracks': motion.tracks.length } as CSSProperties}>
          <div className="lane-row ruler-row">
            <span />
            <Ruler studio={studio} onScrub={onScrub} />
          </div>
          <ul>
            {motion.tracks.map((track) => (
              <Lane
                key={track.path}
                studio={studio}
                track={track}
                selection={selection}
                onSelect={onSelect}
              />
            ))}
          </ul>
        </div>
        {chosen && (
          <Detail
            studio={studio}
            track={chosen}
            selection={selection}
            onSelect={onSelect}
            onClose={() => {
              onSelect(null);
              focusLater(() => labelOf(chosen.path));
            }}
          />
        )}
      </div>
    </section>
  );
}

/** Time played and the length of the cycle. */
export function Clock({ studio }: { studio: Studio }) {
  const { composition, playhead } = studio;
  const duration = composition.motion?.duration ?? 0;
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      if (text.current) text.current.textContent = (playhead.get() * duration).toFixed(1);
    };
    show();
    return playhead.follow(show);
  }, [playhead, duration]);
  return (
    <span className="clock" aria-hidden="true">
      <span ref={text}>0.0</span> / {secondsText(duration)}
    </span>
  );
}
