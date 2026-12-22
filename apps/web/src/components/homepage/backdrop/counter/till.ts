import { LampBoard } from "../../led";
import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { pictureOf } from "./figures";
import type { Picture } from "./figures";
import { PIECES, POINTS, THANKS, TOTAL, WELCOME } from "./lettering";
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

/** Prints `text` with its right edge at `right`, each dot `size` pixels wide. */
function printDigits(
  pen: Pen,
  color: string,
  text: string,
  right: number,
  y: number,
  size: number,
) {
  let x = right;
  for (const letter of [...text].toReversed()) {
    const rows = DIGITS.get(letter) ?? [];
    x -= (rows[0]?.length ?? 0) * size;
    for (const [dy, row] of rows.entries()) {
      for (let dx = 0; dx < row.length; dx++) {
        if (row.charAt(dx) === "#") box(pen, color, x + dx * size, y + dy * size, size, size);
      }
    }
    x -= size;
  }
}

const yen = (amount: number) => `¥${amount.toLocaleString("en-US")}`;

export type Message = "welcome" | "points" | "thanks" | "sum";
const MESSAGES = { welcome: WELCOME, points: POINTS, thanks: THANKS } as const;

const GLOW = "#4dffc3";
const GHOST = "#0d2a22";
/** The mix's lamps are small, so they shine brighter. */
const LAMP = "#5cffcc";
export const DISPLAY = { width: 74, height: 33 } as const;

type Shown = { readonly message: Message; readonly total: number; readonly count: number };

/** The display turned towards the customer. */
export function drawDisplay(pen: Pen, palette: Palette, x: number, y: number, shown: Shown) {
  drawHousing(pen, palette, x, y);
  printShown(pen, x, y, shown, GHOST);
}

/** How far the glass stands in from the display's edge. */
const RIM = 3;

/** The mix's display, lit by lamps on a canvas behind the stage. */
export class DisplayLamps {
  readonly #board: LampBoard;

  constructor(canvas: HTMLCanvasElement, x: number, y: number, scale: number) {
    const size = { width: DISPLAY.width - 2 * RIM, height: DISPLAY.height - 2 * RIM, scale };
    this.#board = new LampBoard(canvas, size, { board: "#06100d", unlit: "#0f2b23" });
    canvas.style.left = `${(x + RIM) * scale}px`;
    canvas.style.top = `${(y + RIM) * scale}px`;
  }

  /** Draws the housing and leaves its glass open, so that the lamps show through. */
  draw(pen: Pen, palette: Palette, x: number, y: number, shown: Shown): void {
    const { width, height } = DISPLAY;
    drawHousing(pen, palette, x, y);
    pen.clearRect(x + RIM, y + RIM, width - 2 * RIM, height - 2 * RIM);
    this.#board.show(`${shown.message} ${shown.total} ${shown.count}`, (lamps) =>
      printShown(lamps, -RIM, -RIM, shown),
    );
  }
}

function drawHousing(pen: Pen, palette: Palette, x: number, y: number) {
  const { width, height } = DISPLAY;
  const { metal, metalLight, metalShade } = palette;
  const edge = "#101010";
  box(pen, edge, x + 1, y, width - 2, height);
  box(pen, edge, x, y + 1, width, height - 2);
  box(pen, metal, x + 1, y + 1, width - 2, height - 2);
  box(pen, metalLight, x + 1, y + 1, width - 2, 1);
  box(pen, metalShade, x + 1, y + height - 2, width - 2, 1);
  box(pen, "#06100d", x + 3, y + 3, width - 6, height - 6);
}

/** `ghost` is the colour of the digits that are off, on a display that shows them. */
function printShown(pen: Pen, x: number, y: number, shown: Shown, ghost?: string) {
  const { width } = DISPLAY;
  const glow = ghost ? GLOW : LAMP;
  if (shown.message !== "sum") {
    const rows = MESSAGES[shown.message];
    stamp(pen, rows, { "#": glow }, x + Math.round((width - rows[0].length) / 2), y + 8);
    return;
  }
  stamp(pen, TOTAL, { "#": glow }, x + 6, y + 6);
  stamp(pen, PIECES, { "#": glow }, x + width - 13, y + 6);
  printDigits(pen, glow, String(shown.count), x + width - 15, y + 7, 1);
  if (ghost) printDigits(pen, ghost, "88,888", x + width - 6, y + 17, 2);
  printDigits(pen, glow, yen(shown.total), x + width - 6, y + 17, 2);
}

export const TILL = { width: 72, height: 30 } as const;

export type Till = {
  /** The till's lower left corner. */
  readonly x: number;
  readonly y: number;
  /** How far the receipt has come out, in pixels. */
  readonly paper: number;
  /** The row the display's pole reaches up to. */
  readonly pole: number;
};

export function drawTill(pen: Pen, palette: Palette, { x, y, paper, pole }: Till) {
  const { metal, metalLight, metalShade } = palette;
  const edge = "#101010";
  const { width } = TILL;
  box(pen, edge, x, y - 15, width, 15);
  box(pen, metal, x + 1, y - 14, width - 2, 12);
  box(pen, metalLight, x + 1, y - 14, width - 2, 1);
  box(pen, metalShade, x + 1, y - 3, width - 2, 1);
  box(pen, metalShade, x + 5, y - 11, width - 10, 1);
  box(pen, edge, x + width / 2 - 4, y - 8, 8, 2);
  box(pen, edge, x + width - 11, y - 8, 3, 3);
  /* The printer. */
  box(pen, edge, x + 4, y - 29, 25, 15);
  box(pen, "#3c3c3c", x + 5, y - 28, 23, 13);
  box(pen, "#5e5e5e", x + 5, y - 28, 23, 2);
  box(pen, edge, x + 8, y - 25, 17, 2);
  box(pen, "#35e07a", x + 24, y - 19, 2, 1);
  if (paper > 0) {
    const long = Math.round(paper);
    box(pen, "#8f8f8f", x + 9, y - 25 - long, 15, long + 1);
    box(pen, "#ffffff", x + 10, y - 24 - long, 13, long);
    for (let i = 2; i < long - 1; i += 2) {
      box(pen, "#8f8f8f", x + 11, y - 24 - long + i, 5 + ((i * 7) % 4), 1);
      if (i > 3) box(pen, "#3a3a3a", x + 19, y - 24 - long + i, 3, 1);
    }
  }
  /* The keys, their backs to us, and the pole. */
  box(pen, edge, x + 34, y - 23, 34, 9);
  box(pen, metalShade, x + 35, y - 22, 32, 7);
  box(pen, metal, x + 35, y - 22, 32, 2);
  const high = y - 23 - pole;
  box(pen, edge, x + 40, pole, 6, high + 1);
  box(pen, metalShade, x + 41, pole, 4, high);
  box(pen, metalLight, x + 41, pole, 1, high);
}

const TRAY = { width: 44, height: 13 } as const;

/** The money tray. `money` runs from an empty tray, 0, to notes and coins laid down, 1. */
export function drawTray(pen: Pen, x: number, y: number, money: number) {
  const { width, height } = TRAY;
  for (let i = 0; i < height; i++) {
    const lean = Math.round((height - 1 - i) / 4);
    box(pen, "#0c2f5e", x + lean, y + i, width - lean * 2, 1);
    if (i > 0 && i < height - 2) box(pen, "#2b8ff0", x + lean + 1, y + i, width - lean * 2 - 2, 1);
    if (i > 1 && i < height - 3) box(pen, "#1a6cc4", x + lean + 3, y + i, width - lean * 2 - 6, 1);
  }
  box(pen, "#7cc0ff", x + 4, y + 1, width - 8, 1);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 8; i++)
      box(pen, "#4aa2f5", x + 7 + i * 4 + (row % 2), y + 3 + row * 2, 1, 1);
  }
  const lift = Math.round((1 - money) * 40);
  if (money <= 0) return;
  for (const [i, color] of ["#b98a5e", "#d9b48a", "#d9b48a"].entries()) {
    const [nx, ny] = [x + 7 + i * 2, y + 6 - i * 2 + lift];
    box(pen, "#5e4028", nx, ny, 22, 6);
    box(pen, color, nx + 1, ny + 1, 20, 4);
    if (i === 2) {
      box(pen, "#f1dcc0", nx + 8, ny + 1, 5, 4);
      box(pen, "#8a5f3c", nx + 2, ny + 2, 4, 1);
      box(pen, "#8a5f3c", nx + 15, ny + 3, 4, 1);
    }
  }
  for (const [cx, cy, color, light] of [
    [31, 3, "#8e979d", "#eef2f4"],
    [35, 6, "#a8772a", "#ffd97a"],
    [30, 7, "#8e979d", "#eef2f4"],
  ] as const) {
    box(pen, color, x + cx, y + cy + lift, 5, 3);
    box(pen, light, x + cx + 1, y + cy + lift, 3, 2);
  }
}

/** The point card, stamped so far. */
export function drawPointCard(pen: Pen, x: number, y: number) {
  box(pen, "#101010", x + 1, y, 24, 11);
  box(pen, "#101010", x, y + 1, 26, 9);
  box(pen, "#ffffff", x + 1, y + 1, 24, 9);
  box(pen, "#ff4f93", x + 1, y + 1, 24, 3);
  box(pen, "#ffffff", x + 3, y + 2, 8, 1);
  for (let i = 0; i < 10; i++) {
    const [sx, sy] = [x + 3 + (i % 5) * 4, y + 5 + Math.floor(i / 5) * 2];
    box(pen, i < 7 ? "#e8302a" : "#d6d6d6", sx, sy, 3, 1);
  }
}

export const BAG = { width: 58, height: 42 } as const;

const FACE = `
...ww..........ww...
..wwww........wwww..
..wwwww.wwww.wwwww..
..wwwwwwwwwwwwwwww..
.wwwwwwwwwwwwwwwwww.
.wwwwwwwwwwwwwwwwww.
wwwwkkwwwwwwwwkkwwww
wwwwkkwwwwwwwwkkwwww
wwwwkkwwwkkwwwkkwwww
wwppwwwkwkkwkwwwppww
.wppwwwwkwwkwwwwppw.
..wwwwwwwwwwwwwwww..
....wwwwwwwwwwww....`;

const HANDLE = 18;

type Bag = { readonly back: Picture; readonly front: Picture };

/** The open bag in two pictures, its far side and its front, with room between for the shopping. */
function drawBag(): Bag {
  const { width, height } = BAG;
  const [back, front] = [sheet(width, height + HANDLE), sheet(width, height + HANDLE)];
  const top = HANDLE;
  for (const [i, color, thick] of [
    [0, "#101010", 4],
    [1, "#f4f4f4", 2],
  ] as const) {
    box(back, color, 17 + i, i, 24 - i * 2, thick);
    box(back, color, 15 + i, 2 + i, thick, 14);
    box(back, color, 39 + i, 2 + i, thick, 14);
  }
  box(back, "#101010", 3, top - 5, width - 6, 8);
  box(back, "#8f1216", 4, top - 4, width - 8, 7);
  box(front, "#101010", 0, top, width, height);
  box(front, "#e8302a", 1, top + 1, width - 2, height - 2);
  box(front, "#ff6a5e", 1, top + 1, width - 2, 2);
  box(front, "#c01d1f", width - 9, top + 3, 8, height - 4);
  box(front, "#a11217", width - 9, top + 3, 1, height - 4);
  box(front, "#c01d1f", 1, top + height - 4, width - 10, 3);
  stamp(
    front,
    FACE.split("\n").slice(1),
    { w: "#ffffff", k: "#1c1c1c", p: "#ff9cc4" },
    15,
    top + 14,
  );
  return { back: pictureOf(back), front: pictureOf(front) };
}

let bag: Bag | undefined;

export function bagPictures(): Bag {
  bag ??= drawBag();
  return bag;
}
