import { type Path, type Track, withTrack } from '../engine/timeline';
import { focusLater } from './focus';
import type { Studio } from './useStudio';

/** The key or track being edited. `at` is null when the whole track is. */
export interface Selection {
  path: Path;
  at: number | null;
}

/** Where a key of a track that runs ahead shows in the cycle. */
export const placeOf = (track: Track, at: number) =>
  track.offset === 0 ? at : (((at - track.offset) % 1) + 1) % 1;

const laneOf = (path: Path) => document.querySelector(`.lane-row[data-path="${path}"]`);
export const labelOf = (path: Path) => laneOf(path)?.querySelector('.lane-label');

/** Take a key away and move on to its neighbor. A track keeps its last key. */
export function removeKey(studio: Studio, { path, keys }: Track, at: number) {
  if (keys.length < 2) return;
  const place = keys.findIndex((key) => key.at === at);
  const next = keys[place + 1] ?? keys[place - 1];
  studio.editMotion(`remove ${path} ${at}`, (current) =>
    withTrack(current, path, (own) => ({ ...own, keys: own.keys.filter((key) => key.at !== at) })),
  );
  focusLater(() => laneOf(path)?.querySelector(`[data-at="${next?.at}"]`) ?? labelOf(path));
}
