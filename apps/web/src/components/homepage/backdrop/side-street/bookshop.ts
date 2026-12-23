import { mix } from "../arcade/palette";
import { FRINGE, PARTED } from "../counter/figure-art";
import { box, seeded, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { oval } from "./draw";
import { figureFor } from "./figures";
import { SILL, drawGlare, letter, standOn } from "./front";
import type { Front, Lit, Shop } from "./front";
import { BOOKS } from "./lettering";
import type { Palette } from "./palette";

const WIDTH = 200;
const WINDOW = { left: 10, width: 124 } as const;
const DOOR = { left: 144, width: 48 } as const;

type Cover = {
  readonly ground: string;
  readonly band: string;
  readonly hair: string;
  readonly cloth: string;
  readonly parted?: boolean;
};

const COVERS: readonly Cover[] = [
  { ground: "#ffd9e6", band: "#e8467f", hair: "#3b2a5c", cloth: "#ffffff" },
  { ground: "#bfe6f7", band: "#ffffff", hair: "#f2c14e", cloth: "#2f55b4", parted: true },
  { ground: "#1f2a52", band: "#ffd23f", hair: "#e9e4f5", cloth: "#8a5cd0" },
  { ground: "#fff2c4", band: "#e8302a", hair: "#7a3b22", cloth: "#2fae55", parted: true },
  { ground: "#d9f2df", band: "#2f8f5a", hair: "#ff8a5c", cloth: "#fff3c9" },
  { ground: "#e8302a", band: "#ffffff", hair: "#1c1a22", cloth: "#ffffff", parted: true },
];

const rowsOf = (text: string) => text.split("\n").slice(1);

/** The front of an art book: somebody's portrait over a title band. */
function drawCover(pen: Pen, n: number, x: number, y: number, w: number, h: number) {
  const cover = COVERS[n % COVERS.length];
  if (!cover) return;
  const { ground, band, hair, cloth, parted } = cover;
  box(pen, "#241d1a", x - 1, y - 1, w + 2, h + 2);
  box(pen, ground, x, y, w, h);
  const middle = x + Math.round(w / 2);
  const brow = y + Math.round(h * 0.42) - 7;
  oval(pen, mix(ground, "#ffffff", 0.45), middle, y + h * 0.42, w * 0.42, w * 0.42);
  const inks = {
    h: hair,
    H: mix(hair, "#000000", 0.3),
    i: mix(hair, "#ffffff", 0.35),
    s: "#ffdcc4",
    S: "#f0b596",
    p: "#ff9d95",
    e: "#2a1a1f",
    I: "#2f7fd0",
    m: "#c9515a",
  };
  box(pen, cloth, middle - 6, brow + 13, 12, y + h - brow - 13);
  box(pen, cloth, middle - 8, brow + 15, 16, y + h - brow - 15);
  box(pen, "#f0b596", middle - 1, brow + 11, 2, 3);
  stamp(pen, rowsOf(parted ? PARTED : FRINGE), inks, middle - 6, brow);
  box(pen, band, x + 2, y + h - 6, w - 4, 3);
  box(pen, mix(band, "#1a1414", 0.6), x + 4, y + h - 5, w - 10, 1);
}

const POSTERS = [
  { figure: "angel", ground: "#8fd0f0", glow: "#e4f6ff", band: "#ffffff" },
  { figure: "camellia", ground: "#f6d7a0", glow: "#fff4d8", band: "#c4312f" },
  { figure: "mage", ground: "#5a3f9a", glow: "#8f72d0", band: "#ffd23f" },
] as const;

function drawPoster(pen: Pen, n: 0 | 1 | 2, x: number, y: number, w: number, h: number) {
  const { figure, ground, glow, band } = POSTERS[n];
  box(pen, "#241d1a", x - 1, y - 1, w + 2, h + 2);
  box(pen, ground, x, y, w, h);
  oval(pen, glow, x + w / 2, y + h * 0.46, w * 0.42, h * 0.38);
  pen.save();
  pen.beginPath();
  pen.rect(x, y, w, h);
  pen.clip();
  const picture = figureFor(figure);
  standOn(pen, picture, x + w / 2, Math.max(y + h - 1, y + picture.height + 1));
  pen.restore();
  box(pen, band, x + 2, y + h - 5, 10, 3);
  box(pen, band, x + w - 5, y + 2, 3, 3);
}

const SPINES = [
  "#c8402f",
  "#2f5fa8",
  "#efe6d2",
  "#2f8f5a",
  "#e6b32e",
  "#f7f4ec",
  "#7a4a9c",
  "#d9d2c0",
  "#23272f",
  "#e58aa8",
] as const;

/** A tight row of spines, with one leaning where a book was sold. */
function drawSpines(pen: Pen, x: number, floor: number, w: number, tall: number, seed: number) {
  const random = seeded(seed);
  let at = x;
  while (at < x + w - 2) {
    const thick = Math.min(3 + Math.floor(random() * 3), x + w - at);
    const high = tall - Math.floor(random() * 4);
    const color = SPINES[Math.floor(random() * SPINES.length)] ?? SPINES[0];
    box(pen, color, at, floor - high, thick, high);
    box(pen, mix(color, "#1a1210", 0.45), at + thick - 1, floor - high, 1, high);
    if (thick > 3) box(pen, mix(color, "#ffffff", 0.6), at + 1, floor - high + 3, thick - 3, 4);
    at += thick;
  }
}

function drawWindow(pen: Pen, x: number, y: number, w: number, h: number) {
  box(pen, "#ededed", x, y, w, h);
  box(pen, "#fafafa", x, y, w, 16);
  const tiers = h > 100 ? [44, 26] : [h - 62, 22];
  const [posters = 0, spines = 0] = tiers;
  for (const n of [0, 1, 2] as const) drawPoster(pen, n, x + 5 + n * 40, y + 3, 34, posters - 4);
  const shelf = y + posters + spines;
  box(pen, "#d6d6d6", x, y + posters + 2, w, spines - 2);
  drawSpines(pen, x + 2, shelf - 3, w - 4, 19, 31);
  box(pen, "#7c7c7c", x, shelf - 3, w, 3);
  box(pen, "#a8a8a8", x, shelf - 3, w, 1);
  const floor = y + h;
  box(pen, "#d0d0d0", x, shelf, w, floor - shelf);
  box(pen, "#9a9a9a", x, floor - 9, w, 9);
  box(pen, "#bcbcbc", x, floor - 9, w, 2);
  const high = Math.min(33, floor - shelf - 12);
  for (const [i, n] of [5, 4, 1, 2].entries()) {
    const left = x + 5 + i * 30;
    drawCover(pen, n, left, floor - 8 - high, 24, high);
    box(pen, "#6a6a6a", left - 1, floor - 8, 26, 2);
  }
}

function drawDoor(pen: Pen, palette: Palette, x: number, y: number, h: number) {
  const w = DOOR.width;
  const { ink, tone } = palette;
  box(pen, ink, x - 1, y - 1, w + 2, h + 1);
  box(pen, tone("#5c5d60", 0.42), x, y, w, h);
  const pane = { x: x + 7, y: y + 8, w: w - 14, h: h - 38 };
  box(pen, ink, pane.x - 1, pane.y - 1, pane.w + 2, pane.h + 2);
  box(pen, "#f2f2f2", pane.x, pane.y, pane.w, pane.h);
  for (let row = 0; row < Math.floor(pane.h / 21); row++) {
    const floor = pane.y + 20 + row * 21;
    drawSpines(pen, pane.x, floor, 11, 14, 7 + row);
    drawSpines(pen, pane.x + pane.w - 11, floor, 11, 14, 17 + row);
    box(pen, "#7c7c7c", pane.x, floor, 11, 2);
    box(pen, "#7c7c7c", pane.x + pane.w - 11, floor, 11, 2);
  }
  oval(pen, "#ffffff", pane.x + pane.w / 2, pane.y + 9, 4, 3);
  drawGlare(pen, pane.x, pane.y, pane.w, pane.h, 30);
  box(pen, tone("#46474a", 0.42), x + 7, y + h - 23, w - 14, 16);
  box(pen, tone("#77787b", 0.42), x + 7, y + h - 23, w - 14, 1);
  box(pen, "#d0d0d0", x + w - 5, y + Math.round(h * 0.52), 2, 9);
}

function draw(pen: Pen, palette: Palette, { x, foot, glass, top }: Front): readonly Lit[] {
  const { ink, tone } = palette;
  const front = "#4a4b4e";
  box(pen, ink, x, top, WIDTH, foot - top);
  box(pen, tone(front, 0.5), x + 1, top, WIDTH - 2, foot - top);
  for (const at of [3, 138, WIDTH - 5]) {
    box(pen, tone("#66676a", 0.5), x + at, glass - 2, 2, foot - glass + 2);
    box(pen, tone("#2e2f31", 0.5), x + at + 2, glass - 2, 1, foot - glass + 2);
  }
  const sign = { x: x + 4, y: top + 9, w: WIDTH - 8, h: glass - top - 14 };
  box(pen, ink, sign.x, sign.y, sign.w, sign.h);
  box(pen, tone("#2a2b2d", 0.24), sign.x + 1, sign.y + 1, sign.w - 2, sign.h - 2);
  box(pen, tone("#a8a8a8", 0.2), sign.x + 3, sign.y + 3, sign.w - 6, 1);
  box(pen, tone("#a8a8a8", 0.2), sign.x + 3, sign.y + sign.h - 4, sign.w - 6, 1);
  letter(pen, "#fafafa", BOOKS, sign.x + sign.w / 2, sign.y + sign.h / 2);

  const view = { x: x + WINDOW.left, y: glass + 2, w: WINDOW.width, h: foot - SILL - glass - 2 };
  box(pen, ink, view.x - 3, view.y - 3, view.w + 6, view.h + 6);
  box(pen, tone("#8a8b8e", 0.4), view.x - 2, view.y - 2, view.w + 4, view.h + 4);
  drawWindow(pen, view.x, view.y, view.w, view.h);
  drawGlare(pen, view.x, view.y, view.w, view.h, 60);

  const door = { x: x + DOOR.left, y: glass + 2, w: DOOR.width, h: foot - glass - 2 };
  drawDoor(pen, palette, door.x, door.y, door.h);
  return [
    { ...view, power: 1 },
    { ...door, power: 0.7 },
  ];
}

/** Used books and art books, with their covers to the street. */
export const BOOKSHOP: Shop = { width: WIDTH, draw };
