import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { DYES } from "./palette";
import type { DyeName } from "./palette";

/* h hair, H hair in shade, s skin, e eyes, d dress, D dress in shade, w white, b boots, g stand */
const LONG_HAIR = [
  "....hhhhh....",
  "..hhhhhhhhh..",
  ".hhhhhhhhhhh.",
  ".hhhshshshhh.",
  ".hhsssssssHh.",
  ".hhsesssesHh.",
  ".hhsssssssHh.",
  "..hh.sss.HH..",
  ".hhhddwddHHh.",
  ".hhsdddddsHh.",
  ".hsshdddDssH.",
  ".hs..dddD.sH.",
  ".h..wdddDw.H.",
  "...ddddddDD..",
  "..dddddddDDD.",
  "..wwwwwwwwww.",
  "....ss.ss....",
  "....ww.ww....",
  "....ww.ww....",
  "....bb.bb....",
  "..ggggggggg..",
] as const;

const PONYTAILS = [
  "...hhhhhhh...",
  ".w.hhhhhhh.w.",
  "hhhhhhhhhhhhh",
  "hhhhshshshhHH",
  "hhhsssssssHHH",
  "hh.sesssesHHH",
  "hh.sssssss.HH",
  "hh...sss...HH",
  "hh.sddwddD.HH",
  "hh.sddwddDsHH",
  "h..s.dddD.s.H",
  "h.ss.dddD.s.H",
  "....wwwwww...",
  "...ddddddDD..",
  "..ddddddddDD.",
  "....ss.ss....",
  "....ss.ss....",
  "....bb.bb....",
  "....bb.bb....",
  "....bb.bb....",
  "..ggggggggg..",
] as const;

const BOB = [
  "....hhhhh...w",
  "..hhhhhhhh.w.",
  "..hhhhhhhHhw.",
  "..hhshshhHw..",
  "..hssssssw...",
  "..hsesseswH..",
  "..hhssssswH..",
  "....sss.w....",
  "..sddwddsw...",
  ".ssddwddDs...",
  ".s.ddddDD....",
  ".s.wwwwww....",
  "...ddddDD....",
  "..dddddDDD...",
  "..dddddDDD...",
  "..ddd..DDD...",
  "...ss..ss....",
  "...bb..bb....",
  "...bb..bb....",
  "...bb..bb....",
  "..ggggggggg..",
] as const;

const FIGURES = [LONG_HAIR, PONYTAILS, BOB] as const;

export const BOX = { width: 26, height: 37, side: 5 } as const;

export type FigureBox = {
  readonly figure: 0 | 1 | 2;
  readonly card: DyeName;
  readonly hair: DyeName;
  readonly dress: DyeName;
};

const SHEET = { width: BOX.width + BOX.side + 2, height: BOX.height + 4 } as const;

/** A boxed prize figure behind its window, seen a little from the right and from above. */
export function wrap({ figure, card, hair, dress }: FigureBox): HTMLCanvasElement {
  const { width, height, side } = BOX;
  const [light, plain, shade, line] = DYES[card];
  const pen = sheet(SHEET.width, SHEET.height);
  for (let i = 0; i <= side; i++) {
    const rise = Math.round((i * 3) / side);
    box(pen, line, width + i, 3 - rise, 1, height);
    if (i < side) box(pen, shade, width + i, 4 - rise, 1, height - 2);
  }
  for (let i = 0; i < 3; i++) {
    const right = Math.round(((3 - i) * side) / 3);
    box(pen, line, right - 1, i, width + 1, 1);
    if (i > 0) box(pen, light, right, i, width, 1);
  }
  box(pen, line, 0, 3, width, height);
  box(pen, plain, 1, 4, width - 2, height - 2);
  box(pen, light, 1, 4, width - 2, 1);
  box(pen, line, 3, 7, width - 6, height - 13);
  box(pen, "#ffffff", 4, 8, width - 8, height - 15);
  box(
    pen,
    light,
    4,
    8 + Math.round((height - 15) * 0.6),
    width - 8,
    Math.floor((height - 15) * 0.4),
  );
  const [, hairPlain, hairShade] = DYES[hair];
  const [, dressPlain, dressShade] = DYES[dress];
  stamp(
    pen,
    FIGURES[figure],
    {
      h: hairPlain,
      H: hairShade,
      s: "#ffdcc4",
      e: "#2a1a18",
      d: dressPlain,
      D: dressShade,
      w: "#ffffff",
      b: "#33272a",
      g: shade,
    },
    6,
    9,
  );
  box(pen, "#ffffff", 4, height - 3, 11, 3);
  box(pen, line, 5, height - 2, 9, 1);
  box(pen, "#ffd92e", width - 7, height - 3, 3, 3);
  return pen.canvas;
}

/** Draws a box leaning on one corner, its bottom left corner at `x`, `y`. */
export function lean(pen: Pen, art: HTMLCanvasElement, x: number, y: number, slope: number) {
  const { width, height } = art;
  const tipped = sheet(width + Math.ceil(height * Math.abs(slope)) + 1, height);
  const over = slope > 0 ? 0 : Math.ceil(height * -slope);
  for (let row = 0; row < height; row++) {
    const shift = Math.round((height - row) * slope) + over;
    tipped.drawImage(art, 0, row, width, 1, shift, row, width, 1);
  }
  for (let column = 0; column < tipped.canvas.width; column++) {
    const drop = Math.round((column - over) * slope);
    pen.drawImage(
      tipped.canvas,
      column,
      0,
      1,
      height,
      x - over + column,
      y - height + drop,
      1,
      height,
    );
  }
}
