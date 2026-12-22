import { BOARD, drawBoard } from "./board";
import type { Notice } from "./board";
import { FLOOR, WIRE } from "./car";
import type { Palette } from "./palette";
import { box, seeded } from "./pixels";
import type { Pen } from "./pixels";
import { SIGN, drawSign } from "./sign";

/** Where the page's own parts stand, in the scene's pixels. */
export type Room = {
  readonly width: number;
  readonly height: number;
  /** The section's frame, whose two sides are the platform's columns. */
  readonly frame: readonly [left: number, right: number];
  /** The calendar's window. */
  readonly window: { readonly left: number; readonly right: number; readonly bottom: number };
};

export type Platform = Room & {
  /** The platform's edge, level with the train's floor. */
  readonly edge: number;
  readonly rail: number;
  readonly columns: readonly number[];
  readonly sign: number;
  /** Where the lamp board hangs, on a page with room for it beside the sign. */
  readonly board: number | undefined;
  /** The top of the sign and the lamp board. */
  readonly hung: number;
};

const FLOOR_DEPTH = 35;
const TACTILE = 7;
const ROOF = 9;

export function layPlatform(room: Room): Platform {
  const { width, height, frame, window } = room;
  const edge = height - FLOOR_DEPTH;
  const rail = edge + FLOOR - 1;
  const [left, right] = frame;
  const bay = (right - left) / 2;
  const wide = window.right - window.left > SIGN.width + BOARD.width + 12;
  return {
    ...room,
    edge,
    rail,
    columns: [left - 2 * bay, left - bay, left, right, right + bay, right + 2 * bay].map(
      Math.round,
    ),
    sign: wide ? window.left : Math.round((width - SIGN.width) / 2),
    board: wide ? window.right - BOARD.width : undefined,
    hung: rail - WIRE - SIGN.height - 5,
  };
}

function drawColumn(pen: Pen, palette: Palette, x: number, edge: number) {
  const foot = edge + 22;
  for (let i = 0; i < 20; i++) {
    const depth = Math.round(20 - Math.sqrt(400 - (20 - i) ** 2)) + 1;
    for (const side of [x - 5 - i, x + 4 + i]) {
      box(pen, palette.steel, side, ROOF, 1, depth);
      box(pen, palette.frame, side, ROOF + depth - 1, 1, 1);
    }
  }
  box(pen, palette.frame, x - 4, ROOF, 8, foot - ROOF);
  box(pen, palette.steel, x - 3, ROOF, 6, foot - ROOF);
  box(pen, palette.steelLine, x + 1, ROOF, 1, foot - ROOF);
  box(pen, palette.yellow, x - 3, foot - 16, 6, 5);
  box(pen, palette.frame, x - 6, foot - 3, 12, 3);
}

const LAMP = 30;
/** How far a column's curved arm reaches along the canopy. */
const BRACKET = 25;

/** The canopy across the top, with a row of strip lamps between its columns. */
function drawCanopy(pen: Pen, palette: Palette, { width, columns }: Platform) {
  box(pen, palette.steel, 0, 0, width, ROOF - 1);
  box(pen, palette.steelLine, 0, 2, width, 1);
  for (let x = 4; x < width; x += 6) box(pen, palette.steelLine, x, 5, 1, 1);
  box(pen, palette.frame, 0, ROOF - 1, width, 1);
  for (const [i, from] of columns.entries()) {
    const to = columns[i + 1];
    if (to === undefined) break;
    const lamps = Math.max(1, Math.round((to - from) / 90));
    const gap = (to - from - 2 * BRACKET) / lamps;
    for (let lamp = 0; lamp < lamps; lamp++) {
      const at = Math.round(from + BRACKET + gap * (lamp + 0.5) - LAMP / 2);
      for (const rod of [at + 4, at + LAMP - 5]) box(pen, palette.frame, rod, ROOF, 1, 3);
      box(pen, palette.frame, at, ROOF + 3, LAMP, 4);
      box(pen, palette.lamp, at + 1, ROOF + 4, LAMP - 2, 2);
    }
  }
}

/** The town beyond the track, as flat shapes. */
function drawTown(pen: Pen, palette: Palette, { width, rail }: Platform) {
  const random = seeded(23);
  for (let x = -8; x < width;) {
    const w = 22 + Math.floor(random() * 40);
    const h = 78 + Math.floor(random() ** 1.6 * 130);
    const top = rail - h;
    box(pen, palette.far, x, top, w - 2, h);
    if (w > 34) box(pen, palette.far, x + 6, top - 6, 13, 6);
    if (h > 130) box(pen, palette.far, x + w - 9, top - 16, 1, 16);
    const [across, down] = random() < 0.5 ? [8, 12] : [w - 12, 9];
    for (let y = top + 8; y < rail; y += down) {
      for (let pane = x + 5; pane + across - 4 < x + w - 5; pane += across + 1) {
        if (random() < 0.6) box(pen, palette.farLine, pane, y, across - 3, 3);
      }
    }
    x += w;
  }
}

/** What stands beyond the train: the town, the track, and the wire it draws from. */
export function drawTrack(pen: Pen, palette: Palette, platform: Platform) {
  const { width, edge, rail } = platform;
  drawTown(pen, palette, platform);
  box(pen, palette.thin, 0, rail - WIRE, width, 1);
  box(pen, palette.page, 0, edge - 10, width, 10);
  box(pen, palette.steelLine, 0, edge - 10, width, 1);
  box(pen, palette.steelLine, 0, edge - 2, width, 1);
}

function hang(pen: Pen, palette: Palette, left: number, right: number, from: number, to: number) {
  for (const x of [left, right]) box(pen, palette.frame, x, from, 2, to - from);
}

/** Changes what the lamp board says. */
export function drawNotice(
  pen: Pen,
  palette: Palette,
  { board, hung }: Platform,
  notice: Notice,
  run: number,
) {
  if (board !== undefined) drawBoard(pen, palette.steelLine, [board, hung], notice, run);
}

/** What stands in front of the train: the platform's edge, the canopy and what hangs from it. */
export function drawPlatform(pen: Pen, palette: Palette, platform: Platform) {
  const { width, height, edge, hung, window, sign, board } = platform;
  box(pen, palette.page, 0, edge, width, height - edge);
  box(pen, palette.ink, 0, edge, width, 1);
  box(pen, palette.steel, 0, edge + 1, width, 2);
  box(pen, palette.ink, 0, edge + 3, width, 1);
  box(pen, palette.yellow, 0, edge + 8, width, TACTILE);
  for (let x = 1; x < width; x += 3) {
    for (let y = edge + 9; y < edge + 8 + TACTILE; y += 2) {
      box(pen, palette.yellowShade, x, y, 1, 1);
    }
  }
  for (let x = 14; x < width; x += 15) box(pen, palette.yellowShade, x, edge + 8, 1, TACTILE);
  const from = window.bottom - 8;
  hang(pen, palette, sign + 16, sign + SIGN.width - 18, from, hung);
  drawSign(pen, palette, sign, hung);
  if (board !== undefined) hang(pen, palette, board + 16, board + BOARD.width - 18, from, hung);
  drawCanopy(pen, palette, platform);
  for (const x of platform.columns) drawColumn(pen, palette, x, edge);
}
