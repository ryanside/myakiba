import { POOLS } from "./road";
import { FAR_CITY, throwColor } from "./scene";
import type { Rgb, Scene } from "./scene";

/** The hard-edged rings of light around one sign. */
export type Halo = {
  readonly id: number;
  readonly color: Rgb;
  readonly power: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  /** The ring at each pixel of the box. 0 is outside, 1 the nearest ring. */
  readonly rings: Uint8Array;
};

/** Where each ring ends, in dots from the light. The far town's signs have only the first. */
const EDGES = [2.5, 6] as const;
const FAR_EDGES = [2.5] as const;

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
const FAR_POWER = 0.5;

export function lampsApart(
  { ground, columns }: Scene,
  pixels: readonly number[],
): readonly (readonly number[])[] {
  if (ground[pixels[0] ?? 0] !== FAR_CITY) return [pixels];
  return [...Map.groupBy(pixels, (at) => Math.floor((at % columns) / FAR_STRETCH)).values()];
}

export function haloOf(scene: Scene, id: number, pixels: readonly number[]): Halo {
  const { columns, rows, shine, ground } = scene;
  let [left, right, top, bottom] = [columns, 0, rows, 0];
  for (const at of pixels) {
    const x = at % columns;
    const y = Math.floor(at / columns);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const far = ground[pixels[0] ?? 0] === FAR_CITY;
  const edges = far ? FAR_EDGES : EDGES;
  const reach = 7;
  left = Math.max(0, left - reach);
  top = Math.max(0, top - reach);
  right = Math.min(columns - 1, right + reach);
  bottom = Math.min(rows - 1, bottom + reach);
  const width = right - left + 1;
  const lit = pixels.map((at) => (Math.floor(at / columns) - top) * width + (at % columns) - left);
  const off = distances(width, bottom - top + 1, lit);
  return {
    id,
    color: POOLS.get(id)?.color ?? throwColor(shine, pixels),
    power: far ? FAR_POWER : 1,
    left,
    top,
    width,
    rings: Uint8Array.from(off, (by) => 1 + edges.findIndex((edge) => by <= edge)),
  };
}
