import type { Composition } from '../engine/composition';
import { drawSvg, traceSvg } from '../engine/export';
import { paceOf, safePace, unfoldFrom } from '../engine/motion';
import { centered, createRenderer, type Renderer } from '../engine/renderer';
import { buildScene } from '../engine/resolve';
import {
  evaluate,
  isAnimated,
  type Motion,
  periodOf,
  positionAt,
  secondsAt,
} from '../engine/timeline';
import type { Playhead } from './playhead';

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
/** Shares of the full width and height to draw while things move, for slow computers. */
const SHRINKS = [1, 0.6, 0.4];
/** A drawing that takes longer than this is made in strips, so that the page stays quick. */
const STRIP_BUDGET = 30;
const MAX_STRIPS = 40;
/** Strips for the first drawing, before it is known how long one takes. */
const FIRST_STRIPS = 6;

export interface Stage {
  /** `jump` marks a new picture, which fades in and unfolds. */
  show(composition: Composition, jump: boolean): void;
  /** `full` plays a motion at its own speed even if it flashes. */
  play(on: boolean, full?: boolean): void;
  resize(): void;
  /** The moment on screen while the form moves by itself, otherwise null. */
  live(): number | null;
  dispose(): void;
}

interface StageOptions {
  playhead: Playhead;
  isCalm(): boolean;
  /** Called with what is on screen, several times a second while it changes. */
  onFrame(shown: Composition): void;
  /** Called when the artwork cannot be drawn. It is tried again after the next change. */
  onFail(): void;
  /** Called when a motion that plays once has reached its end. */
  onEnd(): void;
}

/**
 * Keeps the canvas up to date. It measures how long drawings take, uses fewer samples or pixels
 * while things move if they take too long, and redraws in full quality once they rest.
 */
export function createStage(
  canvas: HTMLCanvasElement,
  shade: HTMLCanvasElement,
  { playhead, isCalm, onFrame, onFail, onEnd }: StageOptions,
): Stage {
  let renderer: Renderer | null = createRenderer(canvas);
  let composition: Composition | undefined;
  let moment = 0;
  let pace = 0;
  let playing = false;
  let full = false;
  let animated = false;
  /** Seconds played, at the speed of the motion. */
  let seconds = 0;
  let measuring = 0;
  let moving = false;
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
    const shrink = SHRINKS.find((n) => once * n * n < LIVE_BUDGET * 2) ?? SHRINKS.at(-1);
    return { samples, shrink: shrink ?? 1 };
  }

  /** Whether there is time for a new picture to fade in and unfold. */
  function isQuick(): boolean {
    const { width, height } = size();
    const { shrink } = quality(false);
    return ((cost ?? 0) * width * height * shrink ** 2) / 1e6 < UNFOLD_BUDGET;
  }

  function shownAt(now: number): Composition {
    const current = composition as Composition;
    if (animated) return evaluate(current, playhead.get());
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

  /** Returns whether the picture was finished. One at rest gives way to anything new. */
  async function paint(shown: Composition, rest: boolean): Promise<boolean> {
    const whole = size();
    const still = animated ? (composition as Composition) : shown;
    const active = renderer;
    if (!active) {
      const svg = await traceSvg(shown, whole.width / whole.height, '', still);
      const context = canvas.getContext('2d');
      if (!context || disposed) return false;
      canvas.width = whole.width;
      canvas.height = whole.height;
      await drawSvg(context, svg, whole.width, whole.height);
      return true;
    }
    const { samples, shrink } = quality(rest);
    const width = Math.round(whole.width * shrink);
    const height = Math.round(whole.height * shrink);
    const scene = buildScene(shown, still);
    const wanted = () => !disposed && renderer === active && !(rest && stale);
    // At rest there is time to wait for the best shader. In motion a general one stands in.
    if (rest) await active.prepare(scene, samples, wanted);
    if (!wanted()) return false;
    const view = centered(width, height, samples);
    const millions = (width * height * samples ** 2) / 1e6;
    const strips =
      cost === undefined
        ? FIRST_STRIPS
        : Math.min(MAX_STRIPS, Math.ceil((cost * millions) / STRIP_BUDGET));
    const started = performance.now();
    let known: boolean | null;
    if (strips > 1) known = await active.drawInStrips(scene, view, strips, wanted);
    else {
      // Resizing clears the canvas, so do it only when the drawing follows at once.
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      known = active.draw(scene, view);
      await active.finished();
    }
    if (known === null) return false;
    canvas.dataset.samples = `${samples}`;
    // Time spent on compiling, or on a lost context, says nothing about the next drawing.
    if (!known || active.isLost() || renderer !== active) return true;
    const spent = (performance.now() - started) / millions;
    cost = cost === undefined || spent < cost ? spent : cost * 0.8 + spent * 0.2;
    return true;
  }

  /** While the context is lost there is nothing to draw on. `restore` starts again. */
  const canDraw = () => composition && !busy && !disposed && !renderer?.isLost();

  /** A motion follows the clock, so it takes as long as it says however slowly it is drawn. */
  function advance(time: number) {
    const motion = composition?.motion as Motion;
    seconds += time;
    moving = true;
    playhead.set(positionAt(motion, seconds));
    moving = false;
    if (motion.mode === 'once' && playhead.get() === (motion.reverse ? 0 : 1)) {
      playing = false;
      onEnd();
    }
  }

  function setPace() {
    window.clearTimeout(measuring);
    if (!composition || !playing) return;
    const safe = animated ? (full ? 1 : safePace(composition)) : paceOf(composition);
    pace = safe * (isCalm() ? 0.5 : 1);
  }

  /** Go on from where the playhead stands, and on the way back if that is where it was. */
  function resume({ motion }: Composition, before: Composition | undefined) {
    if (!motion) return;
    const position = playhead.get();
    if (Math.abs(positionAt(motion, seconds) - position) < 1e-6) return;
    const was = before?.motion;
    const isBack = was?.mode === 'pingpong' && (seconds / periodOf(was)) % 1 > 0.5;
    const out = secondsAt(motion, position);
    seconds = isBack && motion.mode === 'pingpong' ? periodOf(motion) - out : out;
  }

  const seek = () => {
    if (moving || !composition?.motion) return;
    seconds = secondsAt(composition.motion, playhead.get());
    if (animated) change();
  };
  const unfollow = playhead.follow(seek);

  function tick(now: number) {
    frame = 0;
    if (!canDraw()) return;
    // A hidden tab stops the frames. Cap the gap so the picture resumes where it was.
    const elapsed = Math.max(0, now - previous) / 1000;
    previous = now;
    if (playing && animated) advance(Math.min(1, elapsed) * pace);
    else if (playing) moment += Math.min(0.1, elapsed) * pace;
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
        (done) => done || stale,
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
      const wasAnimated = animated;
      animated = isAnimated(next);
      if (jump && !first && !isCalm()) {
        // Copying the old picture waits for the computer to finish it, so only do that if it is quick.
        if (isQuick()) fade();
        const from = !animated && isQuick() ? unfoldFrom(next) : next.form.amount;
        unfold = from === next.form.amount ? undefined : { from, since: performance.now() };
      } else if (isCalm()) unfold = undefined;
      resume(next, composition);
      composition = next;
      // Measuring takes a while, so during a drag it waits for a pause.
      window.clearTimeout(measuring);
      if (animated && wasAnimated) measuring = window.setTimeout(setPace, 250);
      else setPace();
      change();
    },
    play(on, atFullSpeed = false) {
      playing = on;
      full = atFullSpeed;
      if (composition) {
        moment = composition.moment;
        resume(composition, composition);
        setPace();
      }
      previous = performance.now();
      change();
    },
    resize: change,
    live: () => (playing && !animated ? Number(moment.toFixed(4)) : null),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(resting);
      window.clearTimeout(measuring);
      unfollow();
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      renderer?.dispose();
    },
  };
}
