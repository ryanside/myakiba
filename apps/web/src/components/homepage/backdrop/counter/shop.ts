import { faded, flankTop, hasFlank, lightFlank } from "../flank";
import { CREAM, layLamps } from "../lamps";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { drawFigure } from "./figures";
import type { FigureName } from "./figures";
import { pictureFor } from "./goods";
import type { GoodName } from "./goods";
import { BOARD } from "./layout";
import type { Shop } from "./layout";
import type { Palette } from "./palette";
import { TILL } from "./till";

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

/** Grey cartons on the board and on a shelf over it, the same on both sides of the app window. */
const STOCK = ["knight", "mage", "fox", "idol"] as const satisfies readonly GoodName[];
const CARTON = 54;
const SHELF = 82;

function drawStock(pen: Pen, palette: Palette, { width, window, shelf }: Shop) {
  if (!hasFlank(window)) return;
  const { dark } = palette;
  for (let row = Math.floor((shelf - flankTop(window)) / (SHELF * 0.75)); row > 0; row--) {
    const y = shelf - (row - 1) * SHELF;
    if (row > 1) box(pen, dark ? "#282828" : "#dedede", 0, y, width, 3);
    for (let i = 0; window.right + i * CARTON < width; i++) {
      const picture = pictureFor(STOCK[(i + row) % STOCK.length] ?? "mage");
      const carton = faded(picture.image, dark);
      const out = i * CARTON + Math.round((CARTON - picture.width) / 2);
      pen.drawImage(carton, window.right + out, y - picture.height);
      pen.drawImage(carton, window.left - out - picture.width, y - picture.height);
    }
  }
  lightFlank(pen, dark, window, width);
}

/** The strip lamp over the counter, and the one light that lies on the wall, the top and the case. */
function drawLight(
  pen: Pen,
  palette: Palette,
  { width, height, pile, till, back }: Shop,
  y: number,
) {
  const right = till + TILL.width;
  if (palette.dark) {
    const [x, reach] = [(pile.left + right) / 2, (right - pile.left) * 0.72];
    layLamps(pen, { x: 0, y, w: width, h: height - y }, [{ x, y: back - 16, reach, color: CREAM }]);
  }
  box(pen, palette.line, pile.left, y, right - pile.left, 4);
  box(pen, palette.lamp, pile.left + 1, y, right - pile.left - 2, 3);
}

/** Wall, board and counter: everything that never moves. */
export function drawShop(pen: Pen, palette: Palette, shop: Shop) {
  const { width, height, shelf, back, edge } = shop;
  pen.clearRect(0, 0, width, height);
  const under = shelf + BOARD;
  drawStock(pen, palette, shop);
  box(pen, palette.wall, 0, under, width, back - under);
  box(pen, palette.top, 0, back, width, edge - 5 - back);
  box(pen, palette.front, 0, edge + 1, width, height - edge - 8);
  drawLight(pen, palette, shop, under);
  drawBoard(pen, palette, shop);
  box(pen, palette.line, 0, back - 1, width, 1);
  drawCase(pen, palette, shop);
  box(pen, palette.line, 0, height - 1, width, 1);
  box(pen, palette.line, 0, edge, width, 1);
}

/** How wide one bay of the glass case is. */
const BAY = 62;

/** The glass case the counter is made of. */
function drawCase(pen: Pen, palette: Palette, { width, height, edge }: Shop) {
  box(pen, palette.lip, 0, edge - 4, width, 4);
  box(pen, palette.line, 0, edge - 5, width, 1);
  const floor = height - 7;
  const [glass, tall] = [edge + 1, floor - edge - 1];
  const first = (Math.round(width / 2 - BAY / 2) % BAY) - BAY;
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
