import { Diamond, Trash2 } from 'lucide-react';
import type { Composition } from '../engine/composition';
import {
  applies,
  EASES,
  type Ease,
  type Key,
  keyAt,
  kindOf,
  localTime,
  MAX_CYCLES,
  MAX_KEYS,
  MAX_TRACKS,
  type Motion,
  moveKey,
  type Path,
  read,
  SHAPES,
  type Shape,
  type Track,
  toggleKeys,
  type Value,
  withTrack,
} from '../engine/timeline';
import { Choice } from './Choice';
import { CurveButton } from './Curve';
import { pathName, pathUnit } from './copy';
import { focusLater } from './focus';
import { Ink, usedColors } from './Inks';
import { NumberInput } from './NumberInput';
import { Setting } from './Setting';
import { labelOf, placeOf, removeKey, type Selection } from './track';
import type { Studio } from './useStudio';

const SHAPE_NAMES: Record<Shape, string> = {
  sine: 'Sine',
  triangle: 'Triangle',
  saw: 'Saw',
  pulse: 'Pulse',
  wander: 'Wander',
};
const EASE_NAMES = Object.keys(EASES) as (keyof typeof EASES)[];
const PERCENT = { min: 0, max: 100, step: 1 };

const MOVES = [
  { value: 'keys', label: 'Keys' },
  { value: 'wave', label: 'Wave' },
] as const;
const SHAPE_OPTIONS = SHAPES.map((value) => ({ value, label: SHAPE_NAMES[value] }));

function eased(ease: Ease): string {
  const name = EASE_NAMES.find((key) => JSON.stringify(EASES[key]) === JSON.stringify(ease));
  return name ?? 'Custom';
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

interface InspectorProps {
  studio: Studio;
  track: Track;
  selection: Selection | null;
  onSelect(selection: Selection | null): void;
  onMessage(text: string, undo?: () => void): void;
}

/** Everything about the chosen track, and below it the chosen key. It keeps its height, so the lanes stay put. */
export function Inspector({ studio, track, selection, onSelect, onMessage }: InspectorProps) {
  const { composition, editMotion, editWhole, playhead } = studio;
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

  /** A key at the playhead, or the one that is there already. */
  function addKey() {
    const position = playhead.get();
    const near = keyAt(track, position);
    if (!near && track.keys.length >= MAX_KEYS) {
      onMessage(`A setting takes up to ${MAX_KEYS} keys.`);
      return;
    }
    if (near) onMessage('There is a key here already, and it is chosen now.');
    else editWhole(`add ${path}`, (now) => toggleKeys(now, [path], position));
    onSelect({ path, at: near?.at ?? localTime(track, Number(position.toFixed(4))) });
  }

  function removeTrack() {
    const { tracks } = motion;
    const place = tracks.indexOf(track);
    const next = tracks[place + 1] ?? tracks[place - 1];
    editMotion(`remove ${path}`, (current) => ({
      ...current,
      tracks: current.tracks.filter((item) => item.path !== path),
    }));
    onSelect(null);
    onMessage(`${name} stands still now.`, () => {
      // It may be back already, or its place taken.
      editMotion(`put back ${path}`, (current) =>
        current.tracks.length >= MAX_TRACKS || current.tracks.some((item) => item.path === path)
          ? current
          : { ...current, tracks: current.tracks.toSpliced(place, 0, track) },
      );
      onSelect({ path, at: null });
      focusLater(() => labelOf(path));
    });
    focusLater(() => (next ? labelOf(next.path) : document.querySelector('.timeline .add-track')));
  }

  return (
    <section className="inspector" aria-label={`${name}, motion`}>
      <div className="inspector-line">
        <h3>{name}</h3>
        <Choice
          label={`${name} moves by`}
          value={wave ? 'wave' : 'keys'}
          options={MOVES}
          onChange={(next) => swing(next === 'wave')}
        />
        <Setting label="Phase offset">
          <span className="reading" data-unit="%">
            <NumberInput
              label="Phase offset"
              value={Math.round(track.offset * 100)}
              {...PERCENT}
              onCommit={(percent) => change('offset', { offset: (percent % 100) / 100 })}
            />
          </span>
        </Setting>
        <span className="spacer" />
        <button
          type="button"
          className="tool"
          disabled={wave !== null || !applies(track, composition)}
          onClick={addKey}
        >
          <Diamond aria-hidden="true" />
          Add a key
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={`Remove the motion of ${name}`}
          title="Remove this motion"
          onClick={removeTrack}
        >
          <Trash2 aria-hidden="true" />
        </button>
      </div>
      <div className="inspector-line">
        {wave ? (
          <>
            <Choice
              label="Wave shape"
              value={wave.shape}
              options={SHAPE_OPTIONS}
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
              <span className="reading short">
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
          <>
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
            {key.ease !== 'hold' && (
              <CurveButton ease={key.ease} onChange={(ease) => changeKey('curve', { ease })} />
            )}
            <span className="spacer" />
            <button
              type="button"
              className="tool"
              disabled={track.keys.length < 2}
              onClick={() => {
                removeKey(studio, track, key.at);
                onSelect({ path, at: null });
              }}
            >
              Delete this key
            </button>
          </>
        ) : (
          <p className="quiet">Choose a key to edit it, or add one at the playhead.</p>
        )}
      </div>
    </section>
  );
}
