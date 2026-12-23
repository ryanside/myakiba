import { pack } from "../../dither";
import { blockAt, middleOf, settle } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";

type Rgb = readonly [r: number, g: number, b: number];

type Area = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type Lit = {
  /** How strong the light is, and how many full tones a dither has for it. */
  readonly light: Field;
  readonly stops?: number;
  /** How much of what lies under it the full light covers. */
  readonly cover: number;
  readonly ink: (x: number, y: number) => Rgb;
};

/** A light in the page's effect. The zoom's blocks start at the sheet's top left corner. */
function lit(width: number, height: number, { light, stops, cover, ink }: Lit) {
  const pen = sheet(width, height);
  const frame = new ImageData(pen.canvas.width, pen.canvas.height);
  const pixels = new Uint32Array(frame.data.buffer);
  for (let at = 0; at < pixels.length; at++) {
    const x = at % frame.width;
    const y = Math.floor(at / frame.width);
    const level = settle(light, x, y, stops);
    if (level <= 0) continue;
    const block = blockAt(light, x, y);
    const [r, g, b] = ink(middleOf(x, block), middleOf(y, block));
    pixels[at] = pack(Math.round(r), Math.round(g), Math.round(b), Math.round(level * cover * 255));
  }
  pen.putImageData(frame, 0, 0);
  return pen.canvas;
}

export function shine(pen: Pen, { x, y, width, height }: Area, light: Lit) {
  pen.drawImage(lit(width, height, light), x, y);
}
