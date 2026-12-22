import { bayer } from "@/components/homepage/dither";
import type { Pen } from "../train/pixels";

export type Rgb = readonly [number, number, number];

export const WHITE: Rgb = [255, 246, 226];
export const RED: Rgb = [255, 34, 48];
export const AMBER: Rgb = [255, 160, 20];
export const GREEN: Rgb = [40, 230, 150];

const STEPS = 6;

/** Lays light on a drawing in dithered steps. `strength` gives 0 to 1 at each pixel. */
export function shine(
  pen: Pen,
  [r, g, b]: Rgb,
  strength: (x: number, y: number) => number,
  left = 0,
  top = 0,
  width = pen.canvas.width - left,
  height = pen.canvas.height - top,
) {
  const [x0, y0] = [Math.max(0, Math.floor(left)), Math.max(0, Math.floor(top))];
  const w = Math.min(pen.canvas.width - x0, Math.ceil(width));
  const h = Math.min(pen.canvas.height - y0, Math.ceil(height));
  if (w <= 0 || h <= 0) return;
  const image = pen.getImageData(x0, y0, w, h);
  const { data } = image;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const light = Math.min(1, strength(x + x0, y + y0));
      if (light <= 0) continue;
      const alpha = Math.min(1, Math.floor(light * STEPS + bayer(x + x0, y + y0)) / STEPS);
      if (alpha === 0) continue;
      const at = (y * w + x) * 4;
      const under = (data[at + 3] ?? 0) / 255;
      const all = alpha + under * (1 - alpha);
      for (const [c, value] of [r, g, b].entries()) {
        data[at + c] = (value * alpha + (data[at + c] ?? 0) * under * (1 - alpha)) / all;
      }
      data[at + 3] = all * 255;
    }
  }
  pen.putImageData(image, x0, y0);
}

const fade = (t: number) => (t >= 1 ? 0 : (1 - t) * (1 - t));

/** A soft round light. */
export function halo(
  pen: Pen,
  color: Rgb,
  x: number,
  y: number,
  rx: number,
  ry: number,
  power = 1,
) {
  shine(
    pen,
    color,
    (px, py) => power * fade(Math.hypot((px - x) / rx, (py - y) / ry)),
    x - rx,
    y - ry,
    rx * 2,
    ry * 2,
  );
}

/** The long mark a lamp leaves on a wet road. */
export function streak(
  pen: Pen,
  color: Rgb,
  x: number,
  top: number,
  half: number,
  length: number,
  power = 1,
) {
  shine(
    pen,
    color,
    (px, py) => {
      const down = (py - top) / length;
      const wide = half * (0.7 + down * 0.8);
      return power * (1 - down) ** 1.4 * fade(Math.abs(px - x) / wide) ** 0.6;
    },
    x - half * 1.5,
    top,
    half * 3,
    length,
  );
}
