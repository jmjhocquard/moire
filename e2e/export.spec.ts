import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, layerAttributes, test, type } from './fixtures';

async function save(page: Page, button: 'Save PNG' | 'Save SVG', size?: number) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  if (size) await page.getByRole('radio', { name: String(size) }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await download;
  return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
}

/** Decode an image in the page. Returns its size and how much of it is each palette color. */
function inspect(page: Page, data: Buffer, mime: string) {
  return page.evaluate(
    async ([base64, type]) => {
      const image = new Image();
      image.src = `data:${type};base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas');
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
      const counts = { black: 0, paper: 0, red: 0, transparent: 0 };
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b, a] = pixels.subarray(i, i + 4) as unknown as number[];
        const key = `${r},${g},${b}`;
        if (a !== 255) counts.transparent++;
        else if (key === '0,0,0') counts.black++;
        else if (key === '245,246,243') counts.paper++;
        else if (key === '216,27,18') counts.red++;
      }
      const total = canvas.width * canvas.height;
      return {
        width: canvas.width,
        height: canvas.height,
        black: counts.black / total,
        paper: counts.paper / total,
        red: counts.red / total,
        transparent: counts.transparent,
      };
    },
    [data.toString('base64'), mime] as const,
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('the SVG holds exactly the shapes on screen', async ({ page }) => {
  await page.getByRole('button', { name: 'Loose halftone' }).click();
  await type(page, 'Layer A spacing value, units', '25');
  const { name, data } = await save(page, 'Save SVG');
  expect(name).toBe('moire-loose-halftone-edited.svg');
  await expect(page.getByRole('status')).toHaveText('Saved moire-loose-halftone-edited.svg.');

  const svg = data.toString('utf8');
  const exported = await page.evaluate((source) => {
    const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
    if (parsed.querySelector('parsererror')) throw new Error('Invalid SVG');
    return ['a', 'b'].map((id) => {
      const path = parsed.getElementById(`layer-${id}`);
      return {
        d: path?.getAttribute('d'),
        transform: path?.getAttribute('transform'),
        stroke: path?.getAttribute('stroke'),
        width: path?.getAttribute('stroke-width'),
        dash: path?.getAttribute('stroke-dasharray'),
      };
    });
  }, svg);
  expect(exported).toEqual([await layerAttributes(page, 'a'), await layerAttributes(page, 'b')]);
  expect(await inspect(page, data, 'image/svg+xml')).toMatchObject({ width: 1000, height: 1000 });
});

for (const size of [1000, 2000, 3000]) {
  test(`the PNG is ${size} pixels square and contains the artwork`, async ({ page }) => {
    await page.getByRole('button', { name: 'Loose halftone' }).click();
    const { name, data } = await save(page, 'Save PNG', size);
    expect(name).toBe('moire-loose-halftone.png');
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([size, size]);
    const image = await inspect(page, data, 'image/png');
    expect(image).toMatchObject({ width: size, height: size, transparent: 0 });
    // Dots 12 wide on a 24 grid cover pi/16 of the sheet. Red sits on top, so it is all visible.
    expect(image.red).toBeGreaterThan(0.15);
    expect(image.red).toBeLessThan(Math.PI / 16 + 0.005);
    expect(image.black).toBeGreaterThan(0.1);
    expect(image.black).toBeLessThan(image.red);
    expect(image.paper).toBeGreaterThan(0.5);
  });
}

test('extreme settings still export', async ({ page }) => {
  for (const layer of ['A', 'B']) {
    await page
      .getByRole('radiogroup', { name: `Layer ${layer} pattern` })
      .getByRole('radio', { name: 'Dots' })
      .click();
    await type(page, `Layer ${layer} spacing value, units`, '6');
    await type(page, `Layer ${layer} stroke value, units`, '0.5');
    await type(page, `Layer ${layer} shift x value, units`, '500');
    await type(page, `Layer ${layer} shift y value, units`, '-500');
  }
  const { data } = await save(page, 'Save PNG', 3000);
  expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([3000, 3000]);
  const svg = await save(page, 'Save SVG');
  expect(svg.data.length).toBeLessThan(50_000);
});

test('saving during drift captures the moving frame', async ({ page }) => {
  await page.getByRole('button', { name: 'Start drift' }).click();
  await page.waitForTimeout(500);
  const { name, data } = await save(page, 'Save SVG');
  expect(name).toBe('moire-three-degrees-edited.svg');
  await page.getByRole('button', { name: 'Reset' }).click();
  const still = await layerAttributes(page, 'b');
  const svg = data.toString('utf8');
  expect(svg).toContain(`transform="${still.transform}" d="`);
  expect(svg).not.toContain(`transform="${still.transform}" d="${still.d}"`);
  await expect(page.getByRole('button', { name: 'Start drift' })).toBeVisible();
});

test('a failed PNG is reported, and the page still works', async ({ page }) => {
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (callback) => callback(null);
  });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save PNG' }).click();
  await expect(page.getByRole('status')).toContainText('could not create the PNG');
  await save(page, 'Save SVG');
  await expect(page.getByRole('status')).toHaveText('Saved moire-three-degrees.svg.');
});
