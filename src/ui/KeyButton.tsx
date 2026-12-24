import { Diamond } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { keyAt, kindOf, type Path, toggleKeys, trackOf } from '../engine/timeline';
import type { Selection } from './Timeline';
import type { Studio } from './useStudio';

interface KeyButtonProps {
  studio: Studio;
  /** The settings that get a key together, for example both sides of a position. */
  paths: Path[];
  name: string;
  onSelect(selection: Selection): void;
}

/** A diamond beside a setting: empty while it rests, outlined while it moves, full on a key. */
export function KeyButton({ studio, paths, name, onSelect }: KeyButtonProps) {
  const { composition, playhead, editWhole } = studio;
  const position = useSyncExternalStore(playhead.followCalmly, playhead.calm);
  const [path] = paths;
  if (!path || paths.some((item) => !kindOf(item, composition))) return <span />;
  const tracks = paths.map((item) => trackOf(composition, item));
  const wavy = tracks.some((track) => track?.wave);
  const onKey = !wavy && tracks.every((track) => keyAt(track, position));
  const moves = tracks.some(Boolean);
  const label = wavy
    ? `Edit the wave of ${name}`
    : onKey
      ? `Remove the key of ${name} here`
      : `Add a key for ${name} here`;
  return (
    <button
      type="button"
      className="key-button"
      data-state={onKey ? 'key' : moves ? 'moves' : 'rests'}
      aria-label={label}
      title={label}
      onClick={() => {
        const at = playhead.get();
        if (!wavy) editWhole(`key ${paths}`, (now) => toggleKeys(now, paths, at));
        onSelect({ path, at: wavy || onKey ? null : Number(at.toFixed(4)) });
      }}
    >
      <Diamond aria-hidden="true" />
    </button>
  );
}
