import { FLOOR, WIRE } from "./car";
import type { Palette } from "./palette";
import { box, line } from "./pixels";
import type { Pen } from "./pixels";
import { SIGN, drawSign } from "./sign";

/** Where things stand on the closing's canvas, in its own pixels. */
export type Platform = {
  readonly width: number;
  readonly height: number;
  /** The platform's edge, level with the train's floor. */
  readonly edge: number;
  readonly rail: number;
  readonly beam: number;
};

const FLOOR_DEPTH = 40;
const TACTILE = 7;
const COLUMN_GAP = 236;
const SIGN_DROP = 7;
/** From the contact wire up to the canopy. */
const HEADROOM = SIGN.height + SIGN_DROP + 12;
/** From the canopy down to the footer. */
export const SCENE_HEIGHT = HEADROOM + WIRE - FLOOR + 1 + FLOOR_DEPTH;

export function layPlatform(width: number, height: number): Platform {
  const edge = height - FLOOR_DEPTH;
  const rail = edge + FLOOR - 1;
  return { width, height, edge, rail, beam: rail - WIRE - HEADROOM };
}

function drawBeam(pen: Pen, palette: Palette, { width, beam }: Platform) {
  box(pen, palette.ink, 0, beam, width, 1);
  box(pen, palette.steel, 0, beam + 1, width, 5);
  for (let x = 4; x < width; x += 6) box(pen, palette.steelLine, x, beam + 3, 1, 1);
  box(pen, palette.ink, 0, beam + 6, width, 1);
}

export function columnsOf({ width }: Platform): readonly number[] {
  const first = Math.max(COLUMN_GAP / 2, SIGN.width / 2 + 24);
  const columns: number[] = [];
  for (let x = first; x < width / 2 + 10; x += COLUMN_GAP) {
    columns.push(Math.round(width / 2 - x), Math.round(width / 2 + x));
  }
  return columns;
}

function drawColumn(pen: Pen, palette: Palette, x: number, { beam, edge }: Platform) {
  const top = beam + 7;
  const foot = edge + 22;
  for (let i = 0; i < 20; i++) {
    const depth = Math.round(20 - Math.sqrt(400 - (20 - i) ** 2)) + 1;
    for (const side of [x - 5 - i, x + 4 + i]) {
      box(pen, palette.steel, side, top, 1, depth);
      box(pen, palette.ink, side, top + depth - 1, 1, 1);
    }
  }
  box(pen, palette.ink, x - 4, top, 8, foot - top);
  box(pen, palette.steel, x - 3, top, 6, foot - top);
  box(pen, palette.steelLine, x + 1, top, 1, foot - top);
  box(pen, palette.yellow, x - 3, foot - 16, 6, 5);
  box(pen, palette.ink, x - 6, foot - 3, 12, 3);
}

/** What stands beyond the train: the track, and the wire it draws from. */
export function drawTrack(pen: Pen, palette: Palette, platform: Platform) {
  const { width, edge, rail } = platform;
  box(pen, palette.thin, 0, rail - WIRE, width, 1);
  box(pen, palette.steelLine, 0, edge - 2, width, 1);
}

/** What stands in front of the train: the platform's edge, its columns and the name board. */
export function drawPlatform(pen: Pen, palette: Palette, platform: Platform) {
  const { width, height, edge, beam } = platform;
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
  drawBeam(pen, palette, platform);
  const left = Math.round((width - SIGN.width) / 2);
  const top = beam + 7 + SIGN_DROP;
  for (const x of [left + 16, left + SIGN.width - 18]) {
    line(pen, palette.ink, [x, beam + 7], [x, top]);
    line(pen, palette.ink, [x + 1, beam + 7], [x + 1, top]);
  }
  drawSign(pen, palette, left, top);
  for (const x of columnsOf(platform)) drawColumn(pen, palette, x, platform);
}
