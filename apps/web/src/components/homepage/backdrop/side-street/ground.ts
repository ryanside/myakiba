import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";

const DAY = { edge: "#141414", slab: "#d3d0ca", kerb: "#a6a29b", road: "#1f2024" } as const;
const NIGHT = { edge: "#050505", slab: "#252526", kerb: "#323233", road: "#0e0e10" } as const;
const KERB = 2;

/** The shop's light where it is full, and how far it reaches to either side. */
const LIGHT = [255, 206, 130] as const;
const REACH = 92;
/** The middle part that is lit evenly. */
const FLAT = 24;

/** The pavement and the road, from `foot` down to the picture's last row. */
export function paintGround(pen: Pen, dark: boolean, foot: number, road: number) {
  const { width, height } = pen.canvas;
  const { edge, slab, kerb, road: asphalt } = dark ? NIGHT : DAY;
  box(pen, slab, 0, foot, width, road - foot);
  box(pen, edge, 0, foot, width, 1);
  box(pen, kerb, 0, road - KERB, width, KERB);
  box(pen, asphalt, 0, road, width, height - road);
}

/** At night the showcases light one patch of ground, widest at the wall. */
export function lightGround(pen: Pen, middle: number, foot: number) {
  const [left, w, h] = [middle - REACH, REACH * 2, pen.canvas.height - foot];
  const strength: Field = (x, y) =>
    1.1 * (1 - Math.hypot(Math.max(0, Math.abs(x - REACH) - FLAT) / (REACH - FLAT), y / (h - 3)));
  const image = pen.getImageData(left, foot, w, h);
  const { data } = image;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const level = settle(strength, x, y, 2);
      const i = (y * w + x) * 4;
      for (const [c, light] of LIGHT.entries())
        data[i + c] = (data[i + c] ?? 0) * (1 + level) + light * level * 0.28;
    }
  }
  pen.putImageData(image, left, foot);
}

/** By day the shop throws one short shadow along the pavement, from its right corner at `x`. */
export function shadeGround(pen: Pen, x: number, foot: number) {
  for (let row = 1; row < 5; row++) box(pen, "#98958f", x, foot + row, 16 - row * 2, 1);
}
