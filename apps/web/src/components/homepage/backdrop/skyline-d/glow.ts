import { CITY, MID_CITY } from "./layout";
import type { Street } from "./layout";
import { lightIds } from "./plate";

/** 2x finer grid than baseline (CELL = 2 vs 4) eliminates sloppy boxy glow & off-placement drift. */
export const CELL = 2;

export type Glow = { readonly columns: number; readonly rows: number };
export type Thrown = { readonly id: number; readonly cells: Float32Array };
export type Throw = { readonly grid: Glow; readonly all: readonly Thrown[] };

function smear(
  from: Float32Array,
  to: Float32Array,
  length: number,
  lines: number,
  step: number,
  lineStep: number,
  reach: number,
) {
  if (reach <= 0) {
    to.set(from);
    return;
  }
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

/** 3-pass separable box blur approximates a clean Gaussian with zero square halo artifacts. */
function gaussian(cells: Float32Array, { columns, rows }: Glow, reachX: number, reachY: number) {
  let from = Float32Array.from(cells);
  let to = new Float32Array(cells.length);
  for (let pass = 0; pass < 3; pass++) {
    if (reachX > 0) {
      for (let c = 0; c < 3; c++) {
        smear(from.subarray(c), to.subarray(c), columns, rows, 3, columns * 3, reachX);
      }
      [from, to] = [to, from];
    }
    if (reachY > 0) {
      for (let c = 0; c < 3; c++) {
        smear(from.subarray(c), to.subarray(c), rows, columns, columns * 3, 3, reachY);
      }
      [from, to] = [to, from];
    }
  }
  return from;
}

const NEAR_GAIN = 2.05;
const FAR_GAIN = 1.25;
const SPECULAR_GAIN = 1.85;
const SHEEN_GAIN = 0.72;

/** Picture billboards are lit by white flood/backlights so their thrown bounce is slightly warmer/paler. */
const PICTURE_BOARDS: ReadonlySet<number> = new Set([8, 9, 10, 14]);
const PALE = 0.56;

function paleLight(cells: Float32Array) {
  for (let at = 0; at < cells.length; at += 3) {
    const mean = ((cells[at] ?? 0) + (cells[at + 1] ?? 0) + (cells[at + 2] ?? 0)) / 3;
    for (let c = 0; c < 3; c++) {
      const tube = mean * (c === 2 ? 0.92 : 1);
      cells[at + c] = (cells[at + c] ?? 0) * (1 - PALE) + tube * PALE;
    }
  }
}

/** Throws crisp, accurately placed light onto adjacent walls and vertical wet-road reflections below. */
export function throwLight(street: Street): Throw {
  const grid: Glow = {
    columns: Math.ceil(street.columns / CELL) + 1,
    rows: Math.ceil(street.rows / CELL) + 1,
  };
  const size = grid.columns * grid.rows * 3;
  const sources = new Map<number, Float32Array>();

  for (let y = 0; y < street.rows; y++) {
    const gy = Math.floor(y / CELL);
    for (let x = 0; x < street.columns; x++) {
      const at = y * street.columns + x;
      const id = street.light[at] ?? 0;
      if (id === 0) continue;
      const kind = street.ground[at];
      if (kind !== CITY && kind !== MID_CITY) continue;
      let cells = sources.get(id);
      if (!cells) {
        cells = new Float32Array(size);
        sources.set(id, cells);
      }
      const gx = Math.floor(x / CELL);
      const cell = (gy * grid.columns + gx) * 3;
      const scale = kind === MID_CITY ? 1.12 / (CELL * CELL) : 1 / (CELL * CELL);
      for (let c = 0; c < 3; c++) {
        cells[cell + c] = (cells[cell + c] ?? 0) + (street.shine[at * 3 + c] ?? 0) * scale;
      }
    }
  }

  const kerbCell = Math.floor(street.kerb / CELL);
  const all = lightIds.flatMap((id) => {
    const cells = sources.get(id);
    if (!cells) return [];
    if (PICTURE_BOARDS.has(id)) paleLight(cells);

    // Tight crisp bloom around sign + broader soft wall bounce
    const near = gaussian(cells, grid, 2, 2);
    const far = gaussian(cells, grid, 5, 5);
    // Razor-sharp vertical wet-asphalt reflection column: ZERO horizontal bleed on core!
    const sharpStreak = gaussian(cells, grid, 0, 5);
    const softSheen = gaussian(cells, grid, 2, 7);

    const thrown = new Float32Array(size);
    const roadDepth = Math.max(1, grid.rows - kerbCell);
    for (let y = 0; y < grid.rows; y++) {
      if (y > kerbCell) {
        const below = y - kerbCell;
        const mirrored = Math.round(kerbCell - below * 1.45);
        // Natural Fresnel wet-road reflection: stays luminous down the wet road, fades gently near bottom
        const falloff = Math.max(0.22, 1 - (below / roadDepth) * 0.58);
        for (let i = 0; i < grid.columns * 3; i++) {
          const at = y * grid.columns * 3 + i;
          const mAt = mirrored >= 0 ? mirrored * grid.columns * 3 + i : -1;
          const spec = mAt >= 0 ? (sharpStreak[mAt] ?? 0) * SPECULAR_GAIN : 0;
          const sheen = mAt >= 0 ? (softSheen[mAt] ?? 0) * SHEEN_GAIN : 0;
          thrown[at] = (spec + sheen) * falloff + (far[at] ?? 0) * 0.45;
        }
      } else {
        for (let i = 0; i < grid.columns * 3; i++) {
          const at = y * grid.columns * 3 + i;
          thrown[at] = (near[at] ?? 0) * NEAR_GAIN + (far[at] ?? 0) * FAR_GAIN;
        }
      }
    }
    return [{ id, cells: thrown }];
  });

  return { grid, all };
}
