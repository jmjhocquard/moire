import type { Scene } from './resolve';
import { toSvg } from './vector';

export interface TraceRequest {
  id: number;
  scene: Scene;
  width: number;
  height: number;
  title: string;
}

self.onmessage = ({ data }: MessageEvent<TraceRequest>) => {
  const { id, scene, width, height, title } = data;
  self.postMessage({ id, svg: toSvg(scene, width, height, title) });
};
