import { hex } from "../crossing/sprite";
import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { mix } from "./palette";
import type { Palette } from "./palette";

/** Someone on a stool, seen from behind. The stool's feet stand on the bottom row. */
export const PLAYER = { width: 56, height: 74 } as const;

const HEAD = [
  "......HHHHHH......",
  "...HHHHLLHHHHH....",
  "..HHHLLLLLHHHHH...",
  ".HHHLLLLHHHHHHHH..",
  ".HHLLLHHHHHHHHHH..",
  "HHHLLHHHHHHHHHHHH.",
  "HHHHHHHHHHHHHHHHH.",
  "HHHHHHHHHHHHHHHHH.",
  "HHHHHHHHHHHHHHHHK.",
  "HHHHHHHHHHHHHHHHK.",
  "HHHHHHHHHHHHHHHKK.",
  ".HHHHHHHHHHHHHHKK.",
  ".HHHHKHHHHKHHHKK..",
  "..KHHKHHHHKHKKK...",
  "...KKSKHHKSKKK....",
  ".....SSSSSSS......",
  "......TTTTT.......",
] as const;

type Style = "short" | "long" | "tails" | "bun";
export type Look = {
  readonly style: Style;
  readonly hair: string;
  readonly cloth: string;
  /** The shop's bag that stands by the stool. */
  readonly bag?: string;
};

/** Half the width of the shoulders and arms, row by row down to the seat. */
const SHOULDERS = [4, 7, 9, 10, 11, 12, 12, 13, 13, 14, 14, 14, 15, 15, 15, 15, 14, 13, 12, 11, 10];
const TORSO = 22;

export function drawHair(pen: Pen, { style, hair }: Look, x: number, y: number) {
  const shade = mix(hair, "#000000", 0.4);
  const shine = mix(hair, "#ffffff", 0.22);
  const inks = { H: hair, L: shine, K: shade, S: "#ebebeb", T: "#bdbdbd" };
  stamp(pen, HEAD, inks, x, y);
  if (style === "long") {
    box(pen, hair, x, y + 8, 17, 16);
    box(pen, hair, x + 1, y + 24, 15, 3);
    for (const lock of [3, 7, 12]) box(pen, shade, x + lock, y + 17, 1, 10);
    box(pen, shade, x + 15, y + 10, 2, 13);
    box(pen, shine, x + 3, y + 9, 1, 6);
  } else if (style === "tails") {
    for (const side of [x - 4, x + 16]) {
      box(pen, "#8a8a8a", side + 1, y + 5, 3, 2);
      box(pen, hair, side, y + 7, 5, 15);
      box(pen, hair, side + 1, y + 22, 3, 3);
      box(pen, shade, side + 3, y + 9, 1, 14);
    }
  } else if (style === "bun") {
    box(pen, hair, x + 5, y - 4, 7, 6);
    box(pen, hair, x + 6, y - 5, 5, 1);
    box(pen, shine, x + 6, y - 3, 2, 1);
    box(pen, shade, x + 5, y + 1, 7, 1);
  }
}

function drawBody(pen: Pen, { cloth }: Look, middle: number, y: number, press: number) {
  const shade = mix(cloth, "#000000", 0.34);
  const shine = mix(cloth, "#ffffff", 0.14);
  for (const [row, half] of SHOULDERS.entries()) {
    const left = half + (press < 0 && row > 9 ? 1 : 0);
    const right = half + (press > 0 && row > 9 ? 1 : 0);
    box(pen, cloth, middle - left, y + row, left + right, 1);
    box(pen, shade, middle + right - 2, y + row, 2, 1);
    if (row > 1) box(pen, shine, middle - left, y + row, 1, 1);
    if (row > 6 && row < 19)
      for (const arm of [-10, 9]) box(pen, shade, middle + arm, y + row, 1, 1);
  }
  box(pen, shade, middle, y + 8, 1, 10);
}

/** A round stool on chrome legs, its middle at `middle` and its feet on row `foot`. */
export function drawStool(pen: Pen, palette: Palette, middle: number, foot: number) {
  const seat = foot - 24;
  for (const x of [middle - 8, middle + 6]) box(pen, palette.ink, x - 1, seat + 5, 4, 19);
  for (const x of [middle - 8, middle + 6]) box(pen, palette.chrome, x, seat + 5, 2, 18);
  box(pen, palette.chromeShade, middle - 6, seat + 15, 12, 1);
  box(pen, palette.ink, middle - 11, seat - 1, 22, 7);
  box(pen, palette.ink, middle - 9, seat - 2, 18, 9);
  box(pen, palette.dark ? "#4a4a4a" : "#3a3a3a", middle - 10, seat, 20, 3);
  box(pen, palette.dark ? "#4a4a4a" : "#3a3a3a", middle - 8, seat - 1, 16, 1);
  box(pen, "#8a8a8a", middle - 7, seat, 8, 1);
  box(pen, "#1f1f1f", middle - 10, seat + 3, 20, 2);
  box(pen, palette.chrome, middle - 8, seat + 5, 16, 1);
}

function drawLegs(pen: Pen, palette: Palette, middle: number, foot: number) {
  const cloth = palette.dark ? "#3c3c3c" : "#2a2a2a";
  for (const x of [middle - 5, middle + 1]) {
    box(pen, cloth, x, foot - 19, 4, 14);
    box(pen, mix(cloth, "#000000", 0.4), x + 3, foot - 19, 1, 14);
    box(pen, "#f2f2f2", x, foot - 6, 4, 3);
  }
  box(pen, cloth, middle - 10, foot - 29, 20, 4);
}

/** Lights the outline of a drawing that faces a bright screen. */
function lightEdge(pen: Pen, color: string, share: number, until: number) {
  const { width, height } = pen.canvas;
  const image = pen.getImageData(0, 0, width, height);
  const { data } = image;
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = (data[i * 4 + 3] ?? 0) > 0 ? 1 : 0;
  const light = hex(color);
  for (let y = 0; y < until; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!solid[i]) continue;
      const open = [i - 1, i + 1, i - width].filter((beside) => !solid[beside]).length;
      if (open === 0) continue;
      for (const c of [0, 1, 2] as const) {
        const from = data[i * 4 + c] ?? 0;
        data[i * 4 + c] = from + (light[c] - from) * share;
      }
    }
  }
  pen.putImageData(image, 0, 0);
}

function outline(pen: Pen, color: string) {
  const { width, height } = pen.canvas;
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
  pen.globalCompositeOperation = "source-over";
}

/** Lights a person's edges down to row `until` and rings them with ink. */
export function finish(pen: Pen, palette: Palette, light: string, until: number) {
  if (palette.rim > 0) lightEdge(pen, light, palette.rim, until);
  outline(pen, palette.ink);
  return pen.canvas;
}

function drawBag(pen: Pen, color: string, x: number, y: number) {
  const shade = mix(color, "#000000", 0.3);
  box(pen, "#f2f2f2", x + 3, y - 4, 1, 4);
  box(pen, "#f2f2f2", x + 7, y - 4, 1, 4);
  box(pen, "#f2f2f2", x + 4, y - 5, 3, 1);
  box(pen, color, x, y, 11, 13);
  box(pen, shade, x + 9, y, 2, 13);
  box(pen, "#ffffff", x + 2, y + 4, 5, 4);
}

export type Lean = -1 | 0 | 1;

/** One picture of a player. `lean` is the hand that is busy. */
export function drawPlayer(palette: Palette, look: Look, light: string, lean: Lean) {
  const pen = sheet(PLAYER.width, PLAYER.height);
  const middle = PLAYER.width / 2;
  const foot = PLAYER.height - 1;
  drawLegs(pen, palette, middle, foot);
  drawStool(pen, palette, middle, foot);
  const top = foot - 26 - TORSO;
  drawBody(pen, look, middle, top, lean);
  drawHair(pen, look, middle - 9 + lean, top - 16);
  if (look.bag !== undefined) drawBag(pen, look.bag, middle + 14, foot - 13);
  return finish(pen, palette, light, foot - 26);
}
