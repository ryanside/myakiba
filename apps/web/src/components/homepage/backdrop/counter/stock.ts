import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { bordered, drawFigure, pictureOf } from "./figures";
import type { FigureName, Picture } from "./figures";
import { BUNNY, CAT, DEPTH, LID, drawBody, drawPlush, pictureFor } from "./goods";
import type { GoodName } from "./goods";

type Card = { readonly card: string; readonly shade: string; readonly light: string };

const INK = "#2b1a1c";

const RED: Card = { card: "#e8302a", shade: "#a11217", light: "#ff8078" };
const BLUE: Card = { card: "#1f7be0", shade: "#1254a3", light: "#74b4f7" };
const YELLOW: Card = { card: "#ffcf1f", shade: "#d19a00", light: "#ffe886" };
const TEAL: Card = { card: "#00a99d", shade: "#00756e", light: "#6fdcd2" };
const PINK: Card = { card: "#ff8fbc", shade: "#d95a8f", light: "#ffc6dc" };
const MINT: Card = { card: "#7fdcb9", shade: "#45a886", light: "#c0f2de" };
const ORANGE: Card = { card: "#ff8a1c", shade: "#c45a00", light: "#ffbe7a" };

const FACE = `
wwwwwwww
wwhhhhww
whhhhhhw
whsshshw
whessehw
whsssshw
wwssssww
wwwwwwww`;
const FACE_INKS = { w: "#ffffff", s: "#ffdcc4", e: "#2a1a1f" };

/** Cartons put away with their narrow sides out: a face in a window and a stripe under it. */
function drawSpines(spines: readonly (readonly [Card, height: number, hair: string])[]): Picture {
  const wide = 14;
  const tall = Math.max(...spines.map(([, height]) => height));
  const pen = sheet(spines.length * wide + DEPTH, tall + LID);
  for (const [i, [card, height, hair]] of spines.entries()) {
    const [x, y] = [i * wide, tall + LID - height];
    drawBody(pen, { ...card, width: wide, height }, x, y);
    stamp(pen, FACE.split("\n").slice(1), { ...FACE_INKS, h: hair }, x + 3, y + 5);
    box(pen, card.light, x + 5, y + 17, 4, height - 27);
    box(pen, "#ffffff", x + 4, y + height - 7, 6, 3);
  }
  return pictureOf(pen);
}

const STAR = `
..#..
.###.
#####
.###.
.#.#.`;

/** Small surprise boxes in a stack, each with a star on it. */
function drawMinis(cards: readonly [Card, Card, Card]): Picture {
  const [wide, high] = [17, 17];
  const pen = sheet(wide * 2 + DEPTH + 1, high * 2 + LID);
  for (const [i, [x, y]] of [
    [0, high + LID],
    [wide + 1, high + LID],
    [7, LID],
  ].entries()) {
    const card = cards[i] ?? cards[0];
    drawBody(pen, { ...card, width: wide, height: high }, x ?? 0, y ?? 0);
    stamp(pen, STAR.split("\n").slice(1), { "#": "#ffffff" }, (x ?? 0) + 6, (y ?? 0) + 6);
  }
  return pictureOf(pen);
}

/** A little figure out of its box, on its stand. */
function drawStanding(name: FigureName, base: string): Picture {
  const { image, width, height } = bordered(drawFigure(name), INK, 1);
  const pen = sheet(width, height + 2);
  box(pen, INK, 2, height - 2, width - 4, 4);
  box(pen, base, 3, height - 1, width - 6, 2);
  pen.drawImage(image, 0, 0);
  return pictureOf(pen);
}

const SNOW_CAT = {
  d: INK,
  r: "#fffaf2",
  R: "#dccfc0",
  i: "#ffffff",
  p: "#ff9cb0",
  w: "#ffffff",
  a: "#e8302a",
  g: "#ffd23f",
};
const MINT_BUNNY = {
  d: INK,
  r: "#8fe0c2",
  R: "#4fb291",
  i: "#c8f5e4",
  p: "#ff8fb0",
  a: "#ff8a1c",
  w: "#ffffff",
};

const SHELVED = {
  spinesWarm: () =>
    drawSpines([
      [YELLOW, 48, "#ff7db0"],
      [RED, 48, "#33292a"],
      [ORANGE, 42, "#1f7be0"],
    ]),
  spinesCool: () =>
    drawSpines([
      [TEAL, 44, "#ff8a1c"],
      [BLUE, 50, "#ffcf4a"],
    ]),
  minisPink: () => drawMinis([PINK, PINK, PINK]),
  minisMixed: () => drawMinis([MINT, YELLOW, BLUE]),
  standMint: () => drawStanding("chibiMint", "#ffd23f"),
  standNavy: () => drawStanding("chibiNavy", "#ff8fbc"),
  standGold: () => drawStanding("chibiGold", "#6fdcd2"),
  standFox: () => drawStanding("fox", "#ff8a1c"),
  snowCat: () => drawPlush(CAT, SNOW_CAT),
  mintBunny: () => drawPlush(BUNNY, MINT_BUNNY),
} as const satisfies Readonly<Record<string, () => Picture>>;

type ShelvedName = keyof typeof SHELVED;
type StockName = GoodName | ShelvedName;

const isShelved = (name: StockName): name is ShelvedName => name in SHELVED;

const drawn = new Map<ShelvedName, Picture>();

function stockFor(name: StockName): Picture {
  if (!isShelved(name)) return pictureFor(name);
  const known = drawn.get(name);
  if (known) return known;
  const picture = SHELVED[name]();
  drawn.set(name, picture);
  return picture;
}

/** What stands on a board, one after the other, each with the free room behind it. */
export type Row = readonly (readonly [StockName, gap: number])[];

export type Place = {
  /** Where the row starts, which way it runs and how far. */
  readonly from: number;
  readonly way: -1 | 1;
  readonly room: number;
  readonly floor: number;
  /** The tallest thing that fits. */
  readonly tall: number;
};

/** The room between the app window and what stands next to it, less where every dot counts. */
const insetIn = (room: number) => (room < 40 ? 1 : 4);

/** Stands a row on a board as far as there is room. A thing that does not fit gives way to the next
    one that does, and a thing alone on its board stands in the middle. */
export function standRow(pen: Pen, row: Row, { from, way, room, floor, tall }: Place) {
  const standing: { readonly picture: Picture; readonly at: number }[] = [];
  const inset = insetIn(room);
  let at = inset;
  for (const [name, gap] of row) {
    const picture = stockFor(name);
    if (picture.height > tall || at + picture.width > room) continue;
    standing.push({ picture, at });
    at += picture.width + gap;
  }
  const [only, second] = standing;
  const aside = only && !second ? Math.round((room - only.picture.width) / 2) - inset : 0;
  for (const { picture, at: start } of standing) {
    const { image, width, height } = picture;
    const near = start + aside;
    pen.drawImage(image, way > 0 ? from + near : from - near - width, floor - height);
  }
}
