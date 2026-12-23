import { box } from "../train/pixels";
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
