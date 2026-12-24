// Takes the README screenshots from the production build. Run `pnpm build` first.
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const FOLDER = 'docs/screenshots';
const ADDRESS = 'http://localhost:4335/moire/';
const SHOTS = [
  { file: 'desktop.png', study: 'bathysphere', width: 1440, height: 900 },
  { file: 'tablet.png', study: 'kiln', width: 820, height: 1180, touch: true },
  { file: 'mobile.png', study: 'tidewater', width: 390, height: 844, scale: 2, touch: true },
];

const server = await preview({ preview: { port: 4335, strictPort: true } });
const browser = await chromium.launch();
await mkdir(FOLDER, { recursive: true });

/** Open a study and wait until the artwork and all small pictures are drawn. */
async function open(study, { width, height, scale = 1, touch = false }) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    hasTouch: touch,
    isMobile: touch,
  });
  await page.goto(`${ADDRESS}#${study}`);
  await page.locator('canvas[data-settled]').waitFor({ timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll('.picture:not([data-drawn])').length === 0,
  );
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const { file, study, ...device } of SHOTS) {
  const page = await open(study, device);
  await page.screenshot({ path: `${FOLDER}/${file}` });
  await page.close();
}

// All studies on one sheet, without the controls.
const page = await open('tidewater', { width: 960, height: 720 });
const names = await page.locator('.study').allInnerTexts();
const pictures = [];
for (const name of names) {
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Hide controls' }).click();
  await page.waitForTimeout(1200);
  await page.locator('canvas[data-settled]').waitFor({ timeout: 60_000 });
  const picture = await page.locator('.artwork').screenshot({
    style: '.overlay, .status { visibility: hidden }',
  });
  pictures.push(picture.toString('base64'));
  await page.getByRole('button', { name: 'Show controls' }).click();
}
await page.setViewportSize({ width: 1600, height: 1200 });
await page.setContent(`
  <style>body { margin: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; background: #fff }
  img { display: block; width: 100% }</style>
  ${pictures.map((data) => `<img src="data:image/png;base64,${data}" alt="">`).join('')}`);
await page.waitForFunction(() => [...document.images].every((image) => image.complete));
await page.screenshot({ path: `${FOLDER}/artworks.png`, fullPage: true });

await browser.close();
await server.close();
