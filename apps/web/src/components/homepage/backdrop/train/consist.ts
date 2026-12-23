import { BODY, DOOR, DOORS, HEIGHT, drawCar, drawDoor, up } from "./car";
import type { Palette } from "./palette";
import { sheet } from "./pixels";
import type { Pen } from "./pixels";

const GANGWAY = 4;
const FRONT = BODY + GANGWAY;
export const LENGTH = FRONT + BODY;
const HEADLIGHT = "#fff3b8";
const TAILLIGHT = "#ff2a1f";

/** The left edge of each door, from the train's left end. */
const ALL_DOORS = [...DOORS, ...DOORS.map((x) => LENGTH - x - DOOR)];

export function drawDoors(pen: Pen, palette: Palette, open: number) {
  for (const x of ALL_DOORS) drawDoor(pen, palette, x, open);
}

/** Two cars bound for the right, from their left end. The front one is the rear one turned round. */
export function drawTrain(pen: Pen, palette: Palette) {
  const front = sheet(BODY, HEIGHT);
  front.translate(BODY, 0);
  front.scale(-1, 1);
  drawCar(front, palette, HEADLIGHT);
  drawCar(pen, palette, TAILLIGHT);
  pen.drawImage(front.canvas, FRONT, 0);
  up(pen, palette.edge, BODY, 1, GANGWAY, 27);
  up(pen, palette.roofShade, BODY + 1, 2, 1, 25);
  drawDoors(pen, palette, 0);
}
