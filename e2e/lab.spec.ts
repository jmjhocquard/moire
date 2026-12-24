import { artwork, expect, field, layerAttributes, test, type } from './fixtures';

const PRESETS = [
  'Three degrees',
  'Two centers',
  'Loose halftone',
  'Red interval',
  'Slow lens',
  'Shoreline',
  'Shutter',
  'Heavy crossing',
];

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('opens on a working composition that does not move', async ({ page }) => {
  await expect(page).toHaveTitle(/Moiré/);
  await expect(page.getByText('Fringes repeat every 267 units on a sheet of 1000.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Three degrees' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const before = await layerAttributes(page, 'b');
  await page.waitForTimeout(400);
  expect(await layerAttributes(page, 'b')).toEqual(before);
});

test('each preset draws its own artwork, identical after a reload', async ({ page }) => {
  const read = async () => {
    const seen: string[] = [];
    for (const name of PRESETS) {
      await page.getByRole('button', { name }).click();
      await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      seen.push(await artwork(page).innerHTML());
    }
    return seen;
  };
  const first = await read();
  expect(new Set(first).size).toBe(PRESETS.length);
  await page.reload();
  expect(await read()).toEqual(first);
});

test('the two layers change independently, and reset restores the preset', async ({ page }) => {
  const reset = page.getByRole('button', { name: 'Reset' });
  await expect(reset).toBeDisabled();
  const a = await layerAttributes(page, 'a');
  const b = await layerAttributes(page, 'b');

  await type(page, 'Layer B rotation value, degrees', '5');
  await type(page, 'Layer B spacing value, units', '16.5');
  await type(page, 'Layer B stroke value, units', '4');
  await type(page, 'Layer B shift x value, units', '20');
  await type(page, 'Layer B shift y value, units', '-6');
  const changed = await layerAttributes(page, 'b');
  expect(changed.transform).toContain('rotate(5)');
  expect(changed.width).toBe('4');
  expect(changed.d).not.toBe(b.d);
  expect(await layerAttributes(page, 'a')).toEqual(a);

  await expect(reset).toBeEnabled();
  await reset.click();
  expect(await layerAttributes(page, 'b')).toEqual(b);
  await expect(field(page, 'Layer B rotation value, degrees')).toHaveValue('3');
  await expect(reset).toBeDisabled();
  await expect(reset).toBeFocused();
});

test('sliders respond to the keyboard and to the pointer', async ({ page }) => {
  const slider = page.getByRole('slider', { name: 'Layer B rotation, degrees' });
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('3.1');
  await slider.press('Shift+ArrowRight');
  await expect(slider).toHaveValue('4.1');
  await slider.press('Home');
  await expect(slider).toHaveValue('-90');
  await slider.press('End');
  await expect(slider).toHaveValue('90');

  const track = page.locator('[data-parameter="spacing"] .scale[data-layer="a"] .scale-control');
  const box = await track.boundingBox();
  if (!box) throw new Error('No track');
  await track.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(field(page, 'Layer A spacing value, units')).toHaveValue('43');
  await expect(field(page, 'Layer B spacing value, units')).toHaveValue('14');
});

test('typed values are clamped, and text that is not a number is ignored', async ({ page }) => {
  await type(page, 'Layer A spacing value, units', '9999');
  await expect(field(page, 'Layer A spacing value, units')).toHaveValue('80');
  await type(page, 'Layer A spacing value, units', '');
  await expect(field(page, 'Layer A spacing value, units')).toHaveValue('80');
  await type(page, 'Layer A stroke value, units', '40');
  await type(page, 'Layer A spacing value, units', '1');
  await expect(field(page, 'Layer A spacing value, units')).toHaveValue('6');
  await expect(field(page, 'Layer A stroke value, units')).toHaveValue('5.4');
});

test('a seed that is not a whole number is rounded', async ({ page }) => {
  await type(page, 'Seed', '12.6');
  await expect(field(page, 'Seed')).toHaveValue('13');
  const rounded = await artwork(page).innerHTML();
  await type(page, 'Seed', '13');
  expect(await artwork(page).innerHTML()).toBe(rounded);
  await field(page, 'Seed').press('Alt+ArrowUp');
  expect(await artwork(page).locator('path').count()).toBe(2);
  await type(page, 'Seed', '123456');
  await expect(field(page, 'Seed')).toHaveValue('99999');
});

test.describe('in a language with decimal commas', () => {
  test.use({ locale: 'fr-FR' });
  test('numbers can be typed either way', async ({ page }) => {
    await type(page, 'Layer A spacing value, units', '12,5');
    await expect(field(page, 'Layer A spacing value, units')).toHaveValue('12,5');
    expect((await layerAttributes(page, 'a')).d).toContain(' 12.5H');
    await type(page, 'Layer A spacing value, units', '13.5');
    await expect(field(page, 'Layer A spacing value, units')).toHaveValue('13,5');
  });
});

test('every family can be drawn, and rotation is withdrawn for rings', async ({ page }) => {
  const pattern = page.getByRole('radiogroup', { name: 'Layer B pattern' });
  await pattern.getByRole('radio', { name: 'Dots' }).click();
  expect((await layerAttributes(page, 'b')).dash).toBe('0 14');

  await pattern.getByRole('radio', { name: 'Rings' }).click();
  expect((await layerAttributes(page, 'b')).d).toContain('A14 14');
  await expect(page.getByText('Fringes vary across the sheet.')).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Layer B rotation, degrees' })).toHaveCount(0);
  await expect(field(page, 'Layer B rotation value, degrees')).toHaveCount(0);

  await pattern.getByRole('radio', { name: 'Rings' }).press('ArrowLeft');
  await expect(pattern.getByRole('radio', { name: 'Lines' })).toBeChecked();
});

test('layer and background colors can be changed', async ({ page }) => {
  await page.getByRole('button', { name: 'Layer A color, black' }).click();
  await page.getByRole('radio', { name: 'Red' }).click();
  expect((await layerAttributes(page, 'a')).stroke).toBe('#d81b12');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Layer A color, red' })).toBeFocused();

  await page.getByRole('button', { name: 'Background color, paper' }).click();
  await page.getByLabel('Custom').fill('#3355aa');
  await expect(artwork(page).locator('rect')).toHaveAttribute('fill', '#3355aa');
});

test('a layer can be hidden and shown again', async ({ page }) => {
  await page.getByRole('button', { name: 'Hide layer A' }).click();
  await expect(page.locator('path[data-layer="a"]')).toHaveCount(0);
  await expect(page.getByText('Show both layers to see fringes.')).toBeVisible();
  await page.getByRole('button', { name: 'Hide layer B' }).click();
  await expect(page.getByRole('button', { name: 'Start drift' })).toBeDisabled();
  await page.getByRole('button', { name: 'Show layer A' }).click();
  await expect(page.locator('path[data-layer="a"]')).toHaveCount(1);
});

test('dragging the artwork slides layer B only', async ({ page }) => {
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  const a = await layerAttributes(page, 'a');
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 300 + box.width / 10, box.y + 300 - box.height / 20, { steps: 5 });
  await page.mouse.up();
  await expect(field(page, 'Layer B shift x value, units')).toHaveValue('100');
  await expect(field(page, 'Layer B shift y value, units')).toHaveValue('-50');
  await page.mouse.move(box.x + 10, box.y + 10);
  await expect(field(page, 'Layer B shift x value, units')).toHaveValue('100');
  expect(await layerAttributes(page, 'a')).toEqual(a);
});

test('randomize draws new artwork, and its seed brings it back', async ({ page }) => {
  const original = await artwork(page).innerHTML();
  await page.getByRole('button', { name: 'Randomize' }).click();
  const seed = await field(page, 'Seed').inputValue();
  await expect(page.getByRole('status')).toHaveText(`Seed ${seed}`);
  const random = await artwork(page).innerHTML();
  expect(random).not.toBe(original);

  await page.getByRole('button', { name: 'Three degrees' }).click();
  expect(await artwork(page).innerHTML()).toBe(original);
  await type(page, 'Seed', seed);
  expect(await artwork(page).innerHTML()).toBe(random);
});

test('drift runs only on request, and pausing keeps the frame', async ({ page }) => {
  const still = await layerAttributes(page, 'b');
  await page.getByRole('button', { name: 'Start drift' }).click();
  await expect.poll(async () => (await layerAttributes(page, 'b')).d).not.toBe(still.d);
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Pause drift' }).click();
  const paused = await layerAttributes(page, 'b');
  expect(paused.d).not.toBe(still.d);
  await page.waitForTimeout(300);
  expect(await layerAttributes(page, 'b')).toEqual(paused);
  // Three degrees: the layer moves along its normal, so the position now shows in shift y.
  expect(Number(await field(page, 'Layer B shift y value, units').inputValue())).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Reset' }).click();
  expect(await layerAttributes(page, 'b')).toEqual(still);
});

test('drift respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Start drift' }).click();
  await expect(page.getByRole('status')).toContainText('half speed');
  await page.getByRole('button', { name: 'Pause drift' }).click();
  await expect(page.getByRole('status')).toBeEmpty();
});
