import { describe, expect, it } from 'vitest';
import { contrast } from '../engine/color';
import type { Composition } from '../engine/composition';
import { STUDIES } from '../engine/studies';
import { themeOf } from './theme';

const first = STUDIES[0]?.composition as Composition;

describe('themeOf', () => {
  it('keeps text readable on every grey', () => {
    for (let level = 0; level < 256; level++) {
      const ground = `#${level.toString(16).padStart(2, '0').repeat(3)}`;
      const { text, quiet, line, accent } = themeOf({ ...first, ground });
      expect(contrast(text, ground), ground).toBeGreaterThanOrEqual(4.5);
      expect(contrast(quiet, ground), ground).toBeGreaterThanOrEqual(4.5);
      expect(contrast(line, ground), ground).toBeGreaterThanOrEqual(3);
      expect(contrast(accent, ground), ground).toBeGreaterThanOrEqual(3);
    }
  });
});
