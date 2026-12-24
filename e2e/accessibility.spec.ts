import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, open, press, settled, test } from './fixtures';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const isPhone = () => test.info().project.name === 'mobile';

async function expectNoViolations(page: Page) {
  // Popups and tabs fade in, and half-faded text has less contrast.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
}

// Paper, black, strong pink, mid green: the page takes its colors from the artwork.
for (const study of ['tidewater', 'parallax', 'slipped-square', 'shoal']) {
  test(`has no detectable WCAG A or AA violations in the colors of ${study}`, async ({ page }) => {
    await open(page, study);
    await expectNoViolations(page);
    if (isPhone()) {
      for (const tab of ['Form', 'Plates', 'Color', 'Save']) {
        await page.getByRole('tab', { name: tab }).click();
        await expectNoViolations(page);
      }
    } else {
      await press(page, 'Save');
      await expect(page.getByRole('button', { name: 'Save PNG' })).toBeVisible();
      await expectNoViolations(page);
      await page.keyboard.press('Escape');
    }
    if (isPhone()) await page.getByRole('tab', { name: 'Color' }).click();
    await page.getByRole('button', { name: /^Plate A ink 1/ }).click();
    await expect(page.getByLabel('Color code')).toBeVisible();
    await expectNoViolations(page);
  });
}

test('every control can be reached and seen with the keyboard alone', async ({ page }) => {
  test.skip(isPhone(), 'phones have no Tab key');
  await open(page);
  const reached: string[] = [];
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement;
      if (!(element instanceof HTMLElement) || element === document.body) return null;
      const box = element.getBoundingClientRect();
      const ring = element.closest('.slider') ?? element;
      const { outlineStyle, borderBottomWidth } = getComputedStyle(ring);
      return {
        name: element.getAttribute('aria-label') ?? element.textContent ?? '',
        visible: box.width > 0 && box.top >= 0 && box.bottom <= window.innerHeight,
        marked: outlineStyle !== 'none' || borderBottomWidth === '2px',
      };
    });
    if (!stop) break;
    expect(stop, stop.name).toMatchObject({ visible: true, marked: true });
    reached.push(stop.name);
  }
  for (const name of ['Hide controls', 'Tidewater', 'Wave', 'Form height', 'Plate A spacing']) {
    expect(reached).toContain(name);
  }
  expect(reached.at(-1)).toBe('Save');
  await settled(page);
});
