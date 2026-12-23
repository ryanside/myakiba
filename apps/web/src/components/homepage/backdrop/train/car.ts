import type { Palette } from "./palette";
import { box } from "./pixels";
import type { Pen } from "./pixels";

/* A short E231-500 of the Sobu line. Heights count up from the platform's edge, which hides all
   that is below the doors. */
export const BODY = 152;
export const HEIGHT = 38;
export const DOOR = 17;
/** From the car's cab end. */
export const DOORS = [27, 75, 123] as const;
const PANES = [48, 96] as const;
const PANE = 23;
const DOOR_TOP = 26;
const SILL = 12;
const HEAD = 25;

export const up = (pen: Pen, color: string, x: number, from: number, w: number, h: number) =>
  box(pen, color, x, HEIGHT - from - h, w, h);

function drawPane(pen: Pen, palette: Palette, x: number) {
  up(pen, palette.edge, x, SILL - 1, PANE, HEAD - SILL + 2);
  up(pen, palette.edge, x - 1, SILL, PANE + 2, HEAD - SILL);
  up(pen, palette.glass, x, SILL, PANE, HEAD - SILL);
  up(pen, palette.rail, x, HEAD - 2, PANE, 1);
  for (let strap = x + 3; strap < x + PANE; strap += 5) {
    up(pen, palette.rail, strap, HEAD - 4, 1, 2);
  }
}

/** `open` goes from 0, shut, to 1, the two leaves slid almost into the walls. */
export function drawDoor(pen: Pen, palette: Palette, x: number, open: number) {
  up(pen, palette.edge, x, 0, DOOR, DOOR_TOP + 1);
  up(pen, palette.glass, x + 1, 0, DOOR - 2, DOOR_TOP);
  up(pen, palette.rail, x + 1, HEAD - 2, DOOR - 2, 1);
  up(pen, palette.bodyShade, x + 1, 0, DOOR - 2, SILL);
  up(pen, palette.rail, x + 8, 0, 1, HEAD - 2);
  const leaf = (DOOR - 3) / 2;
  const slid = Math.round(open * (leaf - 2));
  pen.save();
  pen.beginPath();
  pen.rect(x + 1, HEIGHT - DOOR_TOP, DOOR - 2, DOOR_TOP);
  pen.clip();
  for (const side of [x + 1 - slid, x + 2 + leaf + slid]) {
    up(pen, palette.edge, side - 1, 0, leaf + 2, DOOR_TOP);
    up(pen, palette.body, side, 0, leaf, DOOR_TOP);
    up(pen, palette.bodyLight, side, 0, 1, DOOR_TOP);
    up(pen, palette.edge, side + 1, SILL - 1, leaf - 2, HEAD - SILL);
    up(pen, palette.glass, side + 1, SILL, leaf - 2, HEAD - SILL - 2);
  }
  pen.restore();
}

function drawRoof(pen: Pen, palette: Palette) {
  up(pen, palette.edge, 2, 30, BODY - 4, 4);
  up(pen, palette.roof, 3, 30, BODY - 6, 3);
  up(pen, palette.roofShade, 3, 30, BODY - 6, 1);
  const [x, w] = [54, 48];
  up(pen, palette.edge, x, 33, w, 4);
  up(pen, palette.edge, x + 2, 37, w - 4, 1);
  up(pen, palette.roof, x + 1, 33, w - 2, 4);
  up(pen, palette.bodyLight, x + 3, 36, w - 6, 1);
}

function drawShell(pen: Pen, palette: Palette) {
  up(pen, palette.edge, 0, 0, BODY, 31);
  up(pen, palette.body, 1, 0, BODY - 2, 30);
  up(pen, palette.bodyShade, 1, 0, BODY - 2, 2);
  up(pen, palette.bodyLight, 1, 3, BODY - 2, 1);
  for (const [from, h] of [
    [27, 3],
    [5, 5],
  ] as const) {
    up(pen, palette.yellow, 1, from, BODY - 2, h);
    up(pen, palette.yellowShade, 1, from, BODY - 2, 1);
  }
  for (const x of DOORS) up(pen, palette.body, x - 2, 2, DOOR + 4, 24);
}

/** The driver's end, on the left. The lamp shows which way the train runs. */
function drawCab(pen: Pen, palette: Palette, lamp: string) {
  pen.clearRect(0, 0, 5, HEIGHT);
  const profile = [
    [30, 1, 5],
    [28, 2, 4],
    [25, 3, 3],
    [20, 5, 2],
    [14, 6, 1],
    [0, 14, 0],
  ] as const;
  for (const [from, h, inset] of profile) {
    up(pen, palette.edge, inset, from, 13 - inset, h);
    up(pen, palette.nose, inset + 1, from, 12 - inset, h);
  }
  up(pen, palette.edge, 5, 30, 8, 4);
  up(pen, palette.roof, 6, 31, 7, 2);
  up(pen, palette.windshield, 3, 20, 6, 7);
  up(pen, palette.windshield, 2, 14, 6, 6);
  up(pen, palette.windshield, 1, 12, 6, 2);
  up(pen, palette.yellow, 1, 6, 11, 5);
  up(pen, palette.windshield, 1, 2, 8, 3);
  up(pen, lamp, 1, 3, 4, 1);
  up(pen, palette.edge, 13, 0, 9, 27);
  up(pen, palette.body, 14, 0, 7, 26);
  up(pen, palette.edge, 15, 12, 5, 12);
  up(pen, palette.glass, 16, 13, 3, 10);
  up(pen, palette.edge, 19, 8, 1, 2);
}

export function drawCar(pen: Pen, palette: Palette, lamp: string) {
  drawRoof(pen, palette);
  drawShell(pen, palette);
  drawCab(pen, palette, lamp);
  for (const x of PANES) drawPane(pen, palette, x);
}
