import { Diamond } from 'lucide-react';
import { type ContextType, createContext, useContext, useSyncExternalStore } from 'react';
import { keyAt, kindOf, type Path, toggleKeys, trackOf } from '../engine/timeline';
import type { Selection } from './track';
import type { Studio } from './useStudio';

/**
 * Where the buttons put keys, or null while there is no timeline in use. A context, so that a setting
 * whose value stays the same is not drawn again for the sake of its button.
 */
export const Keying = createContext<{
  studio: Studio;
  onSelect(selection: Selection): void;
} | null>(null);

interface KeyButtonProps {
  /** The settings that get a key together, for example both sides of a position. */
  paths: Path[];
  name: string;
}

/** A diamond beside a setting: empty while it rests, outlined while it moves, full on a key. */
export function KeyButton(props: KeyButtonProps) {
  const keying = useContext(Keying);
  return keying && <Key {...props} {...keying} />;
}

function Key({
  studio,
  paths,
  name,
  onSelect,
}: KeyButtonProps & NonNullable<ContextType<typeof Keying>>) {
  const { composition, playhead, editWhole } = studio;
  const position = useSyncExternalStore(playhead.followCalmly, playhead.calm);
  const [path] = paths;
  if (!path || paths.some((item) => !kindOf(item, composition))) return null;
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
