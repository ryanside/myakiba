import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

/** Someone on a stool, seen from behind. The stool's feet stand on the row over the last. */
export const PLAYER = { width: 40, height: 48 } as const;

const MIDDLE = PLAYER.width / 2;
const FOOT = PLAYER.height - 1;
const SEAT = FOOT - 16;
const NECK = SEAT - 14;

const HEAD = [
  "....HHHHHH....",
  "..HHHLLHHHHH..",
  ".HHHLLHHHHHHH.",
  ".HHLLHHHHHHHH.",
  "HHHLHHHHHHHHHH",
  "HHHHHHHHHHHHHK",
  "HHHHHHHHHHHHHK",
  "HHHHHHHHHHHHKK",
  ".HHHHHHHHHHHK.",
  ".HHKHHHHKHHKK.",
  "..KHKHHKHKKK..",
  "....SSSSSS....",
  ".....TTTT.....",
] as const;
const SKIN = "#f0c3a0";
const INKS = { H: "#4a3226", L: "#7a5642", K: "#2e1e17", S: SKIN, T: "#c98f6c" } as const;

const SHIRT = "#f2f2f2";
const FOLD = "#bdbdbd";
const JEANS = "#2f4f86";
/** Half the width of the back, row by row down to the seat. */
const BACK = [4, 7, 8, 9, 9, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8];

function drawStool(pen: Pen, palette: Palette) {
  for (const x of [MIDDLE - 7, MIDDLE + 5])
    box(pen, palette.chrome, x, SEAT + 4, 2, FOOT - SEAT - 4);
  box(pen, palette.chrome, MIDDLE - 5, SEAT + 10, 10, 1);
  box(pen, "#e8203a", MIDDLE - 9, SEAT, 18, 3);
  box(pen, "#9c1023", MIDDLE - 9, SEAT + 3, 18, 1);
}

function drawLegs(pen: Pen) {
  for (const x of [MIDDLE - 4, MIDDLE + 1]) {
    box(pen, JEANS, x, SEAT + 4, 3, 8);
    box(pen, SHIRT, x, SEAT + 12, 3, 2);
  }
  box(pen, JEANS, MIDDLE - 8, SEAT - 2, 16, 2);
}

function drawBody(pen: Pen, reach: number) {
  for (const [row, half] of BACK.slice(0, SEAT - 2 - NECK).entries()) {
    box(pen, SHIRT, MIDDLE - half, NECK + row, half * 2, 1);
    box(pen, FOLD, MIDDLE + half - 2, NECK + row, 2, 1);
  }
  for (const [side, out] of [
    [-1, 0],
    [1, reach],
  ] as const) {
    const at = (from: number, wide: number) => (side < 0 ? MIDDLE - from - wide : MIDDLE + from);
    box(pen, SHIRT, at(8, 4), NECK + 3, 4, 4);
    box(pen, SHIRT, at(10 + out, 3), NECK + 1, 3, 5);
    box(pen, SKIN, at(10 + out, 3), NECK - 1, 3, 3);
  }
}

function outline(pen: Pen, color: string) {
  const { width, height } = PLAYER;
  const around = sheet(width, height);
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    around.drawImage(pen.canvas, x, y);
  }
  around.globalCompositeOperation = "source-in";
  box(around, color, 0, 0, width, height);
  pen.globalCompositeOperation = "destination-over";
  pen.drawImage(around.canvas, 0, 0);
}

/** `reach` is how far the right hand has moved over the buttons. */
export function drawPlayer(palette: Palette, reach: 0 | 1) {
  const pen = sheet(PLAYER.width, PLAYER.height);
  drawStool(pen, palette);
  drawLegs(pen);
  drawBody(pen, reach);
  stamp(pen, HEAD, INKS, MIDDLE - 7, NECK - 12);
  outline(pen, palette.ink);
  return pen.canvas;
}
