import { box, sheet, stamp } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { drawFigure, pictureOf } from "./figures";
import type { FigureName, Picture } from "./figures";

const EDGE = "#1c1c1c";

/** A small carton with a figure behind its clear front. */
function drawCarton(name: FigureName, card: string, scene: string): Picture {
  const [width, height] = [16, 20];
  const pen = sheet(width, height);
  box(pen, EDGE, 0, 0, width, height);
  box(pen, card, 1, 1, width - 2, height - 2);
  box(pen, scene, 2, 2, width - 4, height - 6);
  const { image, width: wide } = drawFigure(name);
  /* The figure's head and shoulders, which start four rows down in its picture. */
  pen.drawImage(image, wide / 2 - 6, 4, 12, 13, 2, 3, 12, 13);
  box(pen, "#ffffff", 3, height - 3, 6, 1);
  return pictureOf(pen);
}

/* The left half of a plush cat. */
const CAT = `
.dd.....
drrd....
drprdddd
drrrrrrr
drrrrrrr
drrrdrrr
drrrdrwd
drprrrww
.dRrrrrr
..dddddd
.drrrrrr
drrdrwww
drrdrwww
.ddrrwww
.drrdRRR
..dd.ddd`;

function drawCat(r: string, R: string): Picture {
  const rows = CAT.split("\n")
    .slice(1)
    .map((half) => half + [...half].toReversed().join(""));
  const pen = sheet(16, rows.length);
  stamp(pen, rows, { d: "#2b1a1c", r, R, p: "#ff9c9c", w: "#fff8ec" }, 0, 0);
  return pictureOf(pen);
}

export const GOODS = {
  mint: { price: 6380, height: 20, draw: () => drawCarton("chibiMint", "#ff8a1c", "#fff0c8") },
  navy: { price: 5940, height: 20, draw: () => drawCarton("chibiNavy", "#00a99d", "#e4fbf7") },
  ginger: { price: 3960, height: 16, draw: () => drawCat("#ffb23e", "#dd7f14") },
  snow: { price: 3300, height: 16, draw: () => drawCat("#e4e2de", "#b3b0aa") },
} as const satisfies Readonly<
  Record<string, { readonly price: number; readonly height: number; readonly draw: () => Picture }>
>;

export type GoodName = keyof typeof GOODS;

const drawn = new Map<GoodName, Picture>();

function pictureFor(name: GoodName): Picture {
  const picture = drawn.get(name) ?? GOODS[name].draw();
  drawn.set(name, picture);
  return picture;
}

/** Draws a thing by the middle of its top edge. */
export function drawGood(pen: Pen, name: GoodName, [middle, top]: Point) {
  const { image, width } = pictureFor(name);
  pen.drawImage(image, Math.round(middle - width / 2), Math.round(top));
}
