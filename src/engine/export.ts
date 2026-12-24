import type { Settings } from './settings';
import { toSvg } from './svg';

export const PNG_SIZES = [1000, 2000, 3000] as const;
export type PngSize = (typeof PNG_SIZES)[number];

export function svgBlob(settings: Settings, pixels: number): Blob {
  return new Blob([toSvg(settings, pixels)], { type: 'image/svg+xml;charset=utf-8' });
}

/** Rasterize the exported SVG in the browser. Rejects if the browser cannot draw or encode it. */
export async function pngBlob(settings: Settings, pixels: PngSize): Promise<Blob> {
  const url = URL.createObjectURL(svgBlob(settings, pixels));
  try {
    const image = new Image(pixels, pixels);
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = pixels;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.drawImage(image, 0, 0, pixels, pixels);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Empty PNG'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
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
