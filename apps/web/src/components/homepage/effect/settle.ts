import { bayer } from "@/components/homepage/dither";
import { onVariant, variantNow } from "@/components/homepage/variants";
import type { VariantKey } from "@/components/homepage/variants";

/** The one way the whole page draws light. */
export type Effect = VariantKey<"effect">;

let known: Effect | undefined;
let heard = false;

/** The page's effect. Drawing code asks for every dot, so it is kept until the choice changes. */
export function effectNow(): Effect {
  if (!heard) {
    heard = true;
    onVariant(() => {
      known = undefined;
    });
  }
  return (known ??= variantNow("effect"));
}

/** How strong a light is at a dot, from 0 to 1. */
export type Field = (x: number, y: number) => number;

/** The widest block of the pixel zoom, in dots. */
const COARSE = 8;

/** The zoom's blocks: a light as strong as this is drawn in squares of so many dots. */
const BLOCKS = [
  [0.8, 1],
  [0.56, 2],
  [0.28, 4],
] as const;

/** The middle of the block of `size` dots that a dot is in. */
export const middleOf = (at: number, size: number) => Math.floor(at / size) * size + (size - 1) / 2;

/** How many dots wide the block is that this light is drawn in at a dot: 1 without the zoom. */
export function blockAt(field: Field, x: number, y: number): number {
  if (effectNow() !== "zoom") return 1;
  const about = field(middleOf(x, COARSE), middleOf(y, COARSE));
  return BLOCKS.find(([from]) => about >= from)?.[1] ?? COARSE;
}

const steps = (level: number, count: number) => Math.round(level * count) / count;

/**
 * Draws a light that fades smoothly the way the page's effect draws fading light, and answers how
 * bright this dot is, from 0 to 1. `stops` is how many full tones there are above none: a dither
 * mixes those alone, the other effects put flat steps between them.
 */
export function settle(field: Field, x: number, y: number, stops = 1): number {
  const effect = effectNow();
  const block = blockAt(field, x, y);
  const level = Math.max(0, Math.min(1, field(middleOf(x, block), middleOf(y, block))));
  switch (effect) {
    case "dither":
      return (
        Math.min(stops, Math.floor(level * stops) + Number((level * stops) % 1 > bayer(x, y))) /
        stops
      );
    case "bands":
      return steps(level, stops + 4);
    case "zoom":
      return steps(level, stops * 3 + 4);
    case "led":
    case "screen":
      return steps(level, 24);
  }
}
