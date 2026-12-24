export interface Random {
  /** Uniform in [0, 1). */
  next(): number;
  pick<T>(options: readonly T[]): T;
  /** Uniform over min, min + step, ..., max. */
  range(min: number, max: number, step: number): number;
  sign(): 1 | -1;
}

/** Mulberry32: a small 32-bit generator with identical output in every JavaScript engine. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    pick: (options) => options[Math.floor(next() * options.length)] as (typeof options)[number],
    range: (min, max, step) => {
      const steps = Math.round((max - min) / step);
      return min + Math.floor(next() * (steps + 1)) * step;
    },
    sign: () => (next() < 0.5 ? -1 : 1),
  };
}
