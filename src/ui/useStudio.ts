import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  type Composition,
  type Form,
  type Plate,
  type PlateId,
  toSeed,
} from '../engine/composition';
import { normalize } from '../engine/normalize';
import { decode, encode } from '../engine/share';
import { FIRST, STUDIES, type Study } from '../engine/studies';
import { absorb, type Motion, touches, withMotion } from '../engine/timeline';
import { compose, vary } from '../engine/variation';
import type { Playhead } from './playhead';

interface Entry {
  composition: Composition;
  /** What Reset returns to. */
  base: Composition;
  study: Study | null;
}

interface State extends Entry {
  past: Entry[];
  future: Entry[];
  /** Changes to one control in one press, or in quick succession, are a single step for Undo. */
  gesture: string;
  press: number;
  at: number;
  /** Goes up when the whole picture changes at once, as opposed to one value moving. */
  jumps: number;
}

type Action =
  | {
      type: 'edit';
      change: (current: Composition) => Composition;
      /** Where the playhead stands, for a change to the picture there. Null changes the artwork. */
      position: number | null;
      gesture: string;
      /** Identifies the press of a pointer that makes the change, or 0. */
      press: number;
      at: number;
    }
  | { type: 'open'; entry: Entry }
  | { type: 'jump'; change: (from: Entry) => Composition }
  | { type: 'settle' }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY = 100;
const GESTURE_MS = 900;
/** Browsers refuse more than some hundred changes of the address in half a minute. */
const ADDRESS_MS = 400;

const fromStudy = (study: Study): Entry => ({
  composition: study.composition,
  base: study.composition,
  study,
});

const entryOf = ({ composition, base, study }: State): Entry => ({ composition, base, study });

const codes = new WeakMap<Composition, string>();

/** What a link says about an artwork. Asked for several times after each change, so it is kept. */
export function codeOf(composition: Composition): string {
  const known = codes.get(composition);
  if (known !== undefined) return known;
  const code = encode(composition);
  codes.set(composition, code);
  return code;
}

const isSame = (a: Composition, b: Composition) => codeOf(a) === codeOf(b);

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
      const { change, position } = action;
      const changed =
        position === null ? change(now.composition) : absorb(now.composition, change, position);
      const composition = normalize(changed, now.composition);
      if (isSame(composition, now.composition)) return state;
      const { gesture, press, at } = action;
      const together = (press > 0 && press === state.press) || at - state.at < GESTURE_MS;
      const continues = state.gesture === gesture && together && state.past.length > 0;
      const history = continues ? { past: state.past, future: [] } : remember;
      return { ...state, ...history, composition, gesture, press, at };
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
  return { ...entry, past: [], future: [], gesture: '', press: 0, at: 0, jumps: 0 };
}

/** What the address says after `#`: the study's name while untouched, otherwise every value. */
export function addressOf(composition: Composition): string {
  const study = STUDIES.find((candidate) => isSame(candidate.composition, composition));
  return study ? study.id : codeOf(composition);
}

/** Numbers each press of a mouse button, pen or first finger. Returns 0 while nothing is pressed. */
function usePress(): () => number {
  const press = useRef({ count: 0, down: false });
  useEffect(() => {
    const follow = ({ type, isPrimary }: PointerEvent) => {
      if (!isPrimary) return;
      press.current.down = type === 'pointerdown';
      if (press.current.down) press.current.count++;
    };
    const types = ['pointerdown', 'pointerup', 'pointercancel'] as const;
    // Capture, so that this runs before the controls respond.
    for (const type of types) window.addEventListener(type, follow, true);
    return () => {
      for (const type of types) window.removeEventListener(type, follow, true);
    };
  }, []);
  return useCallback(() => (press.current.down ? press.current.count : 0), []);
}

interface StudioOptions {
  playhead: Playhead;
  /** The moment on screen while the form moves by itself, and null while it rests. */
  live(): number | null;
  /** Called before a change to a setting that moves, which has to stand still for it. */
  onHold(): void;
}

export function useStudio({ playhead, live, onHold }: StudioOptions) {
  const [state, send] = useReducer(reduce, null, start);
  const { composition } = state;
  const press = usePress();
  const latest = useRef(composition);
  latest.current = composition;
  const dispatch = useCallback((action: Action) => send({ action, live: live() }), [live]);

  // Keep the address current, so reloading, bookmarking and sharing all bring the artwork back.
  // A single change is written at once, because it is too late once the page is left. Browsers limit
  // how often that may happen, so a series of changes waits for a pause.
  const written = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const write = () => {
      written.current = performance.now();
      window.history.replaceState(null, '', `#${addressOf(composition)}`);
    };
    const since = performance.now() - written.current;
    if (since > ADDRESS_MS) {
      write();
      return;
    }
    const timer = setTimeout(write, ADDRESS_MS - since);
    return () => clearTimeout(timer);
  }, [composition]);

  useEffect(() => {
    const follow = () => {
      const entry = readAddress();
      if (!entry) return;
      playhead.set(0);
      dispatch({ type: 'open', entry });
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [dispatch, playhead]);

  const edit = useCallback(
    (gesture: string, change: (current: Composition) => Composition) => {
      const position = playhead.get();
      if (touches(latest.current, change, position)) onHold();
      dispatch({ type: 'edit', gesture, change, position, press: press(), at: performance.now() });
    },
    [dispatch, press, playhead, onHold],
  );
  /** Change the artwork itself, whatever the playhead shows of it. */
  const editWhole = useCallback(
    (gesture: string, change: (current: Composition) => Composition) => {
      const [own, at] = [press(), performance.now()];
      dispatch({ type: 'edit', gesture, change, position: null, press: own, at });
    },
    [dispatch, press],
  );
  const editMotion = useCallback(
    (gesture: string, change: (motion: Motion) => Motion) =>
      editWhole(`motion ${gesture}`, (current) => withMotion(current, change)),
    [editWhole],
  );
  const openEntry = useCallback(
    (made: Composition, study: Study | null) => {
      playhead.set(0);
      dispatch({ type: 'open', entry: { composition: made, base: made, study } });
    },
    [dispatch, playhead],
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

  /** None of these change, so that what only uses them need not be drawn again. */
  const actions = useMemo(
    () => ({
      edit,
      editWhole,
      editMotion,
      editForm,
      editPlate,
      setSeed: (seed: number) =>
        edit('seed', (current) => ({ ...current, seed: toSeed(seed, current.seed) })),
      openStudy: (study: Study) => openEntry(study.composition, study),
      /** Open an artwork that is not a study, or the study it turns out to be. */
      openArtwork: (made: Composition) =>
        openEntry(made, STUDIES.find((item) => isSame(item.composition, made)) ?? null),
      shuffle: (seed: number) => openEntry(compose(seed), null),
      vary: (seed: number) =>
        dispatch({ type: 'jump', change: ({ composition }) => vary(composition, seed) }),
      reset: () => dispatch({ type: 'jump', change: ({ base }) => base }),
      /** Keep the moment on screen, when the artwork is about to stop. */
      settle: () => dispatch({ type: 'settle' }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
      /** The artwork as it is when this is called. */
      latest: () => latest.current,
    }),
    [dispatch, edit, editWhole, editMotion, editForm, editPlate, openEntry],
  );

  return {
    ...actions,
    composition,
    playhead,
    study: state.study,
    base: state.base,
    jumps: state.jumps,
    isEdited: !isSame(composition, state.base),
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}

export type Studio = ReturnType<typeof useStudio>;
