import type { Palette } from "./palette";
import { box, line } from "./pixels";
import type { Pen } from "./pixels";
import { drawRider } from "./riders";
import type { Rider } from "./riders";

/* An E231-500 at 13 pixels to the metre. Heights count up from the top of the rail. */
export const CAR = 260;
export const BODY = 254;
export const TRAIN_HEIGHT = 58;
/** Where the contact wire runs, so the pantographs touch it. */
export const WIRE = 56;
export const FLOOR = 14;

const DOORS = [24, 87, 150, 213] as const;
export const DOOR = 17;
const DOOR_TOP = 39;
const SILL = 25;
const HEAD = 38;
const PANES = [
  { x: 6, w: 13 },
  { x: 46, w: 36 },
  { x: 109, w: 36 },
  { x: 172, w: 36 },
  { x: 235, w: 13 },
] as const;

export type Pane = {
  readonly x: number;
  readonly w: number;
  readonly riders: readonly Rider[];
  /** The colours of the adverts that hang from the ceiling. */
  readonly posters: readonly string[];
};
export type CarPlan = {
  readonly cab: boolean;
  readonly motor: boolean;
  readonly pantograph: boolean;
};

export const doorsOf = () => DOORS;
export const panesOf = ({ cab }: CarPlan) => (cab ? PANES.slice(1) : PANES);

const up = (pen: Pen, color: string, x: number, from: number, w: number, h: number) =>
  box(pen, color, x, TRAIN_HEIGHT - from - h, w, h);

export function drawPane(pen: Pen, palette: Palette, pane: Pane) {
  const { x, w } = pane;
  up(pen, palette.edge, x, SILL - 1, w, HEAD - SILL + 2);
  up(pen, palette.edge, x - 1, SILL, w + 2, HEAD - SILL);
  const glass = [x, TRAIN_HEIGHT - HEAD, w, HEAD - SILL] as const;
  pen.save();
  pen.beginPath();
  pen.rect(...glass);
  pen.clip();
  box(pen, palette.glass, ...glass);
  up(pen, palette.personFar, x, HEAD - 2, w, 1);
  for (let strap = x + 3; strap < x + w; strap += 5) {
    up(pen, palette.personFar, strap, HEAD - 4, 1, 2);
  }
  for (const [i, color] of pane.posters.entries()) {
    const left = x + 5 + i * 20;
    up(pen, color, left, HEAD - 6, 6, 5);
    up(pen, "#ffffff", left + 1, HEAD - 5, 2, 2);
  }
  for (const rider of pane.riders) {
    drawRider(pen, palette, rider, x, TRAIN_HEIGHT - SILL);
  }
  if (w > 20) up(pen, palette.edge, x + Math.round(w * 0.64), SILL, 1, HEAD - SILL);
  pen.restore();
}

/** The car seen through an open door: the far doors, the strap rail and the floor. */
function drawInside(pen: Pen, palette: Palette, x: number) {
  up(pen, palette.glass, x, FLOOR, DOOR, DOOR_TOP - FLOOR);
  up(pen, palette.personFar, x, HEAD - 2, DOOR, 1);
  for (const strap of [x + 4, x + 8, x + 12]) up(pen, palette.personFar, strap, HEAD - 4, 1, 2);
  up(pen, palette.personFar, x + 8, FLOOR + 2, 1, HEAD - FLOOR - 7);
  for (const pane of [x + 3, x + 10]) {
    up(pen, palette.personFar, pane, SILL, 4, 8);
    up(pen, palette.page, pane + 1, SILL + 1, 2, 6);
  }
  up(pen, palette.personFar, x, FLOOR, DOOR, 2);
}

/** `open` goes from 0, shut, to 1, the two leaves slid into the walls. */
export function drawDoor(pen: Pen, palette: Palette, x: number, open = 0) {
  const height = DOOR_TOP - FLOOR + 1;
  const top = TRAIN_HEIGHT - DOOR_TOP - 1;
  up(pen, palette.edge, x, FLOOR - 1, DOOR, height + 1);
  const leaf = (DOOR - 3) / 2;
  const slid = Math.round(open * leaf);
  pen.save();
  pen.beginPath();
  pen.rect(x + 1, top + 1, DOOR - 2, height - 1);
  pen.clip();
  drawInside(pen, palette, x);
  for (const side of [x + 1 - slid, x + 2 + leaf + slid]) {
    box(pen, palette.edge, side - 1, top, leaf + 2, height);
    box(pen, palette.body, side, top + 1, leaf, height);
    box(pen, palette.bodyLight, side, top + 1, 1, height);
    up(pen, palette.edge, side + 1, SILL - 1, leaf - 2, HEAD - SILL);
    up(pen, palette.glass, side + 1, SILL, leaf - 2, HEAD - SILL - 2);
    up(pen, palette.personFar, side + 1, SILL, leaf - 2, 3);
  }
  pen.restore();
}

function drawBogie(pen: Pen, palette: Palette, center: number) {
  up(pen, palette.under, center - 19, 5, 38, 3);
  up(pen, palette.under, center - 6, 3, 12, 8);
  up(pen, palette.underLight, center - 5, 8, 10, 2);
  for (const wheel of [center - 14, center + 14]) {
    up(pen, palette.under, wheel - 3, 0, 7, 11);
    up(pen, palette.under, wheel - 5, 2, 11, 7);
    up(pen, palette.under, wheel - 4, 1, 9, 9);
    up(pen, palette.underLight, wheel - 2, 3, 5, 5);
    up(pen, palette.under, wheel - 1, 4, 3, 3);
  }
}

const TRAYS = [
  [62, 26, 8],
  [91, 14, 7],
  [108, 34, 9],
  [145, 20, 7],
  [168, 24, 8],
] as const;

function drawUnderfloor(pen: Pen, palette: Palette, motor: boolean) {
  up(pen, palette.under, 4, 11, BODY - 8, 2);
  for (const [x, w, h] of TRAYS) {
    if (!motor && w < 21) continue;
    up(pen, palette.under, x, 12 - h, w, h);
    up(pen, palette.underLight, x + 1, 11, w - 2, 1);
    const slats = motor && w > 30 ? Math.ceil((w - 5) / 3) : 0;
    for (let i = 0; i < slats; i++) up(pen, palette.underLight, x + 3 + i * 3, 5, 1, 5);
  }
  drawBogie(pen, palette, 37);
  drawBogie(pen, palette, BODY - 37);
}

function drawRoof(pen: Pen, palette: Palette) {
  up(pen, palette.edge, 2, 43, BODY - 4, 4);
  up(pen, palette.roof, 3, 43, BODY - 6, 3);
  up(pen, palette.roofShade, 3, 43, BODY - 6, 1);
  const units = [
    [92, 70, 5],
    [22, 26, 3],
    [206, 26, 3],
  ] as const;
  for (const [x, w, h] of units) {
    up(pen, palette.edge, x, 46, w, h);
    up(pen, palette.edge, x + 2, 46 + h, w - 4, 1);
    up(pen, palette.roof, x + 1, 46, w - 2, h);
    up(pen, palette.bodyLight, x + 3, 45 + h, w - 6, 1);
    const slats = h > 3 ? 6 : 0;
    for (let i = 0; i < slats; i++) {
      up(pen, palette.roofShade, x + 4 + i * 2, 47, 1, 2);
      up(pen, palette.roofShade, x + w - 5 - i * 2, 47, 1, 2);
    }
  }
}

function drawPantograph(pen: Pen, palette: Palette, x: number) {
  const at = (height: number) => TRAIN_HEIGHT - height - 1;
  for (const foot of [x - 9, x, x + 9]) up(pen, palette.pantograph, foot, 46, 2, 2);
  up(pen, palette.pantograph, x - 10, 48, 22, 1);
  line(pen, palette.pantograph, [x + 8, at(49)], [x - 9, at(51)]);
  line(pen, palette.pantograph, [x - 9, at(51)], [x + 4, at(54)]);
  line(pen, palette.pantograph, [x - 8, at(51)], [x + 5, at(54)]);
  up(pen, palette.pantograph, x - 4, 55, 18, 1);
  up(pen, palette.pantograph, x - 6, 54, 2, 1);
  up(pen, palette.pantograph, x + 14, 54, 2, 1);
}

function drawShell(pen: Pen, palette: Palette) {
  up(pen, palette.edge, 0, 12, BODY, 32);
  up(pen, palette.body, 1, 13, BODY - 2, 30);
  up(pen, palette.bodyShade, 1, 13, BODY - 2, 2);
  up(pen, palette.bodyLight, 1, 16, BODY - 2, 1);
  up(pen, palette.yellow, 1, 40, BODY - 2, 3);
  up(pen, palette.yellowShade, 1, 40, BODY - 2, 1);
  up(pen, palette.yellow, 1, 18, BODY - 2, 5);
  up(pen, palette.yellowShade, 1, 18, BODY - 2, 1);
  for (const x of DOORS) {
    up(pen, palette.body, x - 2, 15, DOOR + 4, 24);
    up(pen, palette.edge, x + 7, 41, 3, 1);
  }
}

/** The driver's end, on the left. The lamp shows which way the train runs. */
function drawCab(pen: Pen, palette: Palette, lamp: string) {
  pen.clearRect(0, 0, 5, TRAIN_HEIGHT - 12);
  const profile = [
    [43, 1, 5],
    [41, 2, 4],
    [38, 3, 3],
    [33, 5, 2],
    [27, 6, 1],
    [12, 15, 0],
  ] as const;
  for (const [from, h, inset] of profile) {
    up(pen, palette.edge, inset, from, 13 - inset, h);
    up(pen, palette.nose, inset + 1, from, 12 - inset, h);
  }
  up(pen, palette.edge, 5, 43, 8, 4);
  up(pen, palette.roof, 6, 44, 7, 2);
  up(pen, palette.windshield, 3, 33, 6, 7);
  up(pen, palette.windshield, 2, 27, 6, 6);
  up(pen, palette.windshield, 1, 25, 6, 2);
  up(pen, palette.yellow, 1, 19, 11, 5);
  up(pen, palette.windshield, 1, 15, 8, 3);
  up(pen, lamp, 1, 16, 4, 1);
  up(pen, palette.edge, 1, 12, 12, 1);
  up(pen, palette.edge, 1, 3, 17, 9);
  up(pen, palette.nose, 2, 4, 15, 7);
  up(pen, palette.edge, 0, 9, 1, 2);
  up(pen, palette.edge, 13, 13, 9, 27);
  up(pen, palette.body, 14, 13, 7, 26);
  up(pen, palette.edge, 15, 25, 5, 12);
  up(pen, palette.glass, 16, 26, 3, 10);
  up(pen, palette.edge, 19, 21, 1, 2);
}

export function drawCar(pen: Pen, palette: Palette, plan: CarPlan, lamp: string) {
  drawUnderfloor(pen, palette, plan.motor);
  drawRoof(pen, palette);
  drawShell(pen, palette);
  if (plan.pantograph) drawPantograph(pen, palette, 62);
  if (plan.cab) drawCab(pen, palette, lamp);
}

/** The dark gangway between two cars. */
export function drawGangway(pen: Pen, palette: Palette, x: number) {
  up(pen, palette.edge, x, 14, CAR - BODY, 27);
  for (let i = 1; i < CAR - BODY; i += 2) up(pen, palette.underLight, x + i, 15, 1, 25);
  up(pen, palette.under, x, 8, CAR - BODY, 3);
}
