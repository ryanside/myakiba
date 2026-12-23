import { blockAt, middleOf, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";

export type Rgb = readonly [r: number, g: number, b: number];

/** A box of dots. */
export type Part = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

/** The coloured light that falls on a dot, each channel from 0 to 1. */
export type Shine = (x: number, y: number) => Rgb;

/** How much faster the light on a dot falls than the strength its pattern is drawn for. */
const DEPTH = 1.15;

/** Draws a coloured light the way the page's effect draws fading light: its colour is picked once
    for each block, and its strength comes from `settle`. */
export function settleShine(shine: Shine, x: number, y: number, stops: number): Rgb {
  const strength: Field = (column, row) => Math.max(0, ...shine(column, row)) ** (1 / DEPTH);
  const level = settle(strength, x, y, stops) ** DEPTH;
  if (level === 0) return [0, 0, 0];
  const block = blockAt(strength, x, y);
  const [r, g, b] = shine(middleOf(x, block), middleOf(y, block));
  const most = Math.max(r, g, b, 1e-6);
  return [(r / most) * level, (g / most) * level, (b / most) * level];
}
