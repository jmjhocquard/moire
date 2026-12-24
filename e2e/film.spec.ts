import type { FilmFormat, FilmRequest } from '../src/engine/film';
import { openEngine } from './engine';
import { expect, test } from './fixtures';

/**
 * Each file is made by the engine, then read again by other code, and its frames are compared with
 * the same moments drawn straight to a canvas.
 */
const WIDTH = 240;
const HEIGHT = 160;
const FPS = 10;
const SECONDS = 1.2;
const FRAMES = 12;

type Request = Partial<Omit<FilmRequest, 'composition'>> & { format: FilmFormat };

interface Made {
  bytes: number;
  type: string;
  progress: number[];
  /** Average difference to the frame that belongs there, and to the one half a cycle away. */
  close: number[];
  far: number[];
  /** Share of the pixels that have their color to within a few levels. */
  exact: number[];
  times: number[];
  size: number[];
  /** Difference between the first frame and the one after the last. */
  seam: number;
  /** Smallest and largest opacity in the first frame. */
  alpha: number[];
  names: string[];
  loops: number | null;
}

/** Runs in the page: make a film and measure what is in it. */
async function make({
  request,
  width,
  height,
  fps,
  seconds,
  frames,
}: {
  request: Request;
  width: number;
  height: number;
  fps: number;
  seconds: number;
  frames: number;
}): Promise<Made | null> {
  const e = window.engine;
  const start = e.STUDIES.find(({ id }) => id === 'kiln')?.composition;
  if (!start) throw new Error('No study');
  const wave = { shape: 'sine' as const, low: -100, high: 60, cycles: 1 };
  const composition = {
    ...start,
    ground: '#1a1033',
    a: { ...start.a, pitch: 130, tone: 'turns' as const, inks: ['#c8102e', '#f4efe4'] },
    motion: {
      ...e.EMPTY,
      duration: seconds,
      tracks: [{ path: 'form.amount', on: true, offset: 0, keys: [], wave }],
    },
  };
  const full = {
    width,
    height,
    fps,
    repeats: 1,
    quality: 'very-high' as const,
    clear: false,
    ...request,
    composition,
  };
  if (full.format === 'mp4' || full.format === 'webm') {
    if (!(await e.canFilm(full.format, full))) return null;
  }
  const progress: number[] = [];
  const { signal } = new AbortController();
  const blob = await e.film(full, (share) => progress.push(share), signal);

  const painter = e.createPainter(width, height, { samples: 3, clear: full.clear });
  const pixels = ({ canvas }: { canvas: HTMLCanvasElement }) =>
    (canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height).data;
  const wanted = async (i: number) => {
    await painter.draw(e.frameAt(composition, i, fps), composition, signal);
    return pixels(painter);
  };
  /** Colors where both are solid, so that opacity is measured apart. */
  const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if ((a[i + 3] as number) < 250 || (b[i + 3] as number) < 250) continue;
      for (let k = 0; k < 3; k++) sum += Math.abs((a[i + k] as number) - (b[i + k] as number));
      count += 3;
    }
    return sum / count;
  };

  const near = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      const gap = [0, 1, 2, 3].map((k) => Math.abs((a[i + k] as number) - (b[i + k] as number)));
      if (Math.max(...gap) <= 9) count++;
    }
    return (count * 4) / a.length;
  };

  const found: { data: Uint8ClampedArray; time: number }[] = [];
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const names: string[] = [];
  let loops: number | null = null;
  const keep = (image: CanvasImageSource, w: number, h: number, time: number) => {
    canvas.width = w;
    canvas.height = h;
    context.drawImage(image, 0, 0);
    found.push({ data: context.getImageData(0, 0, w, h).data, time });
  };
  if (full.format === 'png') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    // Walk the list of files at the end of the archive.
    let end = bytes.length - 22;
    while (view.getUint32(end, true) !== 0x06054b50) end--;
    let at = view.getUint32(end + 16, true);
    for (let i = 0; i < view.getUint16(end + 10, true); i++) {
      const length = view.getUint16(at + 28, true);
      const size = view.getUint32(at + 24, true);
      const local = view.getUint32(at + 42, true);
      names.push(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length)));
      const data = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const image = await createImageBitmap(new Blob([bytes.subarray(data, data + size)]));
      keep(image, image.width, image.height, i / fps);
      at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
  } else if (full.format === 'gif') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    const extension = text.indexOf('NETSCAPE2.0');
    loops = extension < 0 ? null : (bytes[extension + 13] as number);
    // The times come from the file itself, because WebKit reports them all as 0.
    const starts: number[] = [];
    let clock = 0;
    let at = 13 + ((bytes[10] as number) & 128 ? 3 << (((bytes[10] as number) & 7) + 1) : 0);
    const skip = () => {
      while (bytes[at]) at += (bytes[at] as number) + 1;
      at++;
    };
    while (bytes[at] !== 0x3b) {
      if (bytes[at] === 0x21) {
        if (bytes[at + 1] === 0xf9) {
          starts.push(clock / 100);
          clock += (bytes[at + 4] as number) + (bytes[at + 5] as number) * 256;
        }
        at += 2;
      } else {
        const flags = bytes[at + 9] as number;
        at += 11 + (flags & 128 ? 3 << ((flags & 7) + 1) : 0);
      }
      skip();
    }
    if (typeof ImageDecoder === 'undefined') return null;
    const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
    await decoder.completed;
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      keep(image, image.displayWidth, image.displayHeight, starts[i] as number);
      image.close();
    }
  } else {
    const input = new e.media.Input({
      source: new e.media.BlobSource(blob),
      formats: e.media.ALL_FORMATS,
    });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No video track');
    const sink = new e.media.CanvasSink(track, { alpha: true });
    for await (const { canvas: frame, timestamp } of sink.canvases()) {
      keep(frame, frame.width, frame.height, timestamp);
    }
  }
  const close: number[] = [];
  const far: number[] = [];
  const exact: number[] = [];
  for (const [i, { data }] of found.entries()) {
    const right = await wanted(i % frames);
    close.push(apart(data, right));
    exact.push(near(data, right));
    far.push(apart(data, await wanted((i + frames / 2) % frames)));
  }
  const seam = apart(await wanted(0), await wanted(frames));
  painter.dispose();
  const opacity = (found[0]?.data ?? []).filter((_, i) => i % 4 === 3);
  return {
    bytes: blob.size,
    type: blob.type,
    progress,
    close,
    far,
    exact,
    times: found.map(({ time }) => time),
    size: [canvas.width, canvas.height],
    seam,
    alpha: [Math.min(...opacity), Math.max(...opacity)],
    names,
    loops,
  };
}

const settings = { width: WIDTH, height: HEIGHT, fps: FPS, seconds: SECONDS, frames: FRAMES };

/** `error` is higher for videos, which hold color at half the resolution and so soften its edges. */
const CASES: { name: string; request: Request; runs?: number; error: number }[] = [
  { name: 'an MP4', request: { format: 'mp4' }, error: 12 },
  { name: 'an MP4 that runs twice', request: { format: 'mp4', repeats: 2 }, runs: 2, error: 12 },
  { name: 'a WebM', request: { format: 'webm' }, error: 12 },
  { name: 'a transparent WebM', request: { format: 'webm', clear: true }, error: 12 },
  { name: 'a GIF', request: { format: 'gif', repeats: 0 }, error: 6 },
  { name: 'a transparent GIF', request: { format: 'gif', repeats: 3, clear: true }, error: 8 },
  { name: 'a ZIP of PNG frames', request: { format: 'png' }, error: 0.01 },
  { name: 'a ZIP of transparent frames', request: { format: 'png', clear: true }, error: 0.6 },
];

for (const { name, request, runs = 1, error } of CASES) {
  test(`${name} holds every frame at its time, in its colors`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    await openEngine(page);
    const made = await page.evaluate(make, { request, ...settings });
    test.skip(made === null, 'This browser has no such encoder or decoder.');
    if (!made) return;
    if (process.env.REPORT) console.log(name, JSON.stringify({ ...made, progress: undefined }));
    expect(made.size).toEqual([WIDTH, HEIGHT]);
    expect(made.times).toHaveLength(FRAMES * runs);
    for (const [i, time] of made.times.entries()) expect(time).toBeCloseTo(i / FPS, 2);
    // WebKit on Linux makes the same small VP9 file whatever bitrate it is asked for, so there only
    // the right frame can be expected and not a sharp one. Its MP4 and GIF files are held to the rest.
    const rough = browserName === 'webkit' && request.format === 'webm';
    for (const [i, gap] of made.close.entries()) {
      expect(gap, `frame ${i}`).toBeLessThan(rough ? 25 : error);
      // Flat areas make up most of this artwork, and they show whether the colors are right.
      if (!rough) expect(made.exact[i], `frame ${i}`).toBeGreaterThan(0.6);
    }
    // The comparison can tell frames apart, except the two that look alike by symmetry.
    expect(Math.max(...made.far)).toBeGreaterThan(20);
    expect(made.seam).toBeLessThan(0.5);
    expect(made.progress.at(-1)).toBe(1);
    expect(made.alpha).toEqual(request.clear ? [0, 255] : [255, 255]);
    if (request.format === 'gif') expect(made.loops).toBe(request.repeats === 0 ? 0 : 2);
    if (request.format === 'png') {
      expect(made.names[0]).toBe('frame-0001.png');
      expect(made.names).toHaveLength(FRAMES);
    }
  });
}

test('leaving the background out changes nothing where ink covers it', async ({ page }) => {
  test.setTimeout(90_000);
  await openEngine(page);
  const worst = await page.evaluate(async () => {
    const e = window.engine;
    const { signal } = new AbortController();
    const gaps: [string, number][] = [];
    for (const { id, composition } of e.STUDIES) {
      const draw = async (clear: boolean) => {
        const painter = e.createPainter(120, 90, { samples: 3, clear });
        await painter.draw(composition, composition, signal);
        const page = document.createElement('canvas');
        page.width = 120;
        page.height = 90;
        const context = page.getContext('2d') as CanvasRenderingContext2D;
        context.fillStyle = composition.ground;
        context.fillRect(0, 0, 120, 90);
        context.drawImage(painter.canvas, 0, 0);
        painter.dispose();
        return context.getImageData(0, 0, 120, 90).data;
      };
      // Other blends need the ground to act on, so they are meant to differ.
      if (gaps.length > 9) break;
      const plates = e.PLATE_IDS.filter((name) => composition[name].on);
      if (plates.some((name) => composition[name].blend !== 'cover')) continue;
      const [a, b] = [await draw(false), await draw(true)];
      gaps.push([id, a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] as number)), 0) / a.length]);
    }
    return gaps.sort((p, q) => q[1] - p[1]);
  });
  expect(worst.length).toBeGreaterThan(8);
  for (const [id, gap] of worst) expect(gap, id).toBeLessThan(1);
});

test('a film can be stopped, and one that is too long is refused', async ({ page }) => {
  await openEngine(page);
  const outcome = await page.evaluate(async () => {
    const e = window.engine;
    const base = e.STUDIES[0]?.composition;
    if (!base) throw new Error('No study');
    const wave = { shape: 'sine' as const, low: 0, high: 60, cycles: 1 };
    const tracks = [{ path: 'form.amount', on: true, offset: 0, keys: [], wave }];
    const composition = { ...base, motion: { ...e.EMPTY, duration: 60, tracks } };
    const common = { composition, width: 160, height: 120, repeats: 1, quality: 'high' as const };
    const results: string[] = [];
    for (const format of ['gif', 'png'] as const) {
      const controller = new AbortController();
      let calls = 0;
      const stop = () => {
        if (++calls === 3) controller.abort();
      };
      const request = { ...common, format, fps: 10, clear: false };
      await e.film(request, stop, controller.signal).then(
        () => results.push('finished'),
        (error: Error) => results.push(`${error.name} after ${calls}`),
      );
    }
    const late = new AbortController();
    const short = { ...composition, motion: { ...composition.motion, duration: 1 } };
    await e
      .film(
        { ...common, composition: short, format: 'gif', fps: 10, clear: false },
        (share) => share === 1 && late.abort(),
        late.signal,
      )
      .then(
        () => results.push('saved after all'),
        () => results.push('canceled at the end'),
      );
    const long = { ...common, format: 'gif' as const, fps: 50, clear: false };
    await e
      .film(long, () => {}, new AbortController().signal)
      .catch((error: Error) => {
        results.push(error.message);
      });
    return results;
  });
  expect(outcome).toEqual([
    'AbortError after 3',
    'AbortError after 3',
    'canceled at the end',
    'That is 3000 frames, and this format takes up to 900. Use fewer a second, or a shorter motion.',
  ]);
});

test('a GIF keeps a color that only shows for a moment', async ({ page }) => {
  await openEngine(page);
  const reddest = await page.evaluate(async () => {
    const e = window.engine;
    const base = e.STUDIES[0]?.composition;
    if (!base) throw new Error('No study');
    const found: number[] = [];
    for (const cycles of [4, 5, 10]) {
      const wave = { shape: 'sine' as const, low: '#101010', high: '#ff2000', cycles };
      const tracks = [{ path: 'ground', on: true, offset: 0, keys: [], wave }];
      const composition = {
        ...base,
        a: { ...base.a, weight: 5, inks: ['#ffffff'] },
        motion: { ...e.EMPTY, duration: 6, tracks },
      };
      const request = { composition, format: 'gif' as const, width: 64, height: 48 };
      const blob = await e.film(
        { ...request, fps: 10, repeats: 0, quality: 'high', clear: false },
        () => {},
        new AbortController().signal,
      );
      const bytes = new Uint8Array(await blob.arrayBuffer());
      // The table of colors follows the first thirteen bytes.
      const count = 2 << ((bytes[10] as number) & 7);
      let most = 0;
      for (let i = 0; i < count; i++) {
        const [r, g, b] = bytes.subarray(13 + i * 3, 16 + i * 3) as unknown as number[];
        if ((g as number) < 60 && (b as number) < 30) most = Math.max(most, r as number);
      }
      found.push(most);
    }
    return found;
  });
  for (const red of reddest) expect(red).toBeGreaterThan(235);
});

test('a film is made at full speed in a tab out of sight', async ({ page }) => {
  await page.addInitScript(() => {
    // What browsers do to a hidden tab: timers wait a second at least.
    Object.defineProperty(Document.prototype, 'hidden', { get: () => true });
    const wait = window.setTimeout;
    window.setTimeout = ((act: TimerHandler, ms = 0, ...rest: unknown[]) =>
      wait(act, Math.max(1000, ms), ...rest)) as typeof window.setTimeout;
  });
  await openEngine(page);
  const { seconds, frames } = await page.evaluate(async () => {
    const e = window.engine;
    const base = e.STUDIES[0]?.composition;
    if (!base) throw new Error('No study');
    const wave = { shape: 'sine' as const, low: 0, high: 60, cycles: 1 };
    const tracks = [{ path: 'form.amount', on: true, offset: 0, keys: [], wave }];
    const composition = { ...base, motion: { ...e.EMPTY, duration: 3, tracks } };
    const size = { width: 160, height: 120, repeats: 1, quality: 'high' as const, clear: false };
    let frames = 0;
    const from = performance.now();
    await e.film(
      { ...size, composition, format: 'gif', fps: 20 },
      () => frames++,
      new AbortController().signal,
    );
    return { seconds: (performance.now() - from) / 1000, frames };
  });
  expect(frames).toBeGreaterThan(50);
  // At a second for each frame this would take a minute.
  expect(seconds).toBeLessThan(20);
});
