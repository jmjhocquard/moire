import { test as base, expect, type Locator, type Page } from '@playwright/test';

/** Fails any test in which the page logs an error or a request does not succeed. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning')
          problems.push(message.text());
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

/** Everything that determines how a layer looks, read from the page. */
export function layerAttributes(page: Page, layer: 'a' | 'b') {
  return page.locator(`path[data-layer="${layer}"]`).evaluate((path) => ({
    d: path.getAttribute('d'),
    transform: path.getAttribute('transform'),
    stroke: path.getAttribute('stroke'),
    width: path.getAttribute('stroke-width'),
    dash: path.getAttribute('stroke-dasharray'),
  }));
}

export const field = (page: Page, name: string): Locator => page.getByRole('textbox', { name });

export async function type(page: Page, name: string, value: string): Promise<void> {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
}
