import { RAMP_STEPS, type Rgb, toRgb } from './color';
import { MAX_PLATES, type Scene, type ScenePlate, WAVES } from './resolve';
import { fragment, VERTEX } from './shader';

/** The part of the sheet to draw, in units, and how finely. */
export interface View {
  left: number;
  top: number;
  /** Units per pixel. */
  scale: number;
  width: number;
  height: number;
  /** Each pixel averages this many samples squared. */
  samples: number;
}

/** Show the middle of the sheet, with the short side 1000 units long. */
export function centered(width: number, height: number, samples: number): View {
  const scale = 1000 / Math.min(width, height);
  return { left: (-width * scale) / 2, top: (-height * scale) / 2, scale, width, height, samples };
}

export interface Renderer {
  /**
   * Draw into the canvas, starting from its lower left. `tileX`, `tileY` and `tile` select one
   * square of a larger view, in pixels. Returns whether the best shader was ready; if not, the
   * general one stood in for it, in lower quality.
   */
  draw(scene: Scene, view: View, tileX?: number, tileY?: number, tile?: number): boolean;
  /**
   * Draw the same picture in several strips, out of sight, and show it once it is whole. Between
   * strips the computer is free for the rest of the page, which matters without a graphics card.
   * Gives up and returns null as soon as `wanted` says no; the canvas then keeps what it had.
   */
  drawInStrips(
    scene: Scene,
    view: View,
    strips: number,
    wanted: () => boolean,
  ): Promise<boolean | null>;
  /**
   * Resolves once the fastest shader for this scene is ready, or `wanted` says no. `draw` works
   * without it.
   */
  prepare(scene: Scene, samples: number, wanted?: () => boolean): Promise<void>;
  /** Resolves when everything drawn so far has reached the canvas. */
  finished(): Promise<void>;
  /** Whether the browser has taken the WebGL context back. Drawing then does nothing. */
  isLost(): boolean;
  /** `release` also gives the canvas's WebGL context back, for canvases that are thrown away. */
  dispose(release?: boolean): void;
}

interface Program {
  handle: WebGLProgram;
  ready: boolean;
  places: Map<string, WebGLUniformLocation | null>;
}

const MAX_PROGRAMS = 24;
/** The general shader draws any scene, more slowly. These are its samples per side. */
const STAND_IN_SAMPLES = 2;
const PICTURE_SAMPLES = 4;

/** Wait without holding up the page. */
const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    if (!document.hidden) {
      setTimeout(resolve, ms);
      return;
    }
    // Timers in a hidden tab fire once a second or less, which would all but stop an export.
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/**
 * Returns null when the browser has no WebGL 2. With `specialize`, each kind of scene gets its own
 * faster shader. Without it, one shader draws everything, which suits many small pictures. `clear`
 * leaves the background transparent.
 */
export function createRenderer(
  canvas: HTMLCanvasElement,
  specialize = true,
  clear = false,
): Renderer | null {
  const context = canvas.getContext('webgl2', {
    alpha: clear,
    antialias: false,
    depth: false,
    // Keeps the picture readable after it is shown, for cross-fades and tests.
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  }) as WebGL2RenderingContext | null;
  if (!context) return null;
  const gl = context;
  // Lets shaders compile in the background. Without it, checking a shader waits for it.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map<string, Program>();
  const inks = new Float32Array(RAMP_STEPS * MAX_PLATES * 3);
  const waves = new Float32Array(WAVES * MAX_PLATES * 3);

  function compile(key: string, source: string): Program {
    const known = programs.get(key);
    if (known) return known;
    const handle = gl.createProgram();
    const attach = (type: number, text: string) => {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
    };
    attach(gl.VERTEX_SHADER, VERTEX);
    attach(gl.FRAGMENT_SHADER, source);
    gl.linkProgram(handle);
    const program = { handle, ready: false, places: new Map() };
    programs.set(key, program);
    const oldest = [...programs].find(([name]) => name !== 'general');
    if (programs.size > MAX_PROGRAMS && oldest) {
      gl.deleteProgram(oldest[1].handle);
      programs.delete(oldest[0]);
    }
    return program;
  }

  function isReady(program: Program, wait: boolean): boolean {
    if (program.ready || gl.isContextLost()) return true;
    const done = parallel?.COMPLETION_STATUS_KHR;
    if (!wait && done && !gl.getProgramParameter(program.handle, done)) return false;
    if (!gl.getProgramParameter(program.handle, gl.LINK_STATUS)) {
      const shaders = gl.getAttachedShaders(program.handle) ?? [];
      const logs = shaders.map((shader) => gl.getShaderInfoLog(shader)).join(' ');
      throw new Error(`The artwork shader did not compile. ${logs}`);
    }
    program.ready = true;
    return true;
  }

  const general = () =>
    compile('general', fragment(specialize ? STAND_IN_SAMPLES : PICTURE_SAMPLES));

  function fixed(scene: Scene, samples: number): Program {
    const { form, plates } = scene;
    if (!specialize || plates.length === 0) return general();
    // Every entry is filled, so the arrays keep their declared length.
    const each = (type: string, read: (plate: ScenePlate) => unknown) => {
      const values = Array.from({ length: MAX_PLATES }, (_, i) =>
        read(plates[i] ?? (plates[0] as ScenePlate)),
      );
      return `${type}[${MAX_PLATES}](${values.join(', ')})`;
    };
    const choices = {
      uForm: `${form}`,
      uPlateCount: `${plates.length}`,
      uPattern: each('int', (plate) => plate.pattern),
      uBlend: each('int', (plate) => plate.blend),
      uByForm: each('bool', (plate) => plate.byForm),
      uInkCount: each('int', (plate) => plate.inks.length),
      uWaveCount: each('int', (plate) => plate.waveCount),
      uGraded: each('bool', (plate) => plate.growth !== 0),
      uMirrored: `${scene.mirror > 0}`,
      uSplits: `${scene.split > 0}`,
      uGrained: `${scene.grain > 0}`,
      uClear: `${clear}`,
    };
    const key = `${samples} ${Object.values(choices).join(' ')}`;
    return programs.get(key) ?? compile(key, fragment(samples, choices));
  }

  /** Choose a shader and give it the scene. Returns whether it is the best one, and was ready. */
  function load(scene: Scene, view: View, tileX: number, tileY: number, height: number): boolean {
    const { plates } = scene;
    const best = fixed(scene, view.samples);
    const known = best.ready;
    const program = isReady(best, false) ? best : general();
    isReady(program, true);
    const at = (name: string) => {
      const { places, handle } = program;
      if (!places.has(name)) places.set(name, gl.getUniformLocation(handle, name));
      return places.get(name) ?? null;
    };
    const each = <T>(read: (plate: ScenePlate) => T): T[] => plates.map(read);

    // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook.
    gl.useProgram(program.handle);
    gl.uniform4f(at('uView'), view.left, view.top, view.scale, height);
    gl.uniform2f(at('uTile'), tileX, tileY);
    gl.uniform3fv(at('uGround'), toRgb(scene.ground));
    gl.uniform1i(at('uForm'), scene.form);
    gl.uniform1f(at('uAmount'), scene.amount);
    gl.uniform1f(at('uSize'), scene.size);
    gl.uniform1f(at('uDetail'), scene.detail);
    gl.uniform2f(at('uTurn'), scene.cos, scene.sin);
    gl.uniform2f(at('uCenter'), scene.x, scene.y);
    gl.uniform1f(at('uTime'), scene.time);
    gl.uniform3fv(at('uBodies'), scene.bodies);
    gl.uniform1i(at('uBodyCount'), scene.bodyCount);
    gl.uniform4fv(at('uSines'), scene.sines);
    gl.uniform2f(at('uTone'), scene.toneBase, scene.toneScale);
    gl.uniform1i(at('uMirrored'), Number(scene.mirror > 0));
    gl.uniform1i(at('uSplits'), Number(scene.split > 0));
    gl.uniform1i(at('uGrained'), Number(scene.grain > 0));
    gl.uniform1i(at('uClear'), Number(clear));
    gl.uniform3f(at('uFinish'), scene.mirror, scene.split, scene.grain);
    const { zoom, viewCos, viewSin } = scene;
    gl.uniform3f(at('uCamera'), viewCos / zoom, viewSin / zoom, zoom);
    gl.uniform1i(at('uPlateCount'), plates.length);
    if (plates.length) {
      gl.uniform1iv(
        at('uPattern'),
        each((plate) => plate.pattern),
      );
      gl.uniform4fv(at('uPlace'), each(({ x, y, cos, sin }) => [x, y, cos, sin]).flat());
      gl.uniform1fv(
        at('uPitch'),
        each((plate) => plate.pitch),
      );
      gl.uniform3fv(at('uPress'), each((p) => [p.weight, p.follow, p.swell]).flat());
      gl.uniform4fv(at('uShape'), each((p) => [p.count, p.depth, p.shift, p.hub]).flat());
      gl.uniform2fv(at('uGrade'), each((p) => [p.growth, p.scale]).flat());
      gl.uniform1iv(
        at('uGraded'),
        each((plate) => Number(plate.growth !== 0)),
      );
      plates.forEach((plate, i) => {
        waves.set(plate.waves, i * WAVES * 3);
      });
      gl.uniform3fv(at('uWaves'), waves);
      gl.uniform1iv(
        at('uWaveCount'),
        each((plate) => plate.waveCount),
      );
      gl.uniform1iv(
        at('uBlend'),
        each((plate) => plate.blend),
      );
      gl.uniform1iv(
        at('uByForm'),
        each((plate) => Number(plate.byForm)),
      );
      gl.uniform1iv(
        at('uInkCount'),
        each((plate) => plate.inks.length),
      );
      plates.forEach((plate, i) => {
        plate.inks.forEach((ink, j) => {
          inks.set(toRgb(ink) satisfies Rgb, (i * RAMP_STEPS + j) * 3);
        });
      });
      gl.uniform3fv(at('uInks'), inks);
    }
    return known;
  }

  async function finished(): Promise<void> {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    gl.flush();
    while (!gl.isContextLost()) {
      await pause(1);
      const state = gl.clientWaitSync(fence, gl.SYNC_FLUSH_COMMANDS_BIT, 0);
      if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) break;
      if (state === gl.WAIT_FAILED) break;
    }
    gl.deleteSync(fence);
  }

  /** Where strips are drawn. */
  let hidden: { frame: WebGLFramebuffer; store: WebGLRenderbuffer; size: string } | undefined;
  function hiddenFrame(width: number, height: number): WebGLFramebuffer {
    hidden ??= { frame: gl.createFramebuffer(), store: gl.createRenderbuffer(), size: '' };
    gl.bindFramebuffer(gl.FRAMEBUFFER, hidden.frame);
    if (hidden.size !== `${width} ${height}`) {
      hidden.size = `${width} ${height}`;
      gl.bindRenderbuffer(gl.RENDERBUFFER, hidden.store);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.RENDERBUFFER,
        hidden.store,
      );
    }
    return hidden.frame;
  }

  return {
    draw(scene, view, tileX = 0, tileY = 0, tile = 0) {
      const width = tile ? Math.min(tile, view.width - tileX) : view.width;
      const height = tile ? Math.min(tile, view.height - tileY) : view.height;
      const known = load(scene, view, tileX, tileY, height);
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return known;
    },
    async drawInStrips(scene, view, strips, wanted) {
      const { width, height } = view;
      const known = load(scene, view, 0, 0, height);
      const frame = hiddenFrame(width, height);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.SCISSOR_TEST);
      let complete = true;
      for (let i = 0; i < strips && complete; i++) {
        const from = Math.round((i * height) / strips);
        gl.scissor(0, from, width, Math.round(((i + 1) * height) / strips) - from);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        await finished();
        complete = wanted() && !gl.isContextLost();
      }
      gl.disable(gl.SCISSOR_TEST);
      if (complete) {
        // Resizing clears the canvas, so the picture has to follow at once.
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(
          0,
          0,
          width,
          height,
          0,
          0,
          width,
          height,
          gl.COLOR_BUFFER_BIT,
          gl.NEAREST,
        );
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return complete ? known : null;
    },
    async prepare(scene, samples, wanted = () => true) {
      while (!isReady(fixed(scene, samples), false) && wanted()) {
        await pause(8);
      }
    },
    finished,
    isLost: () => gl.isContextLost(),
    dispose(release = false) {
      for (const { handle } of programs.values()) gl.deleteProgram(handle);
      programs.clear();
      if (hidden) {
        gl.deleteFramebuffer(hidden.frame);
        gl.deleteRenderbuffer(hidden.store);
        hidden = undefined;
      }
      // Browsers allow only a few contexts at a time, so give this one back at once.
      if (release) gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
