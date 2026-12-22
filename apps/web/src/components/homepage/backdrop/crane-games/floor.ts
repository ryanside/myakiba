import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

const threshold = (x: number, y: number) => ((BAYER[y % 4]?.[x % 4] ?? 0) + 0.5) / 16;

/** Rows of a case that run together into one streak on the floor. */
const STREAK = 7;

/** Polished tiles in front of the machines. The lit cases run down them in long streaks. */
export function drawFloor(
  pen: Pen,
  palette: Palette,
  width: number,
  height: number,
  from: number,
  glass: number,
  tall: number,
) {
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
  const lit = pen.getImageData(0, glass, width, tall).data;
  const floor = pen.getImageData(0, from, width, deep);
  for (let y = 0; y < deep; y++) {
    const up = Math.floor((1 - (y + 1) / deep) * (tall - STREAK));
    const fade = palette.shine * (1 - y / deep) ** 1.2;
    for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 4;
      const strong = fade * (threshold(x, y) < 1 - y / deep ? 1 : 0.45);
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let row = 0; row < STREAK; row++)
          sum += lit[((up + row) * width + x) * 4 + channel] ?? 0;
        const ground = floor.data[to + channel] ?? 0;
        floor.data[to + channel] = ground + (sum / STREAK - ground) * strong;
      }
    }
  }
  pen.putImageData(floor, 0, from);
  box(pen, palette.ink, 0, from, width, 1);
}
