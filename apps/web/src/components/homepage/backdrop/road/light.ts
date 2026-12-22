/** Light is worked out on a coarser grid than the picture, in cells of this many pixels. */
export const CELL = 3;

export type Grid = { readonly columns: number; readonly rows: number };

export const gridOf = (columns: number, rows: number): Grid => ({
  columns: Math.ceil(columns / CELL) + 1,
  rows: Math.ceil(rows / CELL) + 1,
});

export const cellsOf = (grid: Grid) => new Float32Array(grid.columns * grid.rows * 3);

/** Where the cell that holds a pixel starts in the grid's numbers. */
export const cellAt = (grid: Grid, x: number, y: number) =>
  (Math.floor(y / CELL) * grid.columns + Math.floor(x / CELL)) * 3;

function smear(
  from: Float32Array,
  to: Float32Array,
  length: number,
  lines: number,
  step: number,
  lineStep: number,
  reach: number,
) {
  const width = reach * 2 + 1;
  for (let line = 0; line < lines; line++) {
    const start = line * lineStep;
    let sum = 0;
    for (let i = -reach; i < length; i++) {
      if (i + reach < length) sum += from[start + (i + reach) * step] ?? 0;
      if (i - reach - 1 >= 0) sum -= from[start + (i - reach - 1) * step] ?? 0;
      if (i >= 0) to[start + i * step] = sum / width;
    }
  }
}

export function blur(
  cells: Float32Array,
  { columns, rows }: Grid,
  reachX: number,
  reachY: number,
): Float32Array {
  let from = Float32Array.from(cells);
  let to = new Float32Array(cells.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < 3; c++) {
      smear(from.subarray(c), to.subarray(c), columns, rows, 3, columns * 3, reachX);
    }
    [from, to] = [to, from];
    for (let c = 0; c < 3; c++) {
      smear(from.subarray(c), to.subarray(c), rows, columns, columns * 3, 3, reachY);
    }
    [from, to] = [to, from];
  }
  return from;
}

export type Mirror = {
  /** The row of cells the road starts on. */
  readonly kerb: number;
  readonly gain: number;
  /** How many rows of the town each row of road holds. */
  readonly squash: number;
};

/** Lays what stands over the kerb on the road below it, dimmer with distance. */
export function mirror(
  cells: Float32Array,
  onto: Float32Array,
  grid: Grid,
  { kerb, gain, squash }: Mirror,
) {
  const width = grid.columns * 3;
  const depth = Math.max(1, grid.rows - kerb);
  for (let y = kerb; y < grid.rows; y++) {
    const below = y - kerb;
    const from = Math.round(kerb - 1 - below * squash) * width;
    if (from < 0) return;
    const fade = gain * (1 - (below / depth) * 0.5);
    for (let i = 0; i < width; i++) {
      onto[y * width + i] = (onto[y * width + i] ?? 0) + (cells[from + i] ?? 0) * fade;
    }
  }
}

export type Sampler = (x: number, y: number, into: Float32Array) => void;

/** Reads the grid between its cells, so light has no steps of its own. */
export function sampler(cells: Float32Array, grid: Grid): Sampler {
  return (x, y, into) => {
    const gx = Math.max(0, (x + 0.5) / CELL - 0.5);
    const gy = Math.max(0, (y + 0.5) / CELL - 0.5);
    const left = Math.min(grid.columns - 2, Math.floor(gx));
    const top = Math.min(grid.rows - 2, Math.floor(gy));
    const fx = gx - left;
    const fy = gy - top;
    const cell = (top * grid.columns + left) * 3;
    const below = cell + grid.columns * 3;
    for (let c = 0; c < 3; c++) {
      into[c] =
        ((cells[cell + c] ?? 0) * (1 - fx) + (cells[cell + 3 + c] ?? 0) * fx) * (1 - fy) +
        ((cells[below + c] ?? 0) * (1 - fx) + (cells[below + 3 + c] ?? 0) * fx) * fy;
    }
  };
}
