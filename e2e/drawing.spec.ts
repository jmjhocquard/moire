import type { Composition, FormKind, Pattern } from '../src/engine/composition';
import { FORMS, PATTERNS } from '../src/engine/composition';
import { openEngine } from './engine';
import { expect, test } from './fixtures';

/**
 * The shader draws the screen, and the same arithmetic in TypeScript draws SVG and decides what the
 * panel offers. Each picture is drawn by both and compared pixel by pixel.
 */
const WIDTH = 120;
const HEIGHT = 90;

interface Item {
  name: string;
  pattern: Pattern;
  kind: FormKind;
  change?: Partial<Pick<Composition, 'finish' | 'seed' | 'moment'>>;
  a?: Partial<Composition['a']>;
}

const matrix = PATTERNS.map((pattern) => ({
  pattern,
  items: FORMS.map((kind): Item => ({ name: `${pattern} on ${kind}`, pattern, kind })),
}));

for (const { pattern, items } of matrix) {
  test(`${pattern} look the same to the shader and to the tracer on every form`, async ({
    page,
  }) => {
    const plate = { phase: 30, grade: 60, tone: 'form' as const, inks: ['#d02020', '#2040d0'] };
    const finish = { mirror: 5, split: 60, grain: 40, zoom: 140, turn: 25 };
    // Finer levels than the pixels would measure the sampling instead.
    if (pattern === 'contours') for (const item of items) item.a = { count: 8 };
    items.push(
      { name: `${pattern} graded, moved and colored by height`, pattern, kind: 'silk', a: plate },
      { name: `${pattern} with a finish`, pattern, kind: 'wave', change: { finish } },
    );
    await openEngine(page);
    const results = await page.evaluate(
      ({ items, width, height }) => {
        const { buildScene, centered, chooseForm, choosePattern, createRenderer, paint, STUDIES } =
          window.engine;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const renderer = createRenderer(canvas, false);
        const gl = canvas.getContext('webgl2');
        if (!renderer || !gl) throw new Error('No WebGL 2');
        const whole = centered(width, height, 4);
        return items.map(({ name, pattern, kind, change, a }) => {
          const first = window.engine.normalize(
            {
              ...(STUDIES[0] as { composition: Composition }).composition,
              ground: '#ffffff',
              ...change,
            },
            (STUDIES[0] as { composition: Composition }).composition,
          );
          first.form = { ...first.form, kind: 'flat', x: 0, y: 0 };
          first.a = { ...first.a, pitch: 40, angle: 12, weight: 50, inks: ['#1a1a1a', '#d02020'] };
          let made = chooseForm(choosePattern(first, 'a', pattern), kind);
          made = { ...made, moment: 0.1, a: { ...made.a, ...a } };
          const scene = buildScene(made);
          // Close enough that a repeat, or a speck of grain, is more than a pixel wide.
          const near = scene.grain > 0 ? 12 : 3;
          const view = {
            ...whole,
            scale: whole.scale / near,
            left: whole.left / near,
            top: whole.top / near,
          };
          renderer.draw(scene, view);
          const drawn = new Uint8Array(width * height * 4);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, drawn);
          let off = 0;
          let sum = 0;
          let least = 765;
          let most = 0;
          const every = 7;
          let seen = 0;
          for (let i = 0; i < width * height; i += every) {
            const column = i % width;
            const row = Math.floor(i / width);
            const color = [0, 0, 0];
            const n = 6;
            for (let j = 0; j < n * n; j++) {
              const x = view.left + (column + ((j % n) + 0.5) / n) * view.scale;
              const y = view.top + (row + (Math.floor(j / n) + 0.5) / n) * view.scale;
              paint(scene, x, y).forEach((channel, k) => {
                color[k] = (color[k] ?? 0) + (channel * 255) / (n * n);
              });
            }
            const at = ((height - 1 - row) * width + column) * 4;
            const apart = color.reduce((s, c, k) => s + Math.abs(c - (drawn[at + k] ?? 0)) / 3, 0);
            sum += apart;
            if (apart > 60) off++;
            seen++;
            const light = (drawn[at] ?? 0) + (drawn[at + 1] ?? 0) + (drawn[at + 2] ?? 0);
            least = Math.min(least, light);
            most = Math.max(most, light);
          }
          return { name, average: sum / seen, off: off / seen, contrast: most - least };
        });
      },
      { items, width: WIDTH, height: HEIGHT },
    );
    for (const { name, average, off, contrast } of results) {
      if (process.env.REPORT)
        console.log(name, average.toFixed(1), (off * 100).toFixed(1), contrast);
      expect.soft(average, name).toBeLessThan(6);
      expect.soft(off, name).toBeLessThan(0.01);
      if (name !== 'contours on flat') expect.soft(contrast, name).toBeGreaterThan(30);
    }
  });
}

test('level ground has one color, on screen and in a file, for any number of levels', async ({
  page,
}) => {
  await openEngine(page);
  const results = await page.evaluate(() => {
    const e = window.engine;
    const base = e.STUDIES.find(({ id }) => id === 'agate')?.composition;
    if (!base) throw new Error('No study');
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 80;
    const renderer = e.createRenderer(canvas, false);
    const gl = canvas.getContext('webgl2');
    if (!renderer || !gl) throw new Error('No WebGL 2');
    return [22, 23, 24, 25, 27].flatMap((count) =>
      [50, 100].map((weight) => {
        const form = { ...base.form, kind: 'lens' as const, amount: 80, size: 200, detail: 1 };
        const plate = { ...base.a, count, weight };
        const scene = e.buildScene({ ...base, form: { ...form, x: 0, y: 0 }, a: plate });
        renderer.draw(scene, e.centered(80, 80, 3));
        const drawn = new Uint8Array(4);
        // A corner, far away from the lens.
        gl.readPixels(3, 76, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, drawn);
        const wanted = e.paint(scene, -460, -460).map((part) => Math.round(part * 255));
        const gap = Math.max(...wanted.map((part, i) => Math.abs(part - (drawn[i] as number))));
        return { name: `${count} levels, ${weight}%`, gap };
      }),
    );
  });
  for (const { name, gap } of results) expect.soft(gap, name).toBeLessThan(3);
});
