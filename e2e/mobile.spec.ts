import { artwork, expect, field, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('the artwork stays in view while every control is reachable', async ({ page }) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.getByRole('link', { name: 'Source code' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('link', { name: 'Source code' })).toBeInViewport();
  await expect(artwork(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
});

test('one parameter shows at a time', async ({ page }) => {
  await expect(field(page, 'Layer A rotation value, degrees')).toBeVisible();
  await expect(field(page, 'Layer A spacing value, units')).toBeHidden();
  await page.getByRole('button', { name: 'Spacing' }).click();
  await expect(field(page, 'Layer A rotation value, degrees')).toBeHidden();
  await expect(field(page, 'Layer A spacing value, units')).toBeVisible();
});

test('touch targets are at least 44 pixels high', async ({ page }) => {
  const targets = page.locator(
    'button:visible, [role=radio]:visible, .number:visible, .scale-control:visible',
  );
  expect(await targets.count()).toBeGreaterThan(20);
  const small = await targets.evaluateAll((elements) =>
    elements
      .filter((element) => element.getBoundingClientRect().height < 44)
      .map((element) => element.outerHTML),
  );
  expect(small).toEqual([]);
});
