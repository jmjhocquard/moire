// Takes the README screenshots from the production build. Run `pnpm build` first.
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const SHOTS = [
  { file: 'desktop.png', preset: 'Slow lens', width: 1440, height: 900, scale: 1 },
  { file: 'mobile.png', preset: 'Loose halftone', width: 390, height: 844, scale: 2 },
];

const server = await preview({ preview: { port: 4335, strictPort: true } });
const browser = await chromium.launch();
await mkdir('docs/screenshots', { recursive: true });

for (const { file, preset, width, height, scale } of SHOTS) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.goto('http://localhost:4335/moire/');
  await page.getByRole('button', { name: preset }).click();
  await page.mouse.move(0, 0);
  await page.locator('.panel').evaluate((panel) => panel.scrollTo(0, 0));
  await page.evaluate(() => {
    document.activeElement?.blur();
    return document.fonts.ready;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `docs/screenshots/${file}` });
  await page.close();
}

await browser.close();
await server.close();
