// Measures how fast Moiré draws, plays and answers. Run `pnpm build` first, then
//   node scripts/benchmark.mjs [frames] [using] [saving]
// It draws without a graphics card, as most headless browsers do. To use a graphics card, set
// MOIRE_LAUNCH to the launch options that Playwright needs for it, as JSON.
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';

const port = 4362;
const address = `http://localhost:${port}/moire/`;
const server = await preview({ preview: { port, strictPort: true } });
const browser = await chromium.launch(JSON.parse(process.env.MOIRE_LAUNCH ?? '{}'));
const open = () => browser.newPage({ viewport: { width: 1440, height: 900 } });

const [bundle] = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, lib: { entry: 'e2e/engine-entry.ts', formats: ['iife'], name: 'engine' } },
});

/** An empty page with the engine on it. */
async function engine() {
  const page = await open();
  await page.route('**/blank.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Engine</title>' }),
  );
  await page.goto(`${address}blank.html`);
  await page.addScriptTag({ content: `${bundle.output[0].code}\nwindow.engine = engine;` });
  return page;
}

/** Single frames, each forced to finish by reading a pixel. */
async function frames() {
  const page = await engine();
  const { card, times, plates } = await page.evaluate(async () => {
    const e = window.engine;
    const canvas = document.createElement('canvas');
    const [width, height] = [896, 715];
    Object.assign(canvas, { width, height });
    const renderer = e.createRenderer(canvas);
    const gl = canvas.getContext('webgl2');
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    const card = gl.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    const slow = /swiftshader|llvmpipe/i.test(card);
    const samples = slow ? 1 : 3;
    const pixel = new Uint8Array(4);
    const time = async (composition) => {
      const scene = e.buildScene(composition, composition);
      await renderer.prepare(scene, samples);
      const all = [];
      for (let i = 0; i < (slow ? 4 : 15); i++) {
        const from = performance.now();
        renderer.draw(scene, e.centered(width, height, samples));
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        all.push(performance.now() - from);
      }
      return Math.min(...all);
    };
    const times = [];
    // Without a graphics card, compiling a shader takes far longer than drawing with it.
    const chosen = e.STUDIES.filter((_, i) => !slow || i % 6 === 0);
    for (const { name, composition } of chosen) times.push([name, await time(composition)]);
    const three = e.STUDIES.find(({ composition: c }) => c.a.on && c.b.on && c.c.on).composition;
    const plates = [
      await time({ ...three, b: { ...three.b, on: false }, c: { ...three.c, on: false } }),
    ];
    plates.push(await time({ ...three, c: { ...three.c, on: false } }), await time(three));
    return { card, times, plates };
  });
  times.sort((a, b) => a[1] - b[1]);
  const show = ([name, ms]) => `${name} ${ms.toFixed(1)} ms`;
  console.log(card);
  console.log(
    `one frame of 896 × 715: fastest ${show(times[0])}, median ${show(times[times.length >> 1])}, slowest ${show(times.at(-1))}`,
  );
  console.log(`one, two and three plates: ${plates.map((ms) => ms.toFixed(1)).join(', ')} ms`);
  await page.close();
}

/** Loading, playing, and the time from a click to the next frame. */
async function using() {
  const page = await open();
  const from = Date.now();
  await page.goto(`${address}#free-fall`);
  await page.locator('canvas[data-settled]').waitFor({ timeout: 60_000 });
  console.log(`drawn ${((Date.now() - from) / 1000).toFixed(1)} s after opening`);
  await page.evaluate(() => {
    window.drawings = 0;
    const { prototype } = WebGL2RenderingContext;
    const { drawArrays, blitFramebuffer } = prototype;
    // A picture made in strips counts once, when it is copied to the screen.
    prototype.drawArrays = function (...args) {
      if (!this.isEnabled(this.SCISSOR_TEST)) window.drawings++;
      return drawArrays.apply(this, args);
    };
    prototype.blitFramebuffer = function (...args) {
      window.drawings++;
      return blitFramebuffer.apply(this, args);
    };
    document.addEventListener(
      'click',
      () => {
        const pressed = performance.now();
        requestAnimationFrame(() =>
          setTimeout(() => window.waits.push(performance.now() - pressed)),
        );
      },
      true,
    );
    window.waits = [];
  });
  for (const name of ['Free fall', 'Turning glass', 'Origami', 'Last light']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1500);
    const rate = await page.evaluate(async () => {
      window.drawings = 0;
      const start = performance.now();
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return (window.drawings * 1000) / (performance.now() - start);
    });
    console.log(`playing ${name}: ${rate.toFixed(0)} pictures a second`);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
  }
  const waits = (await page.evaluate(() => window.waits)).sort((a, b) => a - b);
  console.log(
    `a click shows after ${waits[waits.length >> 1].toFixed(0)} ms, at worst ${waits.at(-1).toFixed(0)} ms`,
  );
  const session = await page.context().newCDPSession(page);
  await session.send('HeapProfiler.collectGarbage');
  const { usedSize } = await session.send('Runtime.getHeapUsage');
  console.log(`the page holds ${(usedSize / 1e6).toFixed(0)} MB of JavaScript objects`);
  await page.close();
}

/** Files, made one after another from a moving study. */
async function saving() {
  const page = await engine();
  const results = await page.evaluate(async () => {
    const e = window.engine;
    const { composition } = e.STUDIES.find(({ id }) => id === 'free-fall');
    const short = { ...composition, motion: { ...composition.motion, duration: 1 } };
    const { signal } = new AbortController();
    const found = [];
    const time = async (name, make) => {
      const from = performance.now();
      const blob = await make();
      const seconds = ((performance.now() - from) / 1000).toFixed(1);
      found.push(`${name}: ${seconds} s, ${(blob.size / 1000).toFixed(0)} kB`);
    };
    await time('PNG of 3000 × 3000', async () => {
      const painter = e.createPainter(3000, 3000, { samples: 4, clear: false });
      await painter.draw(composition, composition, signal);
      const blob = await painter.toPng();
      painter.dispose();
      return blob;
    });
    const film = (format, side, fps) => async () =>
      e.film(
        {
          ...{ composition: short, format, width: side, height: side, fps },
          ...{ repeats: 1, quality: 'high', clear: false },
        },
        () => {},
        signal,
      );
    for (const [format, side, fps] of [
      ['mp4', 720, 24],
      ['webm', 720, 24],
      ['gif', 480, 25],
      ['png', 1000, 24],
    ]) {
      const name = `${format}, ${fps} frames of ${side} × ${side}`;
      await time(name, film(format, side, fps)).catch((error) =>
        found.push(`${name}: ${error.message}`),
      );
    }
    return found;
  });
  console.log(results.join('\n'));
  await page.close();
}

const parts = { frames, using, saving };
const wanted = process.argv.slice(2);
for (const [name, measure] of Object.entries(parts)) {
  if (wanted.length === 0 || wanted.includes(name)) await measure();
}
await browser.close();
await server.close();
