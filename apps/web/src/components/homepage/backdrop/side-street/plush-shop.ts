import { MASCOTS } from "../crane-games/mascots";
import { place, sew } from "../crane-games/plush";
import type { Pattern, Sprite } from "../crane-games/plush";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { poly } from "./draw";
import { SILL, drawEaves, drawShade, drawGlare, letter, widthOf } from "./front";
import type { Front, Lit, Shop } from "./front";
import { ARRIVALS, PLUSH } from "./lettering";
import type { Palette } from "./palette";
import { PLUSHES } from "./plushes";

const WIDTH = 190;
const DOOR = { left: 136, width: 46 } as const;
const WINDOW = { left: 8, width: 120 } as const;
/** How far the awning hangs down over the glass. */
const AWNING = 24;

const PATTERNS = { ...PLUSHES, bear: MASCOTS.bear, shiba: MASCOTS.shiba } as const;
type Name = keyof typeof PATTERNS;

const sewn = new Map<string, Sprite>();
function plushFor(name: Name, radius: number): Sprite {
  const key = `${name} ${radius}`;
  const known = sewn.get(key);
  if (known) return known;
  const pattern: Pattern = PATTERNS[name];
  const sprite = sew(pattern, radius);
  sewn.set(key, sprite);
  return sprite;
}

/** Sits a plush down with its lowest stitch on `floor`. */
const sit = (pen: Pen, name: Name, radius: number, x: number, floor: number) =>
  place(pen, plushFor(name, radius), x, floor - Math.round(radius * 0.97));

function drawWindow(pen: Pen, x: number, y: number, w: number, h: number) {
  box(pen, "#fbeef0", x, y, w, h);
  box(pen, "#f3dfe3", x, y + h - 34, w, 34);
  const [low, high] = [y + h - 32, y + h - 62];
  for (const [step, deep] of [
    [high, 30],
    [low, 32],
  ] as const) {
    box(pen, "#c99a6a", x, step, w, deep);
    box(pen, "#ecc998", x, step, w, 5);
    box(pen, "#a97a4c", x, step + 5, w, 1);
    if (step === high) {
      sit(pen, "sheep", 15, x + 20, step + 3);
      sit(pen, "octopus", 15, x + 58, step + 3);
      sit(pen, "seal", 16, x + 98, step + 3);
    }
  }
  sit(pen, "penguin", 19, x + 38, low + 4);
  sit(pen, "bear", 18, x + 82, low + 4);
}

function drawAwning(pen: Pen, palette: Palette, x: number, y: number, w: number) {
  const { ink, tone } = palette;
  const [red, white] = [tone("#e8302a", 0.26), tone("#ffffff", 0.26)];
  const pitch = 13;
  const count = Math.round(w / pitch);
  const at = (i: number, spread: number) =>
    Math.round(x + (i / count) * w + (i / count - 0.5) * spread);
  poly(pen, ink, [
    [x - 1, y - 1],
    [x + w + 1, y - 1],
    [x + w + 5, y + AWNING - 6],
    [x + w + 5, y + AWNING + 1],
    [x - 5, y + AWNING + 1],
    [x - 5, y + AWNING - 6],
  ]);
  for (let i = 0; i < count; i++) {
    const color = i % 2 === 0 ? red : white;
    poly(pen, color, [
      [at(i, 0), y],
      [at(i + 1, 0), y],
      [at(i + 1, 8), y + AWNING - 6],
      [at(i, 8), y + AWNING - 6],
    ]);
    const [from, to] = [at(i, 8), at(i + 1, 8)];
    box(
      pen,
      i % 2 === 0 ? tone("#b81f1c", 0.26) : tone("#d5d5da", 0.26),
      from,
      y + AWNING - 6,
      to - from,
      6,
    );
  }
  box(pen, tone("#ffffff", 0.26), x, y, w, 1);
}

/** An open doorway with shelves of plush inside. */
function drawDoor(pen: Pen, palette: Palette, x: number, y: number, h: number) {
  const w = DOOR.width;
  box(pen, palette.ink, x - 2, y - 2, w + 4, h + 2);
  box(pen, "#fff4e6", x, y, w, h);
  box(pen, "#e2cdb0", x, y + h - 26, w, 26);
  box(pen, "#f3dfc4", x + 5, y + h - 34, w - 10, 8);
  for (const [row, names] of (
    [
      ["shiba", "seal"],
      ["octopus", "sheep"],
      ["bear", "penguin"],
    ] as const
  ).entries()) {
    const shelf = y + 35 + row * 22;
    for (const [i, name] of names.entries()) sit(pen, name, 9, x + 14 + i * 18, shelf);
    box(pen, "#b98a5c", x + 3, shelf, w - 6, 2);
  }
  box(pen, "#ffffff", x + 8, y + 3, w - 16, 2);
}

/** The board on the pavement, chalked by hand. */
function drawBoard(pen: Pen, palette: Palette, x: number, foot: number) {
  const { ink, tone } = palette;
  const top = foot - 66;
  const leg = tone("#a9743f", 0.35);
  poly(pen, ink, [
    [x + 1, top - 1],
    [x + 29, top - 1],
    [x + 33, foot],
    [x - 3, foot],
  ]);
  poly(pen, leg, [
    [x + 2, top],
    [x + 28, top],
    [x + 32, foot - 1],
    [x - 2, foot - 1],
  ]);
  box(pen, tone("#20332b", 0.25), x + 3, top + 4, 24, 55);
  box(pen, ink, x + 2, foot - 5, 26, 5);
  letter(pen, "#fdfdf6", ARRIVALS, x + 15.5, top + 31.5);
}

/** A wire wagon with small ones in it, wheeled out in the morning. */
function drawWagon(pen: Pen, palette: Palette, x: number, foot: number) {
  const { ink, tone } = palette;
  const top = foot - 42;
  for (const [name, dx, up] of [
    ["seal", 12, 2],
    ["shiba", 30, 4],
    ["octopus", 48, 2],
    ["shiba", 3 + 8, -9],
    ["sheep", 40, -8],
    ["penguin", 23, -7],
  ] as const) {
    sit(pen, name, 10, x + dx, top + 8 - up);
  }
  const wire = tone("#d2d5da", 0.35);
  box(pen, ink, x - 1, top + 3, 60, 28);
  box(pen, tone("#ffd92e", 0.35), x, top + 4, 58, 26);
  box(pen, tone("#d9ac00", 0.35), x, top + 26, 58, 4);
  box(pen, wire, x, top + 4, 58, 2);
  box(pen, "#ffffff", x + 17, top + 10, 24, 12);
  letter(pen, "#c4161c", YEN_500, x + 29.5, top + 16);
  for (const dx of [4, 50]) {
    box(pen, ink, x + dx, top + 31, 4, 6);
    box(pen, ink, x + dx - 1, foot - 5, 6, 5);
    box(pen, wire, x + dx + 1, foot - 4, 2, 2);
  }
}

const YEN_500 = [
  "#...#..####.###..###.",
  ".#.#...#...#...##...#",
  "#####..###.#...##...#",
  "..#.......##...##...#",
  "#####.....##...##...#",
  "..#....#..##...##...#",
  "..#.....##..###..###.",
] as const;

const COLOURS = ["#e8302a", "#f08a00", "#2f9e4a", "#1f7be0", "#d83a86"] as const;

/** Each letter of the name in its own colour. */
function drawName(pen: Pen, x: number, y: number) {
  const pitch = widthOf(PLUSH) / COLOURS.length;
  const left = Math.round(x - widthOf(PLUSH) / 2);
  for (const [i, color] of COLOURS.entries()) {
    pen.save();
    pen.beginPath();
    pen.rect(left + Math.round(i * pitch), y - 20, Math.round(pitch), 40);
    pen.clip();
    letter(pen, color, PLUSH, x, y);
    pen.restore();
  }
}

function draw(pen: Pen, palette: Palette, { x, foot, glass, top }: Front): readonly Lit[] {
  const { ink, tone } = palette;
  box(pen, ink, x, top, WIDTH, foot - top);
  box(pen, tone("#f4f1ea"), x + 1, top, WIDTH - 2, foot - top);
  box(pen, tone("#d6d2c8"), x + WIDTH - 4, top, 3, foot - top);
  for (let y = foot - 7; y > glass; y -= 7) box(pen, tone("#dedad0"), x + 1, y, WIDTH - 5, 1);

  const view = { x: x + WINDOW.left, y: glass, w: WINDOW.width, h: foot - SILL - glass };
  box(pen, ink, view.x - 3, view.y - 3, view.w + 6, view.h + 6);
  box(pen, tone("#ffffff", 0.3), view.x - 2, view.y - 2, view.w + 4, view.h + 4);
  drawWindow(pen, view.x, view.y, view.w, view.h);
  drawGlare(pen, view.x, view.y, view.w, view.h, 74);
  box(pen, ink, view.x - 4, foot - SILL + 3, view.w + 8, 3);
  box(pen, tone("#ffffff", 0.3), view.x - 3, foot - SILL + 3, view.w + 6, 2);

  drawDoor(pen, palette, x + DOOR.left, glass, foot - glass);
  drawEaves(pen, palette, x + 2, glass + AWNING - 3, WIDTH - 6, 5);
  drawAwning(pen, palette, x + 6, glass - 4, WIDTH - 12);

  const sign = { x: x + 24, y: top + 7, w: WIDTH - 48, h: glass - top - 16 };
  box(pen, ink, sign.x, sign.y, sign.w, sign.h);
  box(pen, "#fffdf6", sign.x + 1, sign.y + 1, sign.w - 2, sign.h - 2);
  box(pen, "#e9e5d8", sign.x + 1, sign.y + sign.h - 3, sign.w - 2, 2);
  drawName(pen, x + WIDTH / 2, sign.y + sign.h / 2);

  drawShade(pen, palette, x + 22, foot + 5, 50);
  drawWagon(pen, palette, x + 18, foot + 5);
  drawShade(pen, palette, x + 114, foot + 6, 30);
  drawBoard(pen, palette, x + 114, foot + 6);
  return [
    { ...view, y: glass + AWNING, h: view.h - AWNING, power: 1 },
    { x: x + DOOR.left, y: glass + AWNING, w: DOOR.width, h: foot - glass - AWNING, power: 1.1 },
    { ...sign, power: 0.6 },
  ];
}

/** Plush on steps behind the glass, and the small ones out on the pavement. */
export const PLUSH_SHOP: Shop = { width: WIDTH, draw };
