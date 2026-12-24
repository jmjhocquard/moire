// Takes the README screenshots from the production build. Run `pnpm build` first.
// MOIRE_LAUNCH takes Playwright launch options as JSON, for example to use a graphics card.
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const FOLDER = 'docs/screenshots';
const ADDRESS = 'http://localhost:4335/moire/';
const named = (page, name) => page.getByRole('button', { name, exact: true });
const SHOTS = [
  { file: 'desktop.png', study: 'bathysphere', width: 1440, height: 900 },
  {
    file: 'motion.png',
    study: 'turning-glass',
    width: 1440,
    height: 900,
    async act(page) {
      await page.getByRole('slider', { name: 'Playhead' }).focus();
      for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp');
      await page.locator('.lane-label').first().click();
    },
  },
  { file: 'tablet.png', study: 'kiln', width: 820, height: 1180, touch: true },
  { file: 'mobile.png', study: 'isobar', width: 390, height: 844, scale: 2, touch: true },
  {
    file: 'mobile-motion.png',
    study: 'free-fall',
    width: 390,
    height: 844,
    scale: 2,
    touch: true,
    act: (page) => page.getByRole('tab', { name: 'Motion' }).click(),
  },
];

const server = await preview({ preview: { port: 4335, strictPort: true } });
const browser = await chromium.launch(JSON.parse(process.env.MOIRE_LAUNCH ?? '{}'));
await mkdir(FOLDER, { recursive: true });

for (const { file, study, act, width, height, scale = 1, touch = false } of SHOTS) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    hasTouch: touch,
    isMobile: touch,
  });
  await page.goto(`${ADDRESS}#${study}`);
  const settled = page.locator('canvas[data-settled]');
  await settled.waitFor({ timeout: 60_000 });
  if (act) {
    await act(page);
    await page.waitForTimeout(600);
    await settled.waitFor({ timeout: 60_000 });
  } else {
    const library = named(page, 'Library');
    // On a tablet or phone the library is there already, or a tab of its own.
    if ((await library.count()) && (await library.getAttribute('aria-expanded')) === 'false') {
      await library.click();
    }
  }
  // Pictures further down the library are only drawn when someone scrolls there.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.picture:not([data-drawn])')].every((picture) => {
      const { top, bottom, left, right } = picture.getBoundingClientRect();
      const list = picture.closest('.shelf')?.getBoundingClientRect();
      const above = Math.max(0, list?.top ?? 0);
      const below = Math.min(innerHeight, list?.bottom ?? innerHeight);
      const start = Math.max(0, list?.left ?? 0);
      const end = Math.min(innerWidth, list?.right ?? innerWidth);
      return bottom <= above || top >= below || right <= start || left >= end;
    }),
  );
  await page.evaluate(() => document.fonts.ready);
  await settled.waitFor({ timeout: 60_000 });
  await page.screenshot({ path: `${FOLDER}/${file}` });
  console.log(`${FOLDER}/${file}`);
  await page.close();
}

await browser.close();
await server.close();
