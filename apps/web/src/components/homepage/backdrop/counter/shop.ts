import { pools, shine } from "../train/light";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { drawFigure } from "./figures";
import type { FigureName } from "./figures";
import { BOARD } from "./layout";
import type { Shop } from "./layout";
import type { Palette } from "./palette";
import { DISPLAY } from "./till";

const SHOWN = [
  "mage",
  "chibiMint",
  "mecha",
  "chibiGold",
  "knight",
  "chibiNavy",
  "fox",
  "idol",
] as const satisfies readonly FigureName[];

/** The board the app window stands on. */
function drawBoard(pen: Pen, palette: Palette, { width, shelf }: Shop) {
  box(pen, palette.line, 0, shelf, width, BOARD);
  box(pen, palette.board, 0, shelf + 1, width, 2);
  box(pen, palette.rail, 0, shelf + 4, width, 7);
}

/** How far apart the lamps under the board hang, and half of one's length. */
const LAMPS = 124;
const TUBE = 22;

/** The middle of each lamp, one of them over the middle of the page. */
function lampsOf(width: number): readonly number[] {
  const count = Math.ceil(width / 2 / LAMPS);
  return Array.from({ length: count * 2 + 1 }, (_, i) =>
    Math.round(width / 2 + (i - count) * LAMPS),
  );
}

/** The middle of the display's screen. */
const screenOf = ({ display }: Shop) =>
  [display.left + DISPLAY.width / 2, display.top + DISPLAY.height / 2] as const;

/** The wall behind the clerk, in the light of the lamps and the display. */
function drawWall(pen: Pen, palette: Palette, shop: Shop, under: number) {
  const { width, back } = shop;
  const wall = { x: 0, y: under, width, height: back - 1 - under };
  const lamps = pools(lampsOf(width), under, { flat: TUBE, across: 96, down: 78 });
  box(pen, palette.wall, 0, under, width, wall.height);
  shine(pen, wall, palette.light, lamps);
  const [middle, level] = screenOf(shop);
  const screen = pools([middle], level, { flat: 24, across: 44, down: 48 });
  if (palette.glow) shine(pen, wall, palette.glow, screen);
}

/** The counter's top, where the same lights lie as pools. */
function drawTop(pen: Pen, palette: Palette, shop: Shop) {
  const { width, back, edge } = shop;
  const top = { x: 0, y: back, width, height: edge - 5 - back };
  const lamps = pools(lampsOf(width), back + 12, { flat: TUBE, across: 96, down: 30 });
  box(pen, palette.line, 0, back - 1, width, 1);
  box(pen, palette.top, 0, back, width, top.height);
  shine(pen, top, palette.light, lamps);
  const screen = pools([screenOf(shop)[0]], back + 14, { flat: 24, across: 36, down: 22 });
  if (palette.glow) shine(pen, top, palette.glow, screen);
}

function drawLamps(pen: Pen, palette: Palette, { width }: Shop, under: number) {
  for (const lamp of lampsOf(width)) {
    box(pen, palette.line, lamp - TUBE - 1, under, TUBE * 2 + 2, 4);
    box(pen, palette.lamp, lamp - TUBE, under, TUBE * 2, 3);
  }
}

/** Wall, board and counter: everything that never moves. */
export function drawShop(pen: Pen, palette: Palette, shop: Shop) {
  const { width, height, shelf, edge } = shop;
  pen.clearRect(0, 0, width, height);
  const under = shelf + BOARD;
  drawWall(pen, palette, shop, under);
  drawLamps(pen, palette, shop, under);
  drawBoard(pen, palette, shop);
  drawTop(pen, palette, shop);
  drawCase(pen, palette, shop);
  box(pen, palette.line, 0, height - 1, width, 1);
  pen.fillStyle = palette.line;
  pen.fillRect(0, edge, width, 1);
}

/** How wide one bay of the glass case is. */
const BAY = 62;

/** The glass case the counter is made of, each bay lit from its top. */
function drawCase(pen: Pen, palette: Palette, { width, height, edge }: Shop) {
  box(pen, palette.lip, 0, edge - 4, width, 4);
  box(pen, palette.line, 0, edge - 5, width, 1);
  const floor = height - 7;
  const [glass, tall] = [edge + 1, floor - edge - 1];
  box(pen, palette.front, 0, glass, width, tall);
  const first = (Math.round(width / 2 - BAY / 2) % BAY) - BAY;
  const bays = Array.from(
    { length: Math.ceil(width / BAY) + 2 },
    (_, i) => first + (i + 0.5) * BAY,
  );
  const light = pools(bays, glass, { flat: 6, across: 26, down: tall });
  shine(pen, { x: 0, y: glass, width, height: tall }, palette.caseLight, light);
  box(pen, palette.dark ? palette.lamp : palette.frontShade, 0, glass, width, 2);
  box(pen, palette.frontShade, 0, floor - 4, width, 4);
  let i = 0;
  for (let x = first; x < width; x += BAY) {
    const { image, width: w, height: h } = drawFigure(SHOWN[i % SHOWN.length] ?? "idol");
    const middle = x + BAY / 2;
    box(pen, palette.line, x, glass, 1, tall);
    box(pen, palette.dark ? "#4a4a4a" : "#c9c9c9", x + 1, glass + 2, 1, tall - 2);
    if (middle - 14 < 0 || middle + 14 > width) continue;
    i += 1;
    box(pen, palette.dark ? "#8f8f8f" : "#ffffff", middle - 11, floor - 5, 22, 1);
    box(pen, palette.dark ? "#5b5b5b" : "#b9b9b9", middle - 12, floor - 4, 24, 2);
    pen.drawImage(image, Math.round(middle - w / 2), floor - 4 - h);
  }
  box(pen, palette.line, 0, floor, width, 1);
  box(pen, palette.kick, 0, floor + 1, width, height - floor - 1);
}
