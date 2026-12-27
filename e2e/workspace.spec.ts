import { STUDIES } from '../src/engine/studies';
import {
  artwork,
  composition,
  expect,
  expectSame,
  field,
  open,
  picture,
  press,
  slider,
  test,
  type,
} from './fixtures';

test('the library finds studies by name, kind and what they show', async ({ page }) => {
  await open(page);
  const studies = page.locator('.study');
  await expect(studies).toHaveCount(STUDIES.length);
  const search = page.getByRole('searchbox', { name: 'Search the library' });
  await search.fill('tide');
  await expect(studies).toHaveText(['Tidewater', 'Two tides']);
  await search.fill('zzz');
  await expect(page.getByText('Nothing fits.')).toBeVisible();
  await search.fill('');
  await page.getByLabel('Kind of artwork').selectOption('Moving');
  const moving = STUDIES.filter((study) => study.composition.motion).map(({ name }) => name);
  await expect(studies).toHaveText(moving);
  await page.getByLabel('Kind of artwork').selectOption('Mirrored');
  await search.fill('contours');
  await expect(studies.first()).toHaveText('Rose window');
});

test('an artwork is kept in this browser, and can be renamed and deleted', async ({ page }) => {
  await open(page, 'sonar');
  await type(page, 'Form height value', '35');
  const made = await composition(page);
  const drawn = await picture(page);
  await press(page, 'Keep');
  await expect(page.getByRole('status')).toContainText('Kept Sonar');
  await page.reload();
  await page.getByLabel('Kind of artwork').selectOption('Kept');
  await expect(page.locator('.study')).toHaveCount(1);
  await press(page, 'Rename or delete Sonar');
  await page.getByLabel('Name', { exact: true }).fill('Deep water');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press(']');
  await press(page, 'Deep water');
  expect(await composition(page)).toEqual(made);
  expectSame(await picture(page), drawn);
  await press(page, 'Rename or delete Deep water');
  await press(page, 'Delete Deep water');
  await expect(page.getByText('Nothing kept yet.')).toBeVisible();
});

test('the library is as it was left when it comes back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'bathysphere');
  await page.getByRole('searchbox', { name: 'Search the library' }).fill('spiral');
  const found = await page.locator('.study').allTextContents();
  await page.getByRole('tab', { name: 'Form' }).click();
  await page.getByRole('tab', { name: 'Library' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search the library' })).toHaveValue('spiral');
  expect(await page.locator('.study').allTextContents()).toEqual(found);
});

test('a long name stays readable, and its full text at hand', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'sonar');
  await press(page, 'Keep');
  await press(page, 'Rename or delete Sonar');
  const name = 'The harbor at Whitby early one morning';
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.keyboard.press('Enter');
  await page.locator('.kept .study').click();
  const title = page.getByRole('heading', { name: name });
  await expect(title).toHaveAttribute('title', name);
  const size = await title
    .locator('[aria-hidden]')
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('keeping, renaming and deleting say so when they fail', async ({ page }) => {
  await open(page, 'sonar');
  await press(page, 'Keep');
  await page.evaluate(() => {
    const [item] = JSON.parse(localStorage.getItem('moire.saved') ?? '[]');
    const many = Array.from({ length: 200 }, (_, i) => ({ ...item, id: `${i}`, name: `No. ${i}` }));
    localStorage.setItem('moire.saved', JSON.stringify(many));
  });
  await page.reload();
  await press(page, 'Keep');
  await expect(page.getByRole('status')).toContainText('The library holds 200 kept artworks.');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await press(page, 'Rename or delete No. 0');
  await page.getByLabel('Name', { exact: true }).fill('Harbor');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('did not let the page change what is kept');
});

test('keeping says so when the browser stores nothing', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await open(page);
  await press(page, 'Keep');
  await expect(page.getByRole('status')).toContainText('does not let the page store anything');
});

test('what was stored by hand or by another version is read with care', async ({ page }) => {
  await page.addInitScript(() => {
    const items = [null, 7, { id: 'x' }, { id: 'a', name: 'Old', code: 'nonsense!' }];
    localStorage.setItem('moire.saved', JSON.stringify(items));
  });
  await open(page);
  await expect(page.locator('.study')).toHaveCount(STUDIES.length);
  // Another version may still read what this one cannot, so it stays.
  await press(page, 'Keep');
  await expect(page.locator('.kept')).toHaveCount(1);
  const names = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('moire.saved') ?? '[]').map(
      (item: { name?: string } | null) => item?.name ?? null,
    ),
  );
  expect(names).toEqual(['Tidewater', null, null, null, 'Old']);
});

test('single keys do what the list says, and can be turned off', async ({ page }) => {
  await open(page);
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help).toBeVisible();
  await expect(help.locator('kbd')).toHaveCount(16);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  await page.keyboard.press(']');
  await expect(page.getByRole('heading', { name: 'Watermark' })).toBeVisible();
  await page.keyboard.press('t');
  await expect(page.getByRole('region', { name: 'Timeline' })).toBeVisible();
  await page.keyboard.press('l');
  await expect(page.getByRole('navigation', { name: 'Library' })).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeVisible();
  await page.keyboard.press('h');
  // On a button the space bar presses that button, so leave it first.
  await expect(page.getByRole('button', { name: 'Hide controls' })).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  // Letters typed into a field are text.
  const before = await composition(page);
  await page.keyboard.press('l');
  await page.getByRole('searchbox', { name: 'Search the library' }).pressSequentially('vs');
  expect(await composition(page)).toEqual(before);

  await press(page, 'Help');
  await help.getByRole('switch').click();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await page.keyboard.press('v');
  expect(await composition(page)).toEqual(before);
  await page.reload();
  await expect(artwork(page)).toBeVisible();
  await page.keyboard.press('v');
  expect(await composition(page)).toEqual(before);
});

test('one setting goes back without touching the others', async ({ page }) => {
  await open(page, 'kiln');
  const { form } = await composition(page);
  await type(page, 'Form reach value', '400');
  await type(page, 'Plate A spacing value', '50');
  await page.getByRole('button', { name: /^Put Form reach back/ }).click();
  const after = await composition(page);
  expect(after.form).toEqual(form);
  expect(after.a.pitch).toBe(50);
  await expect(page.getByRole('button', { name: /^Put Form reach back/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Put Plate A spacing back/ })).toBeVisible();
});

test('a setting that does not show says so, and can be made to', async ({ page }) => {
  await open(page, 'watermark');
  // Neither plate follows the silk.
  await type(page, 'Plate A follow form value', '0');
  await page.getByRole('radio', { name: 'Plate B' }).click();
  await type(page, 'Plate B follow form value', '0');
  const hint = page.getByText('This form does not show on these plates.');
  await expect(hint).toBeVisible();
  const form = page.getByRole('region', { name: 'Form' });
  await form.getByRole('button', { name: 'Make it show' }).click();
  await expect(hint).toHaveCount(0);
  const { a, b } = await composition(page);
  expect(Math.abs(a.follow) + Math.abs(b.follow)).toBeGreaterThan(0);
});

test('full screen leaves only the artwork, and Escape brings the controls back', async ({
  page,
}) => {
  await open(page);
  await press(page, 'Full screen');
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeVisible();
  await expect(slider(page, 'Form height')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(slider(page, 'Form height')).toBeAttached();
});

test('a kept artwork keeps its name, and deleting it can be undone', async ({ page }) => {
  await open(page, 'sonar');
  await type(page, 'Form height value', '35');
  await press(page, 'Keep');
  const name = page.getByLabel('Name', { exact: true });
  // Escape leaves the name alone.
  await press(page, 'Rename or delete Sonar');
  await name.fill('Never mind');
  await page.keyboard.press('Escape');
  await expect(name).toHaveCount(0);
  await press(page, 'Rename or delete Sonar');
  await expect(name).toHaveValue('Sonar');
  await name.fill('Deep water');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Rename or delete Deep water' })).toBeFocused();

  await press(page, 'Parallax');
  await press(page, 'Deep water');
  await expect(page.getByRole('heading', { name: 'Deep water' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Deep water', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The bin deletes although a name was being typed, and focus goes on to the next artwork.
  await press(page, 'Rename or delete Deep water');
  await name.fill('Second');
  await page.getByRole('button', { name: /^Delete / }).click();
  await expect(page.getByRole('status')).toContainText('Deleted');
  await expect(page.locator('.kept')).toHaveCount(0);
  await expect(page.locator('.study').first()).toBeFocused();
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.kept')).toHaveCount(1);
});

test('keeping under another kind shows where it went', async ({ page }) => {
  await open(page, 'sonar');
  await page.getByLabel('Kind of artwork').selectOption('Circles');
  await press(page, 'Keep');
  await expect(page.getByLabel('Kind of artwork')).toHaveValue('Kept');
  await expect(page.locator('.kept')).toHaveCount(1);
});

test('focus stays with a setting that is typed or put back', async ({ page }) => {
  await open(page);
  await type(page, 'Form height value', '35');
  await expect(field(page, 'Form height value')).toBeFocused();
  await page.getByRole('button', { name: /^Put Form height back/ }).press('Enter');
  await expect(slider(page, 'Form height')).toBeFocused();
});

test('at 400% zoom the artwork and every control can be reached', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await open(page);
  const box = await artwork(page).boundingBox();
  expect(box?.height).toBeGreaterThan(100);
  await expect(page.getByRole('button', { name: 'Play' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('tab', { name: 'Form' }).click();
  await slider(page, 'Form height').scrollIntoViewIfNeeded();
  await expect(slider(page, 'Form height')).toBeInViewport();
  await press(page, 'Help');
  const word = await page.locator('.dialog .switch-word').boundingBox();
  const thumb = await page.locator('.dialog .switch-thumb').boundingBox();
  if (!word || !thumb) throw new Error('No switch');
  expect(thumb.x - (word.x + word.width)).toBeLessThan(40);
});

for (const [tab, least] of [
  ['Library', 5],
  ['Form', 8],
  ['Plates', 8],
  ['Color', 8],
  ['Motion', 1],
  ['Save', 3],
] as const) {
  test(`at 400% zoom the tab bar never covers what has focus in ${tab}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 225 });
    await open(page, 'bathysphere');
    await page.getByRole('tab', { name: tab }).click();
    await page.getByRole('tabpanel', { name: tab }).focus();
    const covered: string[] = [];
    let count = 0;
    for (; count < 30; count++) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        const bar = document.querySelector('.tabs');
        if (!element || !bar || bar.contains(element) || !element.closest('.pages')) return null;
        const over = element.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
        return { name: element.getAttribute('aria-label') ?? element.textContent, over };
      });
      if (!stop) break;
      if (stop.over > 0.5) covered.push(`${stop.name}: ${stop.over}`);
    }
    expect(count).toBeGreaterThan(least);
    expect(covered).toEqual([]);
  });
}

test('the chosen line of a menu is outlined for the keyboard', async ({ page }) => {
  await open(page, 'free-fall');
  await page.getByRole('button', { name: 'Presets' }).focus();
  await page.keyboard.press('Enter');
  const item = page.locator('.menu-item[data-highlighted]');
  await expect(item).toHaveText('Copy motion');
  await expect(item).toHaveCSS('outline-style', 'solid');
  await expect(item).toHaveCSS('outline-width', '2px');
  // The widths of the menu and the dialog are their own.
  await expect.poll(async () => (await page.getByRole('menu').boundingBox())?.width).toBe(272);
});

test('controls can be seen in colors the reader chose', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, 'origami');
  const replaced = await page.evaluate(() => matchMedia('(forced-colors: active)').matches);
  test.skip(!replaced, 'This engine has no such mode.');
  const paint = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const canvas = await paint('body');
  for (const part of ['.thumb', '.fill', '.track', '.glyph', '.switch-thumb', '.palette span']) {
    expect(await paint(part), part).not.toBe(canvas);
  }
  expect(await paint('.option[data-checked]')).not.toBe(await paint('.option:not([data-checked])'));
});

test('kept artworks that look the same are told apart', async ({ page }) => {
  await open(page, 'sonar');
  await press(page, 'Keep');
  await press(page, 'Keep');
  const kept = page.locator('.kept');
  await expect(kept).toHaveCount(2);
  for (const [i, name] of ['Deep water', 'Shallows'].entries()) {
    await kept
      .nth(i)
      .getByRole('button', { name: /^Rename or delete/ })
      .click();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.keyboard.press('Enter');
    await expect(kept.nth(i).locator('.study')).toContainText(name);
    // The popup fades out, and the next one has a field of the same name.
    await expect(page.locator('.popup')).toHaveCount(0);
  }
  const pressed = page.locator('.study[aria-pressed=true]');
  for (const name of ['Shallows', 'Deep water']) {
    await page.locator('.kept .study', { hasText: name }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(pressed).toHaveCount(1);
    await expect(pressed).toContainText(name);
  }
  await page.getByRole('button', { name: 'Sonar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sonar' })).toBeVisible();
  await expect(pressed).toHaveCount(1);
  await expect(pressed).toContainText('Sonar');

  // Bringing one back takes away the button that did it.
  await kept
    .first()
    .getByRole('button', { name: /^Rename or delete/ })
    .click();
  await press(page, 'Delete Deep water');
  // Focus goes on to the artwork that is left first.
  await expect(page.locator('.kept .study', { hasText: 'Shallows' })).toBeFocused();
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).focus();
  await page.keyboard.press('Enter');
  await expect(kept).toHaveCount(2);
  await expect(page.locator('.kept .study', { hasText: 'Deep water' })).toBeFocused();
});

test('a panel leaves before the artwork is resized, once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const library = page.getByRole('navigation', { name: 'Library' });
  await expect(library).toBeVisible();
  await page.evaluate(() => {
    const widths: number[] = [];
    Object.assign(window, { widths });
    new ResizeObserver(([entry]) => widths.push(entry?.contentRect.width ?? 0)).observe(
      document.querySelector('.artwork') as Element,
    );
  });
  await press(page, 'Library');
  await expect(library).toHaveCount(0);
  await press(page, 'Library');
  await expect(library).toHaveAttribute('data-moves', 'in');
  await page.waitForTimeout(300);
  const widths = await page.evaluate(() => (window as unknown as { widths: number[] }).widths);
  expect(widths).toEqual([736, 936, 736]);
});

test('the chosen mark slides for a pointer, not for keys or with reduced motion', async ({
  page,
}) => {
  await open(page);
  const forms = page.getByRole('radiogroup', { name: 'Form', exact: true });
  /** How many marks and sliders are on their way right after a form is chosen. */
  const moving = async (choose: () => Promise<void>) => {
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Object.assign(window, { slid: 0 });
      Element.prototype.animate = function (...args) {
        if (this.matches('.tile')) Object.assign(window, { slid: 1 });
        return animate.apply(this, args);
      };
    });
    await choose();
    return page.evaluate(() => (window as unknown as { slid: number }).slid);
  };
  expect(await moving(() => forms.getByRole('radio', { name: 'Fold' }).click())).toBe(1);
  expect(await moving(() => page.keyboard.press('ArrowRight'))).toBe(0);
  await expect(forms.getByRole('radio', { name: 'Twist' })).toBeChecked();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await moving(() => forms.getByRole('radio', { name: 'Lens' }).click())).toBe(0);
});
