import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { Composition } from '../src/engine/composition';
import { decode } from '../src/engine/share';

/**
 * What browsers say about themselves. Chromium comments on drawing WebGL without a graphics card, as
 * in CI. Firefox reports every context that is given back on purpose, and the tests' own questions.
 */
const BROWSER_NOTICES =
  /GPU stall due to ReadPixels|software WebGL|swiftshader|WebGL context was lost|WEBGL_debug_renderer_info is deprecated/i;

/** Fails any test in which the page logs an error or a request does not succeed. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        const serious = message.type() === 'error' || message.type() === 'warning';
        if (serious && !BROWSER_NOTICES.test(message.text())) problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('response', (response) => {
        if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const artwork = (page: Page): Locator => page.getByRole('img', { name: /^Artwork/ });

export async function open(page: Page, hash = ''): Promise<void> {
  await page.goto(`./${hash && `#${hash}`}`);
  await settled(page);
}

/** Wait until the artwork rests and is drawn in full quality. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('canvas[data-settled]')).toBeVisible({ timeout: 15_000 });
}

/** The settings of the artwork, as the page holds them. */
export async function composition(page: Page): Promise<Composition> {
  const found = decode((await page.locator('.app').getAttribute('data-composition')) ?? '');
  if (!found || 'composition' in found) throw new Error('No composition');
  return found;
}

/** Average color of each cell in a grid laid over an image, as red, green, blue, red and so on. */
export type Thumbnail = number[];

/**
 * The picture on screen once it rests. Averaging makes it independent of how many samples per pixel
 * the machine had time for.
 */
export async function picture(page: Page): Promise<Thumbnail> {
  await settled(page);
  return artwork(page).evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const context = copy.getContext('2d');
    if (!context) throw new Error('No canvas');
    context.drawImage(canvas, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, copy.width, copy.height);
    const across = 60;
    const down = 40;
    const sums = new Array<number>(across * down * 3).fill(0);
    const counts = new Array<number>(across * down).fill(0);
    for (let i = 0; i < width * height; i++) {
      const column = Math.floor(((i % width) * across) / width);
      const cell = Math.floor((Math.floor(i / width) * down) / height) * across + column;
      counts[cell] = (counts[cell] ?? 0) + 1;
      for (let k = 0; k < 3; k++) {
        sums[cell * 3 + k] = (sums[cell * 3 + k] ?? 0) + (data[i * 4 + k] ?? 0);
      }
    }
    return sums.map((sum, i) => sum / (counts[Math.floor(i / 3)] ?? 1));
  });
}

/** Average difference between two pictures, in levels out of 255. */
export const difference = (a: Thumbnail, b: Thumbnail): number =>
  a.reduce((sum, value, i) => sum + Math.abs(value - (b[i] ?? 0)), 0) / a.length;

/** Quality alone changes a picture by less than 2, and two studies differ by more than 30. */
export function expectSame(a: Thumbnail, b: Thumbnail): void {
  expect(difference(a, b)).toBeLessThan(2.5);
}

export function expectDifferent(a: Thumbnail, b: Thumbnail): void {
  expect(difference(a, b)).toBeGreaterThan(3);
}

export const field = (page: Page, name: string): Locator =>
  page.getByRole('textbox', { name, exact: true });

export const slider = (page: Page, name: string): Locator =>
  page.getByRole('slider', { name, exact: true });

export async function type(page: Page, name: string, value: string): Promise<void> {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
}

export const pick = (page: Page, group: string, option: string): Promise<void> =>
  page
    .getByRole('radiogroup', { name: group, exact: true })
    .getByRole('radio', { name: option, exact: true })
    .click();

export const press = (page: Page, name: string): Promise<void> =>
  page.getByRole('button', { name, exact: true }).click();
