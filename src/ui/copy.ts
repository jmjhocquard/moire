import type {
  Blend,
  Composition,
  Form,
  FormKey,
  FormKind,
  Pattern,
  PlateId,
  PlateKey,
  Tone,
} from '../engine/composition';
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

/** The same numbers mean something different to each form, so they are named for what they do. */
export const FORM_FIELDS: Record<FormKind, Field<FormKey>[]> = {
  flat: [],
  wave: [
    { key: 'amount', label: 'Height', unit: '%' },
    { key: 'size', label: 'Length' },
    { key: 'detail', label: 'Squeeze', unit: '%' },
    { key: 'turn', label: 'Direction', unit: '°' },
  ],
  silk: [
    { key: 'amount', label: 'Depth', unit: '%' },
    { key: 'size', label: 'Scale' },
    { key: 'detail', label: 'Crumple', unit: '%' },
    { key: 'turn', label: 'Direction', unit: '°' },
  ],
  lens: [
    { key: 'amount', label: 'Bulge', unit: '%' },
    { key: 'size', label: 'Radius' },
    { key: 'detail', label: 'Spheres' },
    { key: 'turn', label: 'Light', unit: '°' },
  ],
  fold: [
    { key: 'amount', label: 'Depth', unit: '%' },
    { key: 'size', label: 'Width' },
    { key: 'detail', label: 'Creases' },
    { key: 'turn', label: 'Direction', unit: '°' },
  ],
  twist: [
    { key: 'amount', label: 'Twist', unit: '%' },
    { key: 'size', label: 'Reach' },
    { key: 'detail', label: 'Whirls' },
  ],
  ripple: [
    { key: 'amount', label: 'Height', unit: '%' },
    { key: 'size', label: 'Length' },
    { key: 'detail', label: 'Sources' },
  ],
  well: [
    { key: 'amount', label: 'Depth', unit: '%' },
    { key: 'size', label: 'Reach' },
    { key: 'detail', label: 'Wells' },
  ],
};

/** Sensible starting values when a form is chosen, since a percentage or count may not carry over. */
export const FORM_DEFAULTS: Record<FormKind, Partial<Form>> = {
  flat: {},
  wave: { amount: 75, size: 640, detail: 70, turn: 0 },
  silk: { amount: 40, size: 1000, detail: 60, turn: 0 },
  lens: { amount: 90, size: 380, detail: 1, turn: -130 },
  fold: { amount: 85, size: 100, detail: 2, turn: 0 },
  twist: { amount: 50, size: 480, detail: 1 },
  ripple: { amount: 65, size: 250, detail: 2 },
  well: { amount: 90, size: 260, detail: 1 },
};

/** Whether the seed changes anything: it places bodies and shapes silk. */
export const usesSeed = ({ kind, detail }: Form) =>
  kind === 'silk' || (kind !== 'flat' && kind !== 'wave' && detail > 1);

export function plateFields(id: PlateId, pattern: Pattern): Field<PlateKey>[] {
  const fields: Field<PlateKey>[] = [
    { key: 'pitch', label: id === 'a' ? 'Spacing' : 'Spacing of A', unit: id === 'a' ? '' : '%' },
    { key: 'angle', label: 'Angle', unit: '°' },
    { key: 'weight', label: 'Weight', unit: '%' },
    { key: 'follow', label: 'Follow form', unit: '%' },
    { key: 'swell', label: 'Swell', unit: '%' },
  ];
  return pattern === 'rings' ? fields.filter(({ key }) => key !== 'angle') : fields;
}

export const titleOf = (study: Study | null, { seed }: Composition) =>
  study ? study.name : `No. ${seed}`;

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
};

/** The composition in a few words, for people who cannot see it. */
export function describeArtwork({ a, b, form }: Composition): string {
  const on = [b, a].filter((plate) => plate.on);
  if (on.length === 0) return 'an empty sheet';
  const names = on.map((plate) => PATTERN_NAMES[plate.pattern].toLowerCase());
  const [top, below] = names;
  const subject = below ? `${top} over ${below === top ? 'more ' : ''}${below}` : top;
  return `${subject}, ${SHAPED_BY[form.kind]}`;
}

export function fileStem(study: Study | null, seed: number, edited: boolean): string {
  return `moire-${study ? study.id : seed}${edited ? '-edited' : ''}`;
}
