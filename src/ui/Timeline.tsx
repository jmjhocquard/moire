import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';
import { AudioWaveform, Eye, EyeOff, Plus } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Composition } from '../engine/composition';
import { FLASH_LIMIT, flashRate, jumpsAt, PRESETS, presetFor } from '../engine/motion';
import {
  DURATION,
  type Key,
  kindOf,
  localTime,
  MAX_TRACKS,
  MODES,
  type Mode,
  type Motion,
  moveKey,
  pathsOf,
  SPEED,
  setKey,
  type Track,
  toggleKeys,
  valueAt,
  withTrack,
} from '../engine/timeline';
import { Choice } from './Choice';
import { pathName } from './copy';
import { focusLater } from './focus';
import { Inspector } from './Inspector';
import { NumberInput } from './NumberInput';
import { Setting } from './Setting';
import { labelOf, placeOf, removeKey, type Selection } from './track';
import type { Studio } from './useStudio';

const MODE_NAMES: Record<Mode, string> = { loop: 'Loop', pingpong: 'Ping-pong', once: 'Once' };
/** Kept between artworks, so that a motion can be used again on another one. */
let copied: Motion | null = null;

const secondsText = (seconds: number) => `${seconds.toFixed(1)} s`;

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
                  // It is chosen at the end, since moving it changes its name.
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
  onMessage(text: string, undo?: () => void): void;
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
        <AudioWaveform aria-hidden="true" />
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
  const { composition, editMotion } = studio;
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
      <div className="lanes" style={{ '--tracks': motion.tracks.length } as CSSProperties}>
        <div className="lane-row ruler-row">
          <AddTrack studio={studio} onSelect={onSelect} />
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
      {chosen && <Inspector {...{ studio, selection, onSelect, onMessage }} track={chosen} />}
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
