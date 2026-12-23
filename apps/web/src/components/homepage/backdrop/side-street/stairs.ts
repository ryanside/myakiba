import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { framed, letter } from "./front";
import type { Front, Lit, Shop } from "./front";
import { CAFE, CAFE_SMALL, MODELS_SMALL, SECOND } from "./lettering";
import type { Palette } from "./palette";

const WIDTH = 84;
const WAY = { left: 34, width: 42 } as const;
const STEPS = 9;
const RISE = 9;

const FLOOR_3 = [
  "####..#####",
  "...##.##...",
  "...##.##...",
  ".###..####.",
  "...##.##...",
  "...##.##...",
  "####..##...",
] as const;
const FLOOR_2 = [
  "####..#####",
  "...##.##...",
  "...##.##...",
  ".###..####.",
  "##....##...",
  "##....##...",
  "#####.##...",
] as const;

/** Steep and narrow, with one tube at the top: the way up to half of the shops here. */
function drawWay(pen: Pen, palette: Palette, x: number, y: number, h: number) {
  const w = WAY.width;
  box(pen, palette.ink, x - 1, y - 1, w + 2, h + 1);
  box(pen, "#8f8b80", x, y, w, h);
  box(pen, "#a8a498", x, y, w, 26);
  for (let i = 0; i < 7; i++) {
    box(pen, i % 2 ? "#75716a" : "#7d7970", x + i, y + i * 2, 1, h - i * 2);
    box(pen, i % 2 ? "#5f5c56" : "#67645d", x + w - 1 - i, y + i * 2, 1, h - i * 2);
  }
  const top = y + h - STEPS * RISE;
  box(pen, "#e9e4d2", x + 9, y + 12, w - 18, top - y - 12);
  box(pen, "#ffffff", x + 12, y + 15, w - 24, 2);
  box(pen, "#cfc9b6", x + 9, top - 5, w - 18, 5);
  for (let i = 0; i < STEPS; i++) {
    const near = i / (STEPS - 1);
    const inset = Math.round(8 - near * 7);
    const level = top + i * RISE;
    const lit = Math.round(188 - near * 84);
    const tread = `rgb(${lit} ${lit - 4} ${lit - 14})`;
    const face = `rgb(${lit - 58} ${lit - 61} ${lit - 66})`;
    box(pen, face, x + inset, level, w - inset * 2, RISE);
    box(pen, tread, x + inset, level, w - inset * 2, 3);
    box(pen, "#e0b400", x + inset, level + 3, w - inset * 2, 1);
  }
  box(pen, "#c9ccd1", x + 5, top - 16, 2, 4);
  for (let i = 0; i < STEPS * RISE; i += 1) {
    const at = x + 9 - Math.round((i / (STEPS * RISE)) * 6);
    box(pen, "#d6d9dd", at, top - 22 + i, 2, 1);
  }
}

function draw(pen: Pen, palette: Palette, { x, foot, glass, top }: Front): readonly Lit[] {
  const { ink, tone } = palette;
  box(pen, ink, x, top, WIDTH, foot - top);
  box(pen, tone("#c9bfae"), x + 1, top, WIDTH - 2, foot - top);
  for (let y = foot - 12; y > top; y -= 12) {
    box(pen, tone("#b5ab99"), x + 1, y, WIDTH - 2, 1);
    const odd = ((foot - y) / 12) % 2;
    for (let brick = x + 12 + odd * 12; brick < x + WIDTH - 1; brick += 24) {
      box(pen, tone("#b5ab99"), brick, y - 11, 1, 11);
    }
  }
  const way = { x: x + WAY.left, y: glass + 2, w: WAY.width, h: foot - glass - 2 };
  drawWay(pen, palette, way.x, way.y, way.h);

  const plate = { x: x + 14, w: 62, h: 19 };
  const boards = [
    { floor: FLOOR_3, name: MODELS_SMALL, color: "#1f5fd0" },
    { floor: FLOOR_2, name: CAFE_SMALL, color: "#e0528c" },
  ] as const;
  const room = Math.min(boards.length, Math.floor((glass - top - 4) / plate.h));
  const first = glass - 4 - room * plate.h;
  const shown = boards.slice(boards.length - room);
  for (const [i, { floor, name, color }] of shown.entries()) {
    const y = first + i * plate.h;
    framed(pen, ink, "#fffefa", plate.x, y, plate.w, plate.h + 1);
    box(pen, color, plate.x + 1, y + 1, 19, plate.h - 1);
    letter(pen, "#ffffff", floor, plate.x + 11, y + plate.h / 2 + 0.5);
    letter(pen, "#141414", name, plate.x + 41, y + plate.h / 2 + 0.5);
  }

  const sign = { x: x + 4, y: glass + 6, w: 25, h: 80 };
  framed(pen, ink, "#fffafc", sign.x, sign.y, sign.w, sign.h);
  box(pen, "#f0689e", sign.x + 1, sign.y + 1, sign.w - 2, 58);
  letter(pen, "#ffffff", CAFE, sign.x + sign.w / 2, sign.y + 30);
  letter(pen, "#d83a7a", SECOND, sign.x + sign.w / 2, sign.y + 69);
  return [
    { ...way, power: 0.55 },
    { ...sign, power: 0.9 },
    { x: plate.x, y: first, w: plate.w, h: room * plate.h, power: 0.5 },
  ];
}

export const STAIRS: Shop = { width: WIDTH, draw };
