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
      for (const tab of ['Form', 'Plates', 'Color', 'Motion', 'Save']) {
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

test('every view has one main heading and keeps its content in landmarks', async ({ page }) => {
  await open(page);
  const check = async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'Moiré' })).toHaveCount(1);
    await expect(page.locator('h1')).toHaveCount(1);
    const axe = new AxeBuilder({ page }).withRules([
      'page-has-heading-one',
      'region',
      'landmark-banner-is-top-level',
    ]);
    const { violations } = await axe.analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  };
  await check();
  if (isPhone()) {
    for (const tab of ['Form', 'Plates', 'Color', 'Motion', 'Save']) {
      await page.getByRole('tab', { name: tab }).click();
      await check();
    }
  }
  await press(page, 'Hide controls');
  await check();
  await press(page, 'Show controls');
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.locator('[data-layout=stack]')).toBeVisible();
  // The button that regained focus shows its name in a tooltip, which is outside every landmark.
  await page.keyboard.press('Escape');
  await expect(page.locator('.tooltip')).toHaveCount(0);
  await check();
});

test('every control can be reached and seen with the keyboard alone', async ({ page }) => {
  test.skip(isPhone(), 'phones have no Tab key');
  await open(page);
  const reached: string[] = [];
  for (let i = 0; i < 200; i++) {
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
  // The library is one stop, with arrow keys between its artworks.
  expect(reached).not.toContain('Watermark');
  await page.getByRole('button', { name: 'Tidewater', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Watermark' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Parallax' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('button', { name: 'Last light' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Last light' })).toBeInViewport({ ratio: 1 });
  await settled(page);
});
