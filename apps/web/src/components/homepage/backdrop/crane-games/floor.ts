import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

/** Tiles in front of the machines. */
export function drawFloor(pen: Pen, palette: Palette, width: number, height: number, from: number) {
  const deep = height - from;
  box(pen, palette.tile, 0, from, width, deep);
  const centre = width / 2;
  for (const row of [0.3, 0.72])
    box(pen, palette.grout, 0, from + Math.round(row * deep), width, 1);
  for (let y = 0; y < deep; y++) {
    const wide = 26 * (1 + (y / deep) * 0.5);
    const reach = Math.ceil(centre / wide);
    for (let i = -reach; i <= reach; i++) {
      box(pen, palette.grout, Math.round(centre + i * wide), from + y, 1, 1);
    }
  }
  box(pen, palette.ink, 0, from, width, 1);
}
