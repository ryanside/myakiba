import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Picture } from "../counter/figures";
import type { Palette } from "./palette";

/** Where a shop stands. Everything is in the scene's dots. */
export type Front = {
  readonly x: number;
  /** The row where the walls meet the pavement. */
  readonly foot: number;
  /** The top of doors and shop windows. */
  readonly glass: number;
  /** The top of the ground floor. */
  readonly top: number;
  /** The part of the street that the screen shows. */
  readonly seen: { readonly from: number; readonly to: number };
};

/** Something that gives light at night, and how much. */
export type Lit = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly power: number;
};

export type Shop = {
  readonly width: number;
  readonly draw: (pen: Pen, palette: Palette, front: Front) => readonly Lit[];
};

/** The height of the wall under a shop window. */
export const SILL = 14;

export function framed(
  pen: Pen,
  line: string,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  box(pen, line, x, y, w, h);
  box(pen, color, x + 1, y + 1, w - 2, h - 2);
}

export const widthOf = (word: readonly string[]) => word[0]?.length ?? 0;

/** Sets a word with its middle on `x` and its middle row on `y`. */
export function letter(pen: Pen, color: string, word: readonly string[], x: number, y: number) {
  const left = Math.round(x - widthOf(word) / 2);
  stamp(pen, word, { "#": color }, left, Math.round(y - word.length / 2));
}

export function standOn(
  pen: Pen,
  { image, width, height }: Picture,
  middle: number,
  floor: number,
) {
  pen.drawImage(image, Math.round(middle - width / 2), floor - height);
}

const SHADE = "rgb(21 22 31 / 0.3)";

/** By day, what stands on the pavement throws a short shadow away to the right. */
export function drawShade(pen: Pen, { dark }: Palette, x: number, foot: number, w: number) {
  if (dark) return;
  for (let row = 0; row < 6; row++) box(pen, SHADE, x + row * 4, foot - 1 - row, w, 1);
}

/** By day, the shadow of something that juts out of the wall over it. */
export function drawEaves(pen: Pen, { dark }: Palette, x: number, y: number, w: number, h: number) {
  if (!dark) box(pen, SHADE, x, y, w, h);
}

/** The sky in the glass: two slanting bands, kept inside the pane. */
export function drawGlare(pen: Pen, x: number, y: number, w: number, h: number, at: number) {
  pen.save();
  pen.beginPath();
  pen.rect(x, y, w, h);
  pen.clip();
  for (const [offset, wide] of [
    [0, 9],
    [14, 3],
  ] as const) {
    for (let row = 0; row < h; row++) {
      const left = x + at + offset - Math.floor(row / 2);
      box(pen, "rgb(255 255 255 / 0.2)", left, y + row, wide, 1);
    }
  }
  pen.restore();
}
