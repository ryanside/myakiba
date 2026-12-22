import { lightIds } from "./layout";
import type { Street } from "./layout";
import { PICTURE_BOARDS, SIGNS } from "./plate";

/** Light spreads softly, so it is worked out on a grid this many pixels coarser. */
export const CELL = 4;

export type Glow = { readonly columns: number; readonly rows: number };
/** What one light throws on its surroundings, three channels to a cell. */
export type Thrown = { readonly id: number; readonly cells: Float32Array };

type Throw = { readonly grid: Glow; readonly all: readonly Thrown[] };

/** One pass of a running mean along lines of `length` cells. */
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

function blur(cells: Float32Array, { columns, rows }: Glow, reachX: number, reachY: number) {
  let from = Float32Array.from(cells);
  let to = new Float32Array(cells.length);
  for (let pass = 0; pass < 2; pass++) {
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

const NEAR = 2.1;
const FAR = 1.5;
const MIRROR = 1.5;
/** A lit room keeps most of its light to itself. */
const ROOM_SPILL = 0.5;

/** Picture boards are lit from white tubes, so what they throw is closer to white than they are. */
const PALE = 0.72;

function paleLight(cells: Float32Array) {
  for (let at = 0; at < cells.length; at += 3) {
    const mean = ((cells[at] ?? 0) + (cells[at + 1] ?? 0) + (cells[at + 2] ?? 0)) / 3;
    for (let c = 0; c < 3; c++) {
      const tube = mean * (c === 2 ? 0.9 : 1);
      cells[at + c] = (cells[at + c] ?? 0) * (1 - PALE) + tube * PALE;
    }
  }
}

/** Walls near a light catch it, and the road below holds its long reflection. */
export function throwLight(street: Street): Throw {
  const grid = {
    columns: Math.ceil(street.columns / CELL) + 1,
    rows: Math.ceil(street.rows / CELL) + 1,
  };
  const size = grid.columns * grid.rows * 3;
  const sources = new Map<number, Float32Array>();
  for (const [at, id] of street.light.entries()) {
    if (id === 0) continue;
    let cells = sources.get(id);
    if (!cells) sources.set(id, (cells = new Float32Array(size)));
    const x = Math.floor((at % street.columns) / CELL);
    const y = Math.floor(Math.floor(at / street.columns) / CELL);
    const cell = (y * grid.columns + x) * 3;
    for (let c = 0; c < 3; c++) {
      cells[cell + c] = (cells[cell + c] ?? 0) + (street.shine[at * 3 + c] ?? 0) / CELL ** 2;
    }
  }
  const kerb = Math.floor(street.kerb / CELL);
  const all = lightIds.flatMap((id) => {
    const cells = sources.get(id);
    if (!cells) return [];
    if (PICTURE_BOARDS.has(id)) paleLight(cells);
    const near = blur(cells, grid, 1, 1);
    const far = blur(cells, grid, 5, 5);
    const long = blur(cells, grid, 1, 4);
    const thrown = new Float32Array(size);
    const spill = id > SIGNS ? ROOM_SPILL : 1;
    for (let y = 0; y < grid.rows; y++) {
      const mirrored = Math.round(kerb - (y - kerb) * 1.35);
      for (let i = 0; i < grid.columns * 3; i++) {
        const at = y * grid.columns * 3 + i;
        thrown[at] =
          spill *
          (y > kerb
            ? (far[at] ?? 0) * FAR +
              (mirrored >= 0 ? (long[mirrored * grid.columns * 3 + i] ?? 0) * MIRROR : 0)
            : (near[at] ?? 0) * NEAR + (far[at] ?? 0) * FAR);
      }
    }
    return [{ id, cells: thrown }];
  });
  return { grid, all };
}
