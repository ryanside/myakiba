import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

/** An upright cabinet from the front, about 40 pixels to the metre. */
export const CABINET = { width: 44, height: 66 } as const;
export const SCREEN = { x: 6, y: 11, width: 32, height: 26 } as const;

/** A block with its four corner dots taken away. */
function block(pen: Pen, color: string, x: number, y: number, w: number, h: number) {
  box(pen, color, x + 1, y, w - 2, h);
  box(pen, color, x, y + 1, w, h - 2);
}

function drawHead(pen: Pen, palette: Palette, sign: string) {
  const [bright, plain, shade] = palette.shell;
  block(pen, palette.ink, 3, 0, 38, 12);
  block(pen, plain, 4, 1, 36, 11);
  box(pen, bright, 5, 1, 34, 1);
  box(pen, shade, 38, 2, 2, 10);
  box(pen, palette.ink, 7, 3, 30, 4);
  box(pen, sign, 8, 4, 28, 2);
}

function drawMonitor(pen: Pen, palette: Palette) {
  const [bright, plain, shade] = palette.shell;
  box(pen, palette.ink, 2, 9, 40, 31);
  box(pen, plain, 3, 9, 38, 31);
  box(pen, bright, 3, 9, 1, 30);
  box(pen, shade, 39, 9, 2, 30);
  block(pen, palette.glass, 4, 9, 36, 30);
}

function drawPanel(pen: Pen, palette: Palette) {
  const [bright, plain, shade, deep] = palette.shell;
  block(pen, palette.ink, 0, 38, CABINET.width, 11);
  block(pen, bright, 1, 39, CABINET.width - 2, 9);
  box(pen, plain, 1, 44, CABINET.width - 2, 2);
  box(pen, shade, 1, 46, CABINET.width - 2, 1);
  box(pen, deep, 2, 47, CABINET.width - 4, 1);
  box(pen, palette.ink, 8, 40, 1, 3);
  box(pen, "#e8203a", 7, 37, 3, 3);
  for (const [i, color] of ["#19c37d", "#ffd21f", "#2f8cff"].entries()) {
    box(pen, color, 28 + i * 4, 41, 2, 2);
  }
}

function drawBase(pen: Pen, palette: Palette) {
  const [, plain, shade, deep] = palette.shell;
  box(pen, palette.ink, 3, 48, 38, 18);
  box(pen, plain, 4, 48, 36, 15);
  box(pen, deep, 4, 48, 36, 2);
  box(pen, shade, 38, 50, 2, 13);
  box(pen, palette.seam, 8, 52, 26, 9);
  box(pen, plain, 9, 53, 24, 7);
  box(pen, palette.ink, 18, 55, 1, 3);
  box(pen, "#e8203a", 22, 55, 2, 3);
}

/** One machine. `sign` is the colour of the plain strip where a game's name would be. */
export function drawCabinet(pen: Pen, palette: Palette, sign: string) {
  drawBase(pen, palette);
  drawMonitor(pen, palette);
  drawHead(pen, palette, sign);
  drawPanel(pen, palette);
}
