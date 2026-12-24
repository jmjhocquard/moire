import { describe, expect, it } from 'vitest';
import { contrast, mix, rampOf, toHex, toRgb } from './color';
import { type Composition, FORM_RANGES, FORMS, type FormKind, PATTERNS } from './composition';
import { outline, simplify } from './contour';
import { choosePattern } from './controls';
import { bend } from './field';
import { fringeSpacing, sweep } from './measure';
import { paceOf, unfoldFrom } from './motion';
import { normalize } from './normalize';
import { pixelsOf } from './paint';
import { buildScene } from './resolve';
import { decode, encode } from './share';
import { FIRST, STUDIES } from './studies';
import { evaluate } from './timeline';
import { applyPalette, compose, PALETTES, vary } from './variation';
import { toSvg } from './vector';

const SEEDS = Array.from({ length: 150 }, (_, i) => i * 613);

/** Two flat plates of lines. */
const crossed = (pitch: number, angle: number): Composition => {
  const { form, a, b } = FIRST.composition;
  const plate = { ...a, inks: ['#000000'], weight: 50, pitch: 20, angle: 0 };
  return {
    ...FIRST.composition,
    form: { ...form, kind: 'flat' },
    a: plate,
    b: { ...plate, ...{ on: true, blend: b.blend }, pitch, angle },
  };
};

describe('studies', () => {
  it('are distinct, named once and already within limits', () => {
    expect(STUDIES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(STUDIES.map(({ id }) => id)).size).toBe(STUDIES.length);
    expect(new Set(STUDIES.map(({ composition }) => encode(composition))).size).toBe(
      STUDIES.length,
    );
    for (const { composition } of STUDIES) {
      expect(normalize(composition, FIRST.composition)).toEqual(composition);
    }
  });
});

describe('small pictures', () => {
  const frame = { width: 44, height: 33, zoom: 1, samples: 2 };
  it('of every study differ from each other', () => {
    const pictures = STUDIES.map(({ composition }) =>
      pixelsOf(buildScene(evaluate(composition, 0), composition), frame),
    );
    let closest = Number.POSITIVE_INFINITY;
    for (const [i, a] of pictures.entries()) {
      for (const b of pictures.slice(0, i)) {
        const gap = a.reduce((sum, value, k) => sum + Math.abs(value - (b[k] as number)), 0);
        closest = Math.min(closest, gap / a.length);
      }
    }
    expect(closest).toBeGreaterThan(10);
  });

  it('average their samples, and fill every pixel', () => {
    const { composition } = STUDIES.find(({ id }) => id === 'parallax') as (typeof STUDIES)[0];
    const pixels = pixelsOf(buildScene(composition), { ...frame, samples: 4 });
    expect(pixels).toHaveLength(44 * 33 * 4);
    expect(pixels.filter((_, i) => i % 4 === 3).every((alpha) => alpha === 255)).toBe(true);
    expect(new Set(pixels).size).toBeGreaterThan(6);
  });
});

describe('shuffle and vary', () => {
  it('give the same artwork for the same seed, always within limits', () => {
    for (const seed of SEEDS) {
      const made = compose(seed);
      expect(compose(seed)).toEqual(made);
      expect(normalize(made, FIRST.composition)).toEqual(made);
      const varied = vary(made, seed + 1);
      expect(vary(made, seed + 1)).toEqual(varied);
      expect(normalize(varied, made)).toEqual(varied);
      expect(varied).not.toEqual(made);
      expect(varied.form.kind).toBe(made.form.kind);
      expect(varied.a.pattern).toBe(made.a.pattern);
    }
  });

  it('never print a lone plate in the background color', () => {
    for (const seed of SEEDS) {
      const { ground, a, b } = compose(seed);
      const inks = [...(a.on ? a.inks : []), ...(b.on ? b.inks : [])];
      expect(inks.some((ink) => contrast(ink, ground) > 1.5)).toBe(true);
    }
  });

  it('keep a knockout plate in the background color when recoloring', () => {
    const night = STUDIES.find(({ id }) => id === 'night-side')?.composition as Composition;
    for (const palette of PALETTES) {
      const made = applyPalette(night, palette);
      expect(made.ground).toBe(palette.ground);
      expect(made.b.inks).toEqual([palette.ground]);
      expect(made.a.inks.every((ink) => palette.inks.includes(ink))).toBe(true);
    }
  });
});

describe('addresses', () => {
  it('bring back every artwork exactly', () => {
    for (const { id, composition } of STUDIES) {
      expect(decode(`#${id}`)).toMatchObject({ composition });
      expect(decode(encode(composition))).toEqual(composition);
    }
    for (const seed of SEEDS) expect(decode(encode(compose(seed)))).toEqual(compose(seed));
  });

  it('make damaged input safe', () => {
    expect(decode('')).toBeNull();
    expect(decode('#nothing-here')).toBeNull();
    expect(decode('2_1_2')).toBeNull();
    const hostile = encode(FIRST.composition).replace(/_[^_]*/g, '_"/><script>');
    const safe = decode(hostile) as Composition;
    expect(JSON.stringify(safe)).not.toContain('script');
    expect(normalize(safe, FIRST.composition)).toEqual(safe);
  });
});

describe('forms', () => {
  it('are finite everywhere, at every limit', () => {
    const bent = { x: 0, y: 0, height: 0 };
    for (const kind of FORMS) {
      const ranges = FORM_RANGES[kind];
      for (const end of ['min', 'max'] as const) {
        const form = {
          ...FIRST.composition.form,
          kind,
          amount: ranges.amount[end],
          size: ranges.size[end],
          detail: ranges.detail[end],
        };
        const scene = buildScene({ ...FIRST.composition, form, moment: 0.3 });
        for (let x = -1000; x <= 1000; x += 125) {
          for (let y = -600; y <= 600; y += 100) {
            bend(scene, x, y, bent);
            expect(Number.isFinite(bent.x) && Number.isFinite(bent.y)).toBe(true);
            expect(Math.abs(bent.height)).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('leave the sheet alone when flat or outside a lens', () => {
    const bent = { x: 9, y: 9, height: 9 };
    bend(buildScene(crossed(100, 0)), 120, 80, bent);
    expect(bent).toEqual({ x: 0, y: 0, height: 0 });
    const form = {
      ...FIRST.composition.form,
      kind: 'lens' as const,
      size: 200,
      detail: 1,
      x: 0,
      y: 0,
    };
    bend(buildScene({ ...FIRST.composition, form }), 201, 0, bent);
    expect(bent).toEqual({ x: 0, y: 0, height: 0 });
  });
});

describe('fringe spacing', () => {
  it('matches the formula for two gratings', () => {
    for (const [ratio, degrees] of [
      [100, 3],
      [105, 0],
      [110, 5],
    ] as const) {
      const p = 20;
      const q = (p * ratio) / 100;
      const angle = (degrees * Math.PI) / 180;
      const expected = (p * q) / Math.sqrt(p * p + q * q - 2 * p * q * Math.cos(angle));
      expect(fringeSpacing(crossed(ratio, degrees))).toBeCloseTo(expected, 1);
    }
  });

  it('is absent when the plates run in step or one is hidden', () => {
    expect(fringeSpacing(crossed(100, 0))).toBeNull();
    const { a, b, ...rest } = crossed(105, 0);
    expect(fringeSpacing({ ...rest, a, b: { ...b, on: false } })).toBeNull();
  });
});

describe('motion', () => {
  const artworks = [...STUDIES.map(({ composition }) => composition), ...SEEDS.map(compose)];

  /** The most repeats a second that pass any spot, over a whole turn. */
  const fastest = (artwork: Composition, moments: number) => {
    const pace = paceOf(artwork);
    const speeds = Array.from({ length: moments }, (_, i) => {
      const moment = i / moments;
      const to = buildScene({ ...artwork, moment: moment + pace / 60 });
      return sweep(buildScene({ ...artwork, moment }), to) * 60;
    });
    return Math.max(...speeds);
  };

  // The aim is one repeat a second. Three flashes a second is the limit in WCAG 2.3.1.
  it('never lets light and dark alternate quickly at any spot', () => {
    for (const artwork of artworks) expect(fastest(artwork, 17)).toBeLessThan(2);
  }, 30_000);

  it('stays slow when the center of a spiral or of rays drifts past', () => {
    const { a, ...rest } = compose(28811);
    const rays: Composition = {
      ...rest,
      a: { ...a, pattern: 'rays', pitch: 9, inks: ['#000000'] },
    };
    for (const artwork of [compose(28811), compose(52105), compose(3678), rays]) {
      expect(fastest(artwork, 200)).toBeLessThan(2);
    }
  });

  // On a flat sheet nothing bends, and plate B moves instead.
  const flat = PATTERNS.map((pattern): [string, Composition] => {
    const base = crossed(105, 4);
    const chosen = choosePattern(choosePattern(base, 'a', pattern), 'b', pattern);
    return [`two plates of ${pattern}`, chosen];
  });
  const studies = STUDIES.map(({ id, composition }): [string, Composition] => [id, composition]);
  it.each([...flat, ...studies])(
    '%s completes a turn without a jump, at the same pace from any moment',
    (_, artwork) => {
      const at = (moment: number) => buildScene({ ...artwork, moment });
      expect(sweep(at(0.99999), at(1.00001))).toBeLessThan(0.05);
      const paces = Array.from({ length: 40 }, (_, i) => paceOf({ ...artwork, moment: i / 480 }));
      expect(Math.max(...paces) / Math.min(...paces)).toBeLessThan(1.5);
    },
  );

  it('unfolds a new artwork without sweeping more than two repeats past any spot', () => {
    for (const artwork of artworks) {
      const amount = unfoldFrom(artwork);
      const from = buildScene({ ...artwork, form: { ...artwork.form, amount } });
      expect(sweep(from, buildScene(artwork))).toBeLessThanOrEqual(2);
    }
  });
});

describe('colors', () => {
  it('convert there and back, and mix evenly', () => {
    for (const color of ['#000000', '#ffffff', '#ff5a3c', '#23246b']) {
      expect(toHex(toRgb(color))).toBe(color);
      expect(mix(color, '#123456', 0)).toBe(color);
    }
    expect(rampOf(['#000000'])).toEqual(['#000000']);
    const ramp = rampOf(['#000000', '#ff0000', '#ffffff']);
    expect(ramp[0]).toBe('#000000');
    expect(ramp.at(-1)).toBe('#ffffff');
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});

describe('outlines', () => {
  const area = (loop: Float64Array) => {
    let sum = 0;
    for (let i = 0; i < loop.length; i += 2) {
      const j = (i + 2) % loop.length;
      sum += (loop[i] as number) * (loop[j + 1] as number);
      sum -= (loop[j] as number) * (loop[i + 1] as number);
    }
    return sum / 2;
  };

  it('trace a ring as two loops that wind opposite ways', () => {
    const size = 60;
    const depth = (i: number) => {
      const r = Math.hypot((i % size) - 30, Math.floor(i / size) - 30);
      return Math.min(20 - r, r - 10);
    };
    const inside = Uint8Array.from({ length: size * size }, (_, i) => (depth(i) > 0 ? 1 : 0));
    const cross = (a: number, b: number) => depth(a) / (depth(a) - depth(b));
    const loops = outline({ columns: size, rows: size, inside, cross });
    expect(loops).toHaveLength(2);
    const areas = loops.map(area).sort((p, q) => Math.abs(q) - Math.abs(p)) as [number, number];
    expect(Math.abs(areas[0])).toBeCloseTo(Math.PI * 400, -1);
    expect(Math.abs(areas[1])).toBeCloseTo(Math.PI * 100, -1);
    expect(Math.sign(areas[0])).toBe(-Math.sign(areas[1]));

    const [outer] = loops as [Float64Array];
    const simple = simplify(outer, 0.05);
    expect(simple.length).toBeLessThan(outer.length / 2);
    expect(Math.abs(area(simple))).toBeCloseTo(Math.abs(area(outer)), -1);
  });
});

describe('SVG', () => {
  const covered = (svg: string) => {
    // Signed area of every outline in the first plate, in square units.
    let sum = 0;
    for (const [, x0, y0, rest] of svg.matchAll(/M(-?\d+) (-?\d+)l([^z]*)z/g)) {
      const steps = (rest?.match(/-?\d+/g) ?? []).map(Number);
      let x = Number(x0);
      let y = Number(y0);
      for (let i = 0; i < steps.length; i += 2) {
        const nextX = x + (steps[i] as number);
        const nextY = y + (steps[i + 1] as number);
        sum += x * nextY - nextX * y;
        [x, y] = [nextX, nextY];
      }
      sum += x * Number(y0) - Number(x0) * y;
    }
    return (Math.abs(sum) / 2) * 0.05 ** 2;
  };

  it('covers the share of the sheet that the weight asks for', () => {
    const base = crossed(100, 0);
    for (const pattern of ['lines', 'dots', 'checks'] as const) {
      const a = { ...base.a, pattern, pitch: 50, weight: 60 };
      const svg = toSvg(buildScene({ ...base, a, b: { ...base.b, on: false } }), 1000, 1000, 't');
      const share = { lines: 0.6, dots: Math.PI * 0.09, checks: 0.18 }[pattern];
      expect(covered(svg) / 1e6).toBeGreaterThan(share - 0.02);
      expect(covered(svg) / 1e6).toBeLessThan(share + 0.02);
    }
  });

  it.each(PATTERNS.map((pattern, i) => [pattern, FORMS[i % FORMS.length] as FormKind] as const))(
    'stays valid and bounded for %s on %s at the finest spacing',
    (pattern, kind) => {
      const chosen = choosePattern(FIRST.composition, 'a', pattern);
      const composition = {
        ...chosen,
        form: { ...FIRST.composition.form, kind },
        a: { ...chosen.a, pitch: 8, weight: 40 },
      };
      const svg = toSvg(buildScene(normalize(composition, FIRST.composition)), 400, 300, '<b>&');
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<b>/);
      expect(svg.length).toBeLessThan(1_500_000);
      expect(svg).toMatch(/^<svg .*<\/svg>\n$/s);
    },
    20_000,
  );
});
