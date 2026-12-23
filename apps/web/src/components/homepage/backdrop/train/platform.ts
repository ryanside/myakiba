import { BOARD, drawBoard } from "./board";
import type { Notice } from "./board";
import { FLOOR, WIRE } from "./car";
import { pools, shine } from "./light";
import type { Palette } from "./palette";
import { box, seeded } from "./pixels";
import type { Pen } from "./pixels";
import { SIGN, drawSign } from "./sign";

/** Where the page's own parts stand, in the scene's pixels. */
export type Room = {
  readonly width: number;
  readonly height: number;
  /** The calendar's window. */
  readonly window: { readonly left: number; readonly right: number; readonly bottom: number };
};

export type Platform = Room & {
  /** The platform's edge, level with the train's floor. */
  readonly edge: number;
  readonly rail: number;
  /** Where the open floor starts, in front of the yellow line. */
  readonly floor: number;
  readonly sign: number;
  /** Where the lamp board hangs, on a page with room for it beside the sign. */
  readonly board: number | undefined;
  /** The top of the sign and the lamp board. */
  readonly hung: number;
};

const FLOOR_DEPTH = 35;
const TACTILE = 7;

/** The middles of a train's doors and windows, from its left end. */
export type Openings = {
  readonly doors: readonly number[];
  readonly windows: readonly number[];
};

/** Whole patterns, so that no dot of a train that starts left of the page counts below 0. */
const SPILL_AHEAD = 8 * 200;

export function layPlatform(room: Room): Platform {
  const { width, height, window } = room;
  const edge = height - FLOOR_DEPTH;
  const rail = edge + FLOOR - 1;
  const wide = window.right - window.left > SIGN.width + BOARD.width + 12;
  return {
    ...room,
    edge,
    rail,
    floor: edge + 8 + TACTILE,
    sign: wide ? window.left : Math.round((width - SIGN.width) / 2),
    board: wide ? window.right - BOARD.width : undefined,
    hung: rail - WIRE - SIGN.height - 5,
  };
}

/** The town beyond the track, as flat shapes that stay below the calendar. */
function drawTown(pen: Pen, palette: Palette, { width, rail }: Platform) {
  const random = seeded(23);
  for (let x = -8; x < width;) {
    const w = 22 + Math.floor(random() * 40);
    const h = 48 + Math.floor(random() ** 1.6 * 34);
    const top = rail - h;
    box(pen, palette.far, x, top, w - 2, h);
    if (w > 34) box(pen, palette.far, x + 6, top - 6, 13, 6);
    const [across, down] = random() < 0.5 ? [8, 12] : [w - 12, 9];
    for (let y = top + 8; y < rail; y += down) {
      for (let pane = x + 5; pane + across - 4 < x + w - 5; pane += across + 1) {
        if (random() < 0.6) box(pen, palette.farLine, pane, y, across - 3, 3);
      }
    }
    x += w;
  }
}

/** The train's light on the open floor, on a sheet as long as the train. It is worked out where
    the train will stand, so that its pattern lies on the floor's own there. */
export function drawSpill(
  pen: Pen,
  { spill }: Palette,
  { height, floor }: Platform,
  stop: number,
  { doors, windows }: Openings,
) {
  if (!spill) return;
  const start = stop + SPILL_AHEAD;
  const lit = (centers: readonly number[]) => centers.map((center) => start + center);
  const door = pools(lit(doors), floor - 2, { flat: 7, across: 12, down: 18 });
  const window = pools(lit(windows), floor - 4, { flat: 12, across: 16, down: 16 });
  pen.save();
  pen.translate(-start, -floor);
  shine(
    pen,
    { x: start, y: floor, width: pen.canvas.width, height: height - floor },
    spill,
    (x, y) => Math.max(door(x, y), 0.6 * window(x, y)),
  );
  pen.restore();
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

/** What stands in front of the train: the platform's edge and what hangs over it. */
export function drawPlatform(pen: Pen, palette: Palette, platform: Platform) {
  const { width, edge, floor, hung, window, sign, board } = platform;
  box(pen, palette.page, 0, edge, width, floor - edge);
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
}
