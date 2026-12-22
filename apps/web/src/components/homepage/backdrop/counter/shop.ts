import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { drawFigure, pictureOf } from "./figures";
import type { FigureName, Picture } from "./figures";
import { pictureFor } from "./goods";
import type { GoodName } from "./goods";
import { BOARD, SIGN } from "./layout";
import type { Shop } from "./layout";
import { CASHIER, TILL } from "./lettering";
import type { Palette } from "./palette";
import { DISPLAY } from "./till";

const STOCK = [
  "knight",
  "mint",
  "mage",
  "cat",
  "fox",
  "navy",
  "idol",
  "gold",
  "mecha",
  "bunny",
] as const satisfies readonly GoodName[];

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

/** Lays `color` over a picture's own pixels, as deep as `depth`, from 0 to 1. */
function shaded({ image, width, height }: Picture, color: string, depth: number): Picture {
  const pen = sheet(width, height);
  pen.drawImage(image, 0, 0);
  pen.globalCompositeOperation = "source-atop";
  pen.globalAlpha = depth;
  box(pen, color, 0, 0, width, height);
  return pictureOf(pen);
}

/** Takes a picture's colour out and sinks it towards `color`. */
function sunk(picture: Picture, color: string, depth: number): Picture {
  const { image, width, height } = picture;
  const pen = sheet(width, height);
  pen.drawImage(image, 0, 0);
  pen.globalCompositeOperation = "saturation";
  box(pen, "#808080", 0, 0, width, height);
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(image, 0, 0);
  return shaded(pictureOf(pen), color, depth);
}

type Row = {
  readonly from: number;
  readonly to: number;
  readonly floor: number;
  /** The place in the stock list to start at. */
  readonly first: number;
  readonly look: (picture: Picture) => Picture;
};

/** Stands as much stock as fits whole between two points, evenly spread. */
function drawRow(pen: Pen, { from, to, floor, first, look }: Row) {
  const row: Picture[] = [];
  let free = to - from - 2;
  for (let i = first; free > 0 && i < first + 40; i++) {
    const picture = pictureFor(STOCK[i % STOCK.length] ?? "mage");
    if (picture.width + 2 > free) continue;
    row.push(look(picture));
    free -= picture.width + 6;
  }
  const taken = row.reduce((sum, { width }) => sum + width, 0);
  const gap = (to - from - taken) / (row.length + 1);
  let x = from + gap;
  for (const picture of row) {
    pen.drawImage(picture.image, Math.round(x), floor - picture.height);
    x += picture.width + gap;
  }
}

/** Stands stock beside the app window, on the left and on the right. */
function drawSides(
  pen: Pen,
  { window, width }: Shop,
  floor: number,
  first: number,
  look: Row["look"],
) {
  drawRow(pen, { from: 0, to: window.left, floor, first, look });
  drawRow(pen, { from: window.right, to: width, floor, first: first + 6, look });
}

function drawBoard(pen: Pen, palette: Palette, shop: Shop, y: number, quiet: boolean) {
  const { width } = shop;
  if (quiet) {
    box(pen, palette.dark ? "#1c1c1c" : "#ededed", 0, y, width, 4);
    box(pen, palette.dark ? "#2b2b2b" : "#dcdcdc", 0, y, width, 1);
    return;
  }
  box(pen, palette.line, 0, y, width, BOARD);
  box(pen, palette.board, 0, y + 1, width, 2);
  box(pen, palette.rail, 0, y + 4, width, 7);
  for (let x = Math.round((width / 2) % 62) - 9; x < width; x += 62) {
    box(pen, palette.tag, x, y + 4, 18, 6);
    box(pen, "#1c1c1c", x + 2, y + 6, 9, 2);
    box(pen, "#e8302a", x + 13, y + 6, 3, 2);
  }
}

/** Stock, wall, board and counter: everything that never moves. */
export function drawShop(pen: Pen, palette: Palette, shop: Shop) {
  const { width, height, shelf, back, edge } = shop;
  pen.clearRect(0, 0, width, height);
  const under = shelf + BOARD;
  for (const [i, y] of [shelf - 84, shelf - 168, shelf - 252].entries()) {
    if (y - 66 < shop.window.top) break;
    const depth = [0.72, 0.82, 0.9][i] ?? 0.9;
    drawSides(pen, shop, y, i * 3 + 3, (picture) => sunk(picture, palette.page, depth));
    drawBoard(pen, palette, shop, y, true);
  }
  drawSides(pen, shop, shelf, 0, (picture) =>
    palette.dark ? shaded(picture, palette.page, 0.18) : picture,
  );
  const step = Math.ceil((back - under) / palette.wall.length);
  for (const [i, color] of palette.wall.entries())
    box(pen, color, 0, under + i * step, width, step);
  drawRow(pen, {
    from: -20,
    to: width + 20,
    floor: back + 8,
    first: 5,
    look: (picture) => sunk(picture, palette.wall[1] ?? "", 0.8),
  });
  if (palette.dark) box(pen, palette.lamp, 0, under, width, 2);
  drawBoard(pen, palette, shop, shelf, false);
  drawCounter(pen, palette, shop);
  if (palette.dark) drawGlow(pen, shop);
  if (shop.sign !== undefined) drawSign(pen, palette, shop.sign, under);
  box(pen, palette.line, 0, height - 1, width, 1);
  pen.fillStyle = palette.line;
  pen.fillRect(0, edge, width, 1);
}

/** The display's light on the wall behind it and on the counter below. */
function drawGlow(pen: Pen, shop: Shop) {
  const [middle, level] = [
    shop.display.left + DISPLAY.width / 2,
    shop.display.top + DISPLAY.height / 2,
  ];
  pen.fillStyle = "rgb(77 255 195 / 0.05)";
  const pool = (y: number, half: number, high: number, from: number, to: number) => {
    for (let dy = -high; dy < high; dy += 2) {
      const reach = Math.round((half * Math.sqrt(1 - (dy / high) ** 2)) / 2) * 2;
      if (y + dy >= from && y + dy < to) pen.fillRect(middle - reach, y + dy, reach * 2, 2);
    }
  };
  for (const more of [30, 20, 11]) {
    pool(Math.round(level), 38 + more, 16 + more, shop.shelf + BOARD + 2, shop.back - 1);
  }
  for (const more of [22, 11, 0]) {
    pool(shop.back + 14, 36 + more, 7 + Math.round(more / 2), shop.back, shop.edge - 5);
  }
}

function drawSign(pen: Pen, palette: Palette, x: number, y: number) {
  const hook = palette.dark ? "#8a8a8a" : palette.line;
  box(pen, hook, x + 6, y, 1, 4);
  box(pen, hook, x + SIGN - 7, y, 1, 4);
  box(pen, palette.line, x, y + 4, SIGN, 32);
  box(pen, palette.dark ? "#f6f1e2" : "#1c1c1c", x + 1, y + 5, SIGN - 2, 30);
  const ink = palette.dark ? "#141414" : "#ffffff";
  stamp(pen, TILL, { "#": ink }, x + 9, y + 8);
  stamp(pen, CASHIER, { "#": ink }, x + 11, y + 26);
}

/** How wide one bay of the glass case is. */
const BAY = 62;

function drawCounter(pen: Pen, palette: Palette, { width, height, back, edge }: Shop) {
  const deep = edge - back;
  box(pen, palette.line, 0, back - 1, width, 1);
  box(pen, palette.topFar, 0, back, width, deep);
  box(pen, palette.top, 0, back + 6, width, deep - 6);
  box(pen, palette.lip, 0, edge - 4, width, 4);
  box(pen, palette.line, 0, edge - 5, width, 1);
  const floor = height - 7;
  const [glass, tall] = [edge + 1, floor - edge - 1];
  box(pen, palette.front, 0, glass, width, tall);
  box(pen, palette.frontLit, 0, glass, width, 16);
  box(pen, palette.dark ? palette.lamp : palette.frontShade, 0, glass, width, 2);
  box(pen, palette.frontShade, 0, floor - 4, width, 4);
  const first = (Math.round(width / 2 - BAY / 2) % BAY) - BAY;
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
