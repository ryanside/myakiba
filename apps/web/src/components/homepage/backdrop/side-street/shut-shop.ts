import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { limb, oval } from "./draw";
import { drawShade, framed } from "./front";
import type { Front, Lit, Shop } from "./front";
import type { Palette } from "./palette";

const WIDTH = 236;
const SHUTTER = { left: 78, width: 146 } as const;

const DRINKS = ["#e8302a", "#1f7be0", "#2fae55", "#ffb703", "#7a4a24", "#f7f7f7"] as const;

function drawMachine(pen: Pen, palette: Palette, x: number, foot: number): Lit {
  const { ink, tone } = palette;
  const [w, h] = [52, 104];
  const y = foot - h;
  framed(pen, ink, tone("#e9ebee", 0.3), x, y, w, h);
  box(pen, tone("#c3c7cc", 0.3), x + w - 4, y + 1, 3, h - 2);
  const glass = { x: x + 5, y: y + 6, w: w - 12, h: 52 };
  framed(pen, ink, "#fbfdff", glass.x - 1, glass.y - 1, glass.w + 2, glass.h + 2);
  for (let row = 0; row < 3; row++) {
    const floor = glass.y + 14 + row * 17;
    for (let i = 0; i < 6; i++) {
      const color = DRINKS[(i + row * 2) % DRINKS.length] ?? DRINKS[0];
      const left = glass.x + 2 + i * 6;
      const tall = row === 1 ? 8 : 11;
      box(pen, "#8d979f", left + 1, floor - tall - 1, 2, 1);
      box(pen, color, left, floor - tall, 4, tall);
      box(pen, "#ffffff", left, floor - 6, 4, 2);
    }
    box(pen, "#aeb6be", glass.x, floor, glass.w, 2);
  }
  box(pen, tone("#5d6167", 0.3), x + w - 16, y + 63, 8, 14);
  box(pen, "#4df57e", x + w - 14, y + 65, 4, 1);
  framed(pen, ink, tone("#33363b", 0.3), x + 6, y + 82, w - 22, 11);
  return { ...glass, power: 0.8 };
}

/** A city bicycle with a basket, locked and leant on its stand. */
function drawBicycle(pen: Pen, palette: Palette, x: number, foot: number) {
  const { ink, tone } = palette;
  const axle = foot - 15;
  const [back, front] = [x + 15, x + 69];
  const wheel = (middle: number) => {
    for (const [r, color] of [
      [15, ink],
      [13.4, tone("#c9ccd1", 0.4)],
    ] as const) {
      for (let i = 0; i < 96; i++) {
        const turn = (i / 96) * Math.PI * 2;
        box(
          pen,
          color,
          Math.round(middle + Math.cos(turn) * r),
          Math.round(axle + Math.sin(turn) * r),
          1,
          1,
        );
        box(
          pen,
          color,
          Math.round(middle + Math.cos(turn) * (r - 0.8)),
          Math.round(axle + Math.sin(turn) * (r - 0.8)),
          1,
          1,
        );
      }
    }
    oval(pen, ink, middle, axle, 2, 2);
  };
  wheel(back);
  wheel(front);
  const frame = tone("#3f7fa8", 0.3);
  const crank = [x + 38, axle + 1] as const;
  const seat = [x + 30, axle - 25] as const;
  const head = [x + 61, axle - 24] as const;
  for (const [from, to] of [
    [[back, axle], crank],
    [[back, axle], seat],
    [crank, seat],
    [crank, [head[0], head[1] + 5]],
    [
      [front, axle],
      [head[0] - 2, head[1] - 7],
    ],
  ] as const) {
    limb(pen, ink, from, to, 1.9, 1.9);
    limb(pen, frame, from, to, 1, 1);
  }
  limb(pen, ink, [seat[0] - 5, seat[1] - 4], [seat[0] + 5, seat[1] - 4], 2, 1.4);
  limb(pen, ink, [head[0] - 2, head[1] - 7], [head[0] - 10, head[1] - 9], 1.2, 1.2);
  const wire = tone("#b9bdc3", 0.4);
  framed(pen, ink, wire, head[0] + 2, head[1] - 11, 19, 15);
  for (let i = 4; i < 18; i += 4) box(pen, ink, head[0] + 2 + i, head[1] - 10, 1, 13);
  box(pen, ink, head[0] + 2, head[1] - 5, 19, 1);
  oval(pen, ink, crank[0], crank[1], 3, 3);
  oval(pen, tone("#e8302a", 0.3), back - 14, axle - 12, 1.6, 1.6);
}

function draw(pen: Pen, palette: Palette, { x, foot, glass, top }: Front): readonly Lit[] {
  const { ink, tone } = palette;
  box(pen, ink, x, top, WIDTH, foot - top);
  box(pen, tone("#d9d8d4", 0.8), x + 1, top, WIDTH - 2, foot - top);
  box(pen, tone("#bfbdb8", 0.8), x + WIDTH - 4, top, 3, foot - top);
  box(pen, tone("#c6c4bf", 0.8), x + 1, glass - 9, WIDTH - 2, 2);
  const left = x + SHUTTER.left;
  box(pen, ink, left - 3, glass, SHUTTER.width + 6, foot - glass);
  box(pen, tone("#a7a9ac", 0.72), left, glass + 10, SHUTTER.width, foot - glass - 10);
  box(pen, tone("#7d8084", 0.72), left - 2, glass + 1, SHUTTER.width + 4, 9);
  for (let y = glass + 13; y < foot - 5; y += 5) {
    box(pen, tone("#8b8d91", 0.72), left, y, SHUTTER.width, 1);
    box(pen, tone("#c4c6c9", 0.72), left, y + 1, SHUTTER.width, 1);
  }
  box(pen, tone("#66696d", 0.72), left, foot - 5, SHUTTER.width, 5);
  box(pen, ink, left + SHUTTER.width / 2 - 9, foot - 9, 18, 2);
  const machine = drawMachine(pen, palette, x + 12, foot + 2);
  drawShade(pen, palette, left + 52, foot + 7, 70);
  drawBicycle(pen, palette, left + 48, foot + 7);
  return [machine];
}

/** Closed today. Somebody left a bicycle against the shutter. */
export const SHUT_SHOP: Shop = { width: WIDTH, draw };
