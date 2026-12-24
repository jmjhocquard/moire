import { describe, expect, it } from 'vitest';
import type { Composition } from '../engine/composition';
import { formKeys } from '../engine/controls';
import { bend, onPlate } from '../engine/field';
import { normalize } from '../engine/normalize';
import { paint } from '../engine/paint';
import { buildScene } from '../engine/resolve';
import { FIRST, STUDIES } from '../engine/studies';
import { dragged, targetOf } from './drag';

const study = (id: string) => STUDIES.find((item) => item.id === id)?.composition as Composition;
const drag = (
  from: Composition,
  target: 'form' | 'a' | 'b',
  change: Parameters<typeof dragged>[2],
) => normalize(dragged(from, target, change)(from), from);

/** Where points of the sheet fall on plate A, in repeats. */
function places(composition: Composition, dx = 0, dy = 0) {
  const scene = buildScene(composition);
  const [plate] = scene.plates;
  if (!plate) throw new Error('No plate');
  const bent = { x: 0, y: 0, height: 0 };
  const found: number[] = [];
  for (let x = -400; x <= 400; x += 100) {
    for (let y = -400; y <= 400; y += 100) {
      const place = { x: 0, y: 0 };
      bend(scene, x - dx, y - dy, bent);
      onPlate(plate, x - dx, y - dy, bent, place);
      found.push(place.x, place.y, bent.height);
    }
  }
  return found;
}

const furthest = (a: number[], b: number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - (b[i] ?? 0))));

describe('dragging a form', () => {
  it('carries the whole picture along the crests of a wave and the creases of a fold', () => {
    for (const [id, quarter] of [
      ['tidewater', 0],
      ['concertina', 90],
    ] as const) {
      for (const turn of [0, 24, -70, 135]) {
        const from = { ...study(id), form: { ...study(id).form, turn } };
        const angle = ((turn + quarter) * Math.PI) / 180;
        const [x, y] = [Math.cos(angle) * 120, Math.sin(angle) * 120];
        const after = drag(from, 'form', { x, y });
        // Positions are whole units, so repeats may be off by a small share.
        expect(furthest(places(after), places(from, x, y))).toBeLessThan(0.06);
        expect(furthest(places(after), places(from))).toBeGreaterThan(1);
      }
    }
  });

  it('leaves the plates alone across the crests, and for every other form', () => {
    const wave = drag(FIRST.composition, 'form', { x: 0, y: 80 });
    expect(wave.form.y).toBe(FIRST.composition.form.y + 80);
    expect(wave.a).toEqual(FIRST.composition.a);
    for (const id of ['bathysphere', 'shoal', 'kiln', 'sonar', 'iris']) {
      const from = study(id);
      const { form, a, b } = drag(from, 'form', { x: 70, y: -30 });
      expect(form).toEqual({ ...from.form, x: from.form.x + 70, y: from.form.y - 30 });
      expect({ a, b }).toEqual({ a: from.a, b: from.b });
    }
  });

  it('does not move a plate that is off', () => {
    expect(FIRST.composition.b.on).toBe(false);
    const { a, b } = drag(FIRST.composition, 'form', { x: 90, y: 0 });
    expect(a.x).toBe(FIRST.composition.a.x + 90);
    expect(b).toEqual(FIRST.composition.b);
  });
});

describe('two fingers', () => {
  const pinch = { spread: 1.5, turn: 90 };

  it('turn only what has a direction', () => {
    for (const { composition } of STUDIES) {
      const { form } = drag(composition, 'form', { x: 0, y: 0, pinch });
      const turns = formKeys(composition).includes('turn');
      expect(form.turn === composition.form.turn, composition.form.kind).toBe(!turns);
    }
    const rings = study('parallax');
    expect(drag(rings, 'a', { x: 0, y: 0, pinch }).a).toEqual({ ...rings.a, pitch: 33 });
  });

  it('keep the direction within half a turn', () => {
    const lens = study('bathysphere');
    expect(lens.form.turn).toBe(-130);
    expect(drag(lens, 'form', { x: 0, y: 0, pinch: { spread: 1, turn: -90 } }).form.turn).toBe(140);
  });
});

it('a drag falls to something that shows', () => {
  const flat = study('parallax');
  expect(targetOf('form', flat)).toBe('a');
  expect(targetOf('a', { ...flat, a: { ...flat.a, on: false } })).toBe('b');
  expect(targetOf('b', FIRST.composition)).toBe('form');
  const { a } = FIRST.composition;
  expect(targetOf('form', { ...FIRST.composition, a: { ...a, on: false } })).toBeNull();
});

describe('dragging a picture that is turned and enlarged', () => {
  it('keeps what was taken hold of under the pointer', () => {
    for (const [zoom, turn] of [
      [200, 0],
      [100, 90],
      [150, 30],
      [50, -120],
    ] as const) {
      const flat = study('tidewater');
      const from = normalize(
        {
          ...flat,
          form: { ...flat.form, kind: 'flat' },
          a: { ...flat.a, pattern: 'rings', pitch: 160, x: 0, y: 0 },
          finish: { ...flat.finish, zoom, turn },
        },
        flat,
      );
      const [right, down] = [90, -60];
      const after = drag(from, 'a', { x: right, y: down });
      const [old, now] = [buildScene(from), buildScene(after)];
      let same = 0;
      let still = 0;
      let all = 0;
      for (let x = -300; x <= 300; x += 23) {
        for (let y = -200; y <= 200; y += 23) {
          all++;
          const held = paint(old, x, y).join();
          if (paint(now, x + right, y + down).join() === held) same++;
          if (paint(now, x, y).join() === held) still++;
        }
      }
      // Positions are whole units, so points at an edge may fall on its other side.
      expect(same / all, `zoom ${zoom}, turn ${turn}`).toBeGreaterThan(0.95);
      expect(still / all, `zoom ${zoom}, turn ${turn}`).toBeLessThan(0.9);
    }
  });
});
