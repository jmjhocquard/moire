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

for (const [width, height] of [
  [320, 568],
  [375, 667],
  [667, 375],
  [720, 450],
  [820, 1180],
  [844, 390],
  [1024, 768],
] as const) {
  test(`nothing overlaps or scrolls sideways at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.getByRole('radio', { name: 'Rings' }).first().click();
    const note = await page.getByText('Rings have no angle.').evaluate((element) => ({
      lines: element.scrollHeight <= element.clientHeight,
      fits: element.scrollWidth <= element.clientWidth,
    }));
    expect(note).toEqual({ lines: true, fits: true });
    const layout = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
      const panel = document.querySelector('.panel');
      const root = document.documentElement;
      return {
        page: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight],
        panel: panel ? panel.scrollWidth - panel.clientWidth : -1,
        gap: (box('.layer .swatch')?.left ?? 0) - (box('.family:last-of-type')?.right ?? 0),
      };
    });
    expect(layout).toMatchObject({ page: [0, 0], panel: 0 });
    expect(layout.gap).toBeGreaterThanOrEqual(0);
    await expect(artwork(page)).toBeInViewport({ ratio: 1 });
  });
}

test('only the finger that started a drag moves the layer', async ({ page }) => {
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  const client = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x: box.x + x, y: box.y + y, id })),
    });
  await touch('touchStart', [[100, 100]]);
  await touch('touchMove', [[139, 100]]);
  await touch('touchStart', [
    [139, 100],
    [300, 300],
  ]);
  await touch('touchMove', [
    [139, 100],
    [310, 320],
  ]);
  await touch('touchEnd', []);
  await page.getByRole('button', { name: 'Shift x' }).click();
  await expect(field(page, 'Layer B shift x value, units')).toHaveValue('100');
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
