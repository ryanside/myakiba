import { mixed, stepsDown } from "../../mix";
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
  if (mixed()) {
    layCases(pen, palette, lit, width, from, deep, tall);
    box(pen, palette.ink, 0, from, width, 1);
    return;
  }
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

/** What is darker than this gives no light: the posts between two cases. */
const DIM = 46;
/** A lit part of the row narrower than this is a gap between two things, not a case. */
const NARROW = 8;

type Case = { readonly left: number; readonly right: number };

/** The lit cases of the row, told apart by the dark posts between them. */
function casesIn(lit: Uint8ClampedArray, width: number, tall: number): readonly Case[] {
  const cases: Case[] = [];
  let left = 0;
  // The column past the edge gives no light, so it ends the last case.
  for (let x = 0; x <= width; x++) {
    let sum = 0;
    for (let y = 0; y < (x < width ? tall : 0); y++) {
      const spot = (y * width + x) * 4;
      sum += Math.max(lit[spot] ?? 0, lit[spot + 1] ?? 0, lit[spot + 2] ?? 0);
    }
    if (sum / tall >= DIM) continue;
    if (x - left >= NARROW) cases.push({ left, right: x });
    left = x + 1;
  }
  return cases;
}

/**
 * Each case lies on the tiles as one solid shape, in flat steps of the colours above it. What is
 * colourful counts for more than the white of the case, or every step would be grey.
 */
function layCases(
  pen: Pen,
  palette: Palette,
  lit: Uint8ClampedArray,
  width: number,
  from: number,
  deep: number,
  tall: number,
) {
  const shine = Math.min(1, palette.shine * 1.5);
  for (const { left, right } of casesIn(lit, width, tall)) {
    for (const { row, thick, tone, wide } of stepsDown(deep)) {
      const up = Math.floor((1 - (row + thick) / deep) * tall);
      const sum = [0, 0, 0];
      let count = 0;
      for (let y = up; y < Math.min(tall, up + Math.max(STREAK, thick)); y++) {
        for (let x = left; x < right; x++) {
          const spot = (y * width + x) * 4;
          const [r = 0, g = 0, b = 0] = lit.subarray(spot, spot + 3);
          const weight = 8 + Math.max(r, g, b) - Math.min(r, g, b);
          for (const [c, light] of [r, g, b].entries()) sum[c] = (sum[c] ?? 0) + light * weight;
          count += weight;
        }
      }
      const [r = 0, g = 0, b = 0] = sum.map((all) => Math.round(all / Math.max(1, count)));
      const middle = (left + right) / 2;
      for (const [part, share] of [
        [1, 0.5],
        [0.72, 0.6],
      ] as const) {
        const half = ((right - left) / 2) * part * wide;
        pen.globalAlpha = shine * tone * share;
        box(
          pen,
          `rgb(${r} ${g} ${b})`,
          Math.round(middle - half),
          from + 1 + row,
          Math.round(half * 2),
          thick,
        );
      }
    }
  }
  pen.globalAlpha = 1;
}
