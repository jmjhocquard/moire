import { useCallback, useEffect, useReducer } from 'react';
import {
  type Composition,
  type Form,
  type FormKind,
  normalize,
  type Plate,
  type PlateId,
  toSeed,
} from '../engine/composition';
import { decode, encode } from '../engine/share';
import { FIRST, STUDIES, type Study } from '../engine/studies';
import { compose, vary } from '../engine/variation';

interface Entry {
  composition: Composition;
  /** What Reset returns to. */
  base: Composition;
  study: Study | null;
}

interface State extends Entry {
  past: Entry[];
  future: Entry[];
  /** Quick successive changes to one control count as a single step for Undo. */
  gesture: string;
  at: number;
  /** Goes up when the whole picture changes at once, as opposed to one value moving. */
  jumps: number;
}

type Action =
  | { type: 'edit'; change: (current: Composition) => Composition; gesture: string; at: number }
  | { type: 'open'; entry: Entry }
  | { type: 'jump'; change: (from: Entry) => Composition }
  | { type: 'settle' }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY = 100;
const GESTURE_MS = 900;

const fromStudy = (study: Study): Entry => ({
  composition: study.composition,
  base: study.composition,
  study,
});

const entryOf = ({ composition, base, study }: State): Entry => ({ composition, base, study });

const isSame = (a: Composition, b: Composition) => encode(a) === encode(b);

interface Step {
  action: Action;
  /** The moment on screen while the artwork moves, which runs ahead of the settings. */
  live: number | null;
}

function reduce(state: State, { action, live }: Step): State {
  const moment = live ?? state.composition.moment;
  const now = { ...entryOf(state), composition: { ...state.composition, moment } };
  const remember = { past: [...state.past, now].slice(-HISTORY), future: [] };
  switch (action.type) {
    case 'edit': {
      const composition = normalize(action.change(now.composition), now.composition);
      if (isSame(composition, now.composition)) return state;
      const continues =
        state.gesture === action.gesture &&
        action.at - state.at < GESTURE_MS &&
        state.past.length > 0;
      const history = continues ? { past: state.past, future: [] } : remember;
      return { ...state, ...history, composition, gesture: action.gesture, at: action.at };
    }
    case 'open':
      return { ...state, ...remember, ...action.entry, gesture: '', jumps: state.jumps + 1 };
    case 'jump': {
      const composition = action.change(now);
      if (isSame(composition, now.composition)) return state;
      return { ...state, ...remember, composition, gesture: '', jumps: state.jumps + 1 };
    }
    case 'settle': {
      if (moment === state.composition.moment) return state;
      // Undo returns to where the artwork stood before it moved.
      const past = [...state.past, entryOf(state)].slice(-HISTORY);
      return { ...state, past, future: [], composition: now.composition, gesture: '' };
    }
    case 'undo': {
      const entry = state.past.at(-1);
      if (!entry) return state;
      return {
        ...state,
        ...entry,
        past: state.past.slice(0, -1),
        future: [now, ...state.future],
        gesture: '',
        jumps: state.jumps + 1,
      };
    }
    case 'redo': {
      const [entry, ...future] = state.future;
      if (!entry) return state;
      return {
        ...state,
        ...entry,
        past: [...state.past, now],
        future,
        gesture: '',
        jumps: state.jumps + 1,
      };
    }
  }
}

function readAddress(): Entry | null {
  const found = decode(window.location.hash);
  if (!found) return null;
  if ('composition' in found) return fromStudy(found);
  // A link made while a study moves differs from the study only in its moment.
  const study = STUDIES.find(({ composition }) =>
    isSame({ ...composition, moment: found.moment }, found),
  );
  return study
    ? { ...fromStudy(study), composition: found }
    : { composition: found, base: found, study: null };
}

function start(): State {
  const entry = readAddress() ?? fromStudy(FIRST);
  return { ...entry, past: [], future: [], gesture: '', at: 0, jumps: 0 };
}

/** What the address says after `#`: the study's name while untouched, otherwise every value. */
export function addressOf(composition: Composition): string {
  const study = STUDIES.find((candidate) => isSame(candidate.composition, composition));
  return study ? study.id : encode(composition);
}

/** `live` gives the moment on screen while the artwork moves, and null while it rests. */
export function useStudio(live: () => number | null) {
  const [state, send] = useReducer(reduce, null, start);
  const { composition } = state;
  const dispatch = useCallback((action: Action) => send({ action, live: live() }), [live]);

  // Keep the address current, so reloading, bookmarking and sharing all bring the artwork back.
  useEffect(() => {
    const timer = setTimeout(() => {
      window.history.replaceState(null, '', `#${addressOf(composition)}`);
    }, 400);
    return () => clearTimeout(timer);
  }, [composition]);

  useEffect(() => {
    const follow = () => {
      const entry = readAddress();
      if (entry) dispatch({ type: 'open', entry });
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [dispatch]);

  const edit = useCallback(
    (gesture: string, change: (current: Composition) => Composition) =>
      dispatch({ type: 'edit', gesture, change, at: performance.now() }),
    [dispatch],
  );
  const editForm = useCallback(
    (change: Partial<Form>) =>
      edit(`form ${Object.keys(change)}`, (current) => ({
        ...current,
        form: { ...current.form, ...change },
      })),
    [edit],
  );
  const editPlate = useCallback(
    (id: PlateId, change: Partial<Plate>) =>
      edit(`${id} ${Object.keys(change)}`, (current) => ({
        ...current,
        [id]: { ...current[id], ...change },
      })),
    [edit],
  );

  return {
    composition,
    study: state.study,
    base: state.base,
    jumps: state.jumps,
    isEdited: !isSame(composition, state.base),
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    edit,
    editForm,
    editPlate,
    setSeed: (seed: number) =>
      edit('seed', (current) => ({ ...current, seed: toSeed(seed, current.seed) })),
    setKind: (kind: FormKind, defaults: Partial<Form>) =>
      edit('kind', (current) => ({ ...current, form: { ...current.form, ...defaults, kind } })),
    openStudy: (study: Study) => dispatch({ type: 'open', entry: fromStudy(study) }),
    shuffle: (seed: number) => {
      const made = compose(seed);
      dispatch({ type: 'open', entry: { composition: made, base: made, study: null } });
    },
    vary: (seed: number) =>
      dispatch({ type: 'jump', change: ({ composition }) => vary(composition, seed) }),
    reset: () => dispatch({ type: 'jump', change: ({ base }) => base }),
    /** Keep the moment on screen, when the artwork is about to stop. */
    settle: () => dispatch({ type: 'settle' }),
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
  };
}

export type Studio = ReturnType<typeof useStudio>;
