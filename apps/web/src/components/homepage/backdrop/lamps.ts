import { TILT } from "./crossing/street";
import { settleShine } from "./side-street/shine";
import type { Part, Rgb, Shine } from "./side-street/shine";
import type { Pen } from "./train/pixels";

/** A light that lies on what the scene is made of, wide and round, seen from above at a slant. */
export type Lamp = {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
  readonly color: Rgb;
};

export const AMBER: Rgb = [1, 0.66, 0.24];
export const CREAM: Rgb = [1, 0.9, 0.7];
export const RED: Rgb = [1, 0.17, 0.16];
export const TEAL: Rgb = [0.2, 0.82, 0.9];
export const GOLD: Rgb = [1, 0.74, 0.3];

/** What a few lamps throw on a spot together. */
export function shineOf(lamps: readonly Lamp[]): Shine {
  return (x, y) => {
    let [r, g, b] = [0, 0, 0];
    for (const lamp of lamps) {
      const away = Math.hypot(x - lamp.x, (y - lamp.y) / TILT) / lamp.reach;
      if (away >= 1) continue;
      const power = (1 - away * away) ** 2;
      r += lamp.color[0] * power;
      g += lamp.color[1] * power;
      b += lamp.color[2] * power;
    }
    return [r, g, b];
  };
}

/** What a surface gives back: a light one more than a dark one. */
export const givenBack = (tone: number, light: number) => tone + light * (30 + tone * 4.2);

/** Lights what is already drawn in a part of the scene. Where nothing is drawn, no light shows. */
export function layLamps(pen: Pen, { x: left, y: top, w, h }: Part, lamps: readonly Lamp[]) {
  if (w < 1 || h < 1) return;
  const shine = shineOf(lamps);
  const image = pen.getImageData(left, top, w, h);
  const { data } = image;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] === 0) continue;
      for (const [c, light] of settleShine(shine, left + x, top + y, 2).entries())
        data[i + c] = givenBack(data[i + c] ?? 0, light);
    }
  }
  pen.putImageData(image, left, top);
}
