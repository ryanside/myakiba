import { dice } from "./mix";

/** What stands on a roof, as how far each column rises over it. */
const TOPS = [
  { name: "mast", rises: [0, 0, 0, 9, 0, 0] },
  { name: "tank", rises: [0, 2, 5, 5, 5, 2] },
  { name: "stairs", rises: [0, 4, 4, 4, 4, 4, 0] },
  { name: "dish and mast", rises: [0, 3, 2, 0, 0, 7, 0] },
  { name: "sign", rises: [0, 1, 7, 7, 7, 7, 7, 7, 1, 0] },
  { name: "step", rises: [0, 0, 0, 6, 6, 6, 6, 6] },
] as const;

/** A row of buildings. Lengths are dots. */
export type Row = {
  readonly seed: number;
  /** The widths a building may have. */
  readonly wide: readonly [least: number, most: number];
  /** The heights a building may have, at a place from 0 at the left to 1. */
  readonly high: (at: number) => readonly [least: number, most: number];
};

/** The height of a row of flat-roofed buildings at every column, with what stands on the roofs. */
export function skyline(width: number, { seed, wide, high }: Row): Int16Array {
  const roll = dice(seed);
  const heights = new Int16Array(width);
  let from = -Math.floor(roll() * wide[0]);
  let before = 0;
  while (from < width) {
    const across = Math.round(wide[0] + roll() * (wide[1] - wide[0]));
    const [least, most] = high(Math.max(0, Math.min(1, (from + across / 2) / width)));
    let roof = Math.round(least + roll() * (most - least));
    // Two roofs at nearly one height would read as a slip of the hand.
    if (Math.abs(roof - before) < 3) roof += roof < before ? -3 : 3;
    before = roof;
    heights.fill(roof, Math.max(0, from), Math.max(0, from + across));
    const top = TOPS[Math.floor(roll() * TOPS.length * 1.6)];
    if (top && top.rises.length <= across) {
      const start = from + Math.floor(roll() * (across - top.rises.length + 1));
      for (const [i, rise] of top.rises.entries()) {
        if (start + i >= 0 && start + i < width) heights[start + i] = roof + rise;
      }
    }
    from += across;
  }
  return heights;
}
