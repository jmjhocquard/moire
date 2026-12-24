import { FORMS, PATTERNS } from '../src/engine/composition.ts';
import { STUDIES } from '../src/engine/studies.ts';

const pairs = (rows, columns, cell) =>
  rows.flatMap((row) =>
    columns.map((column) => ({ name: `${row} ${column}`, ...cell(row, column) })),
  );

/** Pictures that share seed, palette and size, one change at a time. */
export const SHEETS = {
  studies: {
    columns: 6,
    width: 320,
    height: 240,
    cells: STUDIES.map(({ id, name }) => ({ name, study: id })),
  },
  /** Studies that move, at five moments of their cycle. */
  moving: {
    columns: 5,
    width: 300,
    height: 225,
    cells: STUDIES.filter(({ composition }) => composition.motion).flatMap(({ id, name }) =>
      [0, 0.2, 0.4, 0.6, 0.8].map((at) => ({ name: `${name} ${at}`, study: id, at })),
    ),
  },
  patterns: {
    columns: 5,
    cells: PATTERNS.map((pattern) => ({
      name: pattern,
      pattern,
      form: pattern === 'contours' ? 'silk' : 'flat',
    })),
  },
  matrix: {
    columns: FORMS.length,
    width: 170,
    height: 128,
    cells: pairs(PATTERNS, FORMS, (pattern, form) => ({ pattern, form })),
  },
  shuffled: {
    columns: 9,
    width: 200,
    height: 150,
    cells: Array.from({ length: 72 }, (_, i) => ({
      name: `${(i + 1) * 613}`,
      seed: (i + 1) * 613,
    })),
  },
  forms: { columns: 4, cells: FORMS.map((form) => ({ name: form, pattern: 'lines', form })) },
};
