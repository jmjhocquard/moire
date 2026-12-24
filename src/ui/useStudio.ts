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
  | { type: 'jump'; composition: Composition }
  | { type: 'settle'; moment: number }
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

export const isSame = (a: Composition, b: Composition) => encode(a) === encode(b);

function reduce(state: State, action: Action): State {
  const remember = { past: [...state.past, entryOf(state)].slice(-HISTORY), future: [] };
  switch (action.type) {
    case 'edit': {
      const composition = normalize(action.change(state.composition), state.composition);
      if (isSame(composition, state.composition)) return state;
      const continues =
        state.gesture === action.gesture &&
        action.at - state.at < GESTURE_MS &&
        state.past.length > 0;
      const history = continues ? { past: state.past, future: [] } : remember;
      return { ...state, ...history, composition, gesture: action.gesture, at: action.at };
    }
    case 'open':
      return { ...state, ...remember, ...action.entry, gesture: '', jumps: state.jumps + 1 };
    case 'jump':
      if (isSame(action.composition, state.composition)) return state;
      return {
        ...state,
        ...remember,
        composition: action.composition,
        gesture: '',
        jumps: state.jumps + 1,
      };
    case 'settle': {
      const composition = normalize(
        { ...state.composition, moment: action.moment },
        state.composition,
      );
      return { ...state, ...remember, composition, gesture: '' };
    }
    case 'undo': {
      const entry = state.past.at(-1);
      if (!entry) return state;
      return {
        ...state,
        ...entry,
        past: state.past.slice(0, -1),
        future: [entryOf(state), ...state.future],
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
        past: [...state.past, entryOf(state)],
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
  return { composition: found, base: found, study: null };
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

export function useStudio() {
  const [state, dispatch] = useReducer(reduce, null, start);
  const { composition } = state;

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
  }, []);

  const edit = useCallback(
    (gesture: string, change: (current: Composition) => Composition) =>
      dispatch({ type: 'edit', gesture, change, at: performance.now() }),
    [],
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
    vary: (seed: number, from: Composition) =>
      dispatch({ type: 'jump', composition: vary(from, seed) }),
    reset: () => dispatch({ type: 'jump', composition: state.base }),
    settle: (moment: number) => dispatch({ type: 'settle', moment }),
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
  };
}

export type Studio = ReturnType<typeof useStudio>;
