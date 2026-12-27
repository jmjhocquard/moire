import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  composition,
  difference,
  expect,
  open,
  pick,
  picture,
  press,
  settled,
  test,
  type,
} from './fixtures';

const openSave = (page: Page) => press(page, 'Save');

/** Time to draw a whole PNG in software. */
const DRAWING = { timeout: 60_000 };

async function save(page: Page, button: 'Save PNG' | 'Save SVG') {
  const download = page.waitForEvent('download', DRAWING);
  await press(page, button);
  const file = await download;
  return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
}

/** Decode an image in the page: its size, and its average colors on a grid of 60 by 40. */
function inspect(page: Page, data: Buffer, mime: string, width = 0, height = 0) {
  return page.evaluate(
    async ({ base64, mime, width, height }) => {
      const image = new Image();
      image.src = `data:${mime};base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width || image.naturalWidth;
      canvas.height = height || image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('No canvas');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const cells: number[] = [];
      let transparent = 0;
      for (let row = 0; row < 40; row++) {
        for (let column = 0; column < 60; column++) {
          const left = Math.ceil((column * canvas.width) / 60);
          const top = Math.ceil((row * canvas.height) / 40);
          const w = Math.ceil(((column + 1) * canvas.width) / 60) - left;
          const h = Math.ceil(((row + 1) * canvas.height) / 40) - top;
          const { data: pixels } = context.getImageData(left, top, w, h);
          const sums = [0, 0, 0];
          for (let i = 0; i < pixels.length; i += 4) {
            for (let k = 0; k < 3; k++) sums[k] = (sums[k] ?? 0) + (pixels[i + k] ?? 0);
            if (pixels[i + 3] !== 255) transparent++;
          }
          cells.push(...sums.map((sum) => (sum * 4) / pixels.length));
        }
      }
      return { width: image.naturalWidth, height: image.naturalHeight, cells, transparent };
    },
    { base64: data.toString('base64'), mime, width, height },
  );
}

test('the PNG and the SVG both hold the artwork on screen', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 960, height: 640 });
  for (const study of ['bathysphere', 'phosphor', 'misregister']) {
    await open(page, study);
    const shown = await picture(page);
    await openSave(page);
    await pick(page, 'Longest side, in pixels', '1000');
    const png = await save(page, 'Save PNG');
    expect(png.name).toBe(`moire-${study}.png`);
    await expect(page.getByRole('status')).toHaveText(`Saved moire-${study}.png.`);
    const raster = await inspect(page, png.data, 'image/png');
    expect(raster.transparent).toBe(0);
    // The sizes differ, so the edges of the cells fall between other pixels.
    expect(difference(raster.cells, shown)).toBeLessThan(4);

    const svg = await save(page, 'Save SVG');
    expect(svg.name).toBe(`moire-${study}.svg`);
    const vector = await inspect(page, svg.data, 'image/svg+xml', raster.width, raster.height);
    // Traced outlines are slightly simplified, and blending may round differently.
    expect(difference(vector.cells, shown)).toBeLessThan(4);
    await page.keyboard.press('Escape');
  }
});

for (const [longest, shape, width, height] of [
  ['1000', 'Square', 1000, 1000],
  ['2000', '4:5', 1600, 2000],
  ['3000', '16:9', 3000, 1688],
  ['3000', 'Square', 3000, 3000],
] as const) {
  test(`a ${shape} PNG of ${longest} pixels has the size it promises`, async ({ page }) => {
    test.slow();
    await open(page, 'concertina');
    await openSave(page);
    await pick(page, 'Shape', shape);
    await pick(page, 'Longest side, in pixels', longest);
    await expect(page.getByText(`${width} × ${height}`)).toBeVisible();
    const { data } = await save(page, 'Save PNG');
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([width, height]);
    const image = await inspect(page, data, 'image/png');
    expect(image).toMatchObject({ width, height, transparent: 0 });
    // No tile may be missing: every part of the sheet holds both paper and ink.
    const reds = image.cells.filter((_, i) => i % 3 === 0);
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(100);
    expect(reds.filter((red) => red === 0)).toHaveLength(0);
  });
}

test('extreme settings still export', async ({ page }) => {
  test.slow();
  await open(page, 'misregister');
  await type(page, 'Plate A spacing value', '8');
  await type(page, 'Plate A position across', '700');
  await type(page, 'Plate A position down', '-700');
  await pick(page, 'Plate to edit', 'Plate B');
  await type(page, 'Plate B spacing of A value', '50');
  await settled(page);
  await openSave(page);
  await pick(page, 'Longest side, in pixels', '1000');
  const png = await save(page, 'Save PNG');
  expect(png.name).toBe('moire-misregister-edited.png');
  const svg = await save(page, 'Save SVG');
  const text = svg.data.toString('utf8');
  expect(text).toMatch(/^<svg /);
  expect(text).not.toMatch(/NaN|Infinity/);
  await inspect(page, svg.data, 'image/svg+xml');
});

test('saving while it moves captures the moment on screen', async ({ page }) => {
  await open(page, 'two-stones');
  await openSave(page);
  const still = await save(page, 'Save SVG');
  await page.keyboard.press('Escape');
  await press(page, 'Play');
  await page.waitForTimeout(1500);
  await openSave(page);
  const moved = await save(page, 'Save SVG');
  expect(moved.name).toBe('moire-two-stones-edited.svg');
  expect(moved.data.equals(still.data)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('a large PNG can be canceled', async ({ page }) => {
  await open(page, 'phosphor');
  await openSave(page);
  await pick(page, 'Shape', 'Square');
  await press(page, 'Save PNG');
  await page.getByRole('button', { name: /^Cancel, \d+%$/ }).click();
  await expect(page.getByRole('status')).toHaveText('Canceled. Nothing was saved.');
  await expect(page.getByRole('button', { name: 'Save PNG' })).toBeVisible();
});

test('a failed PNG is reported, and the page still works', async ({ page }) => {
  test.slow();
  await open(page);
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (callback) => callback(null);
  });
  await openSave(page);
  await pick(page, 'Longest side, in pixels', '1000');
  await press(page, 'Save PNG');
  await expect(page.getByRole('status')).toContainText('could not create the PNG', DRAWING);
  await save(page, 'Save SVG');
  await expect(page.getByRole('status')).toHaveText('Saved moire-tidewater.svg.');
});

test('a PNG is not saved when the drawing context is lost halfway', async ({ page }) => {
  await page.addInitScript(() => {
    const contexts: WebGL2RenderingContext[] = [];
    Object.assign(window, { contexts });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      const context = Reflect.apply(original, this, args);
      if (args[0] === 'webgl2' && context) contexts.push(context);
      return context;
    } as typeof original;
  });
  await open(page, 'phosphor');
  await openSave(page);
  await pick(page, 'Shape', 'Square');
  await press(page, 'Save PNG');
  await expect(page.getByRole('button', { name: /^Cancel, \d+%$/ })).toBeVisible();
  await page.evaluate(() => {
    const { contexts } = window as unknown as { contexts: WebGL2RenderingContext[] };
    // The artwork is on the page. The canvas for the tiles is not.
    const tile = contexts.findLast(
      (context) => !(context.canvas as HTMLCanvasElement).isConnected && !context.isContextLost(),
    );
    if (!tile) throw new Error('No tile');
    tile.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect(page.getByRole('status')).toContainText('could not create the PNG');
  await expect(page.getByRole('button', { name: 'Save PNG' })).toBeVisible();
});

test('saving an SVG shows that it is working, and saves once', async ({ page }) => {
  await page.addInitScript(() => {
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, message: unknown) {
      setTimeout(() => Reflect.apply(postMessage, this, [message]), 800);
    };
  });
  await open(page);
  await openSave(page);
  const files: string[] = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  const button = page.getByRole('button', { name: 'Save SVG' });
  await button.click();
  await expect(page.getByRole('status')).toHaveText('Tracing the SVG…');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toBeFocused();
  await button.click({ force: true });
  await expect(page.getByRole('status')).toHaveText('Saved moire-tidewater.svg.');
  await expect(button).not.toHaveAttribute('aria-disabled');
  await page.waitForTimeout(1000);
  expect(files).toEqual(['moire-tidewater.svg']);
});

test('a copied link opens the same artwork elsewhere', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await press(page, 'Shuffle');
  // Every artwork has a zoom, while the settings of a plate depend on the pattern that was drawn.
  await type(page, 'Finish zoom value', '133');
  const shared = await composition(page);
  await openSave(page);
  await press(page, 'Copy link');
  await expect(page.getByRole('status')).toContainText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await settled(other);
  expect(await composition(other)).toEqual(shared);
});
