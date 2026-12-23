import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { FAR_CITY, throwColor } from "./scene";
import type { Rgb, Scene } from "./scene";

/** The light around one sign, in the page's effect. */
export type Halo = {
  readonly id: number;
  readonly color: Rgb;
  /** The dots of the picture it lights, and how bright each is, from 0 to 1. */
  readonly dots: readonly number[];
  readonly bright: readonly number[];
};

/** How far a sign's light goes, in dots, and how strong it is where it starts. */
const NEAR = { reach: 20, power: 0.95 } as const;
const FAR = { reach: 11, power: 0.6 } as const;

/** White light only greys what it falls on, so a sign without colour glows this much. */
const PALE = 0.4;

const vividness = (color: Rgb) => 1 - Math.min(...color) / Math.max(1, ...color);

/** The widest block an effect draws. A box with this much to spare holds every block of its light. */
const SPARE = 8;

/** How far each pixel of a box is from the nearest lit one. */
function distances(width: number, height: number, lit: readonly number[]): Float32Array {
  const far = new Float32Array(width * height).fill(1e4);
  for (const at of lit) far[at] = 0;
  const relax = (at: number, x: number, dx: number, dy: number, cost: number) => {
    const from = at + dy * width + dx;
    if (x + dx < 0 || x + dx >= width || from < 0 || from >= far.length) return;
    far[at] = Math.min(far[at] ?? 0, (far[from] ?? 0) + cost);
  };
  for (const [at] of far.entries()) {
    const x = at % width;
    relax(at, x, -1, 0, 1);
    relax(at, x, 0, -1, 1);
    relax(at, x, -1, -1, 1.4);
    relax(at, x, 1, -1, 1.4);
  }
  for (let at = far.length - 1; at >= 0; at--) {
    const x = at % width;
    relax(at, x, 1, 0, 1);
    relax(at, x, 0, 1, 1);
    relax(at, x, 1, 1, 1.4);
    relax(at, x, -1, 1, 1.4);
  }
  return far;
}

/** A light in the far town is many signs in one, so each stretch of it glows in its own colour. */
const FAR_STRETCH = 16;

export function lampsApart(
  { ground, columns }: Scene,
  pixels: readonly number[],
): readonly (readonly number[])[] {
  if (ground[pixels[0] ?? 0] !== FAR_CITY) return [pixels];
  return [...Map.groupBy(pixels, (at) => Math.floor((at % columns) / FAR_STRETCH)).values()];
}

/** `quiet` is how much of the light each dot of the picture may show, from 0 to 1. */
export function haloOf(
  { columns, rows, shine, ground }: Scene,
  id: number,
  pixels: readonly number[],
  quiet: Float32Array,
): Halo {
  let [left, right, top, bottom] = [columns, 0, rows, 0];
  for (const at of pixels) {
    const x = at % columns;
    const y = Math.floor(at / columns);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const color = throwColor(shine, pixels);
  const { reach, power } = ground[pixels[0] ?? 0] === FAR_CITY ? FAR : NEAR;
  const strength = power * (PALE + (1 - PALE) * vividness(color));
  left = Math.max(0, left - reach - SPARE);
  top = Math.max(0, top - reach - SPARE);
  right = Math.min(columns - 1, right + reach + SPARE);
  bottom = Math.min(rows - 1, bottom + reach + SPARE);
  const width = right - left + 1;
  const lit = pixels.map((at) => (Math.floor(at / columns) - top) * width + (at % columns) - left);
  const off = distances(width, bottom - top + 1, lit);
  const light: Field = (x, y) => {
    const column = Math.max(left, Math.min(right, Math.round(x)));
    const row = Math.max(top, Math.min(bottom, Math.round(y)));
    const near = Math.max(0, 1 - (off[(row - top) * width + column - left] ?? reach) / reach);
    return near ** 1.6 * strength * (quiet[row * columns + column] ?? 1);
  };
  const dots: number[] = [];
  const bright: number[] = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const level = settle(light, x, y);
      if (level === 0) continue;
      dots.push(y * columns + x);
      bright.push(level);
    }
  }
  return { id, color, dots, bright };
}
