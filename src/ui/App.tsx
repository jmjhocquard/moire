import { Popover } from '@base-ui/react/popover';
import { Tabs } from '@base-ui/react/tabs';
import { Tooltip } from '@base-ui/react/tooltip';
import {
  Blend,
  ChartNoAxesGantt,
  CircleHelp,
  Download,
  Images,
  Layers2,
  type LucideIcon,
  Maximize,
  PanelBottomClose,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Shapes,
  Shuffle,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type Composition, MAX_SEED, PLATE_IDS, type PlateId } from '../engine/composition';
import { download, pngBlob, svgBlob, traceSvg } from '../engine/export';
import { FilmError, film } from '../engine/film';
import { decode } from '../engine/share';
import { STUDIES } from '../engine/studies';
import { evaluate, isAnimated, toggleKeys, trackOf } from '../engine/timeline';
import { Artwork } from './Artwork';
import { fileStem, noteOf, pathName, titleOf } from './copy';
import { type Target, targetOf } from './drag';
import { Keying } from './KeyButton';
import { type Filter, Library } from './Library';
import { print, usePresence } from './motion';
import { createPlayhead } from './playhead';
import { type SaveActions, SavePanel } from './SavePanel';
import { type Shortcut, ShortcutHelp, useShortcuts } from './Shortcuts';
import { ownOf, useSaved } from './saved';
import { ColorSection, FinishSection, FormSection, PlateColor, PlateSection } from './sections';
import type { Stage } from './stage';
import { Clock, Timeline } from './Timeline';
import { Title, type TitleHandle } from './Title';
import { themeOf } from './theme';
import type { Selection } from './track';
import { useLayout, useReducedMotion, useRoom, useTouch } from './useMedia';
import { addressOf, codeOf, useStudio } from './useStudio';

const SOURCE = 'https://github.com/jmjhocquard/moire';
const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLInputElement && target.type !== 'range';
const newSeed = () => Math.floor(Math.random() * (MAX_SEED + 1));

interface Notice {
  text: string;
  undo?: (() => void) | undefined;
  /** The artwork that Undo changes, where it is about one. It goes when another one opens. */
  base?: Composition | undefined;
}

interface IconButtonProps {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  onClick(): void;
}

const IconButton = memo(function IconButton(props: IconButtonProps) {
  const { label, icon: Icon, disabled = false, onClick } = props;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className="icon-button"
        aria-label={label}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && onClick()}
      >
        <Icon aria-hidden="true" />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className="positioner" sideOffset={6} collisionPadding={8}>
          <Tooltip.Popup className="tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
});

export function App() {
  const stage = useRef<Stage | null>(null);
  const live = useCallback(() => stage.current?.live() ?? null, []);
  const [playhead] = useState(createPlayhead);
  const [playing, setPlaying] = useState(false);
  const hold = useCallback(() => setPlaying(false), []);
  const studio = useStudio({ playhead, live, onHold: hold });
  const { composition, base, study, isEdited, jumps, undo, redo, reset, openArtwork } = studio;
  const calm = useReducedMotion();
  const layout = useLayout();
  const roomy = useRoom();
  const touch = useTouch();
  /** Play a motion at its own speed although it flashes. Asked for each artwork. */
  const [full, setFull] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [showsLibrary, setShowsLibrary] = useState<boolean | null>(null);
  const [showsTimeline, setShowsTimeline] = useState(composition.motion !== null);
  const [helps, setHelps] = useState(false);
  const [plate, setPlate] = useState<PlateId>('a');
  const [wanted, setWanted] = useState<Target>('form');
  const [tab, setTab] = useState('studies');
  const [bare, setBare] = useState(false);
  const [filter, setFilter] = useState<Filter>({ shelf: 'All', text: '' });
  // Only as the page opens, before the address says something else.
  const [notice, setNotice] = useState<Notice>(() => ({
    text:
      window.location.hash.length > 1 && !decode(window.location.hash)
        ? 'This link could not be read, so Moiré opened another artwork.'
        : '',
  }));
  const setMessage = useCallback(
    (text: string, undoIt?: () => void) => setNotice({ text, undo: undoIt }),
    [],
  );
  const [progress, setProgress] = useState<number | null>(null);
  const [tracing, setTracing] = useState(false);
  const title = useRef<TitleHandle>(null);
  const job = useRef<AbortController | null>(null);
  const library = useRef<HTMLElement>(null);
  const app = useRef<HTMLDivElement>(null);
  const unhide = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);

  const { list } = useSaved();
  /** The kept artwork that was picked, for as long as it is the one that is open. */
  const [picked, setPicked] = useState<{ id: string; base: Composition } | null>(null);
  const chosen = picked?.base === base ? picked.id : undefined;
  const pick = useCallback(
    (id: string, made: Composition) => {
      setPicked({ id, base: made });
      openArtwork(made);
    },
    [openArtwork],
  );
  const own = useMemo(() => ownOf(list, base, chosen), [list, base, chosen]);
  // A study that was kept under another name goes by that name when it is opened from there.
  const isOwn = own !== undefined && own.id === chosen;
  const name = isOwn ? own.name : titleOf(study, own?.name, composition);
  const theme = useMemo(() => themeOf(composition), [composition]);
  const printed = PLATE_IDS.filter((id) => composition[id].on);
  const animated = isAnimated(composition);
  // Contours need a form to trace, and every other pattern has something to do on a flat sheet.
  const isEmpty = printed.every(
    (id) => composition[id].pattern === 'contours' && composition.form.kind === 'flat',
  );
  const canMove = animated || !isEmpty;
  const moving = playing && canMove;
  const target = targetOf(wanted, composition);

  const shownJump = useRef(jumps);
  useLayoutEffect(() => {
    if (shownJump.current !== jumps) print();
    shownJump.current = jumps;
  }, [jumps]);

  // On the root element, because popups are drawn outside the app.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const { dark, ...colors } = theme;
    for (const [key, color] of Object.entries(colors)) style.setProperty(`--${key}`, color);
    style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.ground);
  }, [theme]);

  useEffect(() => {
    if (!notice.text) return;
    // Longer where there is something to press.
    let timer = 0;
    const wait = (ms: number) => {
      timer = window.setTimeout(() => {
        // Not while someone is on its button, which would leave them nowhere.
        if (status.current?.contains(document.activeElement)) wait(2000);
        else setNotice({ text: '' });
      }, ms);
    };
    wait(notice.undo ? 20_000 : 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  // A new picture starts still.
  const seen = useRef(jumps);
  useEffect(() => {
    if (seen.current === jumps) return;
    seen.current = jumps;
    setPlaying(false);
    setFull(false);
  }, [jumps]);

  // A change at the playhead can make a new key, which is then the one to go on with.
  const before = useRef(composition);
  useEffect(() => {
    const [old, now] = [before.current, composition].map(
      (item) => selection && trackOf(item, selection.path)?.keys,
    );
    before.current = composition;
    if (!selection || !old || !now || now.length !== old.length + 1) return;
    const made = now.find((key) => !old.some(({ at }) => at === key.at));
    if (made) setSelection({ path: selection.path, at: made.at });
  }, [composition, selection]);

  /** There is always a track to go on with. Without a choice it is the first. */
  const [first] = composition.motion?.tracks ?? [];
  const current =
    selection && trackOf(composition, selection.path)
      ? selection
      : first
        ? { path: first.path, at: null }
        : null;

  // A new artwork also has its form ready to be dragged, or else the plate that the panel shows.
  const opened = useRef(base);
  useEffect(() => {
    if (opened.current === base) return;
    opened.current = base;
    setWanted('form');
    setPlate(PLATE_IDS.find((id) => base[id].on) ?? 'a');
    setSelection(null);
    setNotice((now) => (now.base ? { text: '' } : now));
    if (base.motion) setShowsTimeline(true);
  }, [base]);

  const leave = useCallback(() => {
    setBare(false);
    if (document.fullscreenElement) document.exitFullscreen();
  }, []);

  // The browser has its own ways out of full screen.
  useEffect(() => {
    const follow = () => {
      if (!document.fullscreenElement) setBare(false);
    };
    document.addEventListener('fullscreenchange', follow);
    return () => document.removeEventListener('fullscreenchange', follow);
  }, []);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leave();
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
  }, [undo, redo, leave]);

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

  // Bring the open study into view in the library.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the study changes.
  useEffect(() => {
    if (layout === 'tabs') return;
    const chosen = library.current?.querySelector('[aria-pressed=true]');
    chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [study, layout, showsLibrary]);

  const drawnTitle = useRef(0);
  const onFrame = useCallback((shown: Composition) => {
    const now = performance.now();
    if (now - drawnTitle.current < 60) return;
    drawnTitle.current = now;
    title.current?.show(shown);
  }, []);

  /** The artwork, at the moment on screen while its form moves by itself. */
  const whole = (): Composition => ({ ...composition, moment: live() ?? composition.moment });
  /** The still picture on screen. */
  const still = (): Composition => evaluate(whole(), playhead.get());

  function play() {
    const { motion } = composition;
    if (animated && motion?.mode === 'once') {
      const end = motion.reverse ? 0 : 1;
      if (Math.abs(playhead.get() - end) < 0.001) playhead.set(1 - end);
    }
    setPlaying(true);
    if (calm) setMessage('Moving at half speed, because your system asks for less motion.');
  }

  function toggleMotion() {
    if (!moving) {
      if (canMove) play();
      return;
    }
    studio.settle();
    setPlaying(false);
  }

  const enter = useCallback(() => {
    setBare(true);
    // Phones may refuse, and the controls are gone either way.
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);
  const hide = useCallback(() => setBare(true), []);
  const help = useCallback(() => setHelps(true), []);

  function step(by: number) {
    const at = study ? STUDIES.indexOf(study) : -1;
    const next = STUDIES[(at + by + STUDIES.length) % STUDIES.length];
    if (next) studio.openStudy(next);
  }

  // A tablet held upright has room for one of the two.
  const libraryOpen =
    layout === 'side' ? (showsLibrary ?? roomy) : !showsTimeline && (showsLibrary ?? true);
  const toggleLibrary = () => {
    if (layout === 'stack' && !libraryOpen) setShowsTimeline(false);
    setShowsLibrary(!libraryOpen);
  };
  // Below the artwork one takes the place of the other, which would make room for both on the way.
  const shelfMoves = usePresence(!bare && layout !== 'tabs' && libraryOpen, layout === 'side');
  const timelineMoves = usePresence(!bare && layout !== 'tabs' && showsTimeline, layout === 'side');
  const shortcuts: Shortcut[] = [
    { key: ' ', cap: 'Space', name: 'Play or pause', run: toggleMotion },
    { key: 'v', name: 'Vary', run: () => studio.vary(newSeed()) },
    { key: 's', name: 'Shuffle', run: () => studio.shuffle(newSeed()) },
    { key: '[', name: 'Previous study', run: () => step(-1) },
    { key: ']', name: 'Next study', run: () => step(1) },
    { key: 'l', name: 'Show or hide the library', run: toggleLibrary },
    { key: 't', name: 'Show or hide the timeline', run: () => setShowsTimeline(!showsTimeline) },
    {
      key: 'k',
      name: 'Add or remove a key of the chosen track',
      run: () => {
        const chosen = showsTimeline || layout === 'tabs' ? current : selection;
        const track = chosen && trackOf(composition, chosen.path);
        if (!track) {
          return setMessage(
            first
              ? 'Open the timeline first, to see which track gets the key.'
              : 'Nothing is on the timeline yet. Add a setting to it first.',
          );
        }
        if (!track.keys.length) {
          return setMessage(`${pathName(track.path, composition)} is a wave, which has no keys.`);
        }
        const position = playhead.get();
        studio.editWhole(`key ${track.path}`, (now) => toggleKeys(now, [track.path], position));
      },
    },
    { key: 'h', name: 'Show or hide the controls', run: () => (bare ? leave() : hide()) },
    { key: 'f', name: 'Full screen', run: () => (bare ? leave() : enter()) },
    { key: '?', name: 'This list', run: help },
  ];
  const shortcutState = useShortcuts(shortcuts);

  const stem = () => fileStem(study, composition.seed, codeOf(whole()) !== codeOf(base));

  /** Make a file that takes a while, which can be canceled, and save it. */
  async function make(
    file: string,
    work: (signal: AbortSignal) => Promise<Blob>,
    problem: string,
  ): Promise<void> {
    const controller = new AbortController();
    job.current = controller;
    setProgress(0);
    setMessage('');
    try {
      download(await work(controller.signal), file);
      setMessage(`Saved ${file}.`);
    } catch (error) {
      setMessage(
        controller.signal.aborted
          ? 'Canceled. Nothing was saved.'
          : error instanceof FilmError
            ? error.message
            : problem,
      );
    } finally {
      setProgress(null);
    }
  }

  const save: SaveActions = {
    progress,
    tracing,
    screenRatio: () => {
      const canvas = document.querySelector('.artwork canvas');
      return (canvas && canvas.clientWidth / canvas.clientHeight) || 1;
    },
    savePng: (longest, ratio, clear) =>
      make(
        `${stem()}.png`,
        (signal) =>
          pngBlob(
            { composition: still(), rest: whole(), longest, ratio, clear },
            setProgress,
            signal,
          ),
        'Your browser could not create the PNG. Try a smaller size, or save the SVG.',
      ),
    saveFilm(request) {
      const { format } = request;
      make(
        `${stem()}${format === 'png' ? '-frames.zip' : `.${format}`}`,
        (signal) => film({ ...request, composition }, setProgress, signal),
        'Your browser could not create the animation. Try a smaller size or another format.',
      );
    },
    async saveSvg(ratio: number) {
      const file = `${stem()}.svg`;
      setMessage('');
      setTracing(true);
      try {
        const svg = await traceSvg(still(), ratio, `${name}, made with Moiré`, whole());
        download(svgBlob(svg), file);
        setMessage(`Saved ${file}.`);
      } catch {
        setMessage('Your browser could not create the SVG. Try the PNG instead.');
      } finally {
        setTracing(false);
      }
    },
    async copyLink() {
      const { origin, pathname } = window.location;
      const link = `${origin}${pathname}#${addressOf(whole())}`;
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

  const said =
    notice.text ||
    (tracing && 'Tracing the SVG…') ||
    (progress !== null && 'Saving. You can go on meanwhile.');

  const vary = () => studio.vary(newSeed());
  const shuffle = () => studio.shuffle(newSeed());

  /** Files are made on after the panel is closed, so its button tells how far they are. */
  const saving = progress === null ? 'Save' : `Saving ${Math.round(progress * 100)}%`;
  const actions = (
    <div className="actions">
      <button type="button" className="action" onClick={vary}>
        <SlidersHorizontal aria-hidden="true" />
        Vary
      </button>
      <button type="button" className="action" onClick={shuffle}>
        <Shuffle aria-hidden="true" />
        Shuffle
      </button>
      <Popover.Root>
        <Popover.Trigger
          className="action solid"
          data-busy={progress !== null || undefined}
          style={{ '--progress': progress ?? 0 } as CSSProperties}
        >
          <Download aria-hidden="true" />
          {saving}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            className="positioner"
            side="top"
            align="end"
            sideOffset={8}
            collisionPadding={8}
          >
            <Popover.Popup className="popup save-popup">
              <Popover.Title className="popup-title">Save</Popover.Title>
              <SavePanel studio={studio} save={save} />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );

  // The brand heads the page. Where it is out of sight, a hidden heading takes its place.
  const isBrandHidden = bare || layout === 'tabs';
  const Name = isBrandHidden ? 'p' : 'h1';
  const brand = (
    <div className="brand">
      <Name className="brand-name">Moiré</Name>
      {layout === 'tabs' && (
        <>
          <button type="button" className="source" onClick={enter}>
            Full screen
          </button>
          {touch && (
            <button type="button" className="source" onClick={help}>
              Help
            </button>
          )}
          <a className="source" href={SOURCE}>
            Source code
          </a>
        </>
      )}
    </div>
  );

  // Inside the region of the tabs it would count as the header of the page.
  const Heading = layout === 'tabs' ? 'div' : 'header';
  const heading = (
    <Heading className="heading">
      <div className="masthead">
        {layout !== 'tabs' && brand}
        <div className="tools">
          <IconButton label="Undo" icon={Undo2} disabled={!studio.canUndo} onClick={undo} />
          <IconButton label="Redo" icon={Redo2} disabled={!studio.canRedo} onClick={redo} />
          <IconButton label="Reset" icon={RotateCcw} disabled={!isEdited} onClick={reset} />
          <IconButton
            label="Hide controls"
            icon={layout === 'tabs' ? PanelBottomClose : PanelRightClose}
            onClick={hide}
          />
          {layout !== 'tabs' && <IconButton label="Full screen" icon={Maximize} onClick={enter} />}
          {/* With a mouse the buttons are small enough for it. On phones it is in the library. */}
          {(layout !== 'tabs' || !touch) && (
            <IconButton label="Help" icon={CircleHelp} onClick={help} />
          )}
        </div>
      </div>
      <Title key={name} ref={title} name={name} composition={composition} />
      {/* Tabs show it in the library, where there is room. */}
      <p className={layout === 'tabs' ? 'visually-hidden' : 'note'}>
        {isEdited && (study || own) && <span className="edited">Edited. </span>}
        {noteOf(study, composition, isEdited)}
      </p>
    </Heading>
  );

  const shelf = (
    <Library
      ref={library}
      filter={filter}
      onFilter={setFilter}
      study={isOwn ? null : study}
      onStudy={studio.openStudy}
      latest={studio.latest}
      name={name}
      own={own}
      onPick={pick}
      onMessage={setMessage}
      moves={layout === 'tabs' ? undefined : shelfMoves.moves}
    />
  );

  const timeline = (
    <Timeline
      studio={studio}
      selection={current}
      onSelect={setSelection}
      onScrub={hold}
      full={full}
      onFull={setFull}
      onMessage={(text, undoIt) => setNotice({ text, undo: undoIt, base: undoIt && base })}
      onPlay={play}
    />
  );

  const playButton = (
    <button
      type="button"
      className="tool play"
      aria-label={moving ? 'Pause' : 'Play'}
      onClick={toggleMotion}
      disabled={!canMove}
    >
      {moving ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      <span className="play-word">{moving ? 'Pause' : 'Play'}</span>
    </button>
  );

  const dock = (
    <div className="dock">
      <button type="button" className="tool" aria-expanded={libraryOpen} onClick={toggleLibrary}>
        <Images aria-hidden="true" />
        Library
      </button>
      {playButton}
      {animated && <Clock studio={studio} />}
      <span className="spacer" />
      <button
        type="button"
        className="tool"
        aria-expanded={showsTimeline}
        onClick={() => setShowsTimeline(!showsTimeline)}
      >
        <ChartNoAxesGantt aria-hidden="true" />
        Timeline
      </button>
    </div>
  );

  const keying = layout === 'tabs' ? Boolean(composition.motion?.tracks.length) : showsTimeline;
  const section = { studio, target, onTarget: setWanted };
  const choosePlate = { id: plate, onPlate: setPlate };

  return (
    <Keying value={keying ? { studio, onSelect: setSelection } : null}>
      <Tooltip.Provider delay={500}>
        <div
          ref={app}
          className="app"
          data-layout={layout}
          data-bare={bare || undefined}
          data-composition={codeOf(composition)}
        >
          <main className="sheet">
            {isBrandHidden && <h1 className="visually-hidden">Moiré</h1>}
            <Artwork
              studio={studio}
              playing={moving}
              full={full}
              calm={calm}
              target={target}
              stage={stage}
              onFrame={onFrame}
              onFail={() =>
                setMessage(
                  'Your browser could not draw this artwork. Change a setting to try again.',
                )
              }
              onEnd={hold}
            />
            <p ref={status} className="status" role="status">
              {said && (
                <span key={said} className="toast">
                  {said}
                  {notice.undo && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        notice.undo?.();
                        setNotice({ text: '' });
                      }}
                    >
                      Undo
                    </button>
                  )}
                </span>
              )}
            </p>
            {isBrandHidden && (
              <div className="overlay">
                {bare && (
                  <button ref={unhide} type="button" onClick={leave}>
                    <PanelRightOpen aria-hidden="true" />
                    Show controls
                  </button>
                )}
                {!bare && (
                  <>
                    <button type="button" onClick={vary}>
                      Vary
                    </button>
                    <button type="button" onClick={shuffle}>
                      Shuffle
                    </button>
                  </>
                )}
                {canMove && (
                  <button
                    type="button"
                    aria-label={moving ? 'Pause' : 'Play'}
                    onClick={toggleMotion}
                  >
                    {moving ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  </button>
                )}
              </div>
            )}
          </main>
          {!bare && layout !== 'tabs' && (
            <>
              {shelfMoves.present && shelf}
              <div className="shelf-below">
                {timelineMoves.present && (
                  <div className="drawer" {...timelineMoves.moves}>
                    {timeline}
                  </div>
                )}
                {dock}
              </div>
              <section className="panel" aria-label="Controls">
                {heading}
                <div className="sections">
                  <div className="column">
                    <FormSection {...section} />
                    <ColorSection studio={studio} />
                    {layout === 'stack' && <FinishSection studio={studio} />}
                  </div>
                  <PlateSection {...section} {...choosePlate} withColor />
                  {layout === 'side' && <FinishSection studio={studio} />}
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
                  {shelf}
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
                  <FinishSection studio={studio} />
                </Tabs.Panel>
                <Tabs.Panel value="motion" className="page">
                  {timeline}
                </Tabs.Panel>
                <Tabs.Panel value="save" className="page">
                  <SavePanel studio={studio} save={save} />
                </Tabs.Panel>
              </div>
              <Tabs.List className="tabs">
                <Tabs.Indicator className="tab-line" />
                <Tabs.Tab value="studies" className="tab">
                  <Images aria-hidden="true" />
                  Library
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
                <Tabs.Tab value="motion" className="tab">
                  <ChartNoAxesGantt aria-hidden="true" />
                  Motion
                </Tabs.Tab>
                <Tabs.Tab value="save" className="tab">
                  <Download aria-hidden="true" />
                  {progress === null ? (
                    'Save'
                  ) : (
                    <span>
                      <span className="visually-hidden">Saving </span>
                      {Math.round(progress * 100)}%
                    </span>
                  )}
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.Root>
          )}
          <ShortcutHelp
            shortcuts={shortcuts}
            state={shortcutState}
            open={helps}
            onOpenChange={setHelps}
            source={SOURCE}
            touch={touch}
          />
        </div>
      </Tooltip.Provider>
    </Keying>
  );
}
