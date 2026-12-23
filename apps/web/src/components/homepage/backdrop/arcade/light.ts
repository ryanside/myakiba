import { pack } from "../../dither";
import { blockAt, middleOf, settle } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";

export type Rgb = readonly [r: number, g: number, b: number];

type Area = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

type Lit = {
  /** How strong the light is, and how many full tones a dither has for it. */
  readonly light: Field;
  readonly stops?: number;
  /** How much of what lies under it the full light covers. */
  readonly cover: number;
  readonly ink: (x: number, y: number) => Rgb;
};

/** A light in the page's effect. The zoom's blocks start at the sheet's top left corner. */
export function lit(width: number, height: number, { light, stops, cover, ink }: Lit) {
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

/** A round pool of light: its middle, and how far it reaches across and down. */
export type Pool = {
  readonly x: number;
  readonly y: number;
  readonly across: number;
  readonly down: number;
  readonly ink: Rgb;
};

function strengthOf({ x, y, across, down }: Pool, dotX: number, dotY: number): number {
  const beside = Math.abs(dotX - x);
  const below = Math.abs(dotY - y);
  if (beside >= across || below >= down) return 0;
  return Math.max(0, 1 - Math.hypot(beside / across, below / down));
}

/** The pool that is strongest at a dot. Pools never mix, so each keeps its own clean colour. */
export function strongest(pools: readonly Pool[], x: number, y: number): number {
  let best = 0;
  let most = 0;
  let i = 0;
  for (const pool of pools) {
    const strength = strengthOf(pool, x, y);
    if (strength > most) {
      best = i;
      most = strength;
    }
    i += 1;
  }
  return best;
}

/** The heart of a pool, this share of it, is as bright as the light gets. */
const HEART = 0.2;

export function poolLight(pools: readonly Pool[]): Pick<Lit, "light" | "ink"> {
  return {
    light: (x, y) => {
      const pool = pools[strongest(pools, x, y)];
      return pool ? strengthOf(pool, x, y) / (1 - HEART) : 0;
    },
    ink: (x, y) => pools[strongest(pools, x, y)]?.ink ?? [0, 0, 0],
  };
}
