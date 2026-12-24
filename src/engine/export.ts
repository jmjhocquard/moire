import { type Composition, SHEET } from './composition';
import { centered, createRenderer, type Renderer } from './renderer';
import { buildScene, type Scene } from './resolve';
import type { TraceRequest } from './trace.worker';

export const PNG_SIZES = [1000, 2000, 3000] as const;
export type PngSize = (typeof PNG_SIZES)[number];

/** Sides of the smallest and largest tile, in pixels, and the time one should take. */
const MIN_TILE = 160;
const MAX_TILE = 2048;
const TILE_MS = 150;
const PICTURE_SAMPLES = 4;
/**
 * Sides are multiples of 16. Graphics cards shade pixels in pairs, so tiles of odd sizes would make
 * the picture depend on how fast it was drawn.
 */
const whole = (side: number) => Math.ceil(side / 16) * 16;

let worker: Worker | undefined;
let requests = 0;

/** Trace the artwork as SVG, away from the main thread. `ratio` is width divided by height. */
export function traceSvg(
  composition: Composition,
  ratio: number,
  title: string,
  rest: Composition = composition,
): Promise<string> {
  worker ??= new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' });
  const active = worker;
  const id = ++requests;
  const request: TraceRequest = {
    id,
    scene: buildScene(composition, rest),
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
      active.terminate();
      if (worker === active) worker = undefined;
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

/** A canvas to draw at full size on, in tiles sized so that the page keeps responding. */
export interface Painter {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  /**
   * Replace the picture. `rest` is the artwork without its motion, when `composition` is a frame of
   * an animation. Stops at `signal`, and then throws the reason.
   */
  draw(
    composition: Composition,
    rest: Composition,
    signal: AbortSignal,
    onProgress?: (share: number) => void,
  ): Promise<void>;
  toPng(): Promise<Blob>;
  dispose(): void;
}

interface PainterOptions {
  samples: number;
  /** Leave the background transparent. */
  clear: boolean;
}

export function createPainter(
  width: number,
  height: number,
  { samples, clear }: PainterOptions,
): Painter {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available');

  const most = whole(Math.min(MAX_TILE, Math.max(width, height)));
  const tile = document.createElement('canvas');
  tile.width = most;
  tile.height = most;
  const renderer = createRenderer(tile, true, clear);
  let side = Math.min(MIN_TILE, most);

  async function drawTiles(
    active: Renderer,
    scene: Scene,
    signal: AbortSignal,
    onProgress?: (share: number) => void,
  ) {
    const target = context as CanvasRenderingContext2D;
    const view = centered(width, height, samples);
    await active.prepare(scene, samples);
    target.clearRect(0, 0, width, height);
    for (let y = 0; y < height; ) {
      const h = Math.min(side, height - y);
      const started = performance.now();
      for (let x = 0; x < width; x += side) {
        active.draw(scene, view, x, y, side);
        await active.finished();
        signal.throwIfAborted();
        if (active.isLost()) throw new Error('The drawing context was lost');
        const w = Math.min(side, width - x);
        target.drawImage(tile, 0, most - h, w, h, x, y, w, h);
        onProgress?.((y * width + (x + w) * h) / (width * height));
      }
      y += h;
      // Nothing else reaches the screen during a tile, so a slow machine gets smaller ones.
      const spent = (performance.now() - started) / Math.ceil(width / side);
      const next = side * Math.min(3, Math.sqrt(TILE_MS / spent));
      side = whole(Math.min(most, Math.max(MIN_TILE, next)));
    }
  }

  return {
    canvas,
    context,
    async draw(composition, rest, signal, onProgress) {
      if (renderer) {
        await drawTiles(renderer, buildScene(composition, rest), signal, onProgress);
        return;
      }
      if (clear) throw new Error('Leaving the background out needs WebGL 2');
      const svg = await traceSvg(composition, width / height, '', rest);
      signal.throwIfAborted();
      await drawSvg(context, svg, width, height);
      signal.throwIfAborted();
    },
    toPng: () =>
      new Promise((resolve, reject) => {
        canvas.toBlob(
          (made) => (made ? resolve(made) : reject(new Error('Empty PNG'))),
          'image/png',
        );
      }),
    dispose: () => renderer?.dispose(true),
  };
}

export interface PngRequest {
  composition: Composition;
  /** The artwork without its motion, when a frame of an animation is saved. */
  rest?: Composition;
  longest: PngSize;
  /** Width divided by height. */
  ratio: number;
  /** Leave the background transparent. */
  clear?: boolean;
}

export async function pngBlob(
  { composition, rest = composition, longest, ratio, clear = false }: PngRequest,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const { width, height } = pixelsFor(longest, ratio);
  const painter = createPainter(width, height, { samples: PICTURE_SAMPLES, clear });
  try {
    await painter.draw(composition, rest, signal, onProgress);
    const blob = await painter.toPng();
    signal.throwIfAborted();
    return blob;
  } finally {
    painter.dispose();
  }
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
