import { ROAD, SKY } from "./scene";
import type { Scene } from "./scene";

const STEPS = 8;
const BANDS = 4;
const flat = (share: number) => Math.round(share * STEPS) / STEPS;

/**
 * A soft fade as flat steps. A building thins out as one, so no edge runs across a wall. Where the
 * words are as wide as the street, every building stands under them, so the fade is level bands.
 */
export function stepped(
  { ground, columns }: Scene,
  soft: Float32Array,
  buildings: Uint8Array,
  wordsHalf: number,
): Float32Array {
  if (wordsHalf >= columns / 2) return soft.map((share) => Math.round(share * BANDS) / BANDS);
  const sums = new Map<number, { share: number; count: number }>();
  for (const [at, kind] of ground.entries()) {
    if (kind === SKY || kind === ROAD) continue;
    const building = buildings[at] ?? 0;
    const sum = sums.get(building) ?? { share: 0, count: 0 };
    sum.share += soft[at] ?? 1;
    sum.count++;
    sums.set(building, sum);
  }
  return soft.map((share, at) => {
    if (ground[at] === SKY || ground[at] === ROAD) return flat(share);
    const sum = sums.get(buildings[at] ?? 0);
    return sum ? flat(sum.share / sum.count) : 1;
  });
}
