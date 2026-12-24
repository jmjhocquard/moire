import { type Frame, pixelsOf } from './paint';
import type { Scene } from './resolve';

export interface PictureRequest {
  scene: Scene;
  frame: Frame;
}

self.onmessage = ({ data: { scene, frame } }: MessageEvent<PictureRequest>) => {
  const pixels = pixelsOf(scene, frame);
  self.postMessage(pixels, { transfer: [pixels.buffer] });
};
