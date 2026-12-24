import { describe, expect, it } from 'vitest';
import { drift, headingFor, SWAY_SECONDS, TRAVEL_SECONDS } from './drift';
import { angleBetween, beatPeriod, describeFringes } from './fringes';
import { DEFAULT_SEED, fileStem, PRESETS } from './presets';
import { createRandom } from './random';
import { buildScene } from './scene';
import { fromSeed, isLegible, MAX_SEED, nextSeed, toSeed } from './seeds';
import {
  clampParameter,
  drawnStroke,
  editLayer,
  type Family,
  foldAngle,
  type Layer,
  MAX_FILL,
  maxStroke,
  type NumericKey,
  normalizeLayer,
  RANGES,
  SHEET,
} from './settings';
import { toSvg } from './svg';

const BASE: Layer = {
  family: 'lines',
  rotation: 0,
  spacing: 20,
  stroke: 10,
  shiftX: 0,
  shiftY: 0,
  color: '#000000',
  visible: true,
};
const FAMILIES: Family[] = ['lines', 'rings', 'dots'];
const SAMPLE_SEEDS = Array.from({ length: 2000 }, (_, i) => i * 49 + (i % 8));

function withLayers(a: Partial<Layer>, b: Partial<Layer> = {}) {
  return { background: '#f5f6f3', a: { ...BASE, ...a }, b: { ...BASE, ...b } };
}

function pathOf(layer: Partial<Layer>): string {
  return buildScene(withLayers(layer)).layers[0]?.d ?? '';
}

/** Rows as [left, y, right] in the rotated frame. */
function rowsOf(layer: Partial<Layer>): number[][] {
  return [...pathOf(layer).matchAll(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)/g)].map((m) =>
    m.slice(1).map(Number),
  );
}

describe('random source', () => {
  it('matches known mulberry32 output', () => {
    const random = createRandom(1);
    expect(random.next()).toBeCloseTo(0.6270739405881613, 12);
    expect(random.next()).toBeCloseTo(0.002735721180215478, 12);
  });

  it('includes both ends of a range', () => {
    const random = createRandom(7);
    const drawn = new Set(Array.from({ length: 400 }, () => random.range(2, 3, 0.5)));
    expect([...drawn].sort()).toEqual([2, 2.5, 3]);
  });
});

describe('seeds and presets', () => {
  it('returns the same settings and the same SVG for the same seed', () => {
    for (const { seed } of PRESETS) {
      expect(fromSeed(seed)).toEqual(fromSeed(seed));
      expect(toSvg(fromSeed(seed), 1000)).toBe(toSvg(fromSeed(seed), 1000));
    }
  });

  it('keeps every curated preset exactly as published', () => {
    expect(PRESETS.map(({ name, seed }) => ({ name, seed, ...fromSeed(seed) }))).toMatchSnapshot();
  });

  it('offers at least six distinct presets, and opens on one of them', () => {
    expect(new Set(PRESETS.map((p) => toSvg(fromSeed(p.seed), 1000))).size).toBe(PRESETS.length);
    expect(PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(PRESETS.some((p) => p.seed === DEFAULT_SEED)).toBe(true);
  });

  it('gives in-range, legible artwork with a visible layer for every seed', () => {
    for (const seed of SAMPLE_SEEDS) {
      const settings = fromSeed(seed);
      for (const layer of [settings.a, settings.b]) {
        expect(normalizeLayer(layer)).toEqual(layer);
        expect(layer.visible).toBe(true);
      }
      // The sliders show the real difference in angle, never the long way round.
      expect(Math.abs(settings.a.rotation - settings.b.rotation)).toBeLessThanOrEqual(90);
      expect(settings.a.color).not.toBe(settings.background);
      expect(isLegible(settings), `seed ${seed}`).toBe(true);
    }
  });

  it('never randomizes to the seed already shown, and stays in range', () => {
    expect(nextSeed(0, () => 0)).toBe(1);
    expect(nextSeed(500, () => 500 / MAX_SEED + 1e-9)).toBe(501);
    expect(nextSeed(10, () => 0.9999999)).toBe(MAX_SEED);
    expect(nextSeed(MAX_SEED, () => 0.9999999)).toBe(MAX_SEED - 1);
  });

  it('turns any number into a valid seed', () => {
    expect([0, 48213, MAX_SEED].map(toSeed)).toEqual([0, 48213, MAX_SEED]);
    expect([-1, 12.4, 75776.5, 1e9, Number.NaN].map(toSeed)).toEqual([0, 12, 75777, MAX_SEED, 0]);
  });

  it('names files after the preset or the seed', () => {
    expect(fileStem(DEFAULT_SEED, false)).toBe('moire-three-degrees');
    expect(fileStem(48213, true)).toBe('moire-48213-edited');
  });
});

describe('settings', () => {
  it('clamps, snaps and rejects values that are not numbers', () => {
    expect(clampParameter('rotation', 400)).toBe(90);
    expect(clampParameter('spacing', -3)).toBe(6);
    expect(clampParameter('spacing', 14.26)).toBe(14.3);
    expect(clampParameter('shiftX', Number.NaN, 12)).toBe(12);
    expect(clampParameter('shiftX', Number.POSITIVE_INFINITY, 12)).toBe(12);
    expect(Object.is(clampParameter('rotation', -0.01), 0)).toBe(true);
  });

  it('thins the stroke as the spacing closes up, and restores it afterwards', () => {
    const wide = editLayer(BASE, { spacing: 15, stroke: 12 });
    const narrow = editLayer(wide, { spacing: 6 });
    expect(drawnStroke(narrow)).toBe(5.4);
    expect(buildScene(withLayers(narrow)).layers[0]?.strokeWidth).toBe(5.4);
    expect(drawnStroke(editLayer(narrow, { spacing: 15 }))).toBe(12);
    // A stroke typed by hand is held to the limit there and then.
    expect(editLayer(narrow, { stroke: 40 }).stroke).toBe(5.4);
  });

  it('keeps the stroke below the spacing', () => {
    for (let spacing = 6; spacing <= 80; spacing += 0.1) {
      expect(maxStroke(spacing)).toBeLessThanOrEqual(spacing * MAX_FILL + 1e-9);
      expect(maxStroke(spacing)).toBeGreaterThanOrEqual(RANGES.stroke.min);
    }
  });

  it('falls back to the previous color when given an invalid one', () => {
    expect(normalizeLayer({ ...BASE, color: 'red"/>' }, BASE).color).toBe('#000000');
    expect(normalizeLayer({ ...BASE, color: '#D81B12' }, BASE).color).toBe('#d81b12');
  });

  it('folds angles into the control range', () => {
    expect([0, 90, 91, -90, 180, 270, -135].map(foldAngle)).toEqual([0, 90, -89, 90, 0, 90, 45]);
  });
});

describe('fringe prediction', () => {
  it('matches the closed forms for pure rotation and pure spacing', () => {
    expect(beatPeriod(14, 14, 3)).toBeCloseTo(14 / (2 * Math.sin(Math.PI / 120)), 6);
    expect(beatPeriod(24, 22, 0)).toBeCloseTo((24 * 22) / 2, 6);
    expect(beatPeriod(20, 20, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('respects the symmetry of each family', () => {
    expect(angleBetween({ ...BASE, rotation: 89 }, { ...BASE, rotation: -89 })).toBe(2);
    expect(angleBetween({ ...BASE, family: 'dots', rotation: 88 }, BASE)).toBe(2);
    expect(angleBetween({ ...BASE, rotation: 88 }, BASE)).toBe(88);
  });

  it('names each situation', () => {
    const kind = (a: Partial<Layer>, b: Partial<Layer>) => describeFringes(withLayers(a, b)).kind;
    expect(kind({}, {})).toBe('match');
    expect(kind({}, { visible: false })).toBe('hidden');
    expect(kind({}, { rotation: 5 })).toBe('period');
    expect(kind({}, { rotation: 0.5 })).toBe('wide');
    expect(kind({}, { rotation: 60 })).toBe('none');
    expect(kind({ family: 'rings' }, {})).toBe('varies');
    expect(kind({ family: 'rings' }, { family: 'rings' })).toBe('coincide');
    expect(kind({ family: 'rings' }, { family: 'rings', shiftX: 5 })).toBe('varies');
  });
});

describe('fringes between finer repeats', () => {
  it('finds bands when one spacing is about twice the other', () => {
    const fringes = describeFringes(withLayers({ spacing: 20 }, { spacing: 10, rotation: 2 }));
    expect(fringes.kind).toBe('period');
    expect(fringes.kind === 'period' && fringes.period).toBeCloseTo(beatPeriod(10, 10, 2), 6);
  });

  it('finds bands between lines and the diagonals of a dot grid', () => {
    const dots = { family: 'dots' as const, spacing: 28.3, rotation: 42 };
    const fringes = describeFringes(withLayers(dots, { spacing: 20 }));
    expect(fringes.kind === 'period' && fringes.period).toBeCloseTo(
      beatPeriod(28.3 / Math.SQRT2, 20, 3),
      6,
    );
  });
});

describe('geometry', () => {
  const extremes = (key: NumericKey) => [RANGES[key].min, RANGES[key].max];
  const extremeLayers = FAMILIES.flatMap((family) =>
    extremes('rotation').flatMap((rotation) =>
      extremes('spacing').flatMap((spacing) =>
        extremes('stroke').flatMap((stroke) =>
          extremes('shiftX').flatMap((shiftX) =>
            extremes('shiftY').map((shiftY) =>
              normalizeLayer({ ...BASE, family, rotation, spacing, stroke, shiftX, shiftY }),
            ),
          ),
        ),
      ),
    ),
  );

  it('stays finite and bounded at every combination of extreme settings', () => {
    expect(extremeLayers).toHaveLength(96);
    for (const layer of extremeLayers) {
      const d = pathOf(layer);
      expect(d).toMatch(/^[MHAZ\d. -]+$/);
      expect(d.split('M').length - 1).toBeLessThanOrEqual(245);
      expect(d.length).toBeLessThan(20_000);
    }
  });

  it('covers the whole sheet at any angle and shift', () => {
    const reach = Math.hypot(SHEET / 2, SHEET / 2);
    for (const layer of extremeLayers.filter((l) => l.family !== 'rings')) {
      const rows = rowsOf(layer);
      for (const [left, , right] of rows) {
        expect(left).toBeLessThanOrEqual(-reach);
        expect(right).toBeGreaterThanOrEqual(reach);
      }
      expect(Math.min(...rows.map((r) => r[1] as number))).toBeLessThanOrEqual(-reach);
      expect(Math.max(...rows.map((r) => r[1] as number))).toBeGreaterThanOrEqual(reach);
    }
    for (const layer of extremeLayers.filter((l) => l.family === 'rings')) {
      const radii = [...pathOf(layer).matchAll(/M([\d.]+) 0/g)].map((m) => Number(m[1]));
      expect(Math.max(...radii)).toBeGreaterThanOrEqual(1000 * Math.SQRT2);
    }
  });

  it('places rows one spacing apart and moves them with the shift', () => {
    const ys = (layer: Partial<Layer>) => rowsOf(layer).map((row) => row[1] as number);
    const rows = ys({ shiftY: 5 });
    expect(rows).toContain(5);
    expect((rows[1] as number) - (rows[0] as number)).toBeCloseTo(20, 6);
    expect(ys({ shiftY: 25 })).toEqual(rows);
    expect(ys({ rotation: 90, shiftX: -5 })).toEqual(rows);
  });

  it('draws dots as zero-length round dashes on whole periods', () => {
    const scene = buildScene(withLayers({ family: 'dots', shiftX: 7 }));
    expect(scene.layers[0]?.dash).toBe('0 20');
    const [left, , right] = rowsOf({ family: 'dots', shiftX: 7 })[0] as [number, number, number];
    expect((right - left) % 20).toBeCloseTo(0, 6);
    expect((left - 7) % 20).toBeCloseTo(0, 6);
  });

  it('draws layer B over layer A and leaves hidden layers out', () => {
    expect(buildScene(withLayers({})).layers.map((l) => l.id)).toEqual(['a', 'b']);
    expect(buildScene(withLayers({ visible: false })).layers.map((l) => l.id)).toEqual(['b']);
    expect(buildScene(withLayers({ visible: false }, { visible: false })).layers).toEqual([]);
  });
});

describe('SVG output', () => {
  it('is a standalone document with explicit size and no external references', () => {
    const svg = toSvg(fromSeed(DEFAULT_SEED), 3000);
    expect(svg).toContain('width="3000" height="3000" viewBox="0 0 1000 1000"');
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg).not.toMatch(/NaN|Infinity|undefined|var\(|class=|href/);
  });
});

describe('drift', () => {
  it('starts in place and repeats without a jump', () => {
    for (const family of FAMILIES) {
      const layer = { ...BASE, family, rotation: 30, shiftX: 40, shiftY: -10 };
      const loop = family === 'rings' ? SWAY_SECONDS : TRAVEL_SECONDS;
      const heading = headingFor(layer);
      expect(drift(layer, 0, heading)).toEqual(layer);
      const end = drift(layer, loop, heading);
      expect(end.shiftX).toBeCloseTo(layer.shiftX, 6);
      expect(end.shiftY).toBeCloseTo(layer.shiftY, 6);
    }
  });

  it('stays within the shift range from any starting point', () => {
    for (const family of FAMILIES) {
      for (const shiftX of [-500, 0, 500]) {
        for (const shiftY of [-500, 0, 500]) {
          for (let seconds = 0; seconds < 96; seconds += 1.7) {
            const layer = { ...BASE, family, rotation: 45, spacing: 80, shiftX, shiftY };
            const moved = drift(layer, seconds, headingFor(layer));
            expect(Math.abs(moved.shiftX)).toBeLessThanOrEqual(500);
            expect(Math.abs(moved.shiftY)).toBeLessThanOrEqual(500);
          }
        }
      }
    }
  });

  it('keeps its heading, and its range, when rings are moved by hand meanwhile', () => {
    const rings = { ...BASE, family: 'rings' as const, spacing: 80 };
    const heading = headingFor({ ...rings, shiftX: 4 });
    const before = drift({ ...rings, shiftX: 1 }, 20, heading);
    const after = drift({ ...rings, shiftX: -1 }, 20, heading);
    expect(before.shiftX - after.shiftX).toBeCloseTo(2, 6);
    expect(drift({ ...rings, shiftX: -500 }, 20, heading).shiftX).toBe(-500);
  });

  it('never passes more than a quarter of a cycle per second at any point', () => {
    for (const family of FAMILIES) {
      for (const spacing of [6, 80]) {
        const layer = { ...BASE, family, spacing };
        for (let seconds = 0; seconds < 48; seconds += 0.25) {
          const from = drift(layer, seconds, [1, 0]);
          const to = drift(layer, seconds + 0.01, [1, 0]);
          const step = Math.hypot(to.shiftX - from.shiftX, to.shiftY - from.shiftY) / spacing;
          // A whole-period jump at the end of a loop is invisible.
          const cycles = Math.abs(step - Math.round(step));
          expect(cycles / 0.01).toBeLessThan(0.25);
        }
      }
    }
  });
});
