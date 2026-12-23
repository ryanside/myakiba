import { blockAt, middleOf, settle } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import type { Ink } from "./palette";

/** The weakest light that the zoom still draws in blocks no wider than this many dots. */
const WEAKEST = { 2: 0.56, 4: 0.28, 8: 0 } as const;
type Widest = keyof typeof WEAKEST;

/** A light at a dot, or at the middle of its block in the zoom, whose blocks are held to a width
    that suits the thing they lie on. */
export function blocky(light: Field, x: number, y: number, widest: Widest): number {
  const block = blockAt((atX, atY) => Math.max(WEAKEST[widest], light(atX, atY)), x, y);
  return light(middleOf(x, block), middleOf(y, block));
}

const FULL = 255;
const ramps = new WeakMap<readonly Ink[], Uint32Array>();

const channel = (colour: Ink, at: number) => Math.floor(colour / 256 ** at) % 256;

/** A row of tones with every step between them, from the first to the last. */
export function rampOf(tones: readonly Ink[]): Uint32Array {
  const known = ramps.get(tones);
  if (known) return known;
  const ramp = Uint32Array.from({ length: FULL + 1 }, (_, level) => {
    const along = (level / FULL) * (tones.length - 1);
    const from = Math.min(tones.length - 2, Math.floor(along));
    const [a, b] = [tones[from] ?? 0, tones[from + 1] ?? 0];
    return [0, 1, 2, 3].reduce((mixed, at) => {
      const start = channel(a, at);
      return mixed + Math.round(start + (channel(b, at) - start) * (along - from)) * 256 ** at;
    }, 0);
  });
  ramps.set(tones, ramp);
  return ramp;
}

/** Where on a ramp the page's effect puts a brightness from 0 to 1 at a dot. */
export const rungAt = (level: number, x: number, y: number, stops: number) =>
  Math.round(settle(() => level, x, y, stops) * FULL);

/** The colour, from the darkest tone up, that a brightness from 0 to 1 has at a dot. */
export const toneAt = (tones: readonly Ink[], level: number, x: number, y: number): Ink =>
  rampOf(tones)[rungAt(level, x, y, tones.length - 1)] ?? 0;
