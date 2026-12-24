import { describe, expect, it } from 'vitest';
import { travelOf, valueAt } from '../ui/scale';
import {
  type Composition,
  FORM_RANGES,
  FORMS,
  type FormKind,
  PATTERNS,
  type Pattern,
  PLATE_IDS,
  type PlateKey,
  plateRange,
  type Range,
  snap,
} from './composition';
import { chooseForm, choosePattern, formKeys, hiddenParts, plateKeys } from './controls';
import { normalize } from './normalize';
import { paint } from './paint';
import { buildScene } from './resolve';
import { FIRST } from './studies';

const POINTS = Array.from({ length: 900 }, (_, i) => [
  (((i * 0.754877) % 1) - 0.5) * 1500,
  (((i * 0.569841) % 1) - 0.5) * 1000,
]) as [number, number][];

const draw = (composition: Composition) => {
  const scene = buildScene(normalize(composition, FIRST.composition));
  return POINTS.map(([x, y]) => paint(scene, x, y).join());
};
const changed = (a: string[], b: string[]) => a.filter((c, i) => c !== b[i]).length / a.length;

interface Knob {
  name: string;
  range: Range;
  value: number;
  set(value: number): Composition;
}

/** Every slider the panel offers for this artwork. */
function knobs(source: Composition): Knob[] {
  const { form } = source;
  return [
    ...formKeys(source).map((key) => ({
      name: `form ${key}`,
      range: FORM_RANGES[form.kind][key],
      value: form[key],
      set: (value: number) => ({ ...source, form: { ...form, [key]: value } }),
    })),
    ...PLATE_IDS.filter((id) => source[id].on).flatMap((id) =>
      plateKeys(id, source).map((key: PlateKey) => ({
        name: `${id} ${key}`,
        range: plateRange(id, source[id], key),
        value: source[id][key],
        set: (value: number) => ({ ...source, [id]: { ...source[id], [key]: value } }),
      })),
    ),
  ];
}

/** What someone gets who picks a pattern for both plates and then a form. */
function make(pattern: Pattern, kind: FormKind): Composition {
  const { form, a } = FIRST.composition;
  const plate = { ...a, pitch: 24, weight: 50, angle: 0 };
  const plain: Composition = {
    ...FIRST.composition,
    ground: '#ffffff',
    form: { ...form, x: 0, y: 0, kind: 'flat' },
    a: { ...plate, inks: ['#ff0000'] },
    b: { ...plate, on: true, pitch: 104, inks: ['#0000ff'], blend: 'overprint' },
  };
  return chooseForm(choosePattern(choosePattern(plain, 'a', pattern), 'b', pattern), kind);
}

/**
 * Sliders that leave the picture as it is wherever they are put. The two halves of a position count
 * as one, because a picture may look the same all along one direction.
 */
function silent(source: Composition): string[] {
  const before = draw(source);
  const found = knobs(source)
    .filter(({ range, set }) =>
      [0.02, 0.2, 0.45, 0.7, 0.98].every(
        (t) => changed(before, draw(set(snap(valueAt(t, range), range)))) < 0.01,
      ),
    )
    .map(({ name }) => name);
  const pair = (name: string) => name.replace(/[xy]$/, (axis) => (axis === 'x' ? 'y' : 'x'));
  return found.filter((name) => !/ [xy]$/.test(name) || found.includes(pair(name)));
}

/** Sliders with a stretch around their value where nothing happens. */
function stuck(source: Composition): string[] {
  const before = draw(source);
  return knobs(source)
    .filter(({ name, range, value, set }) => {
      if (/ [xy]$/.test(name) || (range.step >= 1 && range.max - range.min < 25)) return false;
      const at = travelOf(value, range);
      return [at - 0.08, at + 0.08].every(
        (t) => changed(before, draw(set(snap(valueAt(t, range), range)))) < 0.002,
      );
    })
    .map(({ name }) => name);
}

describe.each(PATTERNS)('%s', (pattern) => {
  it.each(FORMS)('on %s: every slider offered changes the picture', (kind) => {
    const made = make(pattern, kind);
    expect(silent(made)).toEqual([]);
    expect(stuck(made)).toEqual([]);
  });

  it('shows every form, or says that it does not', () => {
    for (const kind of FORMS) {
      const parts = hiddenParts(make(pattern, kind)).map(({ what }) => what);
      expect(parts).toEqual(pattern === 'contours' && kind === 'flat' ? ['a', 'b'] : []);
    }
  });
});
