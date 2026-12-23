import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { figuresOn } from "./figures";
import { USED_FIGURES } from "./lettering";

/** Everything here is in the scene's dots. */
const CELL = { width: 27, height: 27 } as const;
const COLUMNS = 4;
const ROOF = 3;
const SIGN = 16;
/** The wall under the showcases. */
const SILL = 4;
const DOOR = { left: 6, width: 23, height: 44 } as const;
const CASES = { left: 36, width: CELL.width * COLUMNS } as const;

export const SHOP = {
  width: 150,
  cases: CASES.left + CASES.width / 2,
  looker: CASES.left + Math.floor(CELL.width * 3.5),
} as const;

const CASE = { back: "#d9bd8a", board: "#8f6d40" } as const;

const DAY = {
  ink: "#141414",
  roof: "#8b8d92",
  wall: "#d9d6cf",
  shade: "#b4b1aa",
  frame: "#5b5e64",
} as const;

const NIGHT = {
  ink: "#050505",
  roof: "#4c4d51",
  wall: "#3b3a38",
  shade: "#2a2928",
  frame: "#5b5e64",
} as const;

function paintDoor(pen: Pen, ink: string, x: number, y: number, h: number) {
  const w = DOOR.width;
  box(pen, ink, x, y, w, h);
  box(pen, "#c9ccd1", x + 1, y + 1, w - 2, h - 1);
  box(pen, "#6b5a45", x + 3, y + 3, w - 6, h - 7);
  box(pen, "#efe2c4", x + 3, y + 3, w - 6, h - 15);
  box(pen, "#9a9da3", x + 1, y + h - 4, w - 2, 4);
  box(pen, "#c9ccd1", x + Math.floor(w / 2), y + 1, 1, h - 1);
}

function paintCases(pen: Pen, ink: string, frame: string, x: number, y: number, shelves: number) {
  const h = CELL.height * shelves;
  box(pen, ink, x - 3, y - 3, CASES.width + 5, h + 5);
  box(pen, frame, x - 2, y - 2, CASES.width + 3, h + 3);
  for (let shelf = 0; shelf < shelves; shelf++) {
    const top = y + h - (shelf + 1) * CELL.height;
    const [w, floor] = [CELL.width - 1, top + CELL.height - 3];
    for (let left = x; left < x + CASES.width; left += CELL.width) {
      box(pen, CASE.back, left, top, w, CELL.height - 1);
      box(pen, CASE.board, left, floor, w, 2);
    }
    for (const [i, { image, width, height }] of figuresOn(shelf).entries()) {
      const left = x + i * CELL.width + Math.floor((w - width) / 2);
      pen.drawImage(image, left, floor + 1 - height);
    }
  }
}

/** One small shop on its own, with used figures in its lit showcases. */
export function paintShop(pen: Pen, dark: boolean, x: number, foot: number, shelves: number) {
  const { ink, roof, wall, shade, frame } = dark ? NIGHT : DAY;
  const { width } = SHOP;
  const cases = foot - SILL - shelves * CELL.height;
  const sign = cases - 3 - SIGN;
  const top = sign - ROOF;
  box(pen, ink, x, top, width, foot - top);
  box(pen, wall, x + 1, top, width - 2, foot - top);
  box(pen, shade, x + width - 4, top, 3, foot - top);
  box(pen, shade, x + 1, foot - 2, width - 2, 2);
  const door = Math.min(DOOR.height, foot - cases + 3);
  paintDoor(pen, ink, x + DOOR.left, foot - door, door);
  paintCases(pen, ink, frame, x + CASES.left, cases, shelves);
  box(pen, ink, x, sign - 1, width, SIGN + 1);
  box(pen, "#1f2024", x + 1, sign, width - 2, SIGN - 1);
  box(pen, "#141518", x + 1, sign + SIGN - 2, width - 2, 1);
  const word = USED_FIGURES[0].length;
  stamp(pen, USED_FIGURES, { "#": "#ffffff" }, x + Math.round((width - word) / 2), sign + 1);
  box(pen, ink, x - 3, top - 1, width + 6, ROOF + 1);
  box(pen, roof, x - 2, top, width + 4, ROOF - 1);
}
