import { describe, expect, it } from 'vitest';
import { toHex } from './color';
import type { Composition } from './composition';
import frozen from './links-1.1.0.json';
import { paint } from './paint';
import { buildScene } from './resolve';
import { decode } from './share';
import type { Study } from './studies';

/**
 * Links made by version 1.1.0, with the colors it drew at fixed points of the sheet. The file was
 * written by the released code and must never be written again: people have shared these links.
 */
const POINTS = Array.from({ length: frozen.points.length / 2 }, (_, i) => [
  frozen.points[i * 2] as number,
  frozen.points[i * 2 + 1] as number,
]) as [number, number][];

/**
 * Deliberate changes since: the open center of rays now keeps its size on the sheet, where a form
 * used to enlarge or shrink it. These links have a few points inside that ring.
 */
const OPEN_CENTERS = ['rays-fold', 'rays-twist', 'shuffle-1839', 'shuffle-7356'];

describe('links from 1.1.0', () => {
  const compare = ({ link, colors, marks }: (typeof frozen.links)[number]) => {
    const palette = colors.split(' ');
    const found = decode(link) as Composition | Study;
    const scene = buildScene('composition' in found ? found.composition : found);
    return {
      drawn: POINTS.map(([x, y]) => toHex(paint(scene, x, y)).slice(1)),
      wanted: [...marks].map((mark) => palette[mark.charCodeAt(0) - 48]),
    };
  };

  it.each(frozen.links.filter(({ name }) => !OPEN_CENTERS.includes(name)))(
    '$name still opens the same picture',
    (item) => {
      const { drawn, wanted } = compare(item);
      expect(drawn).toEqual(wanted);
    },
  );

  it.each(frozen.links.filter(({ name }) => OPEN_CENTERS.includes(name)))(
    '$name changes only around its open center',
    (item) => {
      const { drawn, wanted } = compare(item);
      const changed = POINTS.filter((_, i) => drawn[i] !== wanted[i]);
      expect(changed.length).toBeLessThanOrEqual(3);
      for (const [x, y] of changed) expect(Math.hypot(x, y)).toBeLessThan(160);
    },
  );
});
