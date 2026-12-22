import { write } from "../arcade/font";
import { bordered } from "../counter/figures";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { poly } from "./draw";
import { figureFor } from "./figures";
import type { FigureName } from "./figures";
import { SILL, drawGlare, framed, letter, standOn, widthOf } from "./front";
import type { Front, Lit, Shop } from "./front";
import { OPEN, USED_FIGURES, WE_BUY } from "./lettering";
import type { Palette } from "./palette";

const WIDTH = 268;
const DOOR = { left: 8, width: 58 } as const;
const WINDOW = { left: 72, width: 188 } as const;
const COLUMNS = 4;

type Kit = { readonly kit: string; readonly flash: string };
type Stock = readonly FigureName[] | Kit;

/** Each rented box, from the top shelf down. The lowest two rows are always there. */
const TOP_SHELF: readonly Stock[] = [
  { kit: "#1f7be0", flash: "#ffd23f" },
  ["chibiGold", "chibiNavy"],
  { kit: "#e8302a", flash: "#f7f7f7" },
  ["chibiMint"],
];
const SHELVES: readonly (readonly Stock[])[] = [
  [["rose"], ["mecha"], ["dragon"], ["fox"]],
  [["knight"], ["camellia"], ["band"], ["angel"]],
];

const PRICES = ["1280", "4800", "3980", "2500", "8900", "5400", "6800", "3200"] as const;

function drawBox(pen: Pen, x: number, y: number, w: number, h: number, n: number) {
  box(pen, "#e9e6dc", x, y, w, h);
  box(pen, "#f7f5ee", x, y, w, Math.round(h * 0.45));
  box(pen, "#d4d1c7", x + w - 3, y, 3, h);
  box(pen, "#ffffff", x + 3, y, w - 8, 2);
  box(pen, "#c6c3b9", x, y + h - 9, w, 9);
  box(pen, "#dcd9cf", x, y + h - 9, w, 1);
  const tag = x + Math.round(w / 2) - 10;
  box(pen, "#ffffff", tag, y + h - 8, 20, 7);
  write(pen, "#c4161c", PRICES[n % PRICES.length] ?? PRICES[0], tag + 3, y + h - 7);
}

/** A model kit still in its box, the robot from the shelf below on the lid. */
function drawKit(pen: Pen, { kit, flash }: Kit, middle: number, floor: number) {
  const [w, h] = [38, 17];
  const [x, y] = [Math.round(middle - w / 2), floor - h];
  framed(pen, "#22242a", kit, x, y, w, h);
  poly(pen, flash, [
    [x + 11, y + h - 1],
    [x + 19, y + 1],
    [x + w - 1, y + 1],
    [x + w - 1, y + h - 1],
  ]);
  const robot = figureFor("mecha");
  pen.drawImage(
    robot.image,
    0,
    0,
    robot.width,
    h - 2,
    x + w - robot.width - 1,
    y + 1,
    robot.width,
    h - 2,
  );
  box(pen, "#ffffff", x + 3, y + 3, 8, 3);
  box(pen, "#ffffff", x + 3, y + 8, 5, 1);
  box(pen, "#ffffff", x + 3, y + 10, 6, 1);
}

function drawShowcase(pen: Pen, x: number, y: number, h: number) {
  const pitch = WINDOW.width / COLUMNS;
  const spare = h - 92;
  const rows = [
    ...(spare > 20 ? [{ tall: spare, stock: TOP_SHELF }] : []),
    ...SHELVES.map((stock) => ({ tall: spare > 20 ? 46 : h / 2, stock })),
  ];
  let top = y;
  for (const [row, { tall, stock }] of rows.entries()) {
    for (const [column, held] of stock.entries()) {
      const left = Math.round(x + column * pitch);
      const wide = Math.round(x + (column + 1) * pitch) - left;
      drawBox(pen, left, top, wide, tall, row * 3 + column * 5);
      const floor = top + tall - 8;
      if ("kit" in held) drawKit(pen, held, left + (wide - 3) / 2, floor);
      else {
        for (const [i, name] of held.entries()) {
          const middle = left + (wide - 3) * ((i + 0.5) / held.length);
          standOn(pen, bordered(figureFor(name), "#a39d8f", 1), middle, floor + 1);
        }
      }
      box(pen, "#74777d", left - 1, top, 2, tall);
    }
    top += tall;
    box(pen, "#8f9399", x, top - 1, WINDOW.width, 1);
    box(pen, "#5a5d63", x, top, WINDOW.width, 1);
  }
}

/** The glass door, and the aisle of showcases behind it. */
function drawDoor(pen: Pen, palette: Palette, x: number, y: number, h: number) {
  const { ink } = palette;
  const w = DOOR.width;
  box(pen, ink, x, y, w, h);
  box(pen, "#e4e1d6", x + 3, y + 3, w - 6, h - 6);
  const back = { x: x + 21, y: y + 24, w: 16, h: h - 52 };
  for (let i = 0; i < 18; i++) {
    const near = i / 18;
    const rise = Math.round(near * 21);
    const drop = Math.round(near * 25);
    const tone = i % 6 === 0 ? "#8b8e94" : "#cfccc1";
    box(pen, tone, x + 3 + i, y + 3 + rise, 1, h - 6 - rise - drop);
    box(pen, tone, x + w - 4 - i, y + 3 + rise, 1, h - 6 - rise - drop);
  }
  const bright = ["#ff7db0", "#35c3f2", "#ffcf4a", "#2fae55", "#e8302a", "#8a5cd0"] as const;
  for (let shelf = 0; shelf < 4; shelf++) {
    for (const [i, dx] of [4, 10, 16].entries()) {
      const deep = dx / 21;
      const level = y + 22 + shelf * 24;
      const middle = y + h / 2;
      const at = Math.round(level + (middle - level) * deep * 0.42);
      const tall = Math.round(10 - deep * 4);
      const wide = i === 2 ? 2 : 3;
      box(pen, bright[(shelf * 2 + i) % 6] ?? bright[0], x + 3 + dx, at, wide, tall);
      box(pen, bright[(shelf + i * 2 + 3) % 6] ?? bright[0], x + w - 6 - dx, at, wide, tall);
    }
  }
  box(pen, "#f2efe6", back.x, back.y, back.w, back.h);
  box(pen, "#ffffff", back.x + 2, back.y + 4, back.w - 4, 2);
  box(pen, "#b9b5a8", back.x, back.y + back.h - 14, back.w, 14);
  box(pen, "#ffffff", x + 16, y + 9, 26, 2);
  box(pen, "#ffffff", x + 20, y + 16, 18, 1);
  drawGlare(pen, x + 3, y + 3, w - 6, h - 6, 34);
  box(pen, "#c9ccd1", x + 1, y + 1, 2, h - 2);
  box(pen, "#c9ccd1", x + w - 3, y + 1, 2, h - 2);
  box(pen, "#c9ccd1", x + 1, y + 1, w - 2, 2);
  box(pen, "#9a9da3", x + 1, y + h - 6, w - 2, 5);
  box(pen, "#c9ccd1", x + w / 2 - 1, y + 1, 2, h - 6);
  framed(pen, "#7c1116", "#e8302a", x + 3, y + 44, w - 6, 21);
  letter(pen, "#ffffff", OPEN, x + w / 2, y + 54.5);
}

function draw(pen: Pen, palette: Palette, { x, foot, glass, top, seen }: Front): readonly Lit[] {
  const { ink, tone } = palette;
  box(pen, ink, x, top, WIDTH, foot - top);
  box(pen, tone("#5b5e64"), x + 1, top, WIDTH - 2, foot - top);
  box(pen, tone("#777a81"), x + 1, top, 2, foot - top);
  box(pen, tone("#46484d"), x + WIDTH - 4, top, 3, foot - top);

  drawDoor(pen, palette, x + DOOR.left, glass, foot - glass);

  const view = { x: x + WINDOW.left, y: glass, w: WINDOW.width, h: foot - SILL - glass };
  box(pen, ink, view.x - 3, view.y - 3, view.w + 6, view.h + 6);
  box(pen, "#b4b7bc", view.x - 2, view.y - 2, view.w + 4, view.h + 4);
  drawShowcase(pen, view.x, view.y, view.h);
  drawGlare(pen, view.x, view.y, view.w, view.h, 132);
  box(pen, tone("#8e9197"), view.x - 3, foot - SILL + 3, view.w + 6, SILL - 3);
  box(pen, tone("#b9bcc1"), view.x - 3, foot - SILL + 3, view.w + 6, 1);
  for (let i = 1; i < 6; i++) {
    box(pen, tone("#74777d"), view.x - 3 + i * 32, foot - SILL + 4, 1, SILL - 4);
  }

  // Its name stays whole where the screen shows only a part of the shop.
  const from = Math.max(x + 6, seen.from + 5);
  const sign = {
    x: from,
    y: top + 8,
    w: Math.min(x + WIDTH - 6, seen.to - 5) - from,
    h: glass - top - 15,
  };
  const level = sign.y + sign.h / 2;
  box(pen, ink, sign.x, sign.y, sign.w, sign.h);
  box(pen, "#fffefa", sign.x + 2, sign.y + 2, sign.w - 4, sign.h - 4);
  box(pen, "#e4e2da", sign.x + 2, sign.y + sign.h - 4, sign.w - 4, 2);
  const wide = widthOf(WE_BUY) + 16;
  const red = sign.w > wide + widthOf(USED_FIGURES) + 12 ? wide : 0;
  if (red > 0) {
    box(pen, "#e8302a", sign.x + sign.w - 2 - red, sign.y + 2, red, sign.h - 4);
    box(pen, "#b81f1c", sign.x + sign.w - 2 - red, sign.y + sign.h - 4, red, 2);
    letter(pen, "#ffffff", WE_BUY, sign.x + sign.w - 2 - red / 2, level);
  }
  letter(pen, "#141414", USED_FIGURES, sign.x + (sign.w - red) / 2, level);
  return [
    { ...view, power: 1 },
    { x: x + DOOR.left, y: glass, w: DOOR.width, h: foot - glass, power: 0.9 },
    { ...sign, power: 0.8 },
  ];
}

/** Used figures in rented glass boxes, each with its owner's price on it. */
export const FIGURE_SHOP: Shop = { width: WIDTH, draw };
