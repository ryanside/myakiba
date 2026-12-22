import { effectNow } from "../../effect/settle";
import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";
import { CRANE_GAME, PRICE, PRIZE_OUT } from "./words";

/** A machine from its top to the floor, in the scene's pixels. */
export const HEAD = 18;
export const GLASS = 98;
const SILL = 4;
export const BASE = 38;
export const MACHINE = HEAD + GLASS + SILL + BASE;
export const POST = 4;

/** The rail's height under the top of the glass. */
export const RAIL = 9;

/** The open-topped chute at the left of every case. */
export const CHUTE = { left: 3, width: 30, tall: 15 } as const;

export type Trim = {
  /** The strip of light under the machine's sign. */
  readonly strip: string;
  readonly button: string;
  readonly named?: boolean;
};

export type Glass = { readonly x: number; readonly y: number; readonly width: number };

export const glassOf = (left: number, top: number, width: number): Glass => ({
  x: left + POST,
  y: top + HEAD,
  width: width - 2 * POST,
});

export const DOOR = { left: 9, top: 7, width: 42, height: 25 } as const;

/** The lit inside of an empty case: its back, its sides, its lamp and its rail. */
export function drawInside(pen: Pen, palette: Palette, { x, y, width }: Glass) {
  const steps = [0, 0.3, 0.58, 0.8, 1];
  for (const [i, tone] of palette.wall.entries()) {
    const from = Math.round((steps[i] ?? 0) * GLASS);
    const to = Math.round((steps[i + 1] ?? 1) * GLASS);
    box(pen, tone, x, y + from, width, to - from);
    if (i === 0 || effectNow() !== "dither") continue;
    for (let dot = x + (i % 2); dot < x + width; dot += 2) box(pen, tone, dot, y + from - 1, 1, 1);
    for (let dot = x; dot < x + width; dot += 4) box(pen, tone, dot, y + from - 3, 1, 1);
  }
  box(pen, palette.side, x, y, 5, GLASS);
  box(pen, palette.side, x + width - 5, y, 5, GLASS);
  box(pen, palette.steel, x, y, width, 2);
  box(pen, palette.lamp, x + 8, y + 1, width - 16, 3);
  box(pen, palette.steelShade, x + 8, y + 4, width - 16, 1);
}

export function drawRail(pen: Pen, palette: Palette, { x, y, width }: Glass) {
  box(pen, palette.steelShade, x, y + RAIL - 2, width, 4);
  box(pen, palette.steel, x, y + RAIL - 1, width, 2);
}

export function drawChute(pen: Pen, { x, y }: Glass) {
  const top = y + GLASS - CHUTE.tall;
  const left = x + CHUTE.left;
  box(pen, "#8d8d8d", left, top - 2, CHUTE.width, CHUTE.tall + 2);
  box(pen, "#3a3a3a", left + 2, top - 1, CHUTE.width - 4, 3);
  box(pen, "#ffffff", left, top + 2, CHUTE.width, CHUTE.tall - 2);
  box(pen, "#d6d6d6", left, top + 2, 2, CHUTE.tall - 2);
  box(pen, "#d6d6d6", left + CHUTE.width - 2, top + 2, 2, CHUTE.tall - 2);
}

/** Two bands of light across the pane, and the seam where its doors meet. */
export function drawGlare(pen: Pen, palette: Palette, { x, y, width }: Glass) {
  pen.save();
  pen.beginPath();
  pen.rect(x, y, width, GLASS);
  pen.clip();
  for (let row = 0; row < GLASS; row += 2) {
    const at = x + Math.round(width * 0.86) - Math.floor(row / 2);
    box(pen, palette.glare, at, y + row, 7, 2);
    box(pen, palette.glare, at + 10, y + row, 2, 2);
  }
  pen.restore();
}

/** The lit sign over the case. Only the machine that plays spells it out. */
function drawHead(
  pen: Pen,
  palette: Palette,
  x: number,
  y: number,
  width: number,
  { strip, named }: Trim,
) {
  box(pen, palette.ink, x + 1, y, width - 2, HEAD);
  box(pen, palette.ink, x, y + 1, width, HEAD - 1);
  box(pen, palette.sign, x + 1, y + 1, width - 2, HEAD - 2);
  box(pen, strip, x + 1, y + HEAD - 3, width - 2, 2);
  if (!named) return;
  const letters = CRANE_GAME[0].length;
  stamp(pen, CRANE_GAME, { "#": palette.signInk }, x + Math.round((width - letters) / 2), y + 3);
}

function drawPosts(pen: Pen, palette: Palette, x: number, y: number, width: number) {
  for (const left of [x, x + width - POST]) {
    box(pen, palette.ink, left, y, POST, GLASS);
    box(pen, palette.post, left + 1, y, POST - 2, GLASS);
    box(pen, palette.postShade, left + POST - 2, y, 1, GLASS);
  }
}

/** The stick, the button and the price, on a shelf that stands out from the case. */
export function drawConsole(
  pen: Pen,
  palette: Palette,
  { x: left, y: top, width }: Glass,
  button: string,
) {
  const x = left + width - 54;
  const y = top + GLASS + SILL - 1;
  box(pen, palette.ink, x + 1, y, 46, 12);
  box(pen, palette.ink, x, y + 2, 48, 8);
  box(pen, palette.panelLight, x + 1, y + 1, 46, 5);
  box(pen, palette.panelShade, x + 1, y + 7, 46, 3);
  box(pen, palette.panelShade, x + 2, y + 10, 44, 1);
  box(pen, "#1c1c1c", x + 7, y + 1, 7, 2);
  box(pen, "#1c1c1c", x + 9, y - 6, 3, 8);
  box(pen, "#5a0a0c", x + 7, y - 11, 7, 7);
  box(pen, "#e8302a", x + 7, y - 10, 7, 5);
  box(pen, "#e8302a", x + 8, y - 11, 5, 7);
  box(pen, "#ff8a7d", x + 8, y - 10, 2, 2);
  for (const [at, color] of [
    [21, button],
    [34, "#ffffff"],
  ] as const) {
    box(pen, "#1c1c1c", x + at, y + 1, 10, 3);
    box(pen, "#1c1c1c", x + at + 1, y - 1, 8, 2);
    box(pen, color, x + at + 1, y, 8, 3);
  }
}

function drawPrice(pen: Pen, palette: Palette, x: number, y: number) {
  const width = PRICE[0].length + 6;
  box(pen, "#141414", x, y, width, 15);
  box(pen, palette.price, x + 1, y + 1, width - 2, 13);
  stamp(pen, PRICE, { "#": palette.priceInk }, x + 3, y + 3);
}

/** The dark hatch a prize drops into, behind a tinted flap. */
export function drawDoor(pen: Pen, palette: Palette, x: number, y: number) {
  const { width, height } = DOOR;
  box(pen, palette.ink, x, y, width, height);
  box(pen, palette.flap, x + 1, y + 1, width - 2, height - 2);
  box(pen, palette.flapShade, x + 1, y + 1, width - 2, 2);
}

function drawDoorSign(pen: Pen, palette: Palette, x: number, y: number) {
  const letters = PRIZE_OUT[0].length;
  stamp(
    pen,
    PRIZE_OUT,
    { "#": palette.flapInk },
    x + Math.round((DOOR.width - letters) / 2),
    y + 9,
  );
}

function drawBase(pen: Pen, palette: Palette, x: number, y: number, width: number) {
  box(pen, palette.ink, x, y - SILL, width, SILL + BASE);
  box(pen, palette.panelLight, x + 1, y - SILL + 1, width - 2, 2);
  box(pen, palette.panel, x + 1, y, width - 2, BASE - 1);
  box(pen, palette.panelShade, x + 1, y + BASE - 6, width - 2, 5);
  drawDoor(pen, palette, x + DOOR.left, y + DOOR.top);
  drawDoorSign(pen, palette, x + DOOR.left, y + DOOR.top);
  const panel = x + DOOR.left + DOOR.width + 7;
  const wide = x + width - 8 - panel;
  box(pen, palette.seam, panel, y + 14, wide, 1);
  box(pen, palette.seam, panel, y + BASE - 8, wide, 1);
  box(pen, palette.seam, panel, y + 14, 1, BASE - 21);
  box(pen, palette.seam, panel + wide - 1, y + 14, 1, BASE - 21);
  box(pen, "#1c1c1c", panel + 7, y + 18, 7, 9);
  box(pen, "#ffd92e", panel + 10, y + 20, 1, 4);
  drawPrice(pen, palette, panel + wide - PRICE[0].length - 9, y + 15);
}

/** Everything of a machine but the inside of its case. `x`, `y` is its top left corner. */
export function drawBody(
  pen: Pen,
  palette: Palette,
  x: number,
  y: number,
  width: number,
  trim: Trim,
) {
  drawPosts(pen, palette, x, y + HEAD, width);
  drawHead(pen, palette, x, y, width, trim);
  const base = y + HEAD + GLASS + SILL;
  drawBase(pen, palette, x, base, width);
  drawConsole(pen, palette, glassOf(x, y, width), trim.button);
}
