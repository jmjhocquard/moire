import { describe, expect, it } from 'vitest';
import type { Composition } from './composition';
import { chooseForm } from './controls';
import { FLASH_LIMIT, flashRate, frameAt, framesOf, jumpsAt, PRESETS, presetFor } from './motion';
import { normalize } from './normalize';
import { paint } from './paint';
import { buildScene } from './resolve';
import { decode, encode } from './share';
import { FIRST, STUDIES, type Study } from './studies';
import {
  absorb,
  applies,
  EASES,
  EMPTY,
  easeAt,
  evaluate,
  keyAt,
  kindOf,
  localTime,
  type Motion,
  moveKey,
  newTrack,
  pathsOf,
  periodOf,
  positionAt,
  read,
  runOf,
  SHAPES,
  secondsAt,
  setKey,
  shapeAt,
  type Track,
  toggleKeys,
  touches,
  valueAt,
  write,
} from './timeline';

const track = (path: string, change: Partial<Track> = {}): Track => ({
  ...newTrack(path),
  ...change,
});
const motion = (change: Partial<Motion> = {}): Motion => ({ ...EMPTY, ...change });
const study = (id: string) => (STUDIES.find((item) => item.id === id) as Study).composition;
const amount = (composition: Composition) => composition.form.amount;

describe('easing', () => {
  it('starts at 0, ends at 1 and never goes back in time', () => {
    for (const ease of Object.values(EASES)) {
      expect(easeAt(ease, 0)).toBe(0);
      expect(easeAt(ease, 1)).toBe(1);
      const steps = Array.from({ length: 101 }, (_, i) => easeAt(ease, i / 100));
      for (let i = 1; i < 101; i++) expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1] as number);
    }
  });

  it('matches known values', () => {
    expect(easeAt('linear', 0.3)).toBe(0.3);
    expect(easeAt('hold', 0.999)).toBe(0);
    expect(easeAt([0, 0, 1, 1], 0.37)).toBeCloseTo(0.37, 6);
    // The curve that CSS calls "ease", at a quarter of its time.
    expect(easeAt([0.25, 0.1, 0.25, 1], 0.25)).toBeCloseTo(0.4085, 3);
    expect(easeAt(EASES['Ease both'], 0.5)).toBeCloseTo(0.5, 6);
    expect(easeAt([0.3, 0, 0.5, 1.8], 0.8)).toBeGreaterThan(1);
  });
});

describe('waves', () => {
  it('stay between their ends and repeat after one turn', () => {
    for (const shape of SHAPES) {
      for (let i = 0; i <= 200; i++) {
        const share = shapeAt(shape, i / 200);
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
        expect(shapeAt(shape, i / 200 + 3)).toBeCloseTo(share, 6);
      }
    }
    expect(shapeAt('sine', 0.5)).toBeCloseTo(1);
    expect(shapeAt('triangle', 0.25)).toBeCloseTo(0.5);
    expect(shapeAt('pulse', 0.5)).toBe(1);
  });
});

describe('tracks', () => {
  const keys = [
    { at: 0.2, value: 10, ease: 'linear' as const },
    { at: 0.6, value: 50, ease: 'linear' as const },
  ];

  it('interpolate between keys, and lead a loop back to its first key', () => {
    const line = track('form.amount', { keys });
    expect(valueAt(line, 0.4, false)).toBeCloseTo(30);
    expect(valueAt(line, 0.1, false)).toBe(10);
    expect(valueAt(line, 0.9, false)).toBe(50);
    // From 0.6 round to 0.2 is 0.6 of the cycle, and 0.9 is half way.
    expect(valueAt(line, 0.9, true)).toBeCloseTo(30);
    expect(valueAt(line, 0, true)).toBeCloseTo(valueAt(line, 1, true) as number);
  });

  it('run ahead by their offset', () => {
    const late = track('form.amount', { keys, offset: 0.25 });
    const line = track('form.amount', { keys });
    for (const at of [0, 0.1, 0.5, 0.9]) {
      expect(valueAt(late, at, true)).toBeCloseTo(valueAt(line, (at + 0.25) % 1, true) as number);
    }
  });

  it('mix colors, and hold a value until the next key', () => {
    const colors = track('ground', {
      keys: [
        { at: 0, value: '#000000', ease: 'linear' },
        { at: 1, value: '#ffffff', ease: 'linear' },
      ],
    });
    expect(valueAt(colors, 0, false)).toBe('#000000');
    expect(valueAt(colors, 1, false)).toBe('#ffffff');
    expect(valueAt(colors, 0.5, false)).toMatch(/^#(..)\1\1$/);
    const held = track('form.amount', { keys: keys.map((key) => ({ ...key, ease: 'hold' })) });
    expect(valueAt(held, 0.59, false)).toBe(10);
    expect(valueAt(held, 0.6, false)).toBe(50);
  });

  it('take a new key, or change the one that is there', () => {
    const line = track('form.amount', { keys });
    const added = setKey(line, 0.4, 99);
    expect(added.keys.map(({ at }) => at)).toEqual([0.2, 0.4, 0.6]);
    expect(setKey(added, 0.4, 5).keys[1]).toMatchObject({ at: 0.4, value: 5 });
  });
});

describe('the clock', () => {
  it('depends on time alone', () => {
    const loop = motion({ duration: 4 });
    expect(positionAt(loop, 1)).toBeCloseTo(0.25);
    expect(positionAt(loop, 9)).toBeCloseTo(0.25);
    expect(positionAt({ ...loop, speed: 200 }, 1)).toBeCloseTo(0.5);
    expect(positionAt({ ...loop, reverse: true }, 1)).toBeCloseTo(0.75);
    const once = motion({ duration: 4, mode: 'once' });
    expect(positionAt(once, 99)).toBe(1);
    const back = motion({ duration: 4, mode: 'pingpong' });
    expect(positionAt(back, 3)).toBeCloseTo(0.75);
    expect(positionAt(back, 5)).toBeCloseTo(0.75);
    expect(periodOf(back)).toBe(8);
    expect(runOf({ ...loop, speed: 50 })).toBe(8);
    for (const reverse of [true, false]) {
      expect(positionAt({ ...loop, reverse }, secondsAt({ ...loop, reverse }, 0.3))).toBeCloseTo(
        0.3,
      );
    }
  });

  it('gives a loop as many frames as fit, without showing the first one twice', () => {
    const loop = {
      ...study('kiln'),
      motion: motion({
        duration: 2,
        tracks: [track('form.amount', { wave: { shape: 'sine', low: -100, high: 0, cycles: 1 } })],
      }),
    };
    expect(framesOf(loop.motion, 25)).toBe(50);
    expect(amount(frameAt(loop, 0, 25))).toBe(-100);
    expect(amount(frameAt(loop, 25, 25))).toBeCloseTo(0);
    expect(amount(frameAt(loop, 50, 25))).toBeCloseTo(-100);
    expect(amount(frameAt(loop, 49, 25))).not.toBeCloseTo(-100, 1);
    expect(framesOf({ ...loop.motion, mode: 'once' }, 25)).toBe(51);
    expect(framesOf({ ...loop.motion, mode: 'pingpong' }, 25)).toBe(100);
  });
});

describe('evaluation', () => {
  it('moves several settings at once and leaves the others alone', () => {
    const still = study('iris');
    const made = {
      ...still,
      motion: motion({
        tracks: [
          track('form.amount', { wave: { shape: 'sine', low: 0, high: 60, cycles: 1 } }),
          track('b.angle', { wave: { shape: 'sine', low: -10, high: 10, cycles: 2 } }),
          track('a.weight', { on: false, wave: { shape: 'saw', low: 5, high: 90, cycles: 1 } }),
        ],
      }),
    };
    const shown = evaluate(made, 0.25);
    expect(shown.form.amount).toBeCloseTo(30);
    expect(shown.b.angle).toBeCloseTo(10);
    expect(shown.a).toEqual(still.a);
    expect(evaluate(made, 0.25)).toEqual(shown);
    expect(evaluate(still, 0.4)).toBe(still);
  });

  it('can move every setting it offers, within limits', () => {
    for (const { id, composition } of STUDIES) {
      for (const path of pathsOf(composition)) {
        const kind = kindOf(path, composition);
        if (!kind) throw new Error(path);
        const [low, high] = kind === 'color' ? ['#000000', '#ffffff'] : [kind.min, kind.max];
        const wave = { shape: 'saw' as const, low, high, cycles: 1 };
        const moving = { ...composition, motion: motion({ tracks: [track(path, { wave })] }) };
        const [from, to] = [read(evaluate(moving, 0), path), read(evaluate(moving, 1), path)];
        expect([from, to], `${id} ${path}`).toEqual([low, high]);
        const scene = buildScene(evaluate(moving, 0.371), moving);
        expect(paint(scene, 13, 57).every(Number.isFinite), `${id} ${path}`).toBe(true);
      }
    }
  });

  it('skips settings that do not exist here, or only come whole', () => {
    const made = study('parallax');
    for (const path of ['form.amount', 'a.count', 'c.angle', 'a.ink.4', 'finish.mirror', 'x.y']) {
      expect(kindOf(path, made), path).toBeNull();
    }
    expect(kindOf('form.detail', study('bathysphere'))).toBeNull();
  });

  it('never moves spheres that find their own place', () => {
    const made = study('bathysphere');
    const near = { ...made, form: { ...made.form, x: made.form.x + 90 } };
    const rest = buildScene(made).bodies;
    const moved = buildScene(near, made).bodies;
    for (let i = 1; i < 4; i++) {
      expect(moved[i * 3]).toBe(rest[i * 3]);
      expect(moved[i * 3 + 1]).toBe(rest[i * 3 + 1]);
    }
  });
});

describe('links', () => {
  it('hold the whole timeline', () => {
    const made = normalize(
      {
        ...study('iris'),
        motion: motion({
          duration: 6.5,
          mode: 'pingpong',
          speed: 150,
          reverse: true,
          tracks: [
            track('form.amount', {
              offset: 0.25,
              keys: [
                { at: 0, value: -12.5, ease: [0.3, -0.2, 0.7, 1.4] },
                { at: 0.5, value: 80, ease: 'hold' },
                { at: 1, value: 0, ease: 'linear' },
              ],
            }),
            track('ground', { keys: [{ at: 0, value: '#ff0000', ease: 'linear' }] }),
            track('b.phase', {
              on: false,
              wave: { shape: 'wander', low: -100, high: 100, cycles: 3 },
            }),
          ],
        }),
      },
      FIRST.composition,
    );
    expect(made.motion?.tracks).toHaveLength(3);
    expect(decode(encode(made))).toEqual(made);
  });

  it('make damaged timelines safe', () => {
    const start = encode(study('iris'));
    for (const end of [
      't5',
      't_z~~~~',
      't8,loop,100,0_zform.amount~1~0~~9,9,9;x,y,z',
      't1e99,?,-5,2_z__proto__~1~0~~',
      't8,loop,100,0_zground~1~0~sine,red,blue,2~',
    ]) {
      const made = decode(`${start}_${end}`) as Composition;
      expect(normalize(made, FIRST.composition)).toEqual(made);
      expect(paint(buildScene(evaluate(made, 0.3)), 5, 5).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('safety', () => {
  const pulse = (cycles: number, duration: number): Composition => ({
    ...study('parallax'),
    motion: motion({
      duration,
      tracks: [
        track('ground', { wave: { shape: 'pulse', low: '#000000', high: '#ffffff', cycles } }),
      ],
    }),
  });

  it('counts how often a color or the pattern turns over', () => {
    expect(flashRate(pulse(10, 2))).toBeCloseTo(5, 5);
    expect(flashRate(pulse(1, 2))).toBeLessThan(1);
    const travel = (speed: number) =>
      flashRate({
        ...study('parallax'),
        motion: motion({
          duration: 1,
          speed,
          tracks: [track('a.phase', { wave: { shape: 'saw', low: 0, high: 100, cycles: 1 } })],
        }),
      });
    expect(travel(100)).toBeCloseTo(1, 1);
    expect(travel(400)).toBeCloseTo(4, 1);
  });

  it('finds the setting that jumps where a loop closes', () => {
    const keys = [
      { at: 0, value: 0, ease: 'linear' as const },
      { at: 1, value: 60, ease: 'linear' as const },
    ];
    const jumpy = {
      ...study('iris'),
      motion: motion({ tracks: [track('form.amount', { keys })] }),
    };
    expect(jumpsAt(jumpy)?.path).toBe('form.amount');
    const phase = keys.map((key) => ({ ...key, value: key.at * 100 }));
    expect(
      jumpsAt({ ...jumpy, motion: motion({ tracks: [track('a.phase', { keys: phase })] }) }),
    ).toBeNull();
  });
});

describe.each(PRESETS)('the preset $name', (preset) => {
  it('is calm and closes its loop wherever it is offered', () => {
    let used = 0;
    for (const { id, composition } of STUDIES) {
      const made = presetFor(preset, composition);
      if (!made) continue;
      used++;
      const moving = { ...composition, motion: made };
      expect(normalize(moving, composition), id).toMatchObject({ form: composition.form });
      expect(jumpsAt(moving), id).toBeNull();
      expect(flashRate(moving), id).toBeLessThan(1.5);
    }
    expect(used).toBeGreaterThan(10);
  }, 60_000);
});

describe('editing while something moves', () => {
  const keys = [
    { at: 0, value: 10, ease: 'linear' as const },
    { at: 0.5, value: 50, ease: 'linear' as const },
  ];
  const at = (tracks: Track[]) => ({ ...study('kiln'), motion: motion({ tracks }) });

  it('writes a key where the playhead stands, and leaves the resting value alone', () => {
    const made = at([track('form.size', { keys })]);
    const next = absorb(made, (now) => write(write(now, 'form.size', 300), 'a.pitch', 30), 0.25);
    expect(next.motion?.tracks[0]?.keys.map(({ at, value }) => [at, value])).toEqual([
      [0, 10],
      [0.25, 300],
      [0.5, 50],
    ]);
    expect(next.form.size).toBe(made.form.size);
    expect(next.a.pitch).toBe(30);
    expect(evaluate(next, 0.25).form.size).toBe(300);
  });

  it('moves a wave as a whole', () => {
    const wave = { shape: 'sine' as const, low: 100, high: 200, cycles: 1 };
    const made = at([track('form.size', { wave })]);
    const next = absorb(made, (now) => write(now, 'form.size', now.form.size + 40), 0.5);
    expect(next.motion?.tracks[0]?.wave).toMatchObject({ low: 140, high: 240 });
  });

  it('keeps the tracks of the other inks when one is removed', () => {
    const start = study('agate');
    const made = {
      ...start,
      motion: motion({
        tracks: [1, 3].map((i) =>
          track(`a.ink.${i}`, { keys: [{ at: 0, value: `#00000${i}`, ease: 'linear' }] }),
        ),
      }),
    };
    const without = (now: Composition) => ({
      ...now,
      a: { ...now.a, inks: now.a.inks.filter((_, i) => i !== 1) },
    });
    const next = absorb(made, without, 0);
    expect(next.a.inks).toEqual(start.a.inks.filter((_, i) => i !== 1));
    expect(next.motion?.tracks.map(({ path }) => path)).toEqual(['a.ink.2']);
  });

  it('writes no key when another form brings its own values', () => {
    const made = at([track('form.size', { keys })]);
    const next = absorb(made, (now) => chooseForm(now, 'ripple'), 0.25);
    expect(next.form.kind).toBe('ripple');
    expect(next.motion?.tracks[0]?.keys).toHaveLength(2);
  });
});

describe('keys', () => {
  const paths = ['form.x', 'form.y'];
  const still = study('bathysphere');

  it('are set for several settings at once, then taken away again', () => {
    const { x, y } = still.form;
    const keyed = toggleKeys(still, paths, 0.25);
    expect(keyed.motion?.tracks).toMatchObject([
      { path: 'form.x', keys: [{ at: 0.25, value: x }] },
      { path: 'form.y', keys: [{ at: 0.25, value: y }] },
    ]);
    // With only one of them there, the other is added.
    const half = {
      ...keyed,
      motion: motion({ tracks: [(keyed.motion as Motion).tracks[0] as Track] }),
    };
    expect(toggleKeys(half, paths, 0.25).motion?.tracks).toHaveLength(2);
    expect(toggleKeys(keyed, paths, 0.25).motion?.tracks).toEqual([]);
  });

  it('hold the value on screen, not the one at rest', () => {
    const keys = [
      { at: 0, value: 0, ease: 'linear' as const },
      { at: 1, value: 80, ease: 'linear' as const },
    ];
    const tracks = [track('form.amount', { keys })];
    const moving = { ...still, motion: motion({ mode: 'pingpong', tracks }) };
    const made = toggleKeys(moving, ['form.amount'], 0.5);
    expect(made.motion?.tracks[0]?.keys[1]).toMatchObject({ at: 0.5, value: 40 });
  });

  it('turn a wave into keys', () => {
    const wave = { shape: 'sine' as const, low: 10, high: 50, cycles: 1 };
    const moving = {
      ...still,
      motion: motion({ tracks: [track('form.amount', { wave })] }),
    };
    const [made] = toggleKeys(moving, ['form.amount'], 0.5).motion?.tracks ?? [];
    expect(made).toMatchObject({ wave: null, keys: [{ at: 0.5, value: 50 }] });
  });

  it('move past each other, but never onto each other or out of the cycle', () => {
    const keys = [0.1, 0.5, 0.9].map((at) => ({ at, value: at * 10, ease: 'linear' as const }));
    const start = track('form.amount', { keys });
    const valuesOf = (made: Track) => made.keys.map(({ value }) => value);
    expect(valuesOf(moveKey(start, 0.1, 0.7))).toEqual([5, 1, 9]);
    expect(moveKey(start, 0.1, 0.5)).toBe(start);
    expect(moveKey(start, 0.9, 1.4).keys.at(-1)?.at).toBe(1);
    expect(moveKey(start, 0.1, -3).keys[0]?.at).toBe(0);
  });

  it('are found where a track that runs ahead shows them', () => {
    const keys = [{ at: 0, value: 1, ease: 'linear' as const }];
    const ahead = track('form.amount', { keys, offset: 0.25 });
    expect(localTime(ahead, 0.75)).toBe(0);
    expect(keyAt(ahead, 0.75)).toBe(ahead.keys[0]);
    expect(keyAt(ahead, 0)).toBeUndefined();
  });

  it('are touched only by changes to what moves', () => {
    const tracks = [track('form.amount', { keys: [{ at: 0, value: 40, ease: 'linear' }] })];
    const moving = { ...still, motion: motion({ tracks }) };
    const deeper = (now: Composition) => ({ ...now, form: { ...now.form, amount: 70 } });
    const wider = (now: Composition) => ({ ...now, form: { ...now.form, size: 300 } });
    expect(touches(moving, deeper, 0)).toBe(true);
    expect(touches(moving, wider, 0)).toBe(false);
    expect(touches(still, deeper, 0)).toBe(false);
  });
});

describe('studies that move', () => {
  const moving = STUDIES.filter(({ composition }) => composition.motion);
  it('there are several', () => expect(moving.length).toBeGreaterThanOrEqual(8));
  it.each(moving.map((study) => [study.name, study.composition] as const))(
    '%s never flashes, and closes its loop',
    (_, composition) => {
      expect(flashRate(composition)).toBeLessThanOrEqual(FLASH_LIMIT);
      expect(jumpsAt(composition)).toBeNull();
      expect(normalize(composition, FIRST.composition)).toEqual(composition);
      for (const track of composition.motion?.tracks ?? []) {
        expect(applies(track, composition), track.path).toBe(true);
      }
    },
  );
});
