import { type Composition, SHEET } from './composition';
import { centered, createRenderer } from './renderer';
import { buildScene } from './resolve';
import type { TraceRequest } from './trace.worker';

export const PNG_SIZES = [1000, 2000, 3000] as const;
export type PngSize = (typeof PNG_SIZES)[number];

/** Sides of the smallest and largest tile, in pixels, and the time one should take. */
const MIN_TILE = 160;
const MAX_TILE = 500;
const TILE_MS = 150;
const SAMPLES = 4;

let worker: Worker | undefined;
let requests = 0;

/** Trace the artwork as SVG, away from the main thread. `ratio` is width divided by height. */
export function traceSvg(composition: Composition, ratio: number, title: string): Promise<string> {
  worker ??= new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' });
  const active = worker;
  const id = ++requests;
  const request: TraceRequest = {
    id,
    scene: buildScene(composition),
    width: Math.round(SHEET * Math.max(1, ratio)),
    height: Math.round(SHEET * Math.max(1, 1 / ratio)),
    title,
  };
  return new Promise((resolve, reject) => {
    const settle = (finish: () => void) => {
      active.removeEventListener('message', receive);
      active.removeEventListener('error', fail);
      finish();
    };
    const receive = ({ data }: MessageEvent<{ id: number; svg: string }>) => {
      if (data.id === id) settle(() => resolve(data.svg));
    };
    const fail = (event: ErrorEvent) => {
      worker = undefined;
      settle(() => reject(new Error(event.message || 'Tracing failed')));
    };
    active.addEventListener('message', receive);
    active.addEventListener('error', fail);
    active.postMessage(request);
  });
}

export const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });

/** Draw an SVG onto a canvas. */
export async function drawSvg(
  context: CanvasRenderingContext2D,
  svg: string,
  width: number,
  height: number,
): Promise<void> {
  const url = URL.createObjectURL(svgBlob(svg));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.drawImage(image, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function pixelsFor(longest: number, ratio: number): { width: number; height: number } {
  return {
    width: Math.round(longest * Math.min(1, ratio)),
    height: Math.round(longest * Math.min(1, 1 / ratio)),
  };
}

/** Draw the artwork at full size, in tiles sized so that the page keeps responding. */
export async function pngBlob(
  composition: Composition,
  longest: PngSize,
  ratio: number,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const { width, height } = pixelsFor(longest, ratio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');

  const tile = document.createElement('canvas');
  tile.width = MAX_TILE;
  tile.height = MAX_TILE;
  const renderer = createRenderer(tile);
  if (renderer) {
    const scene = buildScene(composition);
    const view = centered(width, height, SAMPLES);
    try {
      await renderer.prepare(scene, SAMPLES);
      let side = MIN_TILE;
      for (let y = 0; y < height; ) {
        const h = Math.min(side, height - y);
        const started = performance.now();
        for (let x = 0; x < width; x += side) {
          renderer.draw(scene, view, x, y, side);
          await renderer.finished();
          signal.throwIfAborted();
          if (renderer.isLost()) throw new Error('The drawing context was lost');
          const w = Math.min(side, width - x);
          context.drawImage(tile, 0, MAX_TILE - h, w, h, x, y, w, h);
          onProgress((y * width + (x + w) * h) / (width * height));
        }
        y += h;
        // Nothing else reaches the screen during a tile, so a slow machine gets smaller ones.
        const spent = (performance.now() - started) / Math.ceil(width / side);
        const next = side * Math.min(3, Math.sqrt(TILE_MS / spent));
        side = Math.round(Math.min(MAX_TILE, Math.max(MIN_TILE, next)));
      }
    } finally {
      renderer.dispose(true);
    }
  } else {
    await drawSvg(context, await traceSvg(composition, ratio, ''), width, height);
    signal.throwIfAborted();
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('Empty PNG'))), 'image/png');
  });
  signal.throwIfAborted();
  return blob;
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Give the browser time to start reading before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
