import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { decode } from '../src/engine/share';
import type { Motion } from '../src/engine/timeline';
import {
  composition,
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
  test,
  type,
} from './fixtures';

const motionOf = async (page: Page) => (await composition(page)).motion as Motion;
const playhead = (page: Page) => page.getByRole('slider', { name: 'Playhead' });
const at = async (page: Page) => Number(await playhead(page).getAttribute('aria-valuenow'));
const openTimeline = (page: Page) => page.getByRole('button', { name: 'Timeline' }).click();

test.beforeEach(async ({ page }) => {
  // Smaller pictures draw sooner without a graphics card.
  await page.setViewportSize({ width: 1100, height: 700 });
});

test('a still artwork gets keys, moves between them, and undo takes them back', async ({
  page,
}) => {
  await open(page, 'watermark');
  const still = await composition(page);
  await openTimeline(page);
  await expect(page.getByText('Nothing moves along the timeline yet.')).toBeVisible();

  await press(page, 'Add a setting');
  await press(page, 'Form depth');
  expect((await motionOf(page)).tracks).toMatchObject([
    { path: 'form.amount', keys: [{ at: 0, value: 26 }] },
  ]);
  // Focus goes to the new track first.
  await expect(page.locator('.lane-label')).toBeFocused();
  // Going elsewhere and changing the value adds a second key.
  await playhead(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await type(page, 'Form depth value', '60');
  const { tracks, duration } = await motionOf(page);
  expect(tracks[0]?.keys).toMatchObject([{ at: 0, value: 26 }, { value: 60 }]);
  expect(tracks[0]?.keys[1]?.at).toBeCloseTo(0.8, 3);
  expect(await at(page)).toBeCloseTo(0.8 * duration, 1);

  // Half way it is in between, on the slider and in the picture.
  const high = await picture(page);
  await playhead(page).focus();
  await page.keyboard.press('Home');
  const low = await picture(page);
  expectDifferent(low, high);
  for (let i = 0; i < 4; i++) await page.keyboard.press('PageUp');
  // The settings follow each drawing, which can take a moment.
  const depth = async () => Number(await field(page, 'Form depth value').inputValue());
  await expect.poll(depth).toBeGreaterThan(35);
  await picture(page);
  const middle = await depth();
  expect(middle).toBeLessThan(52);
  await expect(slider(page, 'Form depth')).toHaveAttribute('aria-valuetext', `${middle}%`);

  await press(page, 'Undo');
  await press(page, 'Undo');
  expect(await composition(page)).toEqual(still);
  await press(page, 'Redo');
  expect((await motionOf(page)).tracks[0]?.keys).toHaveLength(1);
});

test('keys can be dragged, typed, eased, removed and cleared', async ({ page }) => {
  await open(page, 'origami');
  const lane = page.locator('.lane').first();
  const keys = page.locator('.key');
  await expect(keys).toHaveCount(3);
  const box = await lane.boundingBox();
  if (!box) throw new Error('No lane');

  // This track runs half a cycle ahead, so its first key shows in the middle.
  const first = page.getByRole('button', { name: 'Form depth, key at 11.0 s' });
  const middle = await first.boundingBox();
  if (!middle) throw new Error('No key');
  const y = middle.y + middle.height / 2;
  await page.mouse.move(middle.x + middle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 6 });
  await page.mouse.up();
  const place = (await motionOf(page)).tracks[0]?.keys.find(({ value }) => value === 0)?.at;
  expect(place).toBeCloseTo(0.1, 2);

  await expect(page.getByRole('region', { name: 'Form depth, motion' })).toBeVisible();
  await type(page, 'Key value', '25');
  await type(page, 'Key time', '15.4');
  await page.getByLabel('Easing').selectOption('Hold');
  const typed = (await motionOf(page)).tracks[0]?.keys.find(({ value }) => value === 25);
  expect(typed?.at).toBeCloseTo(0.2, 2);
  expect(typed?.ease).toBe('hold');
  await page.getByLabel('Easing').selectOption('Ease in');
  await press(page, 'Edit the curve');
  await expect(page.locator('.curve')).toBeVisible();
  await page.keyboard.press('Escape');

  await press(page, 'Delete this key');
  await expect(keys).toHaveCount(2);
  await keys.first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  await expect(keys).toHaveCount(1);
  // The last key stays, since a track without any would do nothing.
  await keys.first().focus();
  await page.keyboard.press('Delete');
  await expect(keys).toHaveCount(1);
  await lane.dblclick({ position: { x: box.width * 0.3, y: 6 } });
  await expect(keys).toHaveCount(2);
  await press(page, 'Remove the motion of Form depth');
  await expect(page.getByText('Nothing moves along the timeline yet.')).toBeVisible();
});

test('curves can be bent with the pointer and the keyboard', async ({ page }) => {
  await open(page, 'origami');
  await page.locator('.key').first().click();
  const easeOf = async () => (await motionOf(page)).tracks[0]?.keys.map(({ ease }) => ease);
  const before = await easeOf();
  await press(page, 'Edit the curve');
  await type(page, 'Start of the curve, time', '0.7');
  const after = await easeOf();
  expect(after).not.toEqual(before);
  await expect(page.getByLabel('Easing')).toHaveValue('Custom');
  const handle = page.locator('.curve circle').first();
  await handle.scrollIntoViewIfNeeded();
  const middle = async () => {
    const box = await handle.boundingBox();
    if (!box) throw new Error('No handle');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await middle();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 20, from.y - 15, { steps: 4 });
  await page.mouse.up();
  expect(await easeOf()).not.toEqual(after);
  // The handle stays under the pointer in both directions, whatever the shape of its box.
  const to = await middle();
  expect(Math.abs(to.x - (from.x - 20))).toBeLessThan(4);
  expect(Math.abs(to.y - (from.y - 15))).toBeLessThan(4);
});

test('a setting can swing in a wave instead, run ahead and be left out', async ({ page }) => {
  await open(page, 'metronome');
  await page.locator('.lane-label').first().click();
  await pick(page, 'Wave shape', 'Triangle');
  await type(page, 'Plate B angle, to', '12');
  await type(page, 'Times a cycle', '2');
  await type(page, 'Phase offset', '25');
  expect((await motionOf(page)).tracks[0]).toMatchObject({
    offset: 0.25,
    wave: { shape: 'triangle', low: -7, high: 12, cycles: 2 },
  });
  await pick(page, 'Plate B angle moves by', 'Keys');
  expect((await motionOf(page)).tracks[0]).toMatchObject({
    wave: null,
    keys: [{ value: -7 }, { value: 12 }],
  });
  await pick(page, 'Plate B angle moves by', 'Wave');
  expect((await motionOf(page)).tracks[0]?.wave).toMatchObject({ low: -7, high: 12 });

  // A track that is left out holds still.
  await press(page, 'Animate Plate B angle');
  expect((await motionOf(page)).tracks[0]?.on).toBe(false);
});

test('it plays in time, and pauses where it stands', async ({ page }) => {
  await open(page, 'lockstep');
  const start = await picture(page);
  expect(await at(page)).toBe(0);
  await press(page, 'Play');
  const clock = Date.now();
  await page.waitForTimeout(1500);
  const seen = await at(page);
  const spent = (Date.now() - clock) / 1000;
  // It follows the clock however long each frame takes to draw.
  expect(seen).toBeGreaterThan(0.7);
  expect(seen).toBeLessThan(spent + 0.7);
  await press(page, 'Pause');
  const paused = await at(page);
  const drawn = await picture(page);
  expectDifferent(drawn, start);
  await page.waitForTimeout(400);
  expect(await at(page)).toBe(paused);
  expectSame(await picture(page), drawn);
  await playhead(page).focus();
  await page.keyboard.press('Home');
  expectSame(await picture(page), start);
});

test('length, speed, direction and repeats are part of the artwork and its link', async ({
  page,
}) => {
  await open(page, 'free-fall');
  await type(page, 'Length in seconds', '5');
  await type(page, 'Speed', '150');
  await press(page, 'Backwards');
  await pick(page, 'Playback', 'Ping-pong');
  const made = await composition(page);
  expect(made.motion).toMatchObject({ duration: 5, speed: 150, reverse: true, mode: 'pingpong' });
  // The address follows a moment after the last change.
  await expect.poll(() => decode(new URL(page.url()).hash)).toEqual(made);
  await page.reload();
  expect(await composition(page)).toEqual(made);
});

test('playing once stops at the end, and starts over from there', async ({ page }) => {
  await open(page, 'free-fall');
  await pick(page, 'Playback', 'Once');
  await type(page, 'Length in seconds', '1.5');
  await press(page, 'Play');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({
    timeout: 12_000,
  });
  expect(await at(page)).toBe(1.5);
  await press(page, 'Play');
  await expect.poll(() => at(page)).toBeLessThan(1.5);
});

test('presets give any artwork a motion that can be copied to another', async ({ page }) => {
  await open(page, 'isobar');
  await openTimeline(page);
  const choose = async (name: string) => {
    await press(page, 'Presets');
    await page.getByRole('menuitem', { name }).click();
  };
  await choose('Breathe');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await press(page, 'Pause');
  const { motion } = await composition(page);
  expect(motion?.tracks.length).toBeGreaterThan(0);
  await choose('Copy motion');
  await expect(page.getByRole('status')).toContainText('Motion copied');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('[');
  await expect(page.getByRole('heading', { name: 'Kiln' })).toBeVisible();
  expect((await composition(page)).motion).toBeNull();
  await choose('Paste motion');
  expect((await motionOf(page)).duration).toBe(motion?.duration);
  await choose('Remove all motion');
  expect((await composition(page)).motion).toBeNull();
});

test('a motion that flashes is slowed until someone asks for full speed', async ({ page }) => {
  await open(page, 'metronome');
  await type(page, 'Length in seconds', '1');
  const warning = page.locator('.warning');
  await expect(warning).toContainText('so that it does not flash');
  await press(page, 'Play at full speed');
  await expect(warning).toContainText('photosensitive epilepsy');
  await press(page, 'Play safely');
  await expect(warning).toContainText('so that it does not flash');
  await press(page, 'Undo');
  await expect(warning).toHaveCount(0);
});

test('a loop that jumps says so, and offers to go back and forth', async ({ page }) => {
  await open(page, 'free-fall');
  await page.locator('.lane-label', { hasText: 'Form twist' }).click();
  await pick(page, 'Wave shape', 'Saw');
  await expect(page.locator('.warning')).toContainText('Form twist jumps where the loop starts');
  await press(page, 'Go back and forth instead');
  expect((await motionOf(page)).mode).toBe('pingpong');
  await expect(page.locator('.warning')).toHaveCount(0);
});

for (const [name, format, start, extension] of [
  ['GIF', 'GIF', 'GIF89a', 'gif'],
  ['PNG frames', 'PNG frames', 'PK', '-frames.zip'],
] as const) {
  test(`an animation is saved as ${name} from the panel`, async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, 'free-fall');
    await type(page, 'Length in seconds', '1');
    await press(page, 'Save');
    await pick(page, 'What to save', 'Animation');
    await pick(page, 'Format', format);
    // The smallest picture on offer. Without a graphics card each frame can take seconds.
    await pick(page, 'Shape', '16:9');
    const sizes = page.getByRole('radiogroup', { name: 'Longest side, in pixels' });
    await sizes.getByRole('radio').first().click();
    await page
      .getByRole('radiogroup', { name: 'Frames a second' })
      .getByRole('radio')
      .first()
      .click();
    await expect(page.locator('.film-sum')).toContainText('1.0 s');
    const waiting = page.waitForEvent('download', { timeout: 130_000 });
    await press(page, `Save ${format}`);
    const file = await waiting;
    expect(file.suggestedFilename()).toContain(extension);
    const bytes = await readFile(await file.path());
    expect(bytes.subarray(0, start.length).toString('latin1')).toBe(start);
    await expect(page.getByRole('status')).toContainText('Saved moire-free-fall-edited');
  });
}

test('saving an animation can be canceled', async ({ page }) => {
  await open(page, 'free-fall');
  await press(page, 'Save');
  await pick(page, 'What to save', 'Animation');
  await pick(page, 'Format', 'GIF');
  await press(page, 'Save GIF');
  await page.getByRole('button', { name: /^Cancel/ }).click();
  await expect(page.getByRole('status')).toContainText('Canceled. Nothing was saved.');
  await expect(page.getByRole('button', { name: 'Save GIF' })).toBeVisible();
});

test('a still artwork is given a motion before it is saved as an animation', async ({ page }) => {
  await open(page, 'kiln');
  await press(page, 'Save');
  await pick(page, 'What to save', 'Animation');
  await press(page, 'Let it drift');
  await expect(page.locator('.film-sum')).toBeVisible();
  expect((await composition(page)).motion?.tracks.length).toBeGreaterThan(0);
});

test('a link with settings that do not exist opens all the same', async ({ page }) => {
  await open(page, '3_t8,loop,100,0_za.tone~1~0~~0,1,l_zform.kind~1~0~~0,1,l');
  await expect(page.getByRole('heading', { name: 'No. 7' })).toBeVisible();
  expect((await motionOf(page)).tracks).toEqual([]);
});

test('a key follows a slow drag, and a new one is chosen wherever it is set', async ({ page }) => {
  await open(page, 'origami');
  const box = await page.locator('.lane').first().boundingBox();
  const key = await page.getByRole('button', { name: 'Form depth, key at 11.0 s' }).boundingBox();
  if (!box || !key) throw new Error('No lane');
  const y = key.y + key.height / 2;
  await page.keyboard.down('Shift');
  await page.mouse.move(key.x + key.width / 2, y);
  await page.mouse.down();
  for (const share of [0.5537, 0.5871, 0.6123, 0.6457]) {
    await page.mouse.move(box.x + box.width * share, y);
    await expect(page.locator('.key').first()).toBeVisible();
  }
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const moved = (await motionOf(page)).tracks[0]?.keys.find(({ value }) => value === 0)?.at;
  expect(moved).toBeCloseTo(0.1457, 2);

  await playhead(page).focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await press(page, 'Add a key');
  await expect(field(page, 'Key value')).toBeVisible();
});

test('the preview of a picture shows the frame on screen', async ({ page }) => {
  await open(page, '3_ap.40_aw.5_t8,loop,100,0_zground~1~0~~0,ff0000,l;1,0000ff,l');
  await playhead(page).focus();
  await page.keyboard.press('End');
  await settled(page);
  await press(page, 'Save');
  const preview = page.locator('.save-preview canvas');
  await expect(preview).toHaveAttribute('data-drawn', 'true');
  const color = await preview.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const { data } = (canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    let [red, blue] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      red += data[i] as number;
      blue += data[i + 2] as number;
    }
    return { red, blue };
  });
  expect(color.blue).toBeGreaterThan(color.red * 3);
});

test('a change on the way back leaves the direction alone', async ({ page }) => {
  await open(page, 'free-fall');
  await pick(page, 'Playback', 'Ping-pong');
  await type(page, 'Length in seconds', '3');
  await press(page, 'Play');
  // Wait for the way back, and stay well clear of the start.
  let last = 0;
  await expect
    .poll(
      async () => {
        const now = await at(page);
        const isBack = now < last && now > 1.8;
        last = now;
        return isBack;
      },
      { intervals: [60], timeout: 20_000 },
    )
    .toBe(true);
  const before = await at(page);
  await slider(page, 'Finish grain').press('ArrowRight');
  await page.waitForTimeout(250);
  expect(await at(page)).toBeLessThan(before);
});

test('focus goes on to what is left when a key or a track is taken away', async ({ page }) => {
  await open(page, 'sonar');
  await press(page, 'Timeline');
  await press(page, 'Add a setting');
  await press(page, 'Form height');
  const label = page.locator('.lane-label').first();
  await expect(label).toBeFocused();
  const lane = page.locator('.lane').first();
  for (const place of [0.4, 0.8]) {
    const width = (await lane.boundingBox())?.width ?? 0;
    await lane.dblclick({ position: { x: place * width, y: 6 } });
  }
  const keys = page.locator('.key');
  await expect(keys).toHaveCount(3);
  await keys.last().focus();
  await page.keyboard.press('Delete');
  await expect(keys).toHaveCount(2);
  await expect(keys.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await press(page, 'Delete this key');
  await expect(keys).toHaveCount(1);
  await expect(keys.first()).toBeFocused();
  await press(page, 'Remove the motion of Form height');
  await expect(page.getByRole('button', { name: 'Add a setting' })).toBeFocused();
});

test('the shortcut for keys says why it does nothing', async ({ page }) => {
  await open(page, 'tidewater');
  await page.keyboard.press('k');
  await expect(page.getByRole('status')).toContainText('Nothing is on the timeline yet.');
  await open(page, 'free-fall');
  await page.keyboard.press('k');
  await expect(page.getByRole('status')).toContainText('is a wave, which has no keys.');
});

test('choosing a key moves nothing, and a removed motion can be put back', async ({ page }) => {
  await open(page, 'breathing-room');
  const boxes = () =>
    page.evaluate(() =>
      ['.lane', '.artwork', '.inspector'].map((part) => {
        const { x, y, width, height } =
          document.querySelector(part)?.getBoundingClientRect() ?? new DOMRect();
        return [x, y, width, height].map(Math.round);
      }),
    );
  const before = await motionOf(page);
  const [lane, art, inspector] = await boxes();
  await pick(page, 'Plate A weight moves by', 'Keys');
  await expect(page.locator('.key')).toHaveCount(2);
  await page.locator('.key').last().click();
  await expect(field(page, 'Key time')).toBeVisible();
  expect(await boxes()).toEqual([lane, art, inspector]);
  await press(page, 'Undo');
  await expect(page.locator('.key')).toHaveCount(0);

  // Something else is changed before the motion is put back, and stays changed.
  await press(page, 'Remove the motion of Plate A weight');
  await expect(page.locator('.lane-label')).toHaveText(['Plate B weight']);
  await type(page, 'Length in seconds', '9');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.lane-label').first()).toBeFocused();
  expect(await motionOf(page)).toEqual({ ...before, duration: 9 });

  // Another artwork has nothing to put back.
  await press(page, 'Remove the motion of Plate A weight');
  await press(page, 'Library');
  await press(page, 'Metronome');
  await expect(page.getByRole('status')).toHaveText('');
});

test('a change at the playhead chooses the key it makes', async ({ page }) => {
  await open(page, 'origami');
  await page.locator('.key').first().click();
  await page.getByRole('slider', { name: 'Playhead' }).press('PageUp');
  await type(page, 'Form depth value', '33');
  await expect(page.locator('.key[aria-pressed=true]')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Key value' })).toHaveValue('33');
});

test('a file that is being made shows how far it is after its panel closes', async ({ page }) => {
  await open(page, 'free-fall');
  const opener = page.locator('.action.solid');
  const width = (await opener.boundingBox())?.width;
  await press(page, 'Save');
  await pick(page, 'What to save', 'Animation');
  await pick(page, 'Format', 'GIF');
  const make = page.getByRole('button', { name: 'Save GIF' });
  await make.focus();
  await page.keyboard.press('Enter');
  // The same button now cancels, and keeps its focus.
  await expect(page.getByRole('button', { name: /^Cancel, / })).toBeFocused();
  await expect(page.getByRole('status')).toContainText('Saving.');
  await page.keyboard.press('Escape');
  await expect(opener).toHaveText(/^Saving \d+%$/);
  expect((await opener.boundingBox())?.width).toBe(width);
  expect(await opener.evaluate((button) => button.scrollWidth - button.clientWidth)).toBe(0);
  await opener.click();
  await page.getByRole('button', { name: /^Cancel, / }).click();
  await expect(page.getByRole('status')).toContainText('Canceled.');
});

test('the artwork stays whole around an open menu', async ({ page }) => {
  await open(page, 'origami');
  await press(page, 'Presets');
  await expect(page.getByRole('menu')).toBeVisible();
  const box = await page.getByRole('menu').boundingBox();
  if (!box) throw new Error('No menu');
  // Chromium drew the first frame well and left the artwork out of later ones.
  for (let i = 0; i < 3; i++) {
    const file = (await page.screenshot()).toString('base64');
    const colors = await page.evaluate(
      async ({ file, x, y }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${file}`;
        await image.decode();
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('No canvas');
        context.canvas.width = 100;
        context.canvas.height = 100;
        context.drawImage(image, -x, -y);
        const { data } = context.getImageData(0, 0, 100, 100);
        return new Set(new Uint32Array(data.buffer)).size;
      },
      { file, x: box.x + 50, y: box.y - 150 },
    );
    expect(colors).toBeGreaterThan(1);
    await page.waitForTimeout(250);
  }
});

test('a key that passes another one stays the chosen one', async ({ page }) => {
  await open(page, 'origami');
  const lane = page
    .locator('.lane-row')
    .filter({ has: page.locator('.key') })
    .first();
  const keys = lane.locator('.key');
  const timesOf = () =>
    keys.evaluateAll((all) => all.map((key) => Number((key as HTMLElement).dataset.at)));
  const first = keys.first();
  const [box, width] = [
    await first.boundingBox(),
    (await lane.locator('.lane').boundingBox())?.width,
  ];
  const second = await keys.nth(1).boundingBox();
  if (!box || !second || !width) throw new Error('No keys');
  const before = await timesOf();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const goal = second.x + second.width / 2 + width * 0.05;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move((x + goal) / 2, y, { steps: 4 });
  await page.mouse.move(goal, y, { steps: 4 });
  await page.mouse.up();

  const after = await timesOf();
  const moved = after.find((at) => !before.includes(at));
  expect(moved).toBeDefined();
  await expect(lane.locator('.key[aria-pressed=true]')).toHaveAttribute('data-at', `${moved}`);
  await expect(lane.locator(`[data-at="${moved}"]`)).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(keys).toHaveCount(before.length - 1);
  expect(await timesOf()).not.toContain(moved);
  for (const at of await timesOf()) expect(before).toContain(at);
});

test('an arrow key that is held moves one key only', async ({ page }) => {
  await open(page, 'origami');
  const lane = page
    .locator('.lane-row')
    .filter({ has: page.locator('.key') })
    .first();
  const keys = lane.locator('.key');
  const timesOf = () =>
    keys.evaluateAll((all) => all.map((key) => Number((key as HTMLElement).dataset.at)));
  await lane.locator('[data-at="0"]').focus();
  expect((await timesOf()).sort()).toEqual([0, 0.42, 0.58]);
  // Several between two frames, which is faster than any keyboard repeats.
  await page.evaluate(async () => {
    for (let i = 0; i < 8; i++) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
  expect((await timesOf()).sort()).toEqual([0.42, 0.58, 0.8]);
});

test('passing through a value does not round it', async ({ page }) => {
  await open(page, 'origami');
  // A key made on the way between two others has a value with many digits.
  const lane = page.locator('.lane').filter({ has: page.locator('.key') });
  const box = await lane.boundingBox();
  await lane.dblclick({ position: { x: (box?.width ?? 0) * 0.27, y: 4 } });
  await expect(lane.locator('.key')).toHaveCount(4);
  const value = page.getByRole('textbox', { name: 'Key value' });
  await expect(page).toHaveURL(/\d\.\d{2}/);
  const before = page.url();
  await value.focus();
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  expect(page.url()).toBe(before);
});

test('a save can be canceled from a still artwork made meanwhile', async ({ page }) => {
  await open(page, 'free-fall');
  await press(page, 'Save');
  await pick(page, 'What to save', 'Animation');
  await pick(page, 'Format', 'PNG frames');
  await press(page, 'Save PNG frames');
  await page.keyboard.press('Escape');
  await press(page, 'Shuffle');
  await page.getByRole('button', { name: /^Saving/ }).click();
  await expect(page.getByText('This artwork has no motion on the timeline to save.')).toBeVisible();
  await page.getByRole('button', { name: /^Cancel/ }).click();
  await expect(page.getByRole('button', { name: /^Cancel/ })).toHaveCount(0);
});
