import { WIRE } from "./car";
import type { Palette } from "./palette";
import { box, line } from "./pixels";
import type { Pen } from "./pixels";

export type Span = {
  readonly width: number;
  /** The street under the bridge. */
  readonly ground: number;
  /** The top of the rail. */
  readonly rail: number;
  /** The app window's left and right edges, which the bridge stands around. */
  readonly window: readonly [left: number, right: number];
  /** Where a mast may not stand, under the buttons. */
  readonly keepClear: readonly [left: number, right: number];
};

const GIRDER = 34;
/** Past its rounded corners the window itself carries the rail. */
const CORNER = 14;
const COLUMN = 16;
const COLUMN_GAP = 336;
const MAST_GAP = 620;
const MAST = 92;

function columnsOf({ width, window: [left, right] }: Span): readonly number[] {
  const room = Math.min(left, width - right);
  if (room < COLUMN + 8) return [];
  const away = Math.min(room / 2, 56);
  const columns: number[] = [];
  for (let x = away; x < room + COLUMN; x += COLUMN_GAP) columns.push(left - x, right + x);
  return columns.map(Math.round);
}

function mastsOf({ width, keepClear }: Span): readonly number[] {
  const middle = width / 2;
  const first = Math.max(MAST_GAP / 2, keepClear[1] - middle + 60, middle - keepClear[0] + 60);
  if (first > middle - 8) return [width - 18];
  const masts: number[] = [];
  for (let x = first; x < middle + MAST_GAP; x += MAST_GAP) masts.push(middle - x, middle + x);
  return masts.map(Math.round).toSorted((a, b) => a - b);
}

function drawGirder(pen: Pen, palette: Palette, span: Span) {
  const { width, rail } = span;
  box(pen, palette.ink, 0, rail, width, 2);
  for (let x = 2; x < width; x += 9) box(pen, palette.ink, x, rail + 2, 5, 2);
  const top = rail + 4;
  box(pen, palette.ink, 0, top, width, 1);
  box(pen, palette.steel, 0, top + 1, width, 2);
  box(pen, palette.ink, 0, top + 3, width, 1);
  box(pen, palette.steel, 0, top + 4, width, GIRDER - 8);
  for (let x = 0; x < width; x += 16) {
    box(pen, palette.steelLine, x, top + 4, 1, GIRDER - 8);
    for (let y = top + 7; y < top + GIRDER - 5; y += 4) {
      box(pen, palette.steelLine, x + 2, y, 1, 1);
      box(pen, palette.steelLine, x - 2, y, 1, 1);
    }
  }
  box(pen, palette.ink, 0, top + GIRDER - 4, width, 1);
  box(pen, palette.steel, 0, top + GIRDER - 3, width, 2);
  for (let x = 3; x < width; x += 5) box(pen, palette.steelLine, x, top + GIRDER - 3, 1, 1);
  box(pen, palette.ink, 0, top + GIRDER - 1, width, 1);
  const [left, right] = span.window;
  pen.clearRect(left + CORNER, rail + 2, right - left - 2 * CORNER, GIRDER + 2);
}

function drawColumn(pen: Pen, palette: Palette, x: number, { rail, ground }: Span) {
  const top = rail + 4 + GIRDER;
  const left = x - COLUMN / 2;
  const reach = 22;
  for (let i = 0; i < reach; i++) {
    const depth = Math.round(reach - Math.sqrt(reach * reach - (reach - i) ** 2)) + 1;
    for (const side of [left - 1 - i, left + COLUMN + i]) {
      box(pen, palette.steel, side, top, 1, depth);
      box(pen, palette.ink, side, top + depth - 1, 1, 1);
    }
  }
  box(pen, palette.steel, left, top, COLUMN, ground - top);
  for (const rib of [left, left + 4, left + COLUMN - 5, left + COLUMN - 1]) {
    box(pen, palette.ink, rib, top, 1, ground - top);
  }
  const inner = COLUMN - 10;
  for (let y = top + 4; y < ground - 14; y += inner * 2) {
    line(pen, palette.steelLine, [left + 5, y], [left + 5 + inner - 1, y + inner - 1]);
    line(pen, palette.steelLine, [left + 5 + inner - 1, y + inner], [left + 5, y + 2 * inner - 1]);
  }
  for (let y = top + 3; y < ground - 10; y += 4) {
    box(pen, palette.steelLine, left + 2, y, 1, 1);
    box(pen, palette.steelLine, left + COLUMN - 3, y, 1, 1);
  }
  box(pen, palette.ink, left - 3, ground - 10, COLUMN + 6, 10);
  box(pen, palette.steel, left - 2, ground - 9, COLUMN + 4, 9);
}

function drawMast(pen: Pen, palette: Palette, x: number, rail: number, arm: 1 | -1) {
  const top = rail - MAST;
  box(pen, palette.ink, x - 1, top, 3, MAST + 4);
  box(pen, palette.ink, x - 3, top - 2, 7, 2);
  box(pen, palette.ink, x, top - 5, 1, 3);
  const reach = 26 * arm;
  line(pen, palette.ink, [x, rail - WIRE - 22], [x + reach, rail - WIRE - 14]);
  line(pen, palette.ink, [x, rail - WIRE - 5], [x + reach, rail - WIRE - 14]);
  line(pen, palette.ink, [x, rail - WIRE - 5], [x + reach, rail - WIRE - 3]);
  for (const y of [rail - WIRE - 22, rail - WIRE - 6]) {
    box(pen, palette.ink, x + 4 * arm - 1, y - 1, 1, 4);
    box(pen, palette.ink, x + 6 * arm - 1, y - 1, 1, 4);
  }
}

function drawWires(pen: Pen, palette: Palette, masts: readonly number[], span: Span) {
  const { width, rail } = span;
  const contact = rail - WIRE;
  box(pen, palette.thin, 0, contact, width, 1);
  const supports = masts.length > 1 ? masts : [width - 18 - MAST_GAP, width - 18];
  for (const [i, from] of supports.entries()) {
    const to = supports[i + 1];
    if (to === undefined) continue;
    const middle = (from + to) / 2;
    for (let x = Math.max(0, from); x <= Math.min(width, to); x++) {
      const t = (x - middle) / ((to - from) / 2);
      const y = Math.round(contact - 3 - 11 * t * t);
      box(pen, palette.thin, x, y, 1, 1);
      if ((x - Math.round(middle)) % 44 === 0) box(pen, palette.thin, x, y, 1, contact - y);
    }
  }
}

/** The girder bridge, its columns, and the line's masts and wires. All of it stands still. */
export function drawBridge(pen: Pen, palette: Palette, span: Span) {
  const masts = mastsOf(span);
  pen.clearRect(0, 0, span.width, span.ground);
  for (const x of masts) drawMast(pen, palette, x, span.rail, x < span.width / 2 ? 1 : -1);
  drawWires(pen, palette, masts, span);
  for (const x of columnsOf(span)) drawColumn(pen, palette, x, span);
  drawGirder(pen, palette, span);
}
