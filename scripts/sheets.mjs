// Draws contact sheets of every pattern, form and setting, for looking at them side by side.
// Usage: node scripts/sheets.mjs [folder] [sheet...]
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { openEngine } from '../e2e/engine.ts';
import { SHEETS } from './sheets.config.mjs';

const [folder = 'test-results/sheets', ...wanted] = process.argv.slice(2);
await mkdir(folder, { recursive: true });
// MOIRE_LAUNCH takes Playwright launch options as JSON, for example to use a graphics card.
const browser = await chromium.launch(JSON.parse(process.env.MOIRE_LAUNCH ?? '{}'));
const page = await browser.newPage({ baseURL: 'http://sheets.test/' });
page.on('pageerror', (error) => console.error(error.message));
await openEngine(page);
await page.addScriptTag({ path: 'scripts/sheets.page.js' });

for (const [name, sheet] of Object.entries(SHEETS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const size = await page.evaluate((sheet) => window.drawSheet(sheet), sheet);
  await page.setViewportSize(size);
  await page.locator('#sheet').screenshot({ path: `${folder}/${name}.png` });
  console.log(`${folder}/${name}.png`);
}
await browser.close();
