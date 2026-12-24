import { RAMP_STEPS, type Rgb, toRgb } from './color';
import type { Scene, ScenePlate } from './resolve';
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
   * square of a larger view, in pixels.
   */
  draw(scene: Scene, view: View, tileX?: number, tileY?: number, tile?: number): void;
  /** Resolves once the fastest shader for this scene is ready. `draw` works without it. */
  prepare(scene: Scene, samples: number): Promise<void>;
  dispose(): void;
}

interface Program {
  handle: WebGLProgram;
  ready: boolean;
  places: Map<string, WebGLUniformLocation | null>;
}

const MAX_PROGRAMS = 24;

/** Returns null when the browser has no WebGL 2. */
export function createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer | null {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  }) as WebGL2RenderingContext | null;
  if (!context) return null;
  const gl = context;
  // Lets shaders compile in the background. Without it, checking a shader waits for it.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map<string, Program>();
  const inks = new Float32Array(RAMP_STEPS * 2 * 3);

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
    const [oldest] = programs;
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

  const general = (samples: number) => compile(`${samples}`, fragment(samples));

  function fixed({ form, plates }: Scene, samples: number): Program {
    if (plates.length === 0) return general(samples);
    // Two entries always, so the arrays keep their declared length.
    const pair = (type: string, read: (plate: ScenePlate) => unknown) => {
      const [a, b = a] = plates as [ScenePlate, ScenePlate?];
      return `${type}[2](${read(a)}, ${read(b as ScenePlate)})`;
    };
    const choices = {
      uForm: `${form}`,
      uPlateCount: `${plates.length}`,
      uPattern: pair('int', (plate) => plate.pattern),
      uBlend: pair('int', (plate) => plate.blend),
      uByForm: pair('bool', (plate) => plate.byForm),
      uInkCount: pair('int', (plate) => plate.inks.length),
    };
    const key = `${samples} ${Object.values(choices).join(' ')}`;
    return programs.get(key) ?? compile(key, fragment(samples, choices));
  }

  return {
    draw(scene, view, tileX = 0, tileY = 0, tile = 0) {
      const { plates } = scene;
      const best = fixed(scene, view.samples);
      const program = isReady(best, false) ? best : general(view.samples);
      isReady(program, true);
      const at = (name: string) => {
        const { places, handle } = program;
        if (!places.has(name)) places.set(name, gl.getUniformLocation(handle, name));
        return places.get(name) ?? null;
      };
      const each = <T>(read: (plate: ScenePlate) => T): T[] => plates.map(read);
      const width = tile ? Math.min(tile, view.width - tileX) : view.width;
      const height = tile ? Math.min(tile, view.height - tileY) : view.height;

      // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook.
      gl.useProgram(program.handle);
      gl.viewport(0, 0, width, height);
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
        gl.uniform1fv(
          at('uArms'),
          each((plate) => plate.arms),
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
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    async prepare(scene, samples) {
      while (!isReady(fixed(scene, samples), false)) {
        await new Promise((resolve) => setTimeout(resolve, 8));
      }
    },
    dispose() {
      for (const { handle } of programs.values()) gl.deleteProgram(handle);
      programs.clear();
    },
  };
}
