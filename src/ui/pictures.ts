import type { Composition } from '../engine/composition';
import type { Frame } from '../engine/paint';
import type { PictureRequest } from '../engine/picture.worker';
import { buildScene } from '../engine/resolve';
import { evaluate } from '../engine/timeline';

interface Job extends PictureRequest {
  wanted(): boolean;
  resolve(pixels: Uint8ClampedArray<ArrayBuffer> | null): void;
  reject(error: Error): void;
}

/**
 * Small pictures are drawn one at a time by a worker, which needs no graphics card and never holds
 * up the page or the artwork.
 */
let worker: Worker | undefined;
let current: Job | undefined;
const queue: Job[] = [];

function next(): void {
  if (current) return;
  let job = queue.shift();
  while (job && !job.wanted()) {
    job.resolve(null);
    job = queue.shift();
  }
  if (!job) return;
  current = job;
  start().postMessage({ scene: job.scene, frame: job.frame } satisfies PictureRequest);
}

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../engine/picture.worker.ts', import.meta.url), { type: 'module' });
  const finish = (act: (job: Job) => void) => {
    const done = current;
    current = undefined;
    if (done) act(done);
    next();
  };
  worker.onmessage = ({ data }: MessageEvent<Uint8ClampedArray<ArrayBuffer>>) =>
    finish((job) => job.resolve(data));
  worker.onerror = (event) => {
    worker?.terminate();
    worker = undefined;
    finish((job) => job.reject(new Error(event.message || 'The picture could not be drawn')));
  };
  return worker;
}

const pixelsFor = (
  composition: Composition,
  position: number,
  frame: Frame,
  wanted: () => boolean,
): Promise<Uint8ClampedArray<ArrayBuffer> | null> =>
  new Promise((resolve, reject) => {
    const scene = buildScene(evaluate(composition, position), composition);
    queue.push({ scene, frame, wanted, resolve, reject });
    next();
  });

/**
 * Draw a composition onto a small canvas. Returns false if it was no longer `wanted` when its turn
 * came.
 */
export async function drawPicture(
  target: HTMLCanvasElement,
  composition: Composition,
  { zoom, position }: { zoom: number; position: number },
  wanted: () => boolean,
): Promise<boolean> {
  const { width, height } = target;
  // Pixels on dense screens are too small for anyone to see how smooth each one is.
  const samples = width > 120 ? 2 : 3;
  const frame = { width, height, zoom, samples };
  const pixels = await pixelsFor(composition, position, frame, wanted);
  if (!pixels || !wanted()) return false;
  target.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0);
  return true;
}
