// Makes the pictures and animations of the README with the engine itself, as anyone can save them.
// Usage: node scripts/media.mjs [stills] [films]
// MOIRE_LAUNCH takes Playwright launch options as JSON, for example to use a graphics card.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { openEngine } from '../e2e/engine.ts';
import { FORMS, PATTERNS } from '../src/engine/composition.ts';

const FOLDER = 'docs/media';
const wanted = process.argv.slice(2);
const wants = (kind) => wanted.length === 0 || wanted.includes(kind);

const GALLERY = [
  ['bathysphere', 'kiln', 'isobar', 'agate'],
  ['two-tides', 'fivefold', 'dahlia', 'rose-window'],
  ['watermark', 'tumbling-blocks', 'night-side', 'whirlpool'],
].flat();
/** Films repeat without a seam. `speed` shortens the longer ones, which stay below the flash limit. */
const FILMS = [
  { study: 'free-fall', speed: 100, fps: 10 },
  { study: 'turning-glass', speed: 140, fps: 10 },
  { study: 'breathing-room', speed: 100, fps: 10 },
];

await mkdir(FOLDER, { recursive: true });
const browser = await chromium.launch(JSON.parse(process.env.MOIRE_LAUNCH ?? '{}'));
const page = await browser.newPage({ baseURL: 'http://media.test/' });
page.on('pageerror', (error) => console.error(error.message));
await openEngine(page);
await page.evaluate(() => {
  /** Bytes as text, the only thing that passes out of a page. */
  window.textOf = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(text);
  };
  /** Draw artworks side by side, as one WebP. */
  window.sheetOf = async (cells, { columns, width, height, gap = 12 }) => {
    const sheet = document.createElement('canvas');
    const rows = Math.ceil(cells.length / columns);
    sheet.width = columns * width + (columns - 1) * gap;
    sheet.height = rows * height + (rows - 1) * gap;
    const context = sheet.getContext('2d');
    const painter = window.engine.createPainter(width, height, { samples: 4, clear: false });
    const { signal } = new AbortController();
    for (const [i, composition] of cells.entries()) {
      await painter.draw(window.engine.evaluate(composition, 0), composition, signal);
      const x = (i % columns) * (width + gap);
      context.drawImage(painter.canvas, x, Math.floor(i / columns) * (height + gap));
    }
    painter.dispose();
    const blob = await new Promise((done) => sheet.toBlob(done, 'image/webp', 0.86));
    return window.textOf(blob);
  };
});

async function save(name, text) {
  const bytes = Buffer.from(text, 'base64');
  await writeFile(`${FOLDER}/${name}`, bytes);
  console.log(`${FOLDER}/${name}, ${(bytes.length / 1000).toFixed(0)} kB`);
}

if (wants('stills')) {
  const studies = (ids, size) =>
    page.evaluate(
      ({ ids, size }) => {
        const find = (wanted) => window.engine.STUDIES.find(({ id }) => id === wanted);
        return window.sheetOf(
          ids.map((id) => find(id).composition),
          size,
        );
      },
      { ids, size },
    );
  await save(
    'hero.webp',
    await studies(['slipped-square'], { columns: 1, width: 1600, height: 640 }),
  );
  await save('gallery.webp', await studies(GALLERY, { columns: 4, width: 400, height: 400 }));
  const plain = (kind, names) =>
    page.evaluate(
      ({ kind, names }) => {
        const { STUDIES, chooseForm, choosePattern } = window.engine;
        const first = STUDIES[0].composition;
        const base = {
          ...first,
          ground: '#f4efe4',
          form: { ...first.form, kind: 'flat', x: 0, y: 0 },
          a: { ...first.a, pitch: 40, angle: 0, weight: 50, inks: ['#141414', '#e4432d'] },
        };
        const cells = names.map((name) => {
          // Checks show relief that plain lines would hide.
          if (kind === 'form') {
            const a = { ...base.a, pattern: 'checks', pitch: 52, weight: 100, inks: ['#141414'] };
            return chooseForm({ ...base, a }, name);
          }
          const inks = name === 'cubes' ? ['#f2b134', '#e4432d', '#141414'] : base.a.inks;
          const near = { ...base, finish: { ...base.finish, zoom: 170 }, a: { ...base.a, inks } };
          const made = choosePattern(near, 'a', name);
          return name === 'contours' ? chooseForm(made, 'silk') : made;
        });
        return window.sheetOf(cells, { columns: 5, width: 300, height: 220 });
      },
      { kind, names },
    );
  await save('patterns.webp', await plain('pattern', [...PATTERNS]));
  await save(
    'forms.webp',
    await plain(
      'form',
      FORMS.filter((form) => form !== 'flat'),
    ),
  );
}

if (wants('films')) {
  for (const { study, speed, fps } of FILMS) {
    const { film, still, flashes } = await page.evaluate(
      async ({ study, speed, fps }) => {
        const e = window.engine;
        const { composition: base } = e.STUDIES.find(({ id }) => id === study);
        const composition = { ...base, motion: { ...base.motion, speed } };
        const size = { width: 320, height: 240 };
        const blob = await e.film(
          { composition, format: 'gif', ...size, fps, repeats: 0, quality: 'high', clear: false },
          () => {},
          new AbortController().signal,
        );
        return {
          film: await window.textOf(blob),
          still: await window.sheetOf([composition], { columns: 1, ...size }),
          flashes: e.flashRate(composition),
        };
      },
      { study, speed, fps },
    );
    if (flashes > 3) throw new Error(`${study} flashes ${flashes.toFixed(1)} times a second`);
    await save(`${study}.gif`, film);
    // For readers who ask for less motion.
    await save(`${study}.webp`, still);
  }
}
await browser.close();
