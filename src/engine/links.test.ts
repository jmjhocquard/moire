import { describe, expect, it } from 'vitest';
import { toHex } from './color';
import type { Composition } from './composition';
import frozen from './links-1.1.0.json';
import { paint } from './paint';
import { buildScene } from './resolve';
import { decode } from './share';

/**
 * Links made by version 1.1.0, with the colors it drew at fixed points of the sheet. The file was
 * written by the released code and must never be written again: people have shared these links.
 */
const POINTS = Array.from({ length: frozen.points.length / 2 }, (_, i) => [
  frozen.points[i * 2] as number,
  frozen.points[i * 2 + 1] as number,
]) as [number, number][];

describe('links from 1.1.0', () => {
  it.each(frozen.links)('$name still opens the same picture', ({ link, colors, marks }) => {
    const palette = colors.split(' ');
    const scene = buildScene(decode(link) as Composition);
    const drawn = POINTS.map(([x, y]) => toHex(paint(scene, x, y)).slice(1));
    const wanted = [...marks].map((mark) => palette[mark.charCodeAt(0) - 48]);
    expect(drawn).toEqual(wanted);
  });
});
