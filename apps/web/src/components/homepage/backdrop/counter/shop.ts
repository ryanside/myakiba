import type { Field } from "../../effect/settle";
import { pools, shine } from "../train/light";
import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { bordered, drawFigure } from "./figures";
import type { FigureName } from "./figures";
import { BOARD, SIGN } from "./layout";
import type { Shop } from "./layout";
import { CASHIER, TILL as TILL_WORD } from "./lettering";
import { PALETTE } from "./palette";
import { drawShelves } from "./shelves";
import { standRow } from "./stock";
import type { Row } from "./stock";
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

/** How far apart the tube lamps hang, and half of one's length. */
const LAMPS = 124;
const TUBE = 22;

/** The middle of each lamp, one of them over the middle of the page. */
function lampsOf(width: number): readonly number[] {
  const count = Math.ceil(width / 2 / LAMPS);
  return Array.from({ length: count * 2 + 1 }, (_, i) =>
    Math.round(width / 2 + (i - count) * LAMPS),
  );
}

function drawLamps(pen: Pen, width: number, y: number) {
  for (const lamp of lampsOf(width)) {
    box(pen, PALETTE.line, lamp - TUBE - 1, y, TUBE * 2 + 2, 4);
    box(pen, PALETTE.lamp, lamp - TUBE, y, TUBE * 2, 3);
  }
}

const CEILING = 6;

/** How far down the wall a tube's own light shows. It ends above the heading. */
const FALL = 28;

/** The wall behind the heading and the app window: brightest right under the tubes, then one even
    tone, which wears off down the shelves. */
function drawRoom(pen: Pen, { width, window, shelf }: Shop) {
  const wall = { x: 0, y: CEILING, width, height: shelf - CEILING };
  const tubes = pools(lampsOf(width), CEILING, { flat: TUBE, across: 36, down: FALL });
  const light: Field = (x, y) => {
    const low = Math.max(0, y - window.top) / (shelf - window.top);
    return 0.5 + Math.max(0, tubes(x, y)) * 0.8 - low * 0.5;
  };
  box(pen, PALETTE.wall, 0, 0, width, shelf);
  shine(pen, wall, PALETTE.light, light);
  box(pen, PALETTE.ceiling, 0, 0, width, CEILING - 1);
  box(pen, PALETTE.line, 0, CEILING - 1, width, 1);
  drawLamps(pen, width, CEILING);
}

/** The board the app window stands on, with a price tag every so often. */
function drawBoard(pen: Pen, { width, shelf }: Shop) {
  box(pen, PALETTE.line, 0, shelf, width, BOARD);
  box(pen, PALETTE.board, 0, shelf + 1, width, 2);
  box(pen, PALETTE.rail, 0, shelf + 4, width, 7);
  for (let x = Math.round((width / 2) % BAY) - 9; x < width; x += BAY) {
    box(pen, PALETTE.tag, x, shelf + 4, 18, 6);
    box(pen, "#1c1c1c", x + 2, shelf + 6, 9, 2);
    box(pen, "#e8302a", x + 13, shelf + 6, 3, 2);
  }
}

/** A little stock on the ledge behind the clerk: a low stack that a pile hides, and a few things
    further out. */
const BEHIND: Row = [["minisMixed", 0]];
const OUTER_LEFT: Row = [
  ["snowCat", 90],
  ["mint", 44],
  ["bunny", 40],
];
const OUTER_RIGHT: Row = [
  ["cat", 40],
  ["gold", 44],
  ["mintBunny", 30],
];

function drawWall(pen: Pen, shop: Shop, under: number) {
  const { width, back, pile, till, clerk, sign } = shop;
  const wall = { x: 0, y: under, width, height: back - 1 - under };
  box(pen, PALETTE.wall, 0, under, width, wall.height);
  shine(
    pen,
    wall,
    PALETTE.light,
    pools(lampsOf(width), under, { flat: TUBE, across: 44, down: 78 }),
  );
  const place = { floor: back + 2, tall: back - under - 8 };
  const right = Math.max(till + TILL.width, (sign ?? 0) + SIGN) + 14;
  const behind = pile.left + 14;
  standRow(pen, BEHIND, { ...place, from: behind, way: 1, room: clerk - 24 - behind });
  standRow(pen, OUTER_LEFT, { ...place, from: pile.left - 10, way: -1, room: pile.left - 10 });
  standRow(pen, OUTER_RIGHT, { ...place, from: right, way: 1, room: width - right });
}

/** The counter's top, where the same light lies as pools. */
function drawTop(pen: Pen, { width, back, edge }: Shop) {
  const top = { x: 0, y: back, width, height: edge - 5 - back };
  box(pen, PALETTE.line, 0, back - 1, width, 1);
  box(pen, PALETTE.top, 0, back, width, top.height);
  shine(
    pen,
    top,
    PALETTE.light,
    pools(lampsOf(width), back + 12, { flat: TUBE, across: 44, down: 30 }),
  );
}

/** Wall, shelves, board and counter: everything that never moves. */
export function drawShop(pen: Pen, shop: Shop) {
  const { width, height, shelf, edge, sign } = shop;
  const under = shelf + BOARD;
  drawRoom(pen, shop);
  drawShelves(pen, shop);
  drawWall(pen, shop, under);
  drawLamps(pen, width, under);
  drawBoard(pen, shop);
  drawTop(pen, shop);
  drawCase(pen, shop);
  if (sign !== undefined) drawSign(pen, sign, under);
  box(pen, PALETTE.line, 0, height - 1, width, 1);
  box(pen, PALETTE.line, 0, edge, width, 1);
}

function drawSign(pen: Pen, x: number, y: number) {
  const top = y + 8;
  box(pen, PALETTE.line, x + 6, y, 1, top - y);
  box(pen, PALETTE.line, x + SIGN - 7, y, 1, top - y);
  box(pen, PALETTE.line, x, top, SIGN, 32);
  stamp(pen, TILL_WORD, { "#": "#ffffff" }, x + 9, top + 4);
  stamp(pen, CASHIER, { "#": "#ffffff" }, x + 11, top + 22);
}

/** How wide one bay of the glass case is. */
const BAY = 62;

/** The glass case the counter is made of, each bay lit from its top. */
function drawCase(pen: Pen, { width, height, edge }: Shop) {
  box(pen, PALETTE.board, 0, edge - 4, width, 4);
  box(pen, PALETTE.line, 0, edge - 5, width, 1);
  const floor = height - 7;
  const [glass, tall] = [edge + 1, floor - edge - 1];
  box(pen, PALETTE.front, 0, glass, width, tall);
  const first = (Math.round(width / 2 - BAY / 2) % BAY) - BAY;
  const bays = Array.from(
    { length: Math.ceil(width / BAY) + 2 },
    (_, i) => first + (i + 0.5) * BAY,
  );
  const lit = pools(bays, glass, { flat: 6, across: 26, down: tall });
  const light: Field = (x, y) => lit(x, y) * 0.6;
  shine(pen, { x: 0, y: glass, width, height: tall }, PALETTE.light, light);
  box(pen, PALETTE.frontShade, 0, glass, width, 2);
  box(pen, PALETTE.frontShade, 0, floor - 4, width, 4);
  let i = 0;
  for (let x = first; x < width; x += BAY) {
    const figure = drawFigure(SHOWN[i % SHOWN.length] ?? "idol");
    const { image, width: w, height: h } = bordered(figure, PALETTE.line, 1);
    const middle = x + BAY / 2;
    box(pen, PALETTE.line, x, glass, 1, tall);
    box(pen, PALETTE.glass, x + 1, glass + 2, 1, tall - 2);
    if (middle - 14 < 0 || middle + 14 > width) continue;
    i += 1;
    box(pen, PALETTE.board, middle - 11, floor - 5, 22, 1);
    box(pen, PALETTE.metalShade, middle - 12, floor - 4, 24, 2);
    pen.drawImage(image, Math.round(middle - w / 2), floor - 3 - h);
  }
  box(pen, PALETTE.line, 0, floor, width, 1);
  box(pen, PALETTE.kick, 0, floor + 1, width, height - floor - 1);
}
