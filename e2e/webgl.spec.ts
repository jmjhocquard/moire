import { expect, test } from './fixtures';

/** What each browser draws with. Without WebGL 2, the app traces pictures instead. */
test('the browser draws with WebGL 2', async ({ page, browserName }) => {
  await page.goto('./');
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const names = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && String(gl.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  });
  console.log(`${browserName} draws with ${renderer}`);
  expect(renderer).toBeTruthy();
});
