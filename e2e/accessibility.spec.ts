import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('has no detectable WCAG A or AA violations', async ({ page }) => {
  await page.goto('./');
  const scan = async () => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
  expect(await scan()).toEqual([]);

  await page.getByRole('radio', { name: 'Rings' }).first().click();
  expect(await scan()).toEqual([]);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save PNG' })).toBeVisible();
  expect(await scan()).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Layer A color/ }).click();
  await expect(page.getByLabel('Custom')).toBeVisible();
  expect(await scan()).toEqual([]);
});
