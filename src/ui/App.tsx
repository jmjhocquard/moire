import { Popover } from '@base-ui/react/popover';
import { Tabs } from '@base-ui/react/tabs';
import { Tooltip } from '@base-ui/react/tooltip';
import {
  Blend,
  Dices,
  Download,
  Eye,
  Images,
  Layers2,
  Maximize,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Shapes,
  Undo2,
  WandSparkles,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type Composition, MAX_SEED, PLATE_IDS, type PlateId } from '../engine/composition';
import { download, type PngSize, pngBlob, svgBlob, traceSvg } from '../engine/export';
import { encode } from '../engine/share';
import { STUDIES } from '../engine/studies';
import { Artwork } from './Artwork';
import { fileStem, noteOf, titleOf } from './copy';
import { type Target, targetOf } from './drag';
import { Picture } from './Picture';
import { type SaveActions, SavePanel } from './SavePanel';
import { ColorSection, FormSection, PlateColor, PlateSection } from './sections';
import type { Stage } from './stage';
import { Title, type TitleHandle } from './Title';
import { themeOf } from './theme';
import { useLayout, useReducedMotion } from './useMedia';
import { addressOf, useStudio } from './useStudio';

const SOURCE = 'https://github.com/jmjhocquard/moire';
const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLInputElement && target.type !== 'range';
const newSeed = () => Math.floor(Math.random() * (MAX_SEED + 1));

interface IconButtonProps {
  label: string;
  disabled?: boolean;
  onClick(): void;
  children: ReactNode;
}

function IconButton({ label, disabled = false, onClick, children }: IconButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className="icon-button"
        aria-label={label}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && onClick()}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className="positioner" sideOffset={6} collisionPadding={8}>
          <Tooltip.Popup className="tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function App() {
  const stage = useRef<Stage | null>(null);
  const live = useCallback(() => stage.current?.live() ?? null, []);
  const studio = useStudio(live);
  const { composition, base, study, isEdited, jumps, undo, redo } = studio;
  const calm = useReducedMotion();
  const layout = useLayout();
  const [playing, setPlaying] = useState(false);
  const [plate, setPlate] = useState<PlateId>('a');
  const [wanted, setWanted] = useState<Target>('form');
  const [tab, setTab] = useState('studies');
  const [bare, setBare] = useState(false);
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [tracing, setTracing] = useState(false);
  const title = useRef<TitleHandle>(null);
  const job = useRef<AbortController | null>(null);
  const strip = useRef<HTMLElement>(null);
  const app = useRef<HTMLDivElement>(null);
  const unhide = useRef<HTMLButtonElement>(null);

  const name = titleOf(study, composition);
  const theme = useMemo(() => themeOf(composition), [composition]);
  const printed = PLATE_IDS.filter((id) => composition[id].on);
  const canMove =
    printed.length > 0 &&
    (composition.form.kind !== 'flat' || composition.b.on || composition.c.on);
  const moving = playing && canMove;
  const target = targetOf(wanted, composition);

  // On the root element, because popups are drawn outside the app.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const { dark, ...colors } = theme;
    for (const [key, color] of Object.entries(colors)) style.setProperty(`--${key}`, color);
    style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.ground);
  }, [theme]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  // A new picture starts still.
  const seen = useRef(jumps);
  useEffect(() => {
    if (seen.current === jumps) return;
    seen.current = jumps;
    setPlaying(false);
  }, [jumps]);

  // A new artwork also has its form ready to be dragged, or else the plate that the panel shows.
  const opened = useRef(base);
  useEffect(() => {
    if (opened.current === base) return;
    opened.current = base;
    setWanted('form');
    setPlate(PLATE_IDS.find((id) => base[id].on) ?? 'a');
  }, [base]);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBare(false);
      if (isTyping(event) || !(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === 'y' || event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [undo, redo]);

  // A held key repeats some thirty times a second. Replacing the artwork that often would flash.
  useEffect(() => {
    const block = (event: KeyboardEvent) => {
      if (!event.repeat || isTyping(event)) return;
      const isChoice = event.target instanceof Element && event.target.matches('[role=radio]');
      const acts = event.key === 'Enter' || event.key === ' ';
      if (!acts && !(isChoice && event.key.startsWith('Arrow'))) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', block, { capture: true });
    return () => window.removeEventListener('keydown', block, { capture: true });
  }, []);

  // Hiding or showing the controls removes the button that was pressed, so move on to its opposite.
  const wasBare = useRef(bare);
  useEffect(() => {
    if (wasBare.current === bare) return;
    wasBare.current = bare;
    const next = bare ? unhide.current : app.current?.querySelector('[aria-label="Hide controls"]');
    if (next instanceof HTMLElement) next.focus();
  }, [bare]);

  // Bring the open study into view in the strip.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the study changes.
  useEffect(() => {
    if (layout !== 'stack') return;
    const chosen = strip.current?.querySelector('[aria-pressed=true]');
    chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [study, layout]);

  const drawnTitle = useRef(0);
  const onFrame = useCallback((shown: Composition) => {
    const now = performance.now();
    if (now - drawnTitle.current < 60) return;
    drawnTitle.current = now;
    title.current?.show(shown);
  }, []);

  /** The composition at the moment on screen, which runs ahead of the settings while it moves. */
  const current = (): Composition => ({ ...composition, moment: live() ?? composition.moment });

  function toggleMotion() {
    if (moving) {
      studio.settle();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    if (calm) setMessage('Moving at half speed, because your system asks for less motion.');
  }

  const stem = () => fileStem(study, composition.seed, encode(current()) !== encode(studio.base));

  const save: SaveActions = {
    progress,
    tracing,
    screenRatio: () => {
      const canvas = document.querySelector('.artwork canvas');
      return (canvas && canvas.clientWidth / canvas.clientHeight) || 1;
    },
    async savePng(size: PngSize, ratio: number) {
      const controller = new AbortController();
      job.current = controller;
      setProgress(0);
      setMessage('');
      const file = `${stem()}.png`;
      try {
        const blob = await pngBlob(current(), size, ratio, setProgress, controller.signal);
        download(blob, file);
        setMessage(`Saved ${file}.`);
      } catch {
        setMessage(
          controller.signal.aborted
            ? 'Canceled. Nothing was saved.'
            : 'Your browser could not create the PNG. Try a smaller size, or save the SVG.',
        );
      } finally {
        setProgress(null);
      }
    },
    async saveSvg(ratio: number) {
      const file = `${stem()}.svg`;
      setMessage('');
      setTracing(true);
      try {
        download(svgBlob(await traceSvg(current(), ratio, `${name}, made with Moiré`)), file);
        setMessage(`Saved ${file}.`);
      } catch {
        setMessage('Your browser could not create the SVG. Try the PNG instead.');
      } finally {
        setTracing(false);
      }
    },
    async copyLink() {
      const { origin, pathname } = window.location;
      const link = `${origin}${pathname}#${addressOf(current())}`;
      try {
        await navigator.clipboard.writeText(link);
        setMessage('Link copied. It opens exactly this artwork.');
      } catch {
        window.history.replaceState(null, '', link);
        setMessage('Copying is blocked here. The link is in the address bar.');
      }
    },
    cancel: () => job.current?.abort(),
  };

  const actions = (
    <div className="actions">
      {layout !== 'tabs' && (
        <button type="button" className="action" onClick={toggleMotion} disabled={!canMove}>
          {moving ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {moving ? 'Pause' : 'Play'}
        </button>
      )}
      <button type="button" className="action" onClick={() => studio.vary(newSeed())}>
        <WandSparkles aria-hidden="true" />
        Vary
      </button>
      <button type="button" className="action" onClick={() => studio.shuffle(newSeed())}>
        <Dices aria-hidden="true" />
        Shuffle
      </button>
      {layout !== 'tabs' && (
        <Popover.Root>
          <Popover.Trigger className="action solid">
            <Download aria-hidden="true" />
            Save
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner
              className="positioner"
              side="top"
              align="end"
              sideOffset={8}
              collisionPadding={8}
            >
              <Popover.Popup className="popup">
                <Popover.Title className="popup-title">Save</Popover.Title>
                <SavePanel composition={composition} save={save} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );

  // The brand heads the page. Where it is out of sight, a hidden heading takes its place.
  const isBrandHidden = bare || layout === 'tabs';
  const Name = isBrandHidden ? 'p' : 'h1';
  const brand = (
    <div className="brand">
      <Name className="brand-name">Moiré</Name>
      <a className="source" href={SOURCE}>
        Source code
      </a>
    </div>
  );

  const heading = (
    <header className="heading">
      <div className="masthead">
        {layout !== 'tabs' && brand}
        <div className="tools">
          <IconButton label="Undo" disabled={!studio.canUndo} onClick={undo}>
            <Undo2 aria-hidden="true" />
          </IconButton>
          <IconButton label="Redo" disabled={!studio.canRedo} onClick={redo}>
            <Redo2 aria-hidden="true" />
          </IconButton>
          <IconButton label="Reset" disabled={!isEdited} onClick={studio.reset}>
            <RotateCcw aria-hidden="true" />
          </IconButton>
          <IconButton label="Hide controls" onClick={() => setBare(true)}>
            <Maximize aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      <Title key={name} ref={title} name={name} composition={composition} />
      <p className="note">
        {isEdited && study && <span className="edited">Edited. </span>}
        {noteOf(study, composition, isEdited)}
      </p>
    </header>
  );

  const studies = (
    <nav className="strip" aria-label="Studies" ref={strip}>
      {STUDIES.map((item) => (
        <button
          type="button"
          key={item.id}
          className="study"
          aria-pressed={item === study}
          onClick={() => studio.openStudy(item)}
        >
          <Picture composition={item.composition} width={88} height={66} zoom={1.5} />
          <span>{item.name}</span>
        </button>
      ))}
    </nav>
  );

  const section = { studio, target, onTarget: setWanted };
  const choosePlate = { id: plate, onPlate: setPlate };

  return (
    <Tooltip.Provider delay={500}>
      <div
        ref={app}
        className="app"
        data-layout={layout}
        data-bare={bare || undefined}
        data-composition={encode(composition)}
      >
        <main className="sheet">
          {isBrandHidden && <h1 className="visually-hidden">Moiré</h1>}
          <Artwork
            studio={studio}
            playing={moving}
            calm={calm}
            target={target}
            stage={stage}
            onFrame={onFrame}
            onFail={() =>
              setMessage('Your browser could not draw this artwork. Change a setting to try again.')
            }
          />
          <p className="status" role="status">
            {message || (tracing && 'Tracing the SVG…')}
          </p>
          {isBrandHidden && (
            <div className="overlay">
              {bare && (
                <button ref={unhide} type="button" onClick={() => setBare(false)}>
                  <Eye aria-hidden="true" />
                  Show controls
                </button>
              )}
              {canMove && (
                <button type="button" aria-label={moving ? 'Pause' : 'Play'} onClick={toggleMotion}>
                  {moving ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                </button>
              )}
            </div>
          )}
        </main>
        {!bare && layout !== 'tabs' && (
          <>
            {studies}
            <section className="panel" aria-label="Controls">
              {heading}
              <div className="sections">
                <div className="column">
                  <FormSection {...section} />
                  <ColorSection studio={studio} />
                </div>
                <PlateSection {...section} {...choosePlate} withColor />
              </div>
              <footer className="footer">{actions}</footer>
            </section>
          </>
        )}
        {!bare && layout === 'tabs' && (
          <Tabs.Root
            className="pocket"
            role="region"
            aria-label="Controls"
            value={tab}
            onValueChange={(next) => setTab(String(next))}
          >
            {heading}
            <div className="pages">
              <Tabs.Panel value="studies" className="page">
                <p className="note">{noteOf(study, composition, isEdited)}</p>
                {actions}
                {studies}
                {brand}
              </Tabs.Panel>
              <Tabs.Panel value="form" className="page">
                <FormSection {...section} />
              </Tabs.Panel>
              <Tabs.Panel value="plates" className="page">
                <PlateSection {...section} {...choosePlate} withColor={false} />
              </Tabs.Panel>
              <Tabs.Panel value="color" className="page">
                <ColorSection studio={studio}>
                  {PLATE_IDS.map((id) => (
                    <div key={id} className="plate-inks">
                      <h4>
                        Plate {id.toUpperCase()}
                        {!composition[id].on && ' is off'}
                      </h4>
                      {composition[id].on && <PlateColor studio={studio} id={id} />}
                    </div>
                  ))}
                </ColorSection>
              </Tabs.Panel>
              <Tabs.Panel value="save" className="page">
                <SavePanel composition={composition} save={save} />
              </Tabs.Panel>
            </div>
            <Tabs.List className="tabs">
              <Tabs.Tab value="studies" className="tab">
                <Images aria-hidden="true" />
                Studies
              </Tabs.Tab>
              <Tabs.Tab value="form" className="tab">
                <Shapes aria-hidden="true" />
                Form
              </Tabs.Tab>
              <Tabs.Tab value="plates" className="tab">
                <Layers2 aria-hidden="true" />
                Plates
              </Tabs.Tab>
              <Tabs.Tab value="color" className="tab">
                <Blend aria-hidden="true" />
                Color
              </Tabs.Tab>
              <Tabs.Tab value="save" className="tab">
                <Download aria-hidden="true" />
                Save
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>
        )}
      </div>
    </Tooltip.Provider>
  );
}
