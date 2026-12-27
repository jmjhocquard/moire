import { contrast, mix, toLab } from '../engine/color';
import { type Composition, PLATE_IDS } from '../engine/composition';

export interface Theme {
  ground: string;
  text: string;
  /** Secondary text, still at least 4.5:1. */
  quiet: string;
  /** Edges of controls, at least 3:1. */
  line: string;
  /** Decorative hairlines. */
  faint: string;
  /** The strongest ink that stands out from the ground, at least 3:1. */
  accent: string;
  dark: boolean;
}

const INK = '#0c0c0e';
const PAPER = '#ffffff';
/** For the few middle greys on which neither of the two can be read well. */
const BLACK = '#000000';

/** The faintest mixture of text into the ground that still reaches a contrast. */
function towards(ground: string, text: string, wanted: number, least: number): string {
  for (let share = least; share < 1; share += 0.02) {
    const color = mix(ground, text, share);
    if (contrast(color, ground) >= wanted) return color;
  }
  return text;
}

const chroma = (color: string) => {
  const [, a, b] = toLab(color);
  return Math.hypot(a, b);
};

/** The page takes its colors from the artwork, adjusted so that it always stays readable. */
export function themeOf(composition: Composition): Theme {
  const { ground } = composition;
  const better = contrast(INK, ground) >= contrast(PAPER, ground) ? INK : PAPER;
  const text = contrast(better, ground) >= 4.5 ? better : BLACK;
  const inks = PLATE_IDS.flatMap((id) => (composition[id].on ? composition[id].inks : []))
    .filter((ink) => contrast(ink, ground) >= 3.1)
    .sort((p, q) => chroma(q) - chroma(p));
  return {
    ground,
    text,
    quiet: towards(ground, text, 4.6, 0.6),
    line: towards(ground, text, 3.1, 0.4),
    faint: mix(ground, text, 0.18),
    accent: inks[0] && chroma(inks[0]) > 0.05 ? inks[0] : text,
    dark: text === PAPER,
  };
}
