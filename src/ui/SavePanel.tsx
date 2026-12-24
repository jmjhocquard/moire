import { FileCode2, ImageDown, Link2, X } from 'lucide-react';
import { useState } from 'react';
import type { Composition } from '../engine/composition';
import { PNG_SIZES, type PngSize, pixelsFor } from '../engine/export';
import { Choice } from './Choice';
import { Picture } from './Picture';

const SHAPES = [
  { value: 'screen', label: 'As shown', ratio: 0 },
  { value: 'square', label: 'Square', ratio: 1 },
  { value: 'portrait', label: '4:5', ratio: 4 / 5 },
  { value: 'wide', label: '16:9', ratio: 16 / 9 },
] as const;
type Shape = (typeof SHAPES)[number]['value'];

const SIZE_OPTIONS = PNG_SIZES.map((size) => ({ value: `${size}`, label: `${size}` }));
const PREVIEW = 104;

export interface SaveActions {
  /** Share of the PNG that is drawn, or null when nothing is being saved. */
  progress: number | null;
  /** Whether an SVG is being made. */
  tracing: boolean;
  /** Width divided by height of the artwork on screen. */
  screenRatio(): number;
  savePng(size: PngSize, ratio: number): void;
  saveSvg(ratio: number): void;
  copyLink(): void;
  cancel(): void;
}

export function SavePanel({ composition, save }: { composition: Composition; save: SaveActions }) {
  const [shape, setShape] = useState<Shape>('screen');
  const [size, setSize] = useState<PngSize>(3000);
  const ratio = SHAPES.find(({ value }) => value === shape)?.ratio || save.screenRatio();
  const preview = pixelsFor(PREVIEW, ratio);
  const pixels = pixelsFor(size, ratio);
  const busy = save.progress !== null;
  return (
    <div className="save">
      <div className="save-preview" style={{ height: PREVIEW }}>
        <Picture key={ratio} composition={composition} {...preview} />
        <p>
          {pixels.width} × {pixels.height}
          <span>pixels as PNG</span>
        </p>
      </div>
      <Choice
        label="Shape"
        value={shape}
        options={SHAPES}
        onChange={(next: Shape) => setShape(next)}
      />
      <Choice
        label="Longest side, in pixels"
        value={`${size}`}
        options={SIZE_OPTIONS}
        onChange={(next: string) => setSize(Number(next) as PngSize)}
      />
      <div className="save-actions">
        {busy ? (
          <button type="button" className="button" onClick={save.cancel}>
            <X aria-hidden="true" />
            Cancel, {Math.round((save.progress ?? 0) * 100)}%
          </button>
        ) : (
          <button type="button" className="button solid" onClick={() => save.savePng(size, ratio)}>
            <ImageDown aria-hidden="true" />
            Save PNG
          </button>
        )}
        <button
          type="button"
          className="button"
          disabled={busy}
          aria-disabled={save.tracing || undefined}
          onClick={() => !save.tracing && save.saveSvg(ratio)}
        >
          <FileCode2 aria-hidden="true" />
          Save SVG
        </button>
        <button type="button" className="button" onClick={save.copyLink}>
          <Link2 aria-hidden="true" />
          Copy link
        </button>
      </div>
    </div>
  );
}
