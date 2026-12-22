import { BAND, mixed } from "../../mix";
import { box, sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";

/** A small sheet kept in main memory. Reading one back from the graphics card stalls the frame. */
export function readable(width: number, height: number): Pen {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("This browser has no 2D canvas");
  return pen;
}

/** Rounds a block off by taking its corner dots away. */
export function block(
  pen: Pen,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
  round: number,
) {
  for (let i = 0; i < h; i++) {
    const near = Math.min(i, h - 1 - i);
    const cut = near < round ? Math.ceil(round - Math.sqrt(round ** 2 - (round - near) ** 2)) : 0;
    box(pen, color, x + cut, y + i, w - cut * 2, 1);
  }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** Paints `color` with a strength from 0 to 1 at every dot, in a few hard steps or as flat rings. */
export function dither(
  width: number,
  height: number,
  [color, levels]: readonly [color: string, levels: number],
  strength: (x: number, y: number) => number,
): HTMLCanvasElement {
  const pen = sheet(width, height);
  pen.fillStyle = color;
  const flat = mixed();
  const steps = flat ? levels * 2 : levels;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const threshold = flat ? BAND : ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16;
      const step = Math.floor(strength(x, y) * steps + threshold) / steps;
      if (step <= 0) continue;
      pen.globalAlpha = Math.min(1, step);
      pen.fillRect(x, y, 1, 1);
    }
  }
  return pen.canvas;
}
