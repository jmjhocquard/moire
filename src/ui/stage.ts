import type { Composition } from '../engine/composition';
import { drawSvg, traceSvg } from '../engine/export';
import { paceOf, unfoldFrom } from '../engine/motion';
import { centered, createRenderer, type Renderer } from '../engine/renderer';
import { buildScene } from '../engine/resolve';

const UNFOLD_MS = 900;
const FADE_MS = 320;
/** How long nothing may change before the picture is drawn again in full quality. */
const REST_MS = 140;
/** Time allowed for one drawing, in milliseconds, while things move and once they rest. */
const LIVE_BUDGET = 20;
const REST_BUDGET = 500;
const MAX_PIXELS = 9_000_000;
/** With slower drawings than this, a new picture appears at once. Unfolding would only stutter. */
const UNFOLD_BUDGET = 80;
/** The smallest share of the full width and height to draw while things move. */
const SHRINK = 0.6;

export interface Stage {
  /** `jump` marks a new picture, which fades in and unfolds. */
  show(composition: Composition, jump: boolean): void;
  play(on: boolean): void;
  resize(): void;
  /** The moment on screen while playing, otherwise null. */
  live(): number | null;
  dispose(): void;
}

interface StageOptions {
  isCalm(): boolean;
  /** Called with what is on screen, several times a second while it changes. */
  onFrame(shown: Composition): void;
  /** Called when the artwork cannot be drawn. It is tried again after the next change. */
  onFail(): void;
}

/**
 * Keeps the canvas up to date. It measures how long drawings take, uses fewer samples or pixels
 * while things move if they take too long, and redraws in full quality once they rest.
 */
export function createStage(
  canvas: HTMLCanvasElement,
  shade: HTMLCanvasElement,
  { isCalm, onFrame, onFail }: StageOptions,
): Stage {
  let renderer: Renderer | null = createRenderer(canvas);
  let composition: Composition | undefined;
  let moment = 0;
  let pace = 0;
  let playing = false;
  let unfold: { from: number; since: number } | undefined;
  let frame = 0;
  let resting = 0;
  let previous = 0;
  let busy = false;
  let stale = false;
  /** Counts what may make a failed drawing succeed. */
  let changes = 0;
  let disposed = false;
  /** Milliseconds per million samples, measured as we go. */
  let cost: number | undefined;

  const size = () => {
    const { clientWidth, clientHeight } = canvas;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const limit = Math.sqrt(MAX_PIXELS / Math.max(1, clientWidth * clientHeight));
    const scale = Math.min(ratio, limit);
    return {
      width: Math.max(1, Math.round(clientWidth * scale)),
      height: Math.max(1, Math.round(clientHeight * scale)),
    };
  };

  function quality(rest: boolean): { samples: number; shrink: number } {
    // Until a drawing has been timed, start with the lightest.
    if (cost === undefined) return { samples: 1, shrink: 1 };
    const { width, height } = size();
    const once = (cost * width * height) / 1e6;
    if (rest) return { samples: [4, 3, 2].find((n) => once * n * n < REST_BUDGET) ?? 1, shrink: 1 };
    const samples = [3, 2].find((n) => once * n * n < LIVE_BUDGET) ?? 1;
    return { samples, shrink: once < LIVE_BUDGET * 2 ? 1 : SHRINK };
  }

  function canUnfold(): boolean {
    const { width, height } = size();
    return ((cost ?? 0) * width * height * SHRINK ** 2) / 1e6 < UNFOLD_BUDGET;
  }

  function shownAt(now: number): Composition {
    const current = composition as Composition;
    const shown = { ...current, moment };
    if (!unfold) return shown;
    const share = Math.min(1, (now - unfold.since) / UNFOLD_MS);
    if (share === 1) {
      unfold = undefined;
      return shown;
    }
    const amount = unfold.from + (current.form.amount - unfold.from) * (1 - (1 - share) ** 3);
    return { ...shown, form: { ...current.form, amount } };
  }

  async function paint(shown: Composition, rest: boolean): Promise<void> {
    const full = size();
    const active = renderer;
    if (!active) {
      const svg = await traceSvg(shown, full.width / full.height, '');
      const context = canvas.getContext('2d');
      if (!context || disposed) return;
      canvas.width = full.width;
      canvas.height = full.height;
      await drawSvg(context, svg, full.width, full.height);
      return;
    }
    const { samples, shrink } = quality(rest);
    const width = Math.round(full.width * shrink);
    const height = Math.round(full.height * shrink);
    const scene = buildScene(shown);
    // At rest there is time to wait for the best shader. In motion a general one stands in.
    if (rest) await active.prepare(scene, samples);
    if (disposed || renderer !== active) return;
    // Resizing clears the canvas, so do it only when the drawing follows at once.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const started = performance.now();
    const known = active.draw(scene, centered(width, height, samples));
    canvas.dataset.samples = `${samples}`;
    await active.finished();
    // Time spent on compiling, or on a lost context, says nothing about the next drawing.
    if (!known || active.isLost() || renderer !== active) return;
    const spent = ((performance.now() - started) * 1e6) / (width * height * samples ** 2);
    cost = cost === undefined || spent < cost ? spent : cost * 0.8 + spent * 0.2;
  }

  /** While the context is lost there is nothing to draw on. `restore` starts again. */
  const canDraw = () => composition && !busy && !disposed && !renderer?.isLost();

  function tick(now: number) {
    frame = 0;
    if (!canDraw()) return;
    // A hidden tab stops the frames. Cap the gap so the picture resumes where it was.
    const elapsed = Math.min(100, Math.max(0, now - previous)) / 1000;
    previous = now;
    if (playing) moment += elapsed * pace;
    draw(shownAt(now), false);
    if (playing || unfold) request();
  }

  function draw(shown: Composition, rest: boolean) {
    busy = true;
    stale = false;
    const before = changes;
    onFrame(shown);
    paint(shown, rest)
      .then(
        () => true,
        (error: unknown) => {
          if (disposed || renderer?.isLost()) return false;
          console.error(error);
          onFail();
          return false;
        },
      )
      .then((drawn) => {
        busy = false;
        if (disposed || renderer?.isLost()) return;
        // The same drawing would fail again, so wait for a change, even while playing.
        if (!drawn) {
          if (changes !== before) request();
          return;
        }
        if (stale || playing || unfold || (renderer && cost === undefined)) request();
        // The estimate improves with each drawing and may now allow more samples.
        else if (!rest || (renderer && quality(true).samples > Number(canvas.dataset.samples)))
          settle();
        else canvas.dataset.settled = 'true';
      });
  }

  function request() {
    stale = true;
    delete canvas.dataset.settled;
    window.clearTimeout(resting);
    if (!frame && !busy) frame = requestAnimationFrame(tick);
  }

  function settle() {
    window.clearTimeout(resting);
    resting = window.setTimeout(() => {
      if (canDraw()) draw(shownAt(performance.now()), true);
    }, REST_MS);
  }

  function change() {
    changes++;
    request();
  }

  /** Leave a copy of the old picture on top and fade it away. */
  function fade() {
    const context = shade.getContext('2d');
    if (!context || canvas.width < 2) return;
    shade.width = canvas.width;
    shade.height = canvas.height;
    context.drawImage(canvas, 0, 0);
    for (const animation of shade.getAnimations()) animation.cancel();
    shade.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FADE_MS,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });
  }

  const lose = (event: Event) => {
    // Without this the browser never gives the context back.
    event.preventDefault();
    delete canvas.dataset.settled;
    renderer?.dispose();
  };
  const restore = () => {
    renderer = createRenderer(canvas);
    cost = undefined;
    change();
  };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);

  return {
    show(next, jump) {
      const first = !composition;
      // While playing, the moment on screen is ahead. Going back to a rounded one would hold it up.
      if (jump || !playing) moment = next.moment;
      if (jump && !first && !isCalm()) {
        fade();
        const from = canUnfold() ? unfoldFrom(next) : next.form.amount;
        unfold = from === next.form.amount ? undefined : { from, since: performance.now() };
      } else if (isCalm()) unfold = undefined;
      composition = next;
      if (playing) pace = paceOf(next) * (isCalm() ? 0.5 : 1);
      change();
    },
    play(on) {
      playing = on;
      if (composition) {
        moment = composition.moment;
        if (on) pace = paceOf(composition) * (isCalm() ? 0.5 : 1);
      }
      previous = performance.now();
      change();
    },
    resize: change,
    live: () => (playing ? Number(moment.toFixed(4)) : null),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(resting);
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      renderer?.dispose();
    },
  };
}
