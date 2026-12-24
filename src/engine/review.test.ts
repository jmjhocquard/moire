import { describe, expect, it } from 'vitest';
import readme from '../../README.md?raw';
import { contrast } from './color';
import type { Composition, Pattern } from './composition';
import { choosePattern, showInks } from './controls';
import { FILM_LIMITS, filmProblem, toI420 } from './film';
import { flashRate, frameAt, framesOf, jumpsAt, PRESETS, presetFor, safePace } from './motion';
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
  periodOf,
  positionAt,
  type Track,
  type Value,
  valueAt,
} from './timeline';
import { applyPalette, compose, PALETTES, vary } from './variation';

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

describe('flashes that a second review found', () => {
  const rateOf = (link: string) => {
    const found = decode(link);
    if (!found || 'composition' in found) throw new Error('No artwork');
    return flashRate(found);
  };

  it('count as much across the seam of a loop, or a turn, as within it', () => {
    const middle = rateOf('#3_t8,loop,100,0_za.y~1~0~~0,0,l;0.4375,0,l;0.5,58,l;0.5625,0,l;1,0,l');
    expect(middle).toBeGreaterThan(5);
    const seam = rateOf('#3_t8,loop,100,0_za.y~1~0~~0,58,l;0.0625,0,l;0.9375,0,l;1,58,l');
    expect(seam).toBeCloseTo(middle, 1);
    const turn = rateOf('#3_t8,pingpong,100,0_za.y~1~0~~0,0,l;0.9375,0,l;1,58,l');
    expect(turn).toBeCloseTo(middle, 1);
    const start = rateOf('#3_t8,pingpong,100,0_za.y~1~0~~0,58,l;0.0625,0,l;1,0,l');
    expect(start).toBeCloseTo(middle, 1);
  });

  it.each(['loop', 'pingpong', 'once'])(
    'count in full when a burst is followed by a rest, %s',
    (mode) => {
      const blinks = Array.from({ length: 9 }, (_, i) => {
        const color = i % 2 ? 'ffffff' : '000000';
        return `${(0.3 + i * 0.014).toFixed(4)},${color},l`;
      });
      expect(rateOf(`#3_t8,${mode},100,0_za.ink.0~1~0~~${blinks.join(';')}`)).toBeGreaterThan(4);
    },
  );
});

describe('the safe pace', () => {
  const blinks = (count: number, gap: number) =>
    keyed(
      'a.ink.0',
      Array.from({ length: 2 * count + 1 }, (_, i): [number, string] => [
        0.3 + i * gap,
        i % 2 ? '#ffffff' : '#000000',
      ]),
    );

  it.each<Mode>(['loop', 'pingpong', 'once'])(
    'keeps a short burst within the limit, %s',
    (mode) => {
      for (const [count, gap] of [
        [4, 0.002],
        [4, 0.014],
        [6, 0.005],
        [12, 0.01],
      ] as const) {
        const burst = moving(at('fivefold'), [blinks(count, gap)], { duration: 8, mode });
        const slow = { ...burst, motion: { ...burst.motion, speed: 100 * safePace(burst) } };
        expect(flashRate(slow), `${count} blinks, ${gap} apart`).toBeLessThanOrEqual(3.01);
      }
      const calm = moving(at('fivefold'), [blinks(3, 0.002)], { duration: 8, mode });
      expect(safePace(calm)).toBe(1);
    },
  );

  it('keeps any run of black and white within the limit, counted another way', {
    timeout: 30_000,
  }, () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const eases = Object.values(EASES);
    let slowed = 0;
    for (let i = 0; i < 150; i++) {
      const mode = (['loop', 'pingpong', 'once'] as const)[i % 3] as Mode;
      const from = random() * 0.8;
      const reach = random() < 0.5 ? random() * 0.15 : 1 - from;
      const places = Array.from({ length: 2 + Math.floor(random() * 14) }, () =>
        Number((from + random() * reach).toFixed(4)),
      );
      const keys = [...new Set(places)]
        .sort((a, b) => a - b)
        .map((at, k): Key => {
          const ease = eases[Math.floor(random() * eases.length)] ?? 'linear';
          return { at, value: k % 2 ? '#ffffff' : '#000000', ease };
        });
      const track = { ...newTrack('ground'), offset: random() < 0.5 ? 0 : random(), keys };
      const made = moving(FIRST.composition, [track], {
        mode,
        duration: 1 + Math.floor(random() * 12),
        reverse: random() < 0.3,
      });
      const pace = safePace(made);
      if (pace < 1) slowed++;

      // Every moment at which the sheet turns from dark to light or back, at that pace.
      const period = periodOf(made.motion);
      const span = mode === 'once' ? period : Math.max(period * 2, period + 3);
      const turns: number[] = [];
      let state: boolean | null = null;
      for (let time = 0; time <= span; time += span / 5000) {
        const place = positionAt(made.motion, mode === 'once' ? Math.min(time, period) : time);
        const color = String(valueAt(track, place, mode === 'loop'));
        const level = Number.parseInt(color.slice(1, 3), 16) / 255;
        const next: boolean | null = level > 0.6 ? true : level < 0.4 ? false : state;
        if (next !== state && state !== null) turns.push(time / pace);
        state = next;
      }
      for (let k = 0; k + 7 < turns.length; k++) {
        const four = (turns[k + 7] as number) - (turns[k] as number);
        expect(four, `run ${i}, ${mode}`).toBeGreaterThan(0.98);
      }
    }
    expect(slowed).toBeGreaterThan(30);
  });

  it('keeps a sudden rush of the pattern within the limit', () => {
    const rush = keyed('a.y', [
      [0, 0],
      [0.5, 0],
      [0.55, 60],
      [0.6, 0],
      [1, 0],
    ]);
    const fast = moving(decode('#3_') as Composition, [rush], { duration: 8 });
    expect(flashRate(fast)).toBeGreaterThan(3);
    const slow = { ...fast, motion: { ...fast.motion, speed: 100 * safePace(fast) } };
    expect(flashRate(slow)).toBeLessThanOrEqual(3.3);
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

describe('a palette', () => {
  it.each<Pattern>(['labyrinth', 'crystal'])('shows all its inks on a %s', (pattern) => {
    for (const palette of PALETTES) {
      for (const count of [1, 2, 3, 4, 5]) {
        const inks = ['#111111', '#d02020', '#2040d0', '#20a040', '#e0c020'].slice(0, count);
        const start = { ...at('fivefold'), ground: '#ffffff' };
        const plate = { ...start.a, pattern: 'lines' as const, inks };
        const colored = applyPalette(choosePattern({ ...start, a: plate }, 'a', pattern), palette);
        const full = { ...colored, a: { ...colored.a, weight: 100 } };
        const wanted = new Set(colored.a.inks).size;
        expect(colorsOf(full).size, `${count} inks`).toBeGreaterThanOrEqual(wanted);
      }
    }
  });
});

describe('the README', () => {
  it('links to studies that exist, under their own names', () => {
    const links = [...readme.matchAll(/\[([^\]]+)\]\([^)]*\/moire\/#([a-z-]+)\)/g)];
    expect(links.length).toBeGreaterThan(10);
    for (const [, name, id] of links) {
      expect(STUDIES.find((study) => study.id === id)?.name, id).toBe(name);
    }
    for (const [, id] of readme.matchAll(/\/moire\/#([a-z-]+)/g)) {
      expect(STUDIES.map((study) => study.id)).toContain(id);
    }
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
