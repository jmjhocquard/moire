import {
  artwork,
  composition,
  expect,
  field,
  open,
  pick,
  picture,
  press,
  settled,
  test,
} from './fixtures';

const TABS = ['Library', 'Form', 'Plates', 'Color', 'Motion', 'Save'];

test('the artwork stays in view while every tab is used', async ({ page }) => {
  await open(page);
  for (const tab of TABS) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tabpanel', { name: tab })).toBeVisible();
    await expect(artwork(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Play' })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('link', { name: 'Source code' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('link', { name: 'Source code' })).toBeInViewport();
});

for (const [width, height] of [
  [320, 568],
  [375, 667],
  [640, 600],
  [667, 375],
  [720, 450],
  [768, 1024],
  [820, 1180],
  [844, 390],
  [1024, 768],
  [1180, 820],
] as const) {
  test(`nothing is cut off or scrolls sideways at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 'slipped-square');
    const check = async () => {
      const faults = await page.evaluate(() => {
        const root = document.documentElement;
        const found: string[] = [];
        if (root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight)
          found.push('the page scrolls');
        for (const area of document.querySelectorAll('.panel, .sections, .pocket, .pages')) {
          if (area.scrollWidth > area.clientWidth) found.push(`${area.className} scrolls sideways`);
        }
        for (const element of document.querySelectorAll(
          'button, input, h2, .row, .choice:not(.pictures)',
        )) {
          if (element.closest('.shelf') || element.getBoundingClientRect().width === 0) continue;
          const { left, right } = element.getBoundingClientRect();
          if (left < -0.5 || right > window.innerWidth + 0.5)
            found.push(`off screen: ${element.outerHTML.slice(0, 120)}`);
          if (element.scrollWidth > element.clientWidth + 1 && !element.matches('input'))
            found.push(`too narrow: ${element.outerHTML.slice(0, 120)}`);
        }
        return found;
      });
      expect(faults).toEqual([]);
    };
    await check();
    if (await page.getByRole('tablist').count()) {
      for (const tab of TABS) {
        await page.getByRole('tab', { name: tab }).click();
        await check();
      }
    }
    const box = await artwork(page).boundingBox();
    if (!box) throw new Error('No artwork');
    expect(box.width * box.height).toBeGreaterThan(width * height * 0.35);
    await expect(artwork(page)).toBeInViewport({ ratio: 1 });
  });
}

test('one finger moves the form, two fingers also size and turn it', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test place several fingers.');
  await open(page, 'concertina');
  const before = await composition(page);
  const box = await artwork(page).boundingBox();
  if (!box) throw new Error('No artwork');
  const short = Math.min(box.width, box.height);
  const client = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x: box.x + x, y: box.y + y, id })),
    });
  await touch('touchStart', [[100, 100]]);
  await touch('touchMove', [[100 + short / 10, 100]]);
  await touch('touchEnd', []);
  const moved = await composition(page);
  expect(moved.form.x).toBeCloseTo(before.form.x + 100, -1);
  expect(moved.form.size).toBe(before.form.size);
  // The part of the drag that runs along the creases takes the plate along.
  const lean = (before.form.turn * Math.PI) / 180;
  expect(moved.a.x).toBeCloseTo(before.a.x + 100 * Math.sin(lean) ** 2, -1);
  expect(moved.a.y).toBeCloseTo(before.a.y - 100 * Math.sin(lean) * Math.cos(lean), -1);

  // Twice as far apart, and turned by a quarter.
  await touch('touchStart', [
    [150, 200],
    [200, 200],
  ]);
  await touch('touchMove', [
    [175, 170],
    [175, 220],
  ]);
  await touch('touchMove', [
    [175, 150],
    [175, 250],
  ]);
  await touch('touchEnd', []);
  const pinched = await composition(page);
  expect(pinched.form.size).toBeCloseTo(before.form.size * 2, -1);
  expect(pinched.form.turn).toBe(before.form.turn + 90);
  expect(pinched.a).toMatchObject({ pitch: before.a.pitch, angle: before.a.angle });
  await settled(page);
});

test('sliders follow a finger, and values are kept between tabs', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Form' }).click();
  const track = page.locator('.slider').first();
  const box = await track.boundingBox();
  if (!box) throw new Error('No slider');
  await track.tap({ position: { x: box.width * 0.25, y: box.height / 2 } });
  const value = await field(page, 'Form height value').inputValue();
  expect(Math.abs(Number(value) - 25)).toBeLessThanOrEqual(2);
  await page.getByRole('tab', { name: 'Plates' }).click();
  await page.getByRole('tab', { name: 'Form' }).click();
  await expect(field(page, 'Form height value')).toHaveValue(value);
});

test('a swipe up over a slider scrolls, and a swipe across moves it', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test swipe.');
  await open(page, 'bathysphere');
  await page.getByRole('tab', { name: 'Form' }).click();
  const before = await composition(page);
  const box = await page.locator('.slider').nth(1).boundingBox();
  if (!box) throw new Error('No slider');
  const client = await page.context().newCDPSession(page);
  const swipe = async (across: number, down: number) => {
    const [x, y] = [box.x + box.width * 0.3, box.y + box.height / 2];
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', share?: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          share === undefined ? [] : [{ x: x + across * share, y: y + down * share, id: 0 }],
      });
    await send('touchStart', 0);
    for (let i = 1; i <= 10; i++) await send('touchMove', i / 10);
    await send('touchEnd');
  };
  await swipe(60, 0);
  await expect.poll(() => composition(page)).not.toEqual(before);
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(before);

  await swipe(4, -120);
  await expect
    .poll(() => page.locator('.pages').evaluate((element) => element.scrollTop))
    .toBeGreaterThan(40);
  expect(await composition(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('play and pause sit on the artwork', async ({ page }) => {
  await open(page);
  await press(page, 'Play');
  await page.waitForTimeout(500);
  await press(page, 'Pause');
  expect((await composition(page)).moment).toBeGreaterThan(0);
  await picture(page);
});

test('touch targets are at least 44 pixels high', async ({ page }) => {
  await open(page, 'phosphor');
  const seen: number[] = [];
  for (const tab of TABS) {
    await page.getByRole('tab', { name: tab }).click();
    const targets = page.locator(
      'button:visible, [role=radio]:visible, [role=switch]:visible, .slider:visible',
    );
    seen.push(await targets.count());
    const small = await targets.evaluateAll((elements) =>
      elements
        .map((element) => ({ box: element.getBoundingClientRect(), html: element.outerHTML }))
        .filter(({ box }) => box.height < 44)
        .map(
          ({ box, html }) =>
            `${Math.round(box.width)}x${Math.round(box.height)} ${html.slice(0, 90)}`,
        ),
    );
    expect(small, tab).toEqual([]);
  }
  expect(seen.reduce((sum, count) => sum + count)).toBeGreaterThan(60);
});

test('every choice for a picture is in view above the buttons', async ({ page }) => {
  await open(page, 'bathysphere');
  await page.getByRole('tab', { name: 'Save' }).click();
  const actions = await page.locator('.save-actions').boundingBox();
  const last = await page.getByRole('radiogroup', { name: 'Background' }).boundingBox();
  if (!actions || !last) throw new Error('Nothing to measure');
  expect(last.y + last.height).toBeLessThanOrEqual(actions.y + 0.5);
});

test('nothing overlaps on the narrowest phones, while it moves or saves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await open(page, 'free-fall');
  await page.getByRole('tab', { name: 'Save' }).click();
  const tab = await page.getByRole('tab', { name: 'Save' }).boundingBox();
  await pick(page, 'What to save', 'Animation');
  await pick(page, 'Format', 'GIF');
  await press(page, 'Save GIF');
  await page.getByRole('tab', { name: 'Form' }).click();
  const saving = page.getByRole('tab', { name: /^Saving \d+%$/ });
  await expect(saving).toBeVisible();
  const label = saving.locator('> span');
  // One line, as every other tab has.
  expect((await label.boundingBox())?.height).toBeLessThan(24);
  expect((await saving.boundingBox())?.height).toBe(tab?.height);

  const drag = await page.getByRole('button', { name: 'Drag the artwork' }).boundingBox();
  const across = await page.locator('.position .reading').first().boundingBox();
  if (!drag || !across) throw new Error('No position');
  expect(drag.x + drag.width).toBeLessThanOrEqual(across.x);
});

test('in landscape no control is under the notch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can pretend to have one.');
  await page.setViewportSize({ width: 844, height: 390 });
  const session = await page.context().newCDPSession(page);
  const insets = { left: 47, right: 47, bottom: 21 };
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await open(page);
  /** Buttons and tabs that reach into the margins, apart from strips that scroll. */
  const under = () =>
    page.evaluate(
      ({ left, right }) =>
        [...document.querySelectorAll('button, [role=tab], .slider, .number')].flatMap((item) => {
          const box = item.getBoundingClientRect();
          const isOut = box.left < left || box.right > innerWidth - right;
          return box.width && isOut ? [item.textContent || item.className] : [];
        }),
      insets,
    );
  for (const name of ['Form', 'Plates', 'Motion', 'Save']) {
    await page.getByRole('tab', { name }).click();
    expect(await under(), name).toEqual([]);
  }
  await press(page, 'Hide controls');
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeVisible();
  expect(await under(), 'bare').toEqual([]);
});
