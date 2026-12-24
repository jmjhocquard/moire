import { describe, expect, it } from 'vitest';
import { contrast } from './color';
import type { Composition, Pattern } from './composition';
import { choosePattern, showInks } from './controls';
import { FILM_LIMITS, filmProblem, toI420 } from './film';
import { flashRate, frameAt, framesOf, jumpsAt, PRESETS, presetFor } from './motion';
import { paint } from './paint';
import { buildScene } from './resolve';
import { decode, encode } from './share';
import { FIRST, STUDIES } from './studies';
import {
  EASES,
  EMPTY,
  type Key,
  type Mode,
  type Motion,
  newTrack,
  normalizeMotion,
  type Track,
  type Value,
  valueAt,
} from './timeline';
import { compose, vary } from './variation';

/** Defects that a review found, each held to what it should have done. */

const at = (id: string) =>
  STUDIES.find((study) => study.id === id)?.composition ?? FIRST.composition;
const keyed = (path: string, stops: [at: number, value: Value][], offset = 0): Track => ({
  ...newTrack(path),
  offset,
  keys: stops.map(([at, value]): Key => ({ at, value, ease: 'linear' })),
});
const moving = (base: Composition, tracks: Track[], motion: Partial<Motion> = {}) => ({
  ...base,
  motion: { ...EMPTY, ...motion, tracks },
});

/** Colors that a scene prints, on points spread over the sheet. */
function colorsOf(composition: Composition): Set<string> {
  const scene = buildScene(composition);
  const seen = new Set<string>();
  for (let i = 0; i < 6000; i++) {
    const x = ((i * 0.7548776662) % 1) * 1300 - 650;
    const y = ((i * 0.569840291) % 1) * 1000 - 500;
    seen.add(paint(scene, x, y).join());
  }
  return seen;
}

describe('links', () => {
  it('only name settings that exist', () => {
    const paths = ['a.tone', 'b.inks', 'a.constructor', 'form.constructor', 'form.kind', 'a.ink.9'];
    const tracks = paths.map((path) => keyed(path, [[0, 1]]));
    const good = keyed('form.amount', [[0, 1]]);
    const made = normalizeMotion({ ...EMPTY, tracks: [...tracks, good] }, FIRST.composition);
    expect(made?.tracks.map(({ path }) => path)).toEqual(['form.amount']);
    const crafted = decode('#3_t8,loop,100,0_za.tone~1~0~~0,1,l') as Composition;
    expect(crafted.motion?.tracks).toEqual([]);
  });

  it('keep the time of a key to a ten-thousandth, and keys in order', () => {
    const made = moving(at('kiln'), [
      keyed('form.size', [
        [0.2146, 100],
        [0.6789, 200],
      ]),
    ]);
    expect(normalizeMotion(made.motion, made)?.tracks[0]?.keys.map((key) => key.at)).toEqual([
      0.2146, 0.6789,
    ]);
    expect((decode(encode(made)) as Composition).motion).toEqual(made.motion);
    const broken = keyed('form.size', [
      [0.5, 100],
      [Number.NaN, 200],
      [0.2, 300],
    ]);
    const safe = normalizeMotion({ ...EMPTY, tracks: [broken] }, made);
    expect(safe?.tracks[0]?.keys.map((key) => key.at)).toEqual([0, 0.2, 0.5]);
  });
});

describe('flashes', () => {
  const still = at('fivefold');
  const steps = (values: number[]) =>
    values.map((value, i): [number, number] => [i / values.length, value]);

  it('are counted when a value rests in between', () => {
    const values = Array.from({ length: 24 }, (_, i) => (i % 4 < 2 ? 5 : 100));
    const strobe = moving(still, [keyed('a.weight', steps(values))], { duration: 1 });
    expect(flashRate(strobe)).toBeCloseTo(6, 0);
  });

  it('are counted where a loop closes', () => {
    const track = keyed('ground', [
      [0, '#ffffff'],
      [1, '#000000'],
    ]);
    const strobe = moving(still, [track], { duration: 1, speed: 400 });
    expect(flashRate(strobe)).toBeCloseTo(4, 0);
    // There and back takes both ways, so ping-pong is half as fast.
    expect(flashRate({ ...strobe, motion: { ...strobe.motion, mode: 'pingpong' } })).toBeCloseTo(
      2,
      0,
    );
  });

  it('are counted for keys that hold, and not for a single change', () => {
    const track = keyed('ground', [
      [0, '#ffffff'],
      [0.1, '#000000'],
      [0.2, '#ffffff'],
      [0.3, '#000000'],
      [0.4, '#ffffff'],
    ]);
    const held = { ...track, keys: track.keys.map((key) => ({ ...key, ease: EASES.Hold })) };
    expect(flashRate(moving(still, [held], { duration: 1 }))).toBeGreaterThanOrEqual(2);
    const once = keyed('ground', [
      [0.5, '#ffffff'],
      [0.51, '#000000'],
    ]);
    expect(flashRate(moving(still, [once], { duration: 2, mode: 'once' }))).toBe(0);
  });
});

describe('a track that runs ahead', () => {
  const stops: [number, number][] = [
    [0, 0],
    [1, 60],
  ];

  it.each<Mode>(['loop', 'pingpong', 'once'])('jumps on the way in %s', (mode) => {
    const jumpy = moving(at('iris'), [keyed('form.amount', stops, 0.25)], { mode });
    expect(jumpsAt(jumpy)?.path).toBe('form.amount');
    const smooth = keyed(
      'form.amount',
      [
        [0, 0],
        [0.5, 60],
      ],
      0.25,
    );
    // Its last key leads back to the first in every mode, or it would jump in some.
    expect(jumpsAt(moving(at('iris'), [smooth], { mode }))).toBeNull();
    expect(valueAt(smooth, 0.5, mode === 'loop')).toBeCloseTo(30, 5);
  });
});

describe('frames', () => {
  const track = keyed('form.amount', [
    [0, 0],
    [1, 100],
  ]);
  const amountAt = (made: Composition, frame: number, fps: number) =>
    frameAt(made, frame, fps).form.amount;

  it.each([
    [8, 130, 30],
    [1.1, 100, 24],
    [2.3, 95, 25],
  ])('are spread evenly over %s s at %s%% and %s a second', (duration, speed, fps) => {
    const made = moving(at('kiln'), [track], { duration, speed });
    const count = framesOf(made.motion, fps);
    const step = amountAt(made, 1, fps) - amountAt(made, 0, fps);
    // The step across the seam is as long as every other.
    expect(100 - amountAt(made, count - 1, fps)).toBeCloseTo(step, 6);
    const once = { ...made, motion: { ...made.motion, mode: 'once' as const } };
    expect(amountAt(once, framesOf(once.motion, fps) - 1, fps)).toBe(100);
  });
});

describe('films', () => {
  it('are refused before they fill the memory', () => {
    const composition = moving(at('kiln'), [newTrack('form.amount')], { duration: 60 });
    const common = { composition, repeats: 1, quality: 'very-high' as const, clear: false };
    const ask = (format: 'png' | 'mp4' | 'gif', side: number, fps: number, repeats = 1) =>
      filmProblem({ ...common, format, width: side, height: side, fps, repeats });
    expect(ask('mp4', 1080, 30)).toBeNull();
    expect(ask('png', 1000, 30)).toBeNull();
    expect(ask('mp4', 3840, 60, 2)).toContain('GB');
    expect(ask('png', 4000, 30)).toContain('GB');
    expect(ask('gif', 480, 50)).toContain(`up to ${FILM_LIMITS.gif.frames}`);
  });

  it('turn colors into the numbers of BT.709', () => {
    const convert = (color: number[]) => {
      const pixels = new Uint8ClampedArray(Array.from({ length: 4 }, () => [...color, 255]).flat());
      const planes = toI420(pixels, 2, 2);
      return [planes[0], planes[4], planes[5]];
    };
    expect(convert([255, 255, 255])).toEqual([235, 128, 128]);
    expect(convert([0, 0, 0])).toEqual([16, 128, 128]);
    expect(convert([255, 0, 0])).toEqual([63, 102, 240]);
    expect(convert([0, 255, 0])).toEqual([173, 42, 26]);
    expect(convert([0, 0, 255])).toEqual([32, 240, 118]);
  });
});

describe('inks', () => {
  const inks = ['#111111', '#d02020', '#2040d0', '#20a040', '#e0c020'];

  it.each<Pattern>(['labyrinth', 'crystal'])('of a %s are all printed', (pattern) => {
    for (const count of [2, 3, 4, 5]) {
      const start = { ...at('fivefold'), ground: '#ffffff' };
      const plate = { ...start.a, pattern: 'lines' as const, inks: inks.slice(0, count) };
      const made = choosePattern({ ...start, a: plate }, 'a', pattern);
      const seen = colorsOf({ ...made, a: { ...made.a, weight: 100 } });
      expect(seen.size, `${count} inks`).toBeGreaterThanOrEqual(count);
    }
  });

  it('are all printed in what Shuffle makes of those patterns', () => {
    let checked = 0;
    for (let seed = 0; seed < 900; seed++) {
      const { a } = compose(seed);
      if (a.pattern !== 'labyrinth' && a.pattern !== 'crystal') continue;
      checked++;
      expect(showInks(a), `seed ${seed}`).toEqual(a);
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('Vary', () => {
  it('keeps what plates have in common', () => {
    for (let seed = 1; seed < 40; seed++) {
      const whirl = vary(at('whirlpool'), seed);
      expect(whirl.b.count).toBe(-whirl.a.count);
      const iris = vary(at('iris'), seed);
      expect(iris.b.count).toBe(iris.a.count);
      const snow = vary(at('snow-glass'), seed);
      expect([snow.a.count, snow.b.count, snow.b.depth]).toEqual([6, 6, snow.a.depth]);
      const notes = vary(at('guilloche'), seed);
      expect(notes.b.count - notes.a.count).toBe(1);
    }
  });
});

describe('Shuffle', () => {
  it('uses every blend, finish and number of plates', () => {
    const made = Array.from({ length: 600 }, (_, seed) => compose(seed));
    const has = (test: (artwork: Composition) => unknown) => made.filter(test).length;
    expect(has(({ a }) => a.pattern === 'rosette')).toBeGreaterThan(5);
    expect(has(({ a }) => a.grade !== 0)).toBeGreaterThan(5);
    expect(has(({ c }) => c.on)).toBeGreaterThan(5);
    expect(has(({ finish }) => finish.split > 0)).toBeGreaterThan(5);
    expect(has(({ finish }) => finish.grain > 0)).toBeGreaterThan(5);
    for (const blend of ['overprint', 'light', 'invert']) {
      expect(
        has(({ a, b }) => a.blend === blend || b.blend === blend),
        blend,
      ).toBeGreaterThan(5);
    }
  });

  it('gives thin lines enough contrast', () => {
    for (let seed = 0; seed < 600; seed++) {
      const { ground, a, b } = compose(seed);
      const best = Math.max(
        ...[...a.inks, ...(b.on ? b.inks : [])].map((i) => contrast(i, ground)),
      );
      expect(best, `seed ${seed}`).toBeGreaterThan(1.8);
    }
  });
});

describe('Drift', () => {
  it('works on every study', () => {
    const drift = PRESETS.find(({ name }) => name === 'Drift');
    if (!drift) throw new Error('No Drift');
    const refused = STUDIES.filter(({ composition }) => !presetFor(drift, composition));
    expect(refused.map(({ id }) => id)).toEqual([]);
  });
});
