import { FORMS, PATTERNS } from '../src/engine/composition';
import { encode } from '../src/engine/share';
import { FIRST } from '../src/engine/studies';
import {
  artwork,
  composition,
  difference,
  expect,
  expectDifferent,
  expectSame,
  field,
  open,
  pick,
  picture,
  press,
  settled,
  slider,
  type Thumbnail,
  test,
  type,
} from './fixtures';

function expectAllDifferent(pictures: Thumbnail[]) {
  for (const [i, a] of pictures.entries()) {
    for (const b of pictures.slice(0, i)) expectDifferent(a, b);
  }
}

test('opens on a finished artwork that does not move', async ({ page }) => {
  await open(page);
  await expect(page).toHaveTitle(/Moiré/);
  await expect(page.getByRole('heading', { name: 'Tidewater' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tidewater', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const before = await picture(page);
  await page.waitForTimeout(400);
  expectSame(await picture(page), before);
});

test('studies draw different artworks, identical after a reload', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 960, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await press(page, 'Library');
  // One of each kind. Unit tests compare all of them.
  const names = ['Tidewater', 'Iris', 'Kiln', 'Agate', 'Rose window', 'Four color', 'Free fall'];
  const read = async () => {
    const seen: Thumbnail[] = [];
    for (const name of names) {
      await press(page, name);
      await expect(page.getByRole('heading', { name })).toBeVisible();
      seen.push(await picture(page));
    }
    return seen;
  };
  const first = await read();
  expectAllDifferent(first);
  await page.reload();
  await settled(page);
  await press(page, 'Library');
  // Free fall moves, so the page opened with its timeline, which leaves the artwork less room.
  await press(page, 'Timeline');
  // The artwork gets its size back once the timeline has left.
  await expect(page.locator('.timeline')).toHaveCount(0);
  for (const [i, again] of (await read()).entries()) expectSame(again, first[i] as Thumbnail);
});

test('the plates change independently, and reset restores the study', async ({ page }) => {
  await open(page, 'watermark');
  const reset = page.getByRole('button', { name: 'Reset' });
  await expect(reset).toBeDisabled();
  const before = await composition(page);
  const drawn = await picture(page);

  await pick(page, 'Plate to edit', 'Plate B');
  await type(page, 'Plate B angle value', '5');
  await type(page, 'Plate B spacing of A value', '110');
  await type(page, 'Plate B weight value', '40');
  await type(page, 'Plate B follow form value', '-20');
  await type(page, 'Plate B swell value', '15');
  await type(page, 'Plate B position across', '20');
  await type(page, 'Plate B position down', '-6');
  const after = await composition(page);
  expect(after.b).toMatchObject({ angle: 5, pitch: 110, weight: 40, follow: -20, swell: 15 });
  expect(after.b).toMatchObject({ x: 20, y: -6 });
  expect(after.a).toEqual(before.a);
  expectDifferent(await picture(page), drawn);
  await expect(page.getByText('Edited.')).toBeVisible();

  await reset.click();
  expect(await composition(page)).toEqual(before);
  expectSame(await picture(page), drawn);
  await expect(field(page, 'Plate B angle value')).toHaveValue('0');
  await expect(reset).toBeDisabled();
  await expect(reset).toBeFocused();
});

test('sliders respond to the keyboard and to the pointer', async ({ page }) => {
  await open(page, 'parallax');
  await pick(page, 'Plate A pattern', 'Lines');
  const angle = slider(page, 'Plate A angle');
  await angle.focus();
  await angle.press('ArrowRight');
  await expect(angle).toHaveValue('0.5');
  await angle.press('Shift+ArrowRight');
  await expect(angle).toHaveValue('5.5');
  await angle.press('PageDown');
  await expect(angle).toHaveValue('0.5');
  await angle.press('Home');
  await expect(angle).toHaveValue('-90');
  await angle.press('End');
  await expect(angle).toHaveValue('90');
  await angle.press('Delete');
  await expect(angle).toHaveValue('0');

  // Spacing runs evenly in ratios, from 8 to 160, so the middle is their geometric mean.
  const track = page.locator('.slider').filter({ has: slider(page, 'Plate A spacing') });
  const box = await track.boundingBox();
  if (!box) throw new Error('No slider');
  await track.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const middle = Number(await field(page, 'Plate A spacing value').inputValue());
  expect(Math.abs(middle - Math.sqrt(8 * 160))).toBeLessThan(1);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 50, box.y, { steps: 4 });
  await page.mouse.up();
  await expect(field(page, 'Plate A spacing value')).toHaveValue('160');
  await track.dblclick({ position: { x: 4, y: box.height / 2 } });
  await expect(field(page, 'Plate A spacing value')).toHaveValue('22');
});

test('typed values are clamped, and text that is not a number is ignored', async ({ page }) => {
  await open(page);
  await type(page, 'Plate A spacing value', '9999');
  await expect(field(page, 'Plate A spacing value')).toHaveValue('160');
  await type(page, 'Plate A spacing value', '');
  await expect(field(page, 'Plate A spacing value')).toHaveValue('160');
  await type(page, 'Plate A spacing value', '1');
  await expect(field(page, 'Plate A spacing value')).toHaveValue('8');
  await type(page, 'Form height value', '-5');
  await expect(field(page, 'Form height value')).toHaveValue('0');
});

test('the layout seed is a whole number within limits', async ({ page }) => {
  await open(page, 'shoal');
  await type(page, 'Layout seed', '12.6');
  await expect(field(page, 'Layout seed')).toHaveValue('13');
  await type(page, 'Layout seed', '123456');
  await expect(field(page, 'Layout seed')).toHaveValue('99999');
  await press(page, 'Rearrange');
  await expect.poll(async () => (await composition(page)).seed).not.toBe(99999);
  const { seed } = await composition(page);
  await expect(field(page, 'Layout seed')).toHaveValue(`${seed}`);
});

test.describe('in a language with decimal commas', () => {
  test.use({ locale: 'fr-FR' });
  test('numbers can be typed either way', async ({ page }) => {
    await open(page);
    await type(page, 'Plate A spacing value', '12,5');
    await expect(field(page, 'Plate A spacing value')).toHaveValue('12,5');
    expect((await composition(page)).a.pitch).toBe(12.5);
    await type(page, 'Plate A spacing value', '13.5');
    await expect(field(page, 'Plate A spacing value')).toHaveValue('13,5');
  });
});

test('every form and pattern can be chosen, and angle is withdrawn for rings', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 960, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const seen: Thumbnail[] = [];
  const forms = page.getByRole('radiogroup', { name: 'Form', exact: true }).getByRole('radio');
  await expect(forms).toHaveCount(FORMS.length);
  for (const form of await forms.all()) {
    await form.click();
    seen.push(await picture(page));
  }
  await pick(page, 'Form', 'Wave');
  const patterns = page.getByRole('radiogroup', { name: 'Plate A pattern' }).getByRole('radio');
  await expect(patterns).toHaveCount(PATTERNS.length);
  for (const pattern of (await patterns.all()).slice(1)) {
    await pattern.click();
    seen.push(await picture(page));
  }
  expect(seen).toHaveLength(FORMS.length + PATTERNS.length - 1);
  expectAllDifferent(seen);

  await pick(page, 'Plate A pattern', 'Rings');
  await expect(slider(page, 'Plate A angle')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Rings' }).press('ArrowLeft');
  await expect(page.getByRole('radio', { name: 'Chevrons' })).toBeChecked();
  await expect(slider(page, 'Plate A angle')).toBeAttached();
});

test('inks and the background can be changed, added and removed', async ({ page }) => {
  await open(page, 'watermark');
  await press(page, 'Plate A ink 1, #0a0a0c');
  await page.getByLabel('Color code').fill('d81b12');
  await expect.poll(async () => (await composition(page)).a.inks).toEqual(['#d81b12']);
  await page.getByLabel('Color code').fill('nonsense');
  await expect(page.getByLabel('Color code')).toHaveAttribute('aria-invalid', 'true');
  expect((await composition(page)).a.inks).toEqual(['#d81b12']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Plate A ink 1, #d81b12' })).toBeFocused();

  await press(page, 'Add an ink to plate A');
  expect((await composition(page)).a.inks).toHaveLength(2);
  await pick(page, 'Plate A ink order', 'By height');
  expect((await composition(page)).a.tone).toBe('form');
  await page.getByRole('button', { name: /^Plate A ink 2/ }).click();
  await press(page, 'Remove this ink');
  expect((await composition(page)).a.inks).toEqual(['#d81b12']);

  await press(page, 'Background, #fbf9f2');
  await page.getByLabel('Pick a color').fill('#3355aa');
  expect((await composition(page)).ground).toBe('#3355aa');
  await page.keyboard.press('Escape');

  await press(page, 'Use the taxi palette');
  expect((await composition(page)).ground).toBe('#ffd21f');
  await pick(page, 'Plate A blending', 'Multiply');
  expect((await composition(page)).a.blend).toBe('overprint');
});

test('a plate can be hidden and shown again', async ({ page }) => {
  await open(page, 'parallax');
  await expect(page.getByTestId('fringes')).toHaveText(/^Fringes about \d+ units apart\.$/);
  const both = await picture(page);
  await page.getByRole('switch', { name: 'Print Plate A' }).click();
  await expect(page.getByTestId('fringes')).toHaveCount(0);
  expectDifferent(await picture(page), both);
  await page.getByRole('switch', { name: 'Print Plate A' }).click();
  expectSame(await picture(page), both);
});

test('dragging the artwork moves only what is chosen', async ({ page }) => {
  await open(page, 'bathysphere');
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  const short = Math.min(box.width, box.height);
  const drag = async () => {
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 300 + short / 10, box.y + 300 - short / 20, { steps: 5 });
    await page.mouse.up();
  };
  const before = await composition(page);
  await drag();
  const moved = await composition(page);
  expect(moved.form.x).toBeCloseTo(before.form.x + 100, -1);
  expect(moved.form.y).toBeCloseTo(before.form.y - 50, -1);
  expect({ a: moved.a, b: moved.b }).toEqual({ a: before.a, b: before.b });
  await page.mouse.move(box.x + 10, box.y + 10);
  expect(await composition(page)).toEqual(moved);

  // One drag is one step for undo.
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(before);
  await press(page, 'Drag the artwork to move Plate A');
  await drag();
  const slid = await composition(page);
  expect(slid.form).toEqual(before.form);
  expect(slid.a.x).toBeCloseTo(100, -1);
});

test('a drag along the waves carries the picture with it', async ({ page }) => {
  await open(page);
  const before = await composition(page);
  const drawn = await picture(page);
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  // The inks repeat every 108 units sideways, so go half as far.
  const far = (Math.min(box.width, box.height) * 54) / 1000;
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 300 + far, box.y + 300, { steps: 6 });
  await page.mouse.up();
  const moved = await composition(page);
  expect(moved.form.x).toBeCloseTo(54, -1);
  expect(moved.a.x).toBe(moved.form.x);
  expectDifferent(await picture(page), drawn);
  // The form and the plate moved together, so one step takes both back.
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('dragging never moves a plate that is off', async ({ page }) => {
  await open(page, 'parallax');
  await expect(page.getByRole('button', { name: /to move Plate A$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await press(page, 'Bathysphere');
  await expect(page.getByRole('button', { name: /to move the form$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick(page, 'Form', 'Flat');
  await expect(page.getByRole('button', { name: /to move Plate A$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick(page, 'Plate to edit', 'Plate B, off');
  await expect(page.getByRole('slider', { name: /^Plate B/ })).toHaveCount(0);
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 360, box.y + 300, { steps: 3 });
  await page.mouse.up();
  const { a, b } = await composition(page);
  expect(a.x).toBeGreaterThan(0);
  expect(b.x).toBe(0);
  await press(page, 'Turn on plate B');
  await expect(page.getByRole('switch', { name: 'Print Plate B' })).toBeFocused();
  await expect(slider(page, 'Plate B weight')).toBeAttached();
});

test('undo and redo step through changes, from the buttons and the keyboard', async ({ page }) => {
  await open(page);
  const steps = [await composition(page)];
  await type(page, 'Form height value', '20');
  steps.push(await composition(page));
  await press(page, 'Vary');
  steps.push(await composition(page));
  await press(page, 'Bathysphere');
  steps.push(await composition(page));
  for (const step of steps.slice(0, -1).reverse()) {
    await page.keyboard.press('Control+z');
    expect(await composition(page)).toEqual(step);
  }
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Tidewater' })).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  expect(await composition(page)).toEqual(steps[1]);
  await press(page, 'Redo');
  await press(page, 'Redo');
  expect(await composition(page)).toEqual(steps[3]);
  await expect(page.getByRole('heading', { name: 'Bathysphere' })).toBeVisible();
});

test('one press is one step for undo, even with a pause in the middle', async ({ page }) => {
  await open(page, 'bathysphere');
  const before = await composition(page);
  const dragWithPause = async (box: { x: number; y: number }) => {
    await page.mouse.move(box.x + 60, box.y + 6);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + 6);
    await expect.poll(() => composition(page)).not.toEqual(before);
    // Longer than the time in which separate changes to one control are taken as one.
    await page.waitForTimeout(1000);
    await page.mouse.move(box.x + 110, box.y + 6);
    await page.mouse.up();
  };
  const track = page.locator('.slider').filter({ has: slider(page, 'Plate A spacing') });
  for (const place of [artwork(page), track]) {
    const box = await place.boundingBox();
    if (!box) throw new Error('Nothing to drag');
    await dragWithPause(box);
    await press(page, 'Undo');
    expect(await composition(page)).toEqual(before);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  }
});

test('a held key acts once, except on sliders', async ({ page }) => {
  await open(page);
  const hold = async (key: string) => {
    for (let i = 0; i < 6; i++) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  const first = await composition(page);
  await page.getByRole('button', { name: 'Shuffle' }).focus();
  await hold('Enter');
  expect(await composition(page)).not.toEqual(first);
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(first);

  const forms = page.getByRole('radiogroup', { name: 'Form', exact: true });
  await forms.getByRole('radio', { name: 'Wave' }).focus();
  await hold('ArrowRight');
  await expect(forms.getByRole('radio', { name: 'Silk' })).toBeChecked();

  await press(page, 'Sonar');
  const last = await composition(page);
  await press(page, 'Kiln');
  await page.keyboard.down('Control');
  await hold('z');
  await page.keyboard.up('Control');
  expect(await composition(page)).toEqual(last);

  const { amount } = last.form;
  await slider(page, 'Form height').focus();
  await hold('ArrowRight');
  expect((await composition(page)).form.amount).toBe(amount + 6);
});

test('study pictures survive a change of zoom', async ({ page, browserName }) => {
  await open(page);
  const blank = () =>
    page.locator('.study canvas').evaluateAll((canvases) => {
      const copy = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!copy) throw new Error('No canvas');
      // The rest are drawn once they scroll into view.
      const shown = (canvases as HTMLCanvasElement[]).slice(0, 8);
      return shown.filter((canvas) => {
        copy.canvas.width = canvas.width;
        copy.drawImage(canvas, 0, 0);
        return copy.getImageData(0, 0, canvas.width, 20).data.every((value) => value === 0);
      }).length;
    });
  await expect.poll(blank, { timeout: 15_000 }).toBe(0);
  const width = await page.locator('.study canvas').first().getAttribute('width');
  if (browserName === 'chromium') {
    // What a zoom to 110% does: more pixels for each pixel of the page, and a smaller window.
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setDeviceMetricsOverride', {
      width: 1309,
      height: 818,
      deviceScaleFactor: 1.1,
      mobile: false,
    });
  } else {
    await page.evaluate(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 1.5, configurable: true });
      window.dispatchEvent(new Event('resize'));
    });
  }
  await expect(page.locator('.study canvas').first()).not.toHaveAttribute('width', width ?? '');
  await expect.poll(blank, { timeout: 15_000 }).toBe(0);
});

for (const [width, height] of [
  [640, 600],
  [683, 650],
  [820, 700],
  [959, 601],
  [768, 1024],
  [900, 1040],
] as const) {
  test(`a window of ${width} by ${height} has room for the artwork and controls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const shown = await artwork(page).boundingBox();
    const controls = await page.locator('.panel, .pocket').boundingBox();
    if (!shown || !controls) throw new Error('Nothing to measure');
    expect(shown.width * shown.height).toBeGreaterThan(width * height * 0.35);
    expect(Math.min(shown.width, shown.height)).toBeGreaterThanOrEqual(320);
    expect(controls.width).toBeGreaterThanOrEqual(320);
    expect(controls.height).toBeGreaterThanOrEqual(400);
    await expect(page.locator('.panel, .pocket')).toBeInViewport({ ratio: 0.99 });
  });
}

test('on a laptop only the settings scroll, and only as far as they need', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Three plates and a form with every setting: as long as the panel gets.
  await open(page, 'four-color');
  const sections = page.locator('.sections');
  await expect(page.getByRole('radiogroup', { name: 'Plate A pattern' })).toBeInViewport();
  await expect(slider(page, 'Plate A weight')).toBeInViewport();
  const long = await sections.evaluate((element) => element.scrollHeight / element.clientHeight);
  expect(long).toBeLessThan(1.5);
  await sections.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(slider(page, 'Finish grain')).toBeInViewport();
  for (const name of ['Undo', 'Reset', 'Vary', 'Save']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole('heading', { name: 'Four color' })).toBeInViewport({ ratio: 1 });
});

test('small pictures are drawn away from the page', async ({ page }) => {
  // In 1.1.0 they used the graphics card, and without one each froze the page while it was drawn.
  await page.addInitScript(() => {
    const seen = new Set<HTMLCanvasElement>();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: [string, unknown]
    ) {
      if (args[0] === 'webgl2') seen.add(this);
      return Reflect.apply(original, this, args);
    } as typeof original;
    Object.assign(window, { contexts: () => [...seen].map((canvas) => canvas.isConnected) });
  });
  await open(page);
  const drawn = page.locator('.study canvas[data-drawn]');
  await expect.poll(() => drawn.count(), { timeout: 20_000 }).toBeGreaterThan(8);
  expect(await page.evaluate('contexts()')).toEqual([true]);
  // Those out of sight wait until they are scrolled to.
  const last = page.locator('.study canvas').last();
  await expect(last).not.toHaveAttribute('data-drawn');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveAttribute('data-drawn', 'true', { timeout: 20_000 });
});

test('shuffle draws new artwork, and its address brings it back', async ({ page }) => {
  await open(page);
  const original = await picture(page);
  await press(page, 'Shuffle');
  const shuffled = await composition(page);
  await expect(page.getByRole('heading', { name: `No. ${shuffled.seed}` })).toBeVisible();
  const drawn = await picture(page);
  expectDifferent(drawn, original);
  await expect.poll(() => page.url()).toContain(`#3_s${shuffled.seed}_`);
  await page.reload();
  expect(await composition(page)).toEqual(shuffled);
  expectSame(await picture(page), drawn);
});

test('leaving right after a change does not lose it', async ({ page }) => {
  await open(page, 'kiln');
  await press(page, 'Shuffle');
  const { seed } = await composition(page);
  await page.reload();
  await settled(page);
  expect((await composition(page)).seed).toBe(seed);
});

test('vary keeps the idea and changes the details', async ({ page }) => {
  await open(page, 'sonar');
  const before = await composition(page);
  await press(page, 'Vary');
  const after = await composition(page);
  expect(after).not.toEqual(before);
  expect(after.form.kind).toBe(before.form.kind);
  expect(after.a.pattern).toBe(before.a.pattern);
  expect(after.a.inks).toEqual(before.a.inks);
});

test('addresses follow the artwork, and broken ones open the first study', async ({ page }) => {
  await open(page, 'not-a-study');
  await expect(page.getByRole('heading', { name: 'Tidewater' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('This link could not be read');
  await page.evaluate(() => {
    window.location.hash = 'kiln';
  });
  await expect(page.getByRole('heading', { name: 'Kiln' })).toBeVisible();
  await press(page, 'Sonar');
  await expect.poll(() => page.url()).toMatch(/#sonar$/);
});

test('it moves only on request, and pausing keeps the frame', async ({ page }) => {
  await open(page);
  const still = await composition(page);
  const drawn = await picture(page);
  await press(page, 'Play');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.waitForTimeout(900);
  await press(page, 'Pause');
  const paused = await composition(page);
  expect(paused.moment).toBeGreaterThan(0);
  const frame = await picture(page);
  expectDifferent(frame, drawn);
  await page.waitForTimeout(300);
  expectSame(await picture(page), frame);
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(still);
  expectSame(await picture(page), drawn);
});

test('settings can be changed while it moves', async ({ page }) => {
  await open(page);
  await press(page, 'Play');
  await page.waitForTimeout(500);
  await type(page, 'Form height value', '30');
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await press(page, 'Pause');
  const { form, moment } = await composition(page);
  expect(form.amount).toBe(30);
  expect(moment).toBeGreaterThan(0);
});

test('undo during play returns to the moment of the change, not to the start', async ({ page }) => {
  await open(page);
  const still = await composition(page);
  await press(page, 'Play');
  await page.waitForTimeout(500);
  await type(page, 'Form height value', '30');
  const edited = await composition(page);
  expect(edited.moment).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await press(page, 'Undo');
  expect(await composition(page)).toEqual({ ...still, moment: edited.moment });

  await press(page, 'Play');
  await page.waitForTimeout(500);
  await press(page, 'Vary');
  const varied = await composition(page);
  expect(varied.moment).toBeGreaterThan(edited.moment);
  await press(page, 'Undo');
  expect(await composition(page)).toEqual({ ...still, moment: varied.moment });
});

test('it keeps moving while it is dragged, and when a plate goes off and on', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, 'bathysphere');
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  await press(page, 'Play');
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  const seen = [];
  for (let i = 1; i <= 15; i++) {
    await page.mouse.move(box.x + 300 + i, box.y + 300);
    await page.waitForTimeout(50);
    seen.push((await composition(page)).moment);
  }
  await page.mouse.up();
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(new Set(seen).size).toBeGreaterThan(5);

  await page.getByRole('switch', { name: 'Print Plate A' }).click();
  const { moment } = await composition(page);
  expect(moment).toBeGreaterThanOrEqual(seen.at(-1) as number);
  await page.waitForTimeout(300);
  await page.getByRole('switch', { name: 'Print Plate A' }).click();
  expect((await composition(page)).moment).toBe(moment);
});

test('a link to a moment of a study keeps its name', async ({ page }) => {
  await open(page, encode({ ...FIRST.composition, moment: 0.25 }));
  await expect(page.getByRole('heading', { name: 'Tidewater' })).toBeVisible();
  await expect(page.getByText('Edited.')).toBeVisible();
  expect((await composition(page)).moment).toBe(0.25);
  await press(page, 'Reset');
  expect(await composition(page)).toEqual(FIRST.composition);
});

test('motion respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await press(page, 'Play');
  await expect(page.getByRole('status')).toContainText('half speed');
  await press(page, 'Pause');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  /** What has started to change its place or size, right after a press. */
  const travels = (name: string) =>
    page.getByRole('button', { name, exact: true }).evaluate(async (button) => {
      // As a pointer would, since nothing is animated for the keyboard.
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }));
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true }));
      (button as HTMLElement).click();
      const found = new Set<string>();
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame);
        for (const { effect } of document.getAnimations()) {
          if (!(effect instanceof KeyframeEffect)) continue;
          const changes = effect.getKeyframes().flatMap((frame) => Object.keys(frame));
          if (!changes.some((name) => /^(transform|translate|scale|left|top)$/.test(name)))
            continue;
          found.add(`${effect.target?.className}: ${changes}`);
        }
      }
      return [...found];
    });
  for (const name of ['Library', 'Library', 'Timeline', 'Timeline', 'Vary', 'Shuffle']) {
    expect(await travels(name), name).toEqual([]);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect((await travels('Vary')).length).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await travels('Library');
  expect((await travels('Library')).length).toBeGreaterThan(0);
});

test('controls can be hidden and brought back', async ({ page }) => {
  await open(page);
  const { width } = (await artwork(page).boundingBox()) ?? { width: 0 };
  await press(page, 'Hide controls');
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeFocused();
  await expect(page.getByRole('slider')).toHaveCount(0);
  expect((await artwork(page).boundingBox())?.width).toBeGreaterThan(width);
  await press(page, 'Play');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await press(page, 'Pause');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Hide controls' })).toBeFocused();
});

test('a lost drawing context comes back with the same picture', async ({ page }) => {
  await open(page, 'watermark');
  const before = await picture(page);
  await artwork(page).evaluate(async (element) => {
    const canvas = element as HTMLCanvasElement;
    const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('No WebGL');
    const lost = new Promise((resolve) => canvas.addEventListener('webglcontextlost', resolve));
    extension.loseContext();
    await lost;
    await new Promise((resolve) => setTimeout(resolve, 100));
    extension.restoreContext();
  });
  await page.waitForTimeout(500);
  expectSame(await picture(page), before);
});

test('a drawing that fails is reported once and tried again after a change', async ({
  page,
  problems,
}) => {
  await open(page);
  await press(page, 'Play');
  await page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext;
    const original = prototype.getProgramParameter;
    prototype.getProgramParameter = function (program, name) {
      return name === this.LINK_STATUS ? false : original.call(this, program, name);
    };
    Object.assign(window, {
      repair: () => {
        prototype.getProgramParameter = original;
      },
    });
  });
  await pick(page, 'Form', 'Silk');
  await expect(page.getByRole('status')).toContainText('could not draw');
  await page.waitForTimeout(500);
  expect(problems).toHaveLength(1);
  // Firefox gives tests only the kind of an error, not what it says.
  expect(problems[0]).toMatch(/did not compile|^Error$/);
  await expect(page.locator('canvas[data-settled]')).toHaveCount(0);
  await page.evaluate('repair()');
  problems.length = 0;
  await type(page, 'Form depth value', '50');
  await press(page, 'Pause');
  await settled(page);
});

test('it works in a browser without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
      return type === '2d' ? Reflect.apply(original, this, ['2d']) : null;
    } as typeof original;
  });
  await open(page, 'concertina');
  const first = await picture(page);
  await type(page, 'Form depth value', '40');
  await expect.poll(async () => difference(await picture(page), first)).toBeGreaterThan(3);
});
