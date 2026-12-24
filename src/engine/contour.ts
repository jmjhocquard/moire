/** A regular grid of samples. `isInside` and `cross` describe the shape to outline. */
export interface Grid {
  columns: number;
  rows: number;
  inside: Uint8Array;
  /** Where the outline crosses between an inner and an outer sample: 0 at the inner one, 1 at the other. */
  cross(inner: number, outer: number): number;
}

/**
 * Marching squares. For each arrangement of inner corners, the sides an outline joins, keeping the
 * inside on its left. Corners count 1, 2, 4, 8 from the top left clockwise. Sides are 0 top,
 * 1 right, 2 bottom, 3 left. Where two inner corners meet diagonally they stay apart.
 */
const JOINS: number[][] = [
  [],
  [3, 0],
  [0, 1],
  [3, 1],
  [1, 2],
  [3, 0, 1, 2],
  [0, 2],
  [3, 2],
  [2, 3],
  [2, 0],
  [0, 1, 2, 3],
  [2, 1],
  [1, 3],
  [1, 0],
  [0, 3],
  [],
];

/**
 * Outline a shape. Each result is a closed loop of x, y pairs in grid steps. The outermost samples
 * must be outside, so that every outline closes.
 */
export function outline({ columns, rows, inside, cross }: Grid): Float64Array[] {
  // Sides are numbered by the sample they start from: even for the side going right, odd for down.
  const next = new Int32Array(columns * rows * 2).fill(-1);
  const starts: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let i = row * columns, end = i + columns - 1; i < end; i++) {
      const corners =
        (inside[i] as number) |
        ((inside[i + 1] as number) << 1) |
        ((inside[i + columns + 1] as number) << 2) |
        ((inside[i + columns] as number) << 3);
      if (corners === 0 || corners === 15) continue;
      const joins = JOINS[corners] as number[];
      const side = (n: number) =>
        n === 0 ? i * 2 : n === 1 ? i * 2 + 3 : n === 2 ? (i + columns) * 2 : i * 2 + 1;
      for (let j = 0; j < joins.length; j += 2) {
        const from = side(joins[j] as number);
        next[from] = side(joins[j + 1] as number);
        starts.push(from);
      }
    }
  }

  const loops: Float64Array[] = [];
  for (const start of starts) {
    if (next[start] === -1) continue;
    const points: number[] = [];
    let edge = start;
    while (next[edge] !== -1) {
      const from = edge >> 1;
      const to = edge & 1 ? from + columns : from + 1;
      const share = inside[from] ? cross(from, to) : 1 - cross(to, from);
      const x = from % columns;
      const y = (from - x) / columns;
      points.push(edge & 1 ? x : x + share, edge & 1 ? y + share : y);
      const following = next[edge] as number;
      next[edge] = -1;
      edge = following;
    }
    if (points.length >= 6) loops.push(Float64Array.from(points));
  }
  return loops;
}

/** Drop points that lie within `tolerance` of the line between their neighbors (Douglas-Peucker). */
export function simplify(loop: Float64Array, tolerance: number): Float64Array {
  const count = loop.length / 2;
  const x = (i: number) => loop[(i % count) * 2] as number;
  const y = (i: number) => loop[(i % count) * 2 + 1] as number;
  let far = 0;
  let reach = -1;
  for (let i = 1; i < count; i++) {
    const distance = (x(i) - x(0)) ** 2 + (y(i) - y(0)) ** 2;
    if (distance > reach) [far, reach] = [i, distance];
  }
  const keep = new Uint8Array(count + 1);
  keep[0] = 1;
  keep[far] = 1;
  const spans = [0, far, far, count];
  while (spans.length) {
    const to = spans.pop() as number;
    const from = spans.pop() as number;
    const dx = x(to) - x(from);
    const dy = y(to) - y(from);
    const length = Math.hypot(dx, dy) || 1;
    let worst = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const distance = Math.abs((x(i) - x(from)) * dy - (y(i) - y(from)) * dx) / length;
      if (distance > worst) [worst, at] = [distance, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    spans.push(from, at, at, to);
  }
  const kept: number[] = [];
  for (let i = 0; i < count; i++) if (keep[i]) kept.push(x(i), y(i));
  return Float64Array.from(kept);
}
