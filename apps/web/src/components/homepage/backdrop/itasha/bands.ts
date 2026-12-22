import { lines } from "../../mix";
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

/** A long shape of light on the wet road: whole along its middle, in shorter lines around it. */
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
  const solid = Math.max(1, Math.round(deep * 0.12));
  pen.globalAlpha = power;
  for (let row = -solid; row < solid; row++) {
    const reach = half * (1 - 0.07 * Math.abs(row + 0.5)) - Math.abs(row + 0.5) * 3;
    box(pen, fill, Math.round(x - reach), y + row, Math.round(reach * 2), 1);
    // Where the light ends it breaks into two short pieces.
    pen.globalAlpha = power * 0.62;
    const tip = Math.round(half * 0.07);
    for (const side of [-1, 1]) {
      box(pen, fill, Math.round(x + side * (reach + tip) - tip / 2), y + row, tip, 1);
    }
    pen.globalAlpha = power;
  }
  for (const up of [false, true]) {
    for (const { row, thick, tone, slip, wide } of lines(Math.round(deep - solid), up ? 5 : 3)) {
      const reach = half * (1 - (row + solid) / deep) ** 0.45 * (0.93 + (wide - 1) * 0.5);
      const at = up ? y - solid - row - thick - 1 : y + solid + row + 1;
      pen.globalAlpha = tone * 0.86 * power;
      box(pen, fill, Math.round(x - reach + slip), at, Math.round(reach * 2), thick);
    }
  }
  pen.globalAlpha = 1;
}

/** A light's long mark on a wet road. It starts whole at the light and breaks as it comes nearer. */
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
  for (const { row, thick, tone, slip, wide } of lines(Math.ceil(length), Math.round(half))) {
    const reach = half * 0.6 * wide;
    pen.globalAlpha = Math.min(1, power * 1.1) * tone;
    box(
      pen,
      fill,
      Math.round(x - reach + slip),
      top + row,
      Math.max(2, Math.round(reach * 2)),
      thick,
    );
  }
  pen.globalAlpha = 1;
}
