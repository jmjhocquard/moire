import { FORMS, PATTERNS } from '../src/engine/composition.ts';

const pairs = (rows, columns, cell) =>
  rows.flatMap((row) =>
    columns.map((column) => ({ name: `${row} ${column}`, ...cell(row, column) })),
  );

/** Pictures that share seed, palette and size, one change at a time. */
export const SHEETS = {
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
  forms: { columns: 4, cells: FORMS.map((form) => ({ name: form, pattern: 'lines', form })) },
};
