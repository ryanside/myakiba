import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Street } from "./layout";
import type { Palette } from "./palette";

const DRINKS = [
  "#e8302a",
  "#ffb703",
  "#1f7be0",
  "#2fae55",
  "#ff8a1c",
  "#35c3f2",
  "#7a4a24",
  "#ff4f93",
] as const;

const SIGN = { width: 46, height: 206 } as const;

export type Machine = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

export const machinesFrom = ({ small, scale, window }: Street) =>
  small ? 10 : window.left + Math.round(66 * scale);

/** Two drinks machines stand against the wall, near the window's left end. */
export function machinesOn(street: Street): readonly Machine[] {
  const { scale, wall } = street;
  const width = Math.round(100 * scale);
  const height = Math.round(183 * scale);
  const left = machinesFrom(street);
  return [0, 1].map((i) => ({ left: left + i * (width + 3), top: wall - height, width, height }));
}

/** A can, or a taller bottle with its cap. */
function drawDrink(pen: Pen, color: string, x: number, foot: number, w: number, bottle: boolean) {
  const h = w + 4;
  if (bottle) {
    box(pen, "#ffffff", x + 1, foot - h - 4, w - 2, 2);
    box(pen, "#8d979f", x + 1, foot - h - 2, w - 2, 1);
    box(pen, color, x + 1, foot - h - 1, w - 2, 1);
  } else box(pen, "#aab3ba", x + 1, foot - h, w - 2, 1);
  box(pen, color, x, foot - h + (bottle ? 0 : 1), w, h - (bottle ? 0 : 1));
  box(pen, "#ffffff", x, foot - h + 4, w, 2);
}

export function drawMachine(pen: Pen, palette: Palette, machine: Machine, turn: number) {
  const { left, top, width, height } = machine;
  const { night } = palette;
  const [shell, shade] = night ? ["#8f8f8f", "#5c5c5c"] : ["#ffffff", "#dadada"];
  box(pen, palette.ink, left, top, width, height);
  box(pen, shell, left + 1, top + 1, width - 2, height - 4);
  box(pen, shade, left + width - 3, top + 1, 2, height - 4);
  box(pen, shade, left + 1, top + height - 6, width - 2, 2);

  const glass = { x: left + 4, y: top + 5, w: width - 9, h: Math.round(height * 0.5) };
  box(pen, palette.ink, glass.x - 1, glass.y - 1, glass.w + 2, glass.h + 2);
  box(pen, night ? "#fffdf4" : "#f2f4f5", glass.x, glass.y, glass.w, glass.h);
  const shelf = Math.floor(glass.h / 3);
  const roomy = height > 100;
  const pitch = roomy ? 8 : 6;
  const count = Math.floor((glass.w - 2) / pitch);
  const inset = Math.floor((glass.w - count * pitch + 2) / 2);
  for (let row = 0; row < 3; row++) {
    const foot = glass.y + (row + 1) * shelf - 5;
    for (let i = 0; i < count; i++) {
      const color = DRINKS[(i + row * 4 + turn * 5) % DRINKS.length] ?? DRINKS[0];
      const bottle = (i + row + turn) % 3 === 0;
      drawDrink(pen, color, glass.x + inset + i * pitch, foot, pitch - 2, bottle);
      box(pen, "#9fb0bd", glass.x + inset + i * pitch + 1, foot + 3, pitch - 4, 1);
    }
    box(pen, row === 2 ? "#e8302a" : "#1f7be0", glass.x, foot, glass.w, 2);
  }

  const panel = glass.y + glass.h + 4;
  box(pen, shade, left + width - 18, panel, 12, Math.round(height * 0.17));
  box(pen, palette.ink, left + width - 15, panel + 2, 6, 3);
  box(pen, palette.ink, left + width - 13, panel + 8, 1, 4);
  const slot = top + height - Math.round(height * 0.17);
  box(pen, palette.ink, left + 6, slot, width - 26, Math.round(height * 0.09));
  box(pen, night ? "#3a3a3a" : "#4b4b4b", left + 7, slot + 1, width - 28, 2);
}

const STANDING = [
  "..###..",
  "..###..",
  ".......",
  ".#####.",
  ".#####.",
  ".#####.",
  ".#####.",
  "..###..",
  "..#.#..",
  "..#.#..",
  "..#.#..",
] as const;
const WALKING = [
  "...##..",
  "...##..",
  ".......",
  "..###..",
  ".####..",
  "#.##.#.",
  "..##..#",
  "..###..",
  ".##.#..",
  ".#...#.",
  "##...##",
] as const;

export const LENS = 13;

/** The two lenses of the pedestrian signal, from their top left corners. */
export function lensesOn({ signal, window, scale, small }: Street) {
  const left = signal - Math.floor(LENS / 2);
  const top = window.bottom + Math.round((small ? 34 : 30) * scale);
  return { left, stop: top, walk: top + LENS + 3 } as const;
}

export function drawSignal(pen: Pen, palette: Palette, street: Street, crossing: boolean) {
  const { left, stop, walk } = lensesOn(street);
  const case_ = palette.night ? "#3b3b3b" : "#2a2a2a";
  box(pen, case_, left - 3, stop - 3, LENS + 6, LENS * 2 + 9);
  for (const [top, man, on, off] of [
    [stop, STANDING, "#ff3b3b", "#4a1a1a"],
    [walk, WALKING, "#2ff0a0", "#123c2c"],
  ] as const) {
    const lit = (man === WALKING) === crossing;
    box(pen, "#0d0d0d", left, top, LENS, LENS);
    stamp(pen, man, { "#": lit ? on : off }, left + 3, top + 1);
  }
  box(pen, case_, left - 4, stop - 4, LENS + 8, 1);
}

export function drawSignalPole(pen: Pen, palette: Palette, street: Street) {
  const { signal, wall, scale, window } = street;
  const half = Math.max(2, Math.round(5 * scale));
  const foot = wall + Math.round(9 * scale);
  const top = window.bottom + Math.round(10 * scale);
  box(pen, palette.ink, signal - half - 1, top, half * 2 + 2, foot - top);
  box(pen, palette.steel, signal - half, top + 1, half * 2, foot - top - 1);
  box(pen, palette.steelShade, signal + half - 2, top + 1, 2, foot - top - 1);
  box(pen, palette.ink, signal - half - 3, foot - 3, half * 2 + 6, 3);
  if (street.small) return;
  const call = wall - Math.round(104 * scale);
  box(pen, palette.ink, signal - 7, call, 14, 20);
  box(pen, "#ffd400", signal - 6, call + 1, 12, 18);
  box(pen, "#ffffff", signal - 4, call + 3, 8, 4);
  box(pen, "#e8302a", signal - 3, call + 10, 6, 6);
}

/** A concrete pole with its transformer, and the wires it hands on down the street. */
export function drawUtilityPole(pen: Pen, palette: Palette, street: Street) {
  const { pole, wall, scale, width, window } = street;
  if (pole === undefined) return;
  const half = Math.round(12 * scale);
  const arms = [18, 30] as const;
  for (const [i, y] of arms.entries()) {
    for (const at of [-0.9, 0.9]) {
      const from = pole + at * 34;
      const sag = 11 + i * 4;
      for (const [x0, x1] of [
        [from, width + 60],
        [from - width * 0.9, from],
      ] as const) {
        for (let x = Math.max(0, Math.round(x0)); x < Math.min(width, x1); x++) {
          const t = (x - x0) / (x1 - x0);
          box(pen, palette.wire, x, Math.round(y - 2 + 4 * sag * t * (1 - t)), 1, 1);
        }
      }
    }
  }
  const foot = wall + Math.round(6 * scale);
  box(pen, palette.night ? palette.line : palette.ink, pole - half - 1, 0, half * 2 + 2, foot);
  box(pen, palette.steel, pole - half, 0, half * 2, foot);
  box(pen, palette.steelShade, pole + half - 5, 0, 5, foot);
  for (const y of arms) {
    box(pen, palette.night ? palette.line : palette.ink, pole - 38, y, 76, 4);
    box(pen, palette.steelShade, pole - 37, y + 1, 74, 2);
    for (const x of [pole - 32, pole + 29]) box(pen, palette.ink, x, y - 4, 3, 4);
  }
  const can = { x: pole - half - 25, y: window.top + 10, w: 26, h: 50 };
  box(pen, palette.night ? palette.line : palette.ink, can.x, can.y, can.w, can.h);
  box(pen, palette.steel, can.x + 1, can.y + 1, can.w - 2, can.h - 2);
  box(pen, palette.steelShade, can.x + can.w - 7, can.y + 1, 6, can.h - 2);
  for (let y = can.y + 6; y < can.y + can.h - 4; y += 5) {
    box(pen, palette.line, can.x + 3, y, can.w - 12, 1);
  }
  for (const x of [can.x + 4, can.x + 14]) box(pen, palette.ink, x, can.y - 5, 3, 5);
  for (let y = window.bottom + 20; y < wall - 60; y += 22) {
    box(pen, palette.ink, pole - half - 5, y, 5, 2);
    box(pen, palette.ink, pole + half, y + 11, 5, 2);
  }
}

/** A shop's lightbox on the building's right flank, where the margin has room for it. */
export function signOn({ width, window }: Street) {
  const left = window.right + 15;
  return width - left < SIGN.width + 6
    ? undefined
    : { left, top: window.bottom - SIGN.height - 24, ...SIGN };
}

export function drawSign(pen: Pen, palette: Palette, street: Street, picture: HTMLImageElement) {
  const sign = signOn(street);
  if (!sign) return;
  const { left, top, height } = sign;
  for (const y of [top + 14, top + height - 18]) {
    box(pen, palette.night ? palette.steel : palette.ink, street.window.right, y, 16, 4);
    if (!palette.night) box(pen, palette.steelShade, street.window.right, y + 1, 15, 2);
  }
  pen.drawImage(picture, left, top);
  if (palette.night) box(pen, "rgb(60 44 20 / 0.16)", left, top, sign.width, height);
}

/** The iron lid over a drain, with its pattern of studs. */
export function drawLid(pen: Pen, palette: Palette, x: number, y: number, half: number) {
  const tall = Math.round(half * 0.3);
  for (let row = -tall; row <= tall; row++) {
    const reach = Math.round(half * Math.sqrt(1 - (row / (tall + 0.5)) ** 2));
    box(pen, palette.paint, x - reach, y + row, reach * 2, 1);
    if (Math.abs(row) >= tall - 1 || row % 2 !== 0) continue;
    for (let stud = -reach + 4; stud < reach - 4; stud += 5) {
      box(pen, palette.page, x + stud + (row % 4 === 0 ? 0 : 2), y + row, 3, 1);
    }
  }
}
