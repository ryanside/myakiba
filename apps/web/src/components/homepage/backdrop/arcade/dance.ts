import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { ARROWS, STAGE_SCREEN } from "./games/steps";
import type { Lane } from "./games/steps";
import { mix } from "./palette";
import type { Palette } from "./palette";
import { block } from "./shapes";

/** A dance machine for two: its screen, its speakers and the stage in front of them. */
export const DANCE = { width: 98, height: 110 } as const;
export const DANCE_SCREEN = { x: (DANCE.width - STAGE_SCREEN.width) / 2, y: 20 } as const;
/** How far the stage comes forward from the wall of machines. */
const STAGE_DEPTH = 27;

const PAD = { width: 40, cell: 13, depth: 8 } as const;
const PADS = [7, 51] as const;
const PINK = "#ff4f93";
const CYAN = "#35c3f2";

function disc(pen: Pen, color: string, x: number, y: number, radius: number) {
  for (let dy = -radius; dy <= radius; dy++) {
    const half = Math.round(Math.sqrt(radius ** 2 - dy ** 2));
    box(pen, color, x - half, y + dy, half * 2 + 1, 1);
  }
}

function drawSpeakers(pen: Pen, palette: Palette, x: number, neon: string) {
  box(pen, palette.ink, x, 16, 20, 94);
  box(pen, palette.shell[2], x + 1, 17, 18, 92);
  box(pen, palette.shell[1], x + 1, 17, 1, 92);
  box(pen, neon, x + 3, 21, 14, 2);
  box(pen, neon, x + 3, 86, 14, 2);
  box(pen, neon, x + 3, 21, 1, 66);
  box(pen, neon, x + 16, 21, 1, 66);
  for (const [y, r] of [
    [32, 5],
    [48, 6],
    [70, 6],
  ] as const) {
    disc(pen, palette.ink, x + 10, y, r);
    disc(pen, palette.shell[3], x + 10, y, r - 1);
    disc(pen, palette.ink, x + 10, y, r - 3);
    box(pen, palette.shell[1], x + 9, y - 1, 1, 1);
  }
}

export function drawDance(pen: Pen, palette: Palette, x: number, y: number) {
  const { width } = DANCE;
  const [bright, plain, shade, deep] = palette.shell;
  pen.save();
  pen.translate(x, y);
  box(pen, palette.ink, 18, 14, width - 36, 96);
  box(pen, shade, 19, 15, width - 38, 95);
  drawSpeakers(pen, palette, 0, PINK);
  drawSpeakers(pen, palette, width - 20, CYAN);
  box(pen, palette.ink, DANCE_SCREEN.x - 4, 17, STAGE_SCREEN.width + 8, 40);
  box(pen, palette.glass, DANCE_SCREEN.x - 3, 18, STAGE_SCREEN.width + 6, 38);
  box(pen, palette.ink, 20, 58, width - 40, 14);
  box(pen, mix(plain, "#ff9626", palette.spill), 21, 59, width - 42, 6);
  box(pen, shade, 21, 65, width - 42, 5);
  for (const at of [30, 60]) {
    box(pen, "#ffd21f", at, 60, 3, 2);
    box(pen, "#19c37d", at + 4, 60, 3, 2);
  }
  box(pen, deep, 21, 72, width - 42, 38);
  for (let slat = 76; slat < 106; slat += 4) box(pen, palette.ink, 26, slat, width - 52, 1);
  block(pen, palette.ink, 5, 0, width - 10, 16, 3);
  block(pen, bright, 6, 1, width - 12, 14, 2);
  box(pen, PINK, 9, 2, width - 18, 12);
  box(pen, mix(PINK, "#ffffff", 0.45), 9, 2, width - 18, 1);
  for (const lane of [0, 1, 2, 3] as const) {
    stamp(pen, ARROWS[lane], { "#": "#ffffff" }, 21 + lane * 16, 5);
  }
  pen.restore();
}

/** Where each lane's plate lies on a pad: left, front, back, right. */
const PLATES = [
  { column: 0, row: 1, color: PINK },
  { column: 1, row: 2, color: CYAN },
  { column: 1, row: 0, color: CYAN },
  { column: 2, row: 1, color: PINK },
] as const;

/** The stage, its top left corner at `x`, `y`. `pressed` is the plate that glows on the left pad. */
export function drawStage(
  pen: Pen,
  palette: Palette,
  x: number,
  y: number,
  pressed: Lane | undefined,
) {
  const { width } = DANCE;
  const [, plain, shade, deep] = palette.shell;
  box(pen, "rgba(0,0,0,0.22)", x + 2, y + STAGE_DEPTH + 7, width, 2);
  box(pen, palette.ink, x, y - 2, width, STAGE_DEPTH + 9);
  box(pen, palette.chrome, x + 1, y - 1, width - 2, STAGE_DEPTH + 1);
  box(pen, deep, x + 1, y + STAGE_DEPTH, width - 2, 6);
  for (let lamp = 5; lamp < width - 6; lamp += 6) {
    box(pen, lamp % 12 === 5 ? PINK : CYAN, x + lamp, y + STAGE_DEPTH + 2, 3, 2);
  }
  for (const [side, left] of PADS.entries()) {
    const pad = x + left;
    box(pen, palette.ink, pad, y, PAD.width, PAD.depth * 3 + 1);
    const cell = (column: number, row: number) =>
      [pad + 1 + column * PAD.cell, y + 1 + row * PAD.depth] as const;
    for (const corner of [cell(0, 0), cell(2, 0), cell(0, 2), cell(2, 2)]) {
      box(pen, plain, ...corner, 12, 7);
    }
    box(pen, shade, ...cell(1, 1), 12, 7);
    for (const [lane, { column, row, color }] of PLATES.entries()) {
      const at = cell(column, row);
      const lit = side === 0 && lane === pressed;
      box(pen, lit ? mix(color, "#ffffff", 0.35) : palette.glass, ...at, 12, 7);
      drawPlate(pen, lane, at, lit ? "#ffffff" : color);
    }
  }
}

/** The arrows on the floor lie flat, so they are wide and short. */
const FLAT = [
  ["..##....", "########", "########", "..##...."],
  ["...##...", "...##...", "########", "..####.."],
  ["..####..", "########", "...##...", "...##..."],
  ["....##..", "########", "########", "....##.."],
] as const;

function drawPlate(pen: Pen, lane: number, [x, y]: readonly [number, number], color: string) {
  const arrow = FLAT[lane];
  if (arrow) stamp(pen, arrow, { "#": color }, x + 2, y + 2);
}
