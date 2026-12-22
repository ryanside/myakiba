import { CELL, blur, cellAt, cellsOf, mirror } from "../road/light";
import type { Grid } from "../road/light";
import { CITY, FAR_CITY } from "./layout";
import type { Street } from "./layout";
import { lightIds } from "./plate";

export type Thrown = { readonly id: number; readonly cells: Float32Array };

const SQUASH = 1.45;
const SHARE = 1 / (CELL * CELL);

/** Big picture boards are lit by white lamps, so the light they throw is paler than their print. */
const PICTURE_BOARDS: ReadonlySet<number> = new Set([8, 9, 10, 14]);
const PALE = 0.56;

function pale(cells: Float32Array) {
  for (let at = 0; at < cells.length; at += 3) {
    const mean = ((cells[at] ?? 0) + (cells[at + 1] ?? 0) + (cells[at + 2] ?? 0)) / 3;
    for (let c = 0; c < 3; c++) cells[at + c] = (cells[at + c] ?? 0) * (1 - PALE) + mean * PALE;
  }
}

/** The light each sign throws on the walls, the air and the wet road. */
export function throwLight(street: Street, grid: Grid): readonly Thrown[] {
  const sources = new Map<number, Float32Array>();
  for (const [at, id] of street.light.entries()) {
    if (id === 0) continue;
    const cells = sources.get(id) ?? cellsOf(grid);
    sources.set(id, cells);
    const cell = cellAt(grid, at % street.columns, Math.floor(at / street.columns));
    for (let c = 0; c < 3; c++) {
      cells[cell + c] = (cells[cell + c] ?? 0) + (street.shine[at * 3 + c] ?? 0) * SHARE;
    }
  }
  const kerb = Math.floor(street.kerb / CELL);
  return lightIds.flatMap((id) => {
    const cells = sources.get(id);
    if (!cells) return [];
    if (PICTURE_BOARDS.has(id)) pale(cells);
    const near = blur(cells, grid, 2, 2);
    const far = blur(cells, grid, 6, 6);
    const thrown = near.map((value, i) => value * 1.9 + (far[i] ?? 0) * 1.5);
    thrown.fill(0, kerb * grid.columns * 3);
    mirror(blur(cells, grid, 1, 4), thrown, grid, { kerb, gain: 1.3, squash: SQUASH });
    mirror(far, thrown, grid, { kerb, gain: 1.5, squash: SQUASH });
    return [{ id, cells: thrown }];
  });
}

/** The colour of the town by day, as the road gives it back. */
export function mirrorTown(street: Street, grid: Grid): Float32Array {
  const town = cellsOf(grid);
  for (const [at, kind] of street.ground.entries()) {
    if (kind !== CITY && kind !== FAR_CITY) continue;
    const cell = cellAt(grid, at % street.columns, Math.floor(at / street.columns));
    for (let c = 0; c < 3; c++) {
      town[cell + c] = (town[cell + c] ?? 0) + (street.surface[at * 3 + c] ?? 0) * SHARE;
    }
  }
  const onRoad = cellsOf(grid);
  const kerb = Math.floor(street.kerb / CELL);
  mirror(blur(town, grid, 2, 4), onRoad, grid, { kerb, gain: 1, squash: SQUASH });
  return onRoad;
}
