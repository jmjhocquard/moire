import {
  type Blend,
  type Composition,
  type FinishKey,
  type FormKey,
  type FormKind,
  type Pattern,
  PLATE_IDS,
  type PlateId,
  type PlateKey,
  type Tone,
} from '../engine/composition';
import { formKeys, plateKeys } from '../engine/controls';
import type { Study } from '../engine/studies';

export const FORM_NAMES: Record<FormKind, string> = {
  flat: 'Flat',
  wave: 'Wave',
  silk: 'Silk',
  lens: 'Lens',
  fold: 'Fold',
  twist: 'Twist',
  ripple: 'Ripple',
  well: 'Well',
  marble: 'Marble',
  lattice: 'Lattice',
  horizon: 'Horizon',
};

export const PATTERN_NAMES: Record<Pattern, string> = {
  lines: 'Lines',
  chevrons: 'Chevrons',
  rings: 'Rings',
  spiral: 'Spiral',
  rays: 'Rays',
  frames: 'Frames',
  dots: 'Dots',
  checks: 'Checks',
  rosette: 'Rosette',
  contours: 'Contours',
  labyrinth: 'Labyrinth',
  crystal: 'Crystal',
  needles: 'Needles',
  cubes: 'Cubes',
  tunnel: 'Tunnel',
};

export const BLEND_NAMES: Record<Blend, string> = {
  cover: 'Cover',
  overprint: 'Multiply',
  light: 'Screen',
  invert: 'Invert',
};

export const TONE_NAMES: Record<Tone, string> = { turns: 'In turn', form: 'By height' };

export interface Field<K extends string> {
  key: K;
  label: string;
  unit?: string;
}

type Labels<K extends string> = Partial<Record<K, [label: string, unit?: string]>>;

/** The same numbers mean something different to each form, so they are named for what they do. */
const FORM_LABELS: Record<FormKind, Labels<FormKey>> = {
  flat: {},
  wave: {
    amount: ['Height', '%'],
    size: ['Length'],
    detail: ['Squeeze', '%'],
    turn: ['Direction', '°'],
  },
  silk: {
    amount: ['Depth', '%'],
    size: ['Scale'],
    detail: ['Crumple', '%'],
    turn: ['Direction', '°'],
  },
  lens: { amount: ['Bulge', '%'], size: ['Radius'], detail: ['Spheres'], turn: ['Light', '°'] },
  fold: { amount: ['Depth', '%'], size: ['Width'], detail: ['Creases'], turn: ['Direction', '°'] },
  twist: { amount: ['Twist', '%'], size: ['Reach'], detail: ['Whirls'] },
  ripple: { amount: ['Height', '%'], size: ['Length'], detail: ['Sources'] },
  well: { amount: ['Depth', '%'], size: ['Reach'], detail: ['Wells'] },
  marble: {
    amount: ['Depth', '%'],
    size: ['Scale'],
    detail: ['Curl', '%'],
    turn: ['Direction', '°'],
  },
  lattice: {
    amount: ['Height', '%'],
    size: ['Length'],
    detail: ['Directions'],
    turn: ['Direction', '°'],
  },
  horizon: { amount: ['Depth', '%'], size: ['Softness'], turn: ['Tilt', '°'] },
};

/** For a position, and for a track that waits for a form with its setting. */
const OTHER_LABELS: Record<FormKey, [label: string, unit?: string]> = {
  amount: ['Strength', '%'],
  size: ['Size'],
  turn: ['Direction', '°'],
  detail: ['Detail'],
  x: ['Position x'],
  y: ['Position y'],
};

export const formField = (kind: FormKind, key: FormKey): Field<FormKey> => {
  const [label, unit = ''] = FORM_LABELS[kind][key] ?? OTHER_LABELS[key];
  return { key, label, unit };
};

/** The sliders of the form that change this artwork. Its position has its own row. */
export const formFields = (composition: Composition): Field<FormKey>[] =>
  formKeys(composition)
    .filter((key) => key !== 'x' && key !== 'y')
    .map((key) => formField(composition.form.kind, key));

const PLATE_LABELS: Record<PlateKey, [label: string, unit?: string]> = {
  pitch: ['Spacing'],
  angle: ['Angle', '°'],
  weight: ['Weight', '%'],
  follow: ['Follow form', '%'],
  swell: ['Swell', '%'],
  count: ['Count'],
  depth: ['Depth', '%'],
  grade: ['Gradient', '%'],
  phase: ['Phase', '%'],
  x: ['Position x'],
  y: ['Position y'],
};

const PATTERN_LABELS: Partial<Record<Pattern, Labels<PlateKey>>> = {
  chevrons: { count: ['Zigzag'], depth: ['Steepness', '%'] },
  spiral: { count: ['Arms'] },
  rays: { count: ['Rays'] },
  frames: { count: ['Sides'] },
  rosette: { count: ['Petals'], depth: ['Petal depth', '%'] },
  contours: { count: ['Levels'] },
  labyrinth: { count: ['Bands'] },
  crystal: { count: ['Symmetry'], depth: ['Bands'] },
  needles: { depth: ['Length', '%'], weight: ['Thickness', '%'] },
  tunnel: { count: ['Sectors'], phase: ['Travel', '%'] },
};

export function plateField(id: PlateId, pattern: Pattern, key: PlateKey): Field<PlateKey> {
  if (key === 'pitch' && id !== 'a') return { key, label: 'Spacing of A', unit: '%' };
  const [label, unit = ''] = PATTERN_LABELS[pattern]?.[key] ?? PLATE_LABELS[key];
  return { key, label, unit };
}

/** The sliders of a plate that change this artwork. Its position has its own row. */
export const plateFields = (id: PlateId, composition: Composition): Field<PlateKey>[] =>
  plateKeys(id, composition)
    .filter((key) => key !== 'x' && key !== 'y')
    .map((key) => plateField(id, composition[id].pattern, key));

export const FINISH_FIELDS: Field<FinishKey>[] = [
  { key: 'zoom', label: 'Zoom', unit: '%' },
  { key: 'turn', label: 'Turn', unit: '°' },
  { key: 'mirror', label: 'Mirrors' },
  { key: 'split', label: 'Color split', unit: '%' },
  { key: 'grain', label: 'Grain', unit: '%' },
];

/** A setting by its path in the timeline, for example "Plate B ink 2". */
export function pathName(path: string, composition: Composition): string {
  if (path === 'moment') return 'Moment of the form';
  if (path === 'ground') return 'Background';
  const [group = '', key = '', index] = path.split('.');
  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  if (group === 'form') {
    return `Form ${lower(formField(composition.form.kind, key as FormKey).label)}`;
  }
  if (group === 'finish') {
    const label = FINISH_FIELDS.find((field) => field.key === key)?.label ?? key;
    return key === 'zoom' || key === 'turn' ? `Picture ${lower(label)}` : label;
  }
  const plate = `Plate ${group.toUpperCase()}`;
  if (key === 'ink') return `${plate} ink ${Number(index) + 1}`;
  const { pattern } = composition[group as PlateId];
  return `${plate} ${lower(plateField(group as PlateId, pattern, key as PlateKey).label)}`;
}

export function pathUnit(path: string, composition: Composition): string {
  const [group = '', key = ''] = path.split('.');
  if (group === 'form') return formField(composition.form.kind, key as FormKey).unit ?? '';
  if (group === 'finish') return FINISH_FIELDS.find((field) => field.key === key)?.unit ?? '';
  if (!key) return '';
  return (
    plateField(group as PlateId, composition[group as PlateId].pattern, key as PlateKey).unit ?? ''
  );
}

/** `own` is the name someone gave the artwork when they kept it. */
export const titleOf = (study: Study | null, own: string | undefined, { seed }: Composition) =>
  study?.name ?? own ?? `No. ${seed}`;

/** A study's own note only fits while the study is untouched. */
export function noteOf(study: Study | null, composition: Composition, isEdited: boolean): string {
  return study && !isEdited ? study.note : `${sentence(describeArtwork(composition))}.`;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const SHAPED_BY: Record<FormKind, string> = {
  flat: 'laid flat',
  wave: 'bent by a wave',
  silk: 'draped over silk',
  lens: 'seen through a lens',
  fold: 'pressed into folds',
  twist: 'twisted',
  ripple: 'crossed by ripples',
  well: 'falling into a well',
  marble: 'swirled like marble',
  lattice: 'raised into a lattice',
  horizon: 'stretching to a horizon',
};

/** The composition in a few words, for people who cannot see it. */
export function describeArtwork(composition: Composition): string {
  const names = PLATE_IDS.filter((id) => composition[id].on)
    .map((id) => PATTERN_NAMES[composition[id].pattern].toLowerCase())
    .reverse();
  if (names.length === 0) return 'an empty sheet';
  const words = names.map((name, i) => (name === names[i - 1] ? `more ${name}` : name));
  const mirrored = composition.finish.mirror ? ', mirrored' : '';
  return `${words.join(' over ')}, ${SHAPED_BY[composition.form.kind]}${mirrored}`;
}

export function fileStem(study: Study | null, seed: number, edited: boolean): string {
  return `moire-${study ? study.id : seed}${edited ? '-edited' : ''}`;
}
