import {
  type Composition,
  FORM_RANGES,
  type FormKey,
  normalize,
  PLATE_RANGES,
  type Plate,
  type PlateKey,
} from './composition';
import { STUDIES, type Study } from './studies';

const FORM_KEYS = Object.keys(FORM_RANGES.flat).sort() as FormKey[];
const PLATE_KEYS = Object.keys(PLATE_RANGES.a).sort() as PlateKey[];
const VERSION = '2';

const bare = (color: string) => color.slice(1);

function writePlate(plate: Plate): (string | number)[] {
  return [
    plate.on ? 1 : 0,
    plate.pattern,
    plate.blend,
    plate.tone,
    plate.inks.map(bare).join('-'),
    ...PLATE_KEYS.map((key) => plate[key]),
  ];
}

/** A whole composition as the end of a web address. */
export function encode({ seed, ground, form, a, b, moment }: Composition): string {
  const parts = [VERSION, seed, bare(ground), moment, form.kind];
  return [...parts, ...FORM_KEYS.map((key) => form[key]), ...writePlate(a), ...writePlate(b)].join(
    '_',
  );
}

/** Read an address back. Anything missing or invalid falls back to the first study. */
export function decode(text: string): Study | Composition | null {
  const hash = text.replace(/^#/, '');
  const study = STUDIES.find(({ id }) => id === hash);
  if (study) return study;
  const parts = hash.split('_');
  const length = 5 + FORM_KEYS.length + 2 * (5 + PLATE_KEYS.length);
  if (parts[0] !== VERSION || parts.length !== length) return null;
  const take = () => parts.shift() ?? '';
  take();
  const readPlate = () => {
    const plate = {
      on: take() === '1',
      pattern: take(),
      blend: take(),
      tone: take(),
      inks: take()
        .split('-')
        .map((ink) => `#${ink}`),
    };
    return { ...plate, ...Object.fromEntries(PLATE_KEYS.map((key) => [key, Number(take())])) };
  };
  const seed = Number(take());
  const ground = `#${take()}`;
  const moment = Number(take());
  const form = {
    kind: take(),
    ...Object.fromEntries(FORM_KEYS.map((key) => [key, Number(take())])),
  };
  const raw = { seed, ground, moment, form, a: readPlate(), b: readPlate() };
  return normalize(raw as unknown as Composition, (STUDIES[0] as Study).composition);
}
