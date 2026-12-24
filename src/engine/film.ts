import type { Composition } from './composition';
import { createPainter, type Painter } from './export';
import { frameAt, framesOf } from './motion';
import type { Motion } from './timeline';

/**
 * Animations as files. Each frame is worked out from its number alone, so a file is the same however
 * long it takes to make. The encoders load only when an animation is saved.
 */

export const FILM_FORMATS = ['mp4', 'webm', 'gif', 'png'] as const;
export type FilmFormat = (typeof FILM_FORMATS)[number];
export type FilmQuality = 'medium' | 'high' | 'very-high';

interface Limits {
  /** Longest sides, in pixels. */
  sizes: readonly number[];
  /** Frames a second. A GIF counts in hundredths of a second, so only some rates are exact. */
  rates: readonly number[];
  /** What a browser can be expected to hold in memory. */
  frames: number;
  clear: boolean;
}

export const FILM_LIMITS: Record<FilmFormat, Limits> = {
  mp4: { sizes: [720, 1080, 1920, 3840], rates: [24, 25, 30, 50, 60], frames: 7200, clear: false },
  webm: { sizes: [720, 1080, 1920, 3840], rates: [24, 25, 30, 50, 60], frames: 7200, clear: true },
  gif: { sizes: [320, 480, 640, 800], rates: [10, 20, 25, 50], frames: 900, clear: true },
  png: { sizes: [1000, 2000, 3000, 4000], rates: [24, 25, 30, 50, 60], frames: 1800, clear: true },
};

export interface FilmRequest {
  composition: Composition;
  format: FilmFormat;
  width: number;
  height: number;
  fps: number;
  /** Times a video runs through, and times a GIF does before it stops, where 0 is forever. */
  repeats: number;
  quality: FilmQuality;
  /** Leave the background out. */
  clear: boolean;
}

/** Sides for a film. Video codecs store color for pairs of pixels, so both have to be even. */
export function filmSize(longest: number, ratio: number): { width: number; height: number } {
  const even = (side: number) => Math.max(2, Math.round(side / 2) * 2);
  return {
    width: even(longest * Math.min(1, ratio)),
    height: even(longest * Math.min(1, 1 / ratio)),
  };
}

/** How many different frames there are, and how many the file will hold. */
export function filmFrames({ motion }: Composition, format: FilmFormat, fps: number, repeats = 1) {
  const once = motion ? framesOf(motion as Motion, fps) : 1;
  const isVideo = format === 'mp4' || format === 'webm';
  return { once, all: once * (isVideo ? Math.max(1, repeats) : 1) };
}

const SAMPLES = 3;

/**
 * Bits for each frame, for each pixel along the side of a square of the same area. This artwork is
 * all hard edges, whose length grows with the side of the picture and not with its area. With the
 * usual rates by area, small videos smear more with every frame.
 */
const BITS: Record<FilmQuality, number> = { medium: 130, high: 340, 'very-high': 750 };

/** Bits a second. Slower films move further from frame to frame, so below 24 they save nothing. */
export const bitrateFor = ({
  width,
  height,
  fps,
  quality,
}: Pick<FilmRequest, 'width' | 'height' | 'fps' | 'quality'>) =>
  Math.round(BITS[quality] * Math.sqrt(width * height) * Math.max(24, fps));

/** An error with a message for the person who saves. */
export class FilmError extends Error {}

type Progress = (share: number) => void;

interface Job extends FilmRequest {
  painter: Painter;
  signal: AbortSignal;
  onProgress: Progress;
}

/** Draw frame `i` of the period into the canvas of the painter. */
const drawFrame = ({ composition, fps, painter, signal }: Job, i: number) =>
  painter.draw(frameAt(composition, i, fps), composition, signal);

/** Top-down RGBA as the planes that video codecs expect, in the colors of BT.709. */
export function toI420(rgba: Uint8ClampedArray, width: number, height: number) {
  const out = new Uint8Array((width * height * 3) / 2);
  const u = width * height;
  const v = u + u / 4;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      let cb = 0;
      let cr = 0;
      for (let k = 0; k < 4; k++) {
        const at = (y + (k >> 1)) * width + x + (k & 1);
        const r = rgba[at * 4] as number;
        const g = rgba[at * 4 + 1] as number;
        const b = rgba[at * 4 + 2] as number;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        out[at] = Math.round(16 + (luma * 219) / 255);
        cb += (b - luma) / 1.8556;
        cr += (r - luma) / 1.5748;
      }
      const pair = ((y / 2) * width) / 2 + x / 2;
      out[u + pair] = Math.round(128 + ((cb / 4) * 224) / 255);
      out[v + pair] = Math.round(128 + ((cr / 4) * 224) / 255);
    }
  }
  return out;
}

const pixelsOf = ({ canvas, context }: Painter) =>
  context.getImageData(0, 0, canvas.width, canvas.height).data;

/** Whether this browser can make a video of this size. It never falls back to another codec. */
export async function canFilm(
  format: 'mp4' | 'webm',
  size: Pick<FilmRequest, 'width' | 'height' | 'fps' | 'quality'>,
): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  const { canEncodeVideo, Quality } = await import('mediabunny');
  return canEncodeVideo(format === 'mp4' ? 'avc' : 'vp9', {
    width: size.width,
    height: size.height,
    quality: new Quality({ bitrate: bitrateFor(size) }),
    frameRate: size.fps,
  });
}

async function video(job: Job): Promise<Blob> {
  const { format, width, height, fps, clear, repeats, painter, signal, onProgress } = job;
  const media = await import('mediabunny');
  if (!(await canFilm(format as 'mp4' | 'webm', job))) {
    const name = format === 'mp4' ? 'MP4 (H.264)' : 'WebM (VP9)';
    throw new FilmError(
      `This browser cannot make ${name} at ${width} × ${height}. Try a smaller size or another format.`,
    );
  }
  const target = new media.BufferTarget();
  const output = new media.Output({
    format:
      format === 'mp4'
        ? new media.Mp4OutputFormat({ fastStart: 'in-memory' })
        : new media.WebMOutputFormat(),
    target,
  });
  const config = {
    codec: format === 'mp4' ? ('avc' as const) : ('vp9' as const),
    quality: new media.Quality({ bitrate: bitrateFor(job) }),
    keyFrameInterval: 2,
  };
  const { once, all } = filmFrames(job.composition, format, fps, repeats);
  // Browsers disagree on how to turn canvas colors into video colors, so do it here. Those planes
  // have no room for transparency, which leaves it to the browser.
  const canvasSource = clear
    ? new media.CanvasSource(painter.canvas, { ...config, alpha: 'keep' })
    : null;
  const source = canvasSource ?? new media.VideoSampleSource(config);
  output.addVideoTrack(source, { frameRate: fps });
  try {
    await output.start();
    for (let i = 0; i < all; i++) {
      await drawFrame(job, i % once);
      if (canvasSource) await canvasSource.add(i / fps, 1 / fps);
      else {
        const sample = new media.VideoSample(toI420(pixelsOf(painter), width, height), {
          format: 'I420',
          codedWidth: width,
          codedHeight: height,
          timestamp: i / fps,
          duration: 1 / fps,
          colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
        });
        await (source as InstanceType<typeof media.VideoSampleSource>).add(sample);
        sample.close();
      }
      signal.throwIfAborted();
      onProgress((i + 1) / all);
    }
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  }
  if (!target.buffer) throw new Error('The encoder returned nothing');
  return new Blob([target.buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
}

/** Pixels that a GIF shows, without the ones it leaves clear. */
function opaque(pixels: Uint8ClampedArray): Uint8ClampedArray {
  const kept = new Uint8ClampedArray(pixels.length);
  let end = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] as number) < 128) continue;
    kept.set(pixels.subarray(i, i + 4), end);
    kept[end + 3] = 255;
    end += 4;
  }
  return kept.subarray(0, end);
}

async function gif(job: Job): Promise<Blob> {
  const { width, height, fps, clear, repeats, painter, signal, onProgress } = job;
  const { applyPalette, GIFEncoder, quantize } = await import('gifenc');
  const { once } = filmFrames(job.composition, 'gif', fps);
  // One palette for all frames. A palette for each would make flat colors flicker.
  const looks = [...new Set([0, 0.2, 0.4, 0.6, 0.8].map((share) => Math.floor(share * once)))];
  const samples: Uint8ClampedArray[] = [];
  for (const i of looks) {
    await drawFrame(job, i);
    samples.push(opaque(pixelsOf(painter)));
  }
  const sample = new Uint8ClampedArray(samples.reduce((sum, { length }) => sum + length, 0));
  let filled = 0;
  for (const part of samples) {
    sample.set(part, filled);
    filled += part.length;
  }
  const palette = sample.length ? quantize(sample, clear ? 255 : 256) : [[0, 0, 0]];
  const empty = palette.length;
  const whole = clear ? [...palette, [0, 0, 0]] : palette;

  const encoder = GIFEncoder();
  let written = 0;
  for (let i = 0; i < once; i++) {
    await drawFrame(job, i);
    const pixels = pixelsOf(painter);
    const index = applyPalette(pixels, palette);
    if (clear) {
      for (let k = 0; k < index.length; k++) {
        if ((pixels[k * 4 + 3] as number) < 128) index[k] = empty;
      }
    }
    // Counted from the start, so that rounding never adds up.
    const end = Math.round(((i + 1) * 100) / fps);
    encoder.writeFrame(index, width, height, {
      palette: i === 0 ? whole : undefined,
      delay: (end - written) * 10,
      // The format counts repeats after the first run.
      repeat: repeats === 0 ? 0 : repeats === 1 ? -1 : repeats - 1,
      ...(clear && { transparent: true, transparentIndex: empty, dispose: 2 }),
    });
    written = end;
    signal.throwIfAborted();
    onProgress((i + 1) / once);
  }
  encoder.finish();
  return new Blob([encoder.bytes()], { type: 'image/gif' });
}

async function pictures(job: Job): Promise<Blob> {
  const { fps, painter, signal, onProgress } = job;
  const { makeZip } = await import('client-zip');
  const { once } = filmFrames(job.composition, 'png', fps);
  const digits = Math.max(4, `${once}`.length);
  // The same artwork gives the same file, so it does not carry the time it was made.
  const lastModified = new Date(2000, 0, 1);
  async function* frames() {
    for (let i = 0; i < once; i++) {
      await drawFrame(job, i);
      const input = await painter.toPng();
      signal.throwIfAborted();
      onProgress((i + 1) / once);
      yield { name: `frame-${String(i + 1).padStart(digits, '0')}.png`, input, lastModified };
    }
  }
  // Read by hand, because a browser that collects the stream itself hides why it failed.
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const reader = makeZip(frames()).getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    parts.push(next.value as Uint8Array<ArrayBuffer>);
  }
  return new Blob(parts, { type: 'application/zip' });
}

/** Make an animation. It stops at `signal` and then throws the reason. */
export async function film(
  request: FilmRequest,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<Blob> {
  const { width, height, clear, format, composition, fps, repeats } = request;
  const { frames } = FILM_LIMITS[format];
  const { all } = filmFrames(composition, format, fps, repeats);
  if (all > frames) {
    throw new FilmError(`That is ${all} frames, and this format takes ${frames}. Make it shorter.`);
  }
  const painter = createPainter(width, height, { samples: SAMPLES, clear });
  try {
    const job: Job = { ...request, painter, signal, onProgress };
    if (format === 'gif') return await gif(job);
    return format === 'png' ? await pictures(job) : await video(job);
  } finally {
    painter.dispose();
  }
}
