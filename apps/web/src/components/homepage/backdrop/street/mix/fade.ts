import { patchesOf } from "./patches";
import { ROAD, SKY } from "./scene";
import type { Scene } from "./scene";

const STEPS = 6;
/** A patch wider than this fades part by part. */
const PART = 24;

/**
 * A soft fade as flat steps. A whole patch of wall fades as one, so the picture thins out shape by
 * shape and no edge runs across a wall. The bare air fades in level steps.
 */
export function stepped({ ground, surface, columns }: Scene, soft: Float32Array): Float32Array {
  const flat = (share: number) => Math.round(share * STEPS) / STEPS;
  const fade = soft.map(flat);
  const keys = Int32Array.from(ground, (kind, at) => {
    if (kind === SKY || kind === ROAD) return -1;
    const [r = 0, g = 0, b = 0] = surface.subarray(at * 3, at * 3 + 3);
    return Math.round(r) * 2 ** 16 + Math.round(g) * 2 ** 8 + Math.round(b);
  });
  for (const patch of patchesOf(keys, columns)) {
    const parts = Map.groupBy(patch, (at) => Math.floor((at % columns) / PART));
    const wide = parts.size > 2;
    for (const part of wide ? parts.values() : [patch]) {
      const mean = part.reduce((sum, at) => sum + (soft[at] ?? 1), 0) / part.length;
      for (const at of part) fade[at] = flat(mean);
    }
  }
  return fade;
}
