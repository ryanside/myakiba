import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Shop } from "./layout";
import { PALETTE } from "./palette";
import { standRow } from "./stock";
import type { Row } from "./stock";

/** Each side's boards from the counter up, and what stands on them from the app window outwards.
    Quiet things stand next to the window, and wider pages reach further down each list. */
const LEFT: readonly Row[] = [
  [
    ["fox", 22],
    ["mage", 16],
    ["mintBunny", 10],
    ["minisMixed", 12],
  ],
  [
    ["cat", 24],
    ["knight", 12],
    ["standNavy", 20],
    ["gold", 10],
  ],
  [
    ["spinesCool", 26],
    ["idol", 34],
    ["standGold", 12],
    ["mint", 10],
  ],
  [
    ["standMint", 20],
    ["gold", 30],
    ["snowCat", 16],
    ["minisPink", 12],
  ],
];
const RIGHT: readonly Row[] = [
  [
    ["navy", 22],
    ["mecha", 16],
    ["snowCat", 12],
    ["idol", 10],
  ],
  [
    ["bunny", 24],
    ["spinesWarm", 12],
    ["standGold", 20],
    ["fox", 10],
  ],
  [
    ["minisPink", 24],
    ["standNavy", 32],
    ["knight", 12],
    ["cat", 10],
  ],
  [
    ["standFox", 20],
    ["mint", 30],
    ["bunny", 16],
    ["mage", 10],
  ],
];

/** The least room beside the window that a shelf is worth. */
const ROOM = 26;
/** How far apart the boards are, about, and how thick one is. */
const APART = 78;
const THICK = 5;

/** The shelves the app window stands between, up to its top edge, with stock on every board. */
export function drawShelves(pen: Pen, { width, window, shelf }: Shop) {
  if (window.left < ROOM) return;
  const tall = shelf - window.top;
  const count = Math.max(1, Math.round(tall / APART));
  const apart = tall / count;
  for (let i = 0; i <= count; i++) {
    const floor = Math.round(shelf - i * apart);
    if (i > 0) drawBoard(pen, width, floor);
    const place = { floor, tall: Math.round(apart) - THICK - 4 };
    standRow(pen, LEFT[i % LEFT.length] ?? [], {
      ...place,
      from: window.left,
      way: -1,
      room: window.left,
    });
    standRow(pen, RIGHT[i % RIGHT.length] ?? [], {
      ...place,
      from: window.right,
      way: 1,
      room: width - window.right,
    });
  }
}

function drawBoard(pen: Pen, width: number, y: number) {
  box(pen, PALETTE.underBoard, 0, y + THICK, width, 4);
  box(pen, PALETTE.line, 0, y, width, THICK);
  box(pen, PALETTE.board, 0, y + 1, width, THICK - 2);
}
