import { describe, expect, it } from 'vitest';
import { type Composition, FORM_RANGES, FORMS, type Plate, plateRange, snap } from './composition';
import { normalize } from './normalize';
import { buildScene, MAX_BODIES } from './resolve';

const PLATE: Plate = {
  on: true,
  pattern: 'lines',
  pitch: 20,
  angle: 10,
  weight: 50,
  follow: 100,
  swell: 0,
  count: 0,
  depth: 0,
  grade: 0,
  phase: 0,
  x: 0,
  y: 0,
  inks: ['#000000'],
  tone: 'turns',
  blend: 'cover',
};
const BASE: Composition = {
  seed: 7,
  ground: '#ffffff',
  form: { kind: 'lens', amount: 50, size: 200, turn: 0, detail: 5, x: 0, y: 0 },
  a: PLATE,
  b: { ...PLATE, pitch: 105, angle: 3 },
  c: { ...PLATE, on: false, pitch: 100 },
  finish: { mirror: 0, split: 0, grain: 0, zoom: 100, turn: 0 },
  moment: 0,
  motion: null,
};

describe('composition limits', () => {
  it('clamps, snaps and rejects values that are not numbers', () => {
    expect(snap(400, plateRange('a', PLATE, 'angle'))).toBe(90);
    expect(snap(3.14, plateRange('b', PLATE, 'angle'))).toBe(3.1);
    expect(snap(Number.NaN, plateRange('a', PLATE, 'pitch'), 12)).toBe(12);
  });

  it('replaces unusable input with the fallback', () => {
    const broken = {
      ...BASE,
      seed: Number.NaN,
      ground: 'red"/>',
      form: { ...BASE.form, kind: 'nope', amount: 1e9 },
      a: { ...PLATE, inks: ['url(x)'], pattern: '?', blend: null },
    } as unknown as Composition;
    const safe = normalize(broken, BASE);
    expect(safe).toEqual({ ...BASE, form: { ...BASE.form, amount: 100 } });
    expect(normalize(safe, BASE)).toEqual(safe);
  });
});

describe('scene', () => {
  it('works out plate B from plate A', () => {
    const [, b] = buildScene(BASE).plates;
    expect(b?.pitch).toBeCloseTo(21, 6);
    expect(Math.atan2(b?.sin ?? 0, b?.cos ?? 0)).toBeCloseTo((13 * Math.PI) / 180, 6);
  });

  it('is deterministic, finite and bounded for every form, seed and moment', () => {
    for (const kind of FORMS) {
      for (let seed = 0; seed < 40; seed++) {
        const detail = FORM_RANGES[kind].detail.max;
        const input = { ...BASE, seed, moment: seed / 9, form: { ...BASE.form, kind, detail } };
        const scene = buildScene(input);
        expect(buildScene(input)).toEqual(scene);
        expect([...scene.bodies, ...scene.sines].every(Number.isFinite)).toBe(true);
        expect(scene.bodyCount).toBeLessThanOrEqual(kind === 'lattice' ? 7 : MAX_BODIES);
      }
    }
  });

  it('never lets spheres overlap', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { bodies, bodyCount } = buildScene({ ...BASE, seed, moment: seed / 7 });
      for (let i = 0; i < bodyCount; i++) {
        for (let j = 0; j < i; j++) {
          const at = (n: number, k: number) => bodies[n * 3 + k] ?? 0;
          const apart = Math.hypot(at(i, 0) - at(j, 0), at(i, 1) - at(j, 1));
          expect(apart).toBeGreaterThan(at(i, 2) + at(j, 2));
        }
      }
    }
  });
});
