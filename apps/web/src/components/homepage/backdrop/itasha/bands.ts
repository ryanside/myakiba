import { stepsDown } from "../../mix";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Rgb } from "./glow";

type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

const rgb = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

/** How much a corner of this radius takes from a row this far from the shape's end. */
const corner = (radius: number, row: number) =>
  row >= radius ? 0 : Math.round(radius - Math.sqrt(radius ** 2 - (radius - row) ** 2));

/** The light a lit box throws on the wall behind it: rings in its own shape, brighter inwards. */
export function ring(pen: Pen, color: Rgb, lit: Box, reach: number, power: number, rings = 4) {
  const fill = rgb(color);
  for (let i = rings; i > 0; i--) {
    const out = Math.round((reach * i) / rings);
    const [width, height] = [lit.width + out * 2, lit.height + out * 2];
    pen.globalAlpha = (power / rings) * (1.5 - (i - 1) / rings);
    for (let row = 0; row < height; row++) {
      const cut = corner(out, Math.min(row, height - 1 - row));
      box(pen, fill, lit.left - out + cut, lit.top - out + row, width - cut * 2, 1);
    }
  }
  pen.globalAlpha = 1;
}

/** A lamp's beam in the air: five wedges, one in the other, that dip toward the road. */
export function beam(pen: Pen, color: Rgb, x: number, y: number, length: number, size: number) {
  const fill = rgb(color);
  for (const share of [1, 0.8, 0.6, 0.42, 0.26]) {
    const long = length * share;
    pen.globalAlpha = 0.075;
    for (let out = 0; out < long; out++) {
      const half = (2.5 + out * 0.17) * size * share ** 0.5 * (1 - (out / long) ** 3) ** 0.5;
      const middle = y + out * 0.17 * size;
      box(pen, fill, x + out, Math.round(middle - half), 1, Math.max(1, Math.round(half * 2)));
    }
  }
  pen.globalAlpha = 1;
}

/** A long shape of light on the wet road: three flat ovals, one in the other. */
export function pool(
  pen: Pen,
  color: Rgb,
  x: number,
  y: number,
  half: number,
  deep: number,
  power = 1,
) {
  const fill = rgb(color);
  for (const [part, share] of [
    [1, 0.2],
    [0.82, 0.28],
    [0.6, 0.5],
  ] as const) {
    const tall = Math.max(1, Math.round(deep * part ** 1.6));
    pen.globalAlpha = share * power;
    for (let row = -tall; row < tall; row++) {
      const reach = half * part ** 0.4 * (1 - (Math.abs(row + 0.5) / tall) ** 2) ** 0.5;
      box(pen, fill, Math.round(x - reach), y + row, Math.round(reach * 2), 1);
    }
  }
  pen.globalAlpha = 1;
}

/** A light's long mark on a wet road: a full core in a weaker edge, falling off in flat steps. */
export function mark(
  pen: Pen,
  color: Rgb,
  x: number,
  top: number,
  half: number,
  length: number,
  power: number,
) {
  const fill = rgb(color);
  for (const { row, thick, tone, wide } of stepsDown(Math.ceil(length))) {
    for (const [part, share] of [
      [0.85, 0.4],
      [0.45, 0.7],
    ] as const) {
      const reach = Math.max(1, Math.round(half * part * wide));
      pen.globalAlpha = Math.min(1, power * 1.1) * tone * share;
      box(pen, fill, Math.round(x) - reach, top + row, reach * 2, thick);
    }
  }
  pen.globalAlpha = 1;
}
