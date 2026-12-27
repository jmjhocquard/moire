import { Clapperboard, FileCode2, ImageDown, Link2, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { PNG_SIZES, type PngSize, pixelsFor } from '../engine/export';
import {
  canFilm,
  FILM_FORMATS,
  FILM_LIMITS,
  type FilmFormat,
  type FilmQuality,
  type FilmRequest,
  filmFrames,
  filmProblem,
  filmSize,
} from '../engine/film';
import { FLASH_LIMIT, flashRate, PRESETS, presetFor } from '../engine/motion';
import { isAnimated } from '../engine/timeline';
import { Choice } from './Choice';
import { NumberInput } from './NumberInput';
import { Picture } from './Picture';
import { usePosition, useShown } from './playhead';
import { Setting } from './Setting';
import type { Studio } from './useStudio';

const SHAPES = [
  { value: 'screen', label: 'As shown', ratio: 0 },
  { value: 'square', label: 'Square', ratio: 1 },
  { value: 'portrait', label: '4:5', ratio: 4 / 5 },
  { value: 'tall', label: '9:16', ratio: 9 / 16 },
  { value: 'wide', label: '16:9', ratio: 16 / 9 },
] as const;
type Shape = (typeof SHAPES)[number]['value'];

const FORMAT_NAMES: Record<FilmFormat, string> = {
  mp4: 'MP4',
  webm: 'WebM',
  gif: 'GIF',
  png: 'PNG frames',
};
const FORMAT_NOTES: Record<FilmFormat, string> = {
  mp4: 'H.264 video. It plays almost everywhere.',
  webm: 'VP9 video. It can leave the background out.',
  gif: 'Plays on its own anywhere, with 256 colors at most.',
  png: 'Every frame without loss, numbered, in one ZIP file for video editors.',
};
const QUALITIES: { value: FilmQuality; label: string }[] = [
  { value: 'medium', label: 'Smaller' },
  { value: 'high', label: 'Good' },
  { value: 'very-high', label: 'Best' },
];
const GROUNDS = [
  { value: 'filled', label: 'Filled' },
  { value: 'clear', label: 'Transparent' },
] as const;

const numbers = (values: readonly number[]) =>
  values.map((value) => ({ value: `${value}`, label: `${value}` }));
const PREVIEW = 104;

export interface SaveActions {
  /** Share of the file that is made, or null when nothing is being saved. */
  progress: number | null;
  /** Whether an SVG is being made. */
  tracing: boolean;
  /** Width divided by height of the artwork on screen. */
  screenRatio(): number;
  savePng(size: PngSize, ratio: number, clear: boolean): void;
  saveSvg(ratio: number): void;
  saveFilm(request: Omit<FilmRequest, 'composition'>): void;
  copyLink(): void;
  cancel(): void;
}

/** Choices outlast the panel, which closes after each file. */
const kept = new Map<string, unknown>();
function useKept<T>(name: string, start: T): [T, (value: T) => void] {
  const [value, setValue] = useState((kept.get(name) as T | undefined) ?? start);
  return [
    value,
    (next) => {
      kept.set(name, next);
      setValue(next);
    },
  ];
}

let clears: boolean | undefined;
/** Only the shader can leave the background out. Asked once, when the panel first opens. */
function canClear(): boolean {
  if (clears === undefined) {
    const context = document.createElement('canvas').getContext('webgl2');
    clears = context !== null;
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return clears;
}

interface PanelProps {
  studio: Studio;
  save: SaveActions;
}

interface MakeButtonProps {
  save: SaveActions;
  disabled?: boolean;
  onMake(): void;
  icon: ReactNode;
  children: ReactNode;
}

/** Starts a file, and cancels it while it is made. One button, so that it keeps its focus. */
function MakeButton({ save, disabled = false, onMake, icon, children }: MakeButtonProps) {
  const busy = save.progress !== null;
  return (
    <button
      type="button"
      className={busy ? 'button' : 'button solid'}
      data-busy={busy || undefined}
      style={{ '--progress': save.progress ?? 0 } as CSSProperties}
      disabled={!busy && disabled}
      onClick={busy ? save.cancel : onMake}
    >
      {busy ? <X aria-hidden="true" /> : icon}
      {busy ? `Cancel, ${Math.round((save.progress ?? 0) * 100)}%` : children}
    </button>
  );
}

function StillPanel({ studio, save }: PanelProps) {
  const composition = useShown(studio);
  const position = usePosition(studio);
  const [shape, setShape] = useKept<Shape>('shape', 'screen');
  const [size, setSize] = useKept<PngSize>('size', 3000);
  const [ground, setGround] = useKept<'filled' | 'clear'>('ground', 'filled');
  const ratio = SHAPES.find(({ value }) => value === shape)?.ratio || save.screenRatio();
  const pixels = pixelsFor(size, ratio);
  const busy = save.progress !== null;
  return (
    <>
      <div className="save-preview">
        <Picture
          key={ratio}
          composition={studio.composition}
          position={position}
          {...pixelsFor(PREVIEW, ratio)}
        />
        <p>
          {pixels.width} × {pixels.height}
          <span>pixels as PNG</span>
        </p>
      </div>
      <Setting label="Shape">
        <Choice label="Shape" value={shape} options={SHAPES} onChange={setShape} />
      </Setting>
      <Setting label="Longest side">
        <Choice
          label="Longest side, in pixels"
          value={`${size}`}
          options={numbers(PNG_SIZES)}
          onChange={(next: string) => setSize(Number(next) as PngSize)}
        />
      </Setting>
      {canClear() && (
        <Setting label="Background">
          <Choice label="Background" value={ground} options={GROUNDS} onChange={setGround} />
        </Setting>
      )}
      <div className="save-actions">
        <MakeButton
          save={save}
          icon={<ImageDown aria-hidden="true" />}
          onMake={() => save.savePng(size, ratio, ground === 'clear')}
        >
          Save PNG
        </MakeButton>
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
      {(ground === 'clear' || composition.finish.grain > 0) && (
        <p className="hint">
          {ground === 'clear' && 'An SVG keeps its background. '}
          {composition.finish.grain > 0 &&
            (canClear()
              ? 'An SVG leaves the grain out.'
              : 'Without WebGL 2, this browser leaves the grain out of every file.')}
        </p>
      )}
    </>
  );
}

/** Whether this browser can make the video, or null until it is known. */
function useSupport(format: FilmFormat, width: number, height: number, fps: number) {
  const [known, setKnown] = useState<{ key: string; works: boolean } | null>(null);
  const key = [format, width, height, fps].join();
  useEffect(() => {
    if (format !== 'mp4' && format !== 'webm') return;
    let current = true;
    canFilm(format, { width, height, fps, quality: 'high' })
      .catch(() => false)
      .then((works) => current && setKnown({ key, works }));
    return () => {
      current = false;
    };
  }, [format, width, height, fps, key]);
  if (format === 'gif' || format === 'png') return true;
  return known?.key === key ? known.works : null;
}

function FilmPanel({ studio, save }: PanelProps) {
  const { composition } = studio;
  const [format, setFormat] = useKept<FilmFormat>('format', 'mp4');
  const [shape, setShape] = useKept<Shape>('film shape', 'square');
  const [sizes, setSizes] = useKept<Record<FilmFormat, number>>('film sizes', {
    mp4: 1080,
    webm: 1080,
    gif: 480,
    png: 1000,
  });
  const [rates, setRates] = useKept<Record<FilmFormat, number>>('rates', {
    mp4: 30,
    webm: 30,
    gif: 25,
    png: 30,
  });
  const [repeats, setRepeats] = useKept('repeats', { video: 1, gif: 0 });
  const [quality, setQuality] = useKept<FilmQuality>('quality', 'high');
  const [ground, setGround] = useKept<'filled' | 'clear'>('film ground', 'filled');

  const limits = FILM_LIMITS[format];
  const [fps, size] = [rates[format], sizes[format]];
  const isVideo = format === 'mp4' || format === 'webm';
  const ratio = SHAPES.find(({ value }) => value === shape)?.ratio || save.screenRatio();
  const { width, height } = filmSize(size, ratio);
  const works = useSupport(format, width, height, fps);
  const times = format === 'gif' ? repeats.gif : isVideo ? repeats.video : 1;
  const { all, once } = filmFrames(composition, format, fps, times);
  const clear = limits.clear && canClear() && ground === 'clear';
  const request = { format, width, height, fps, repeats: times, quality, clear };
  const problem = filmProblem({ ...request, composition });
  const flashes = flashRate(composition) > FLASH_LIMIT;

  if (!isAnimated(composition)) {
    const start = () => {
      for (const preset of PRESETS) {
        const motion = presetFor(preset, composition);
        if (motion) return studio.editWhole('preset', (now) => ({ ...now, motion }));
      }
    };
    return (
      <div className="film-empty">
        <p>
          This artwork has no motion on the timeline to save. Make one there, or with one press.
        </p>
        <button type="button" className="button" onClick={start}>
          Let it drift
        </button>
        {/* An earlier artwork may still be on its way to a file. */}
        {save.progress !== null && (
          <MakeButton save={save} onMake={start} icon={null}>
            Let it drift
          </MakeButton>
        )}
      </div>
    );
  }
  return (
    <>
      <Setting label="Format">
        <Choice
          label="Format"
          value={format}
          options={FILM_FORMATS.map((value) => ({ value, label: FORMAT_NAMES[value] }))}
          onChange={setFormat}
        />
      </Setting>
      <p className="hint">{FORMAT_NOTES[format]}</p>
      <Setting label="Shape">
        <Choice label="Shape" value={shape} options={SHAPES} onChange={setShape} />
      </Setting>
      <Setting label="Longest side">
        <Choice
          label="Longest side, in pixels"
          value={`${size}`}
          options={numbers(limits.sizes)}
          onChange={(next: string) => setSizes({ ...sizes, [format]: Number(next) })}
        />
      </Setting>
      <Setting label="Frames a second">
        <Choice
          label="Frames a second"
          value={`${fps}`}
          options={numbers(limits.rates)}
          onChange={(next: string) => setRates({ ...rates, [format]: Number(next) })}
        />
      </Setting>
      {format !== 'png' && (
        <Setting label="Loops">
          <div className="loops">
            <span className="reading">
              <NumberInput
                label={format === 'gif' ? 'Loops, 0 for endless' : 'Loops in the file'}
                value={times}
                min={format === 'gif' ? 0 : 1}
                max={50}
                step={1}
                onCommit={(next) =>
                  setRepeats({ ...repeats, [format === 'gif' ? 'gif' : 'video']: next })
                }
              />
            </span>
            {format === 'gif' && <span className="quiet">0 for endless</span>}
          </div>
        </Setting>
      )}
      {isVideo && (
        <Setting label="Quality">
          <Choice label="Quality" value={quality} options={QUALITIES} onChange={setQuality} />
        </Setting>
      )}
      {limits.clear && canClear() && (
        <Setting label="Background">
          <Choice label="Background" value={ground} options={GROUNDS} onChange={setGround} />
        </Setting>
      )}
      <p className="film-sum">
        {width} × {height}, {(once / fps).toFixed(1)} s{all > once && ` × ${all / once}`}, {all}{' '}
        frames
      </p>
      {composition.finish.grain > 0 && !canClear() && (
        <p className="hint">Without WebGL 2, this browser leaves the grain out of every file.</p>
      )}
      {problem && <p className="hint">{problem}</p>}
      {works === false && (
        <p className="hint">
          This browser cannot make {FORMAT_NAMES[format]} at this size. Try a smaller one, or
          another format.
        </p>
      )}
      {flashes && (
        <p className="hint">
          At full speed this flashes more than three times a second, which can harm people with
          photosensitive epilepsy. The file plays at full speed.
        </p>
      )}
      <div className="save-actions">
        <MakeButton
          save={save}
          disabled={problem !== null || !works}
          icon={<Clapperboard aria-hidden="true" />}
          onMake={() => save.saveFilm(request)}
        >
          Save {FORMAT_NAMES[format]}
        </MakeButton>
      </div>
    </>
  );
}

const KINDS = [
  { value: 'still', label: 'Picture' },
  { value: 'film', label: 'Animation' },
] as const;

export function SavePanel(props: PanelProps) {
  const [kind, setKind] = useKept<'still' | 'film'>('kind', 'still');
  return (
    <div className="save">
      <Choice label="What to save" value={kind} options={KINDS} onChange={setKind} />
      {kind === 'still' ? <StillPanel {...props} /> : <FilmPanel {...props} />}
    </div>
  );
}
