import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { pictureOf } from "./figures";
import type { Picture } from "./figures";
import type { Palette } from "./palette";

const DIGITS = new Map<string, readonly string[]>([
  ["0", ["###", "#.#", "#.#", "#.#", "###"]],
  ["1", [".#.", "##.", ".#.", ".#.", "###"]],
  ["2", ["###", "..#", "###", "#..", "###"]],
  ["3", ["###", "..#", ".##", "..#", "###"]],
  ["4", ["#.#", "#.#", "###", "..#", "..#"]],
  ["5", ["###", "#..", "###", "..#", "###"]],
  ["6", ["###", "#..", "###", "#.#", "###"]],
  ["7", ["###", "..#", "..#", ".#.", ".#."]],
  ["8", ["###", "#.#", "###", "#.#", "###"]],
  ["9", ["###", "#.#", "###", "..#", "###"]],
  [",", [".", ".", ".", "#", "#"]],
  ["¥", ["#.#", "#.#", "###", ".#.", "###"]],
]);

const EDGE = "#1c1c1c";
export const TILL = { width: 36, height: 26 } as const;

/** The till, its lower left corner at `x` and `foot`, with the total turned towards us. */
export function drawTill(pen: Pen, palette: Palette, x: number, foot: number, total: number) {
  const { metal, metalLight, metalShade } = palette;
  const { width, height } = TILL;
  const top = foot - height;
  box(pen, EDGE, x + 15, top + 11, 6, 5);
  box(pen, metalShade, x + 16, top + 11, 4, 5);
  box(pen, EDGE, x, top + 14, width, 12);
  box(pen, metal, x + 1, top + 15, width - 2, 10);
  box(pen, metalLight, x + 1, top + 15, width - 2, 2);
  box(pen, metalShade, x + 1, top + 23, width - 2, 2);
  box(pen, EDGE, x + 14, top + 20, 8, 1);
  box(pen, EDGE, x + 2, top, width - 4, 12);
  box(pen, "#07120e", x + 3, top + 1, width - 6, 10);
  let right = x + width - 5;
  for (const letter of [..."¥", ...total.toLocaleString("en-US")].toReversed()) {
    const rows = DIGITS.get(letter) ?? [];
    right -= rows[0]?.length ?? 0;
    stamp(pen, rows, { "#": "#43e0a8" }, right, top + 4);
    right -= 1;
  }
}

/** The bag without its handle. */
export const BAG = { width: 33, height: 24 } as const;
const HANDLE = 14;

const FACE = [
  ".w........w.",
  ".ww......ww.",
  ".wwwwwwwwww.",
  "wwwwwwwwwwww",
  "wwkwwwwwwkww",
  "wwkwwkkwwkww",
  "wpwwwwwwwwpw",
  ".wwwwwwwwww.",
] as const;

type Bag = { readonly back: Picture; readonly front: Picture };

/** The open bag in two pictures, its far side and its front, with room between for the shopping. */
function drawBag(): Bag {
  const { width, height } = BAG;
  const [back, front] = [sheet(width, height + HANDLE), sheet(width, height + HANDLE)];
  box(back, "#c01d1f", 10, 0, 13, 2);
  box(back, "#c01d1f", 9, 1, 2, HANDLE - 3);
  box(back, "#c01d1f", 22, 1, 2, HANDLE - 3);
  box(back, EDGE, 2, HANDLE - 3, width - 4, 5);
  box(back, "#8f1216", 3, HANDLE - 2, width - 6, 4);
  box(front, EDGE, 0, HANDLE, width, height);
  box(front, "#e8302a", 1, HANDLE + 1, width - 2, height - 2);
  box(front, "#c01d1f", width - 6, HANDLE + 1, 5, height - 2);
  stamp(front, FACE, { w: "#ffffff", k: EDGE, p: "#ff9cc4" }, 8, HANDLE + 8);
  return { back: pictureOf(back), front: pictureOf(front) };
}

let bag: Bag | undefined;

/** Draws one side of the bag, its lower left corner at `x` and `foot`. */
export function drawBagSide(pen: Pen, side: keyof Bag, x: number, foot: number) {
  bag ??= drawBag();
  const { image, height } = bag[side];
  pen.drawImage(image, x, foot - height);
}
