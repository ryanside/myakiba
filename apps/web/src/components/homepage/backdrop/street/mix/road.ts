import { dice, stepsDown } from "@/components/homepage/mix";
import type { Rgb, Scene } from "./scene";

/** What one light throws on the wet road. */
export type Pool = {
  readonly color: Rgb;
  /** Half the width of its core, in dots. */
  readonly half: number;
  readonly power: number;
  /** How far it runs, as a share of the road. Past 1 it leaves the picture still bright. */
  readonly reach: number;
};

/** The few lights strong enough to stand in the road. Dark asphalt stays between them. */
export const POOLS: ReadonlyMap<number, Pool> = new Map([
  [5, { color: [70, 176, 246], half: 7, power: 0.85, reach: 1 }],
  [2, { color: [255, 44, 52], half: 8, power: 0.95, reach: 1.1 }],
  [1, { color: [255, 172, 34], half: 11, power: 1, reach: 1.2 }],
  [14, { color: [138, 150, 255], half: 6, power: 0.7, reach: 0.9 }],
  [12, { color: [255, 238, 200], half: 14, power: 1, reach: 2.4 }],
  [11, { color: [255, 128, 32], half: 11, power: 1, reach: 1.4 }],
  [6, { color: [64, 104, 255], half: 6, power: 1, reach: 1.1 }],
  [15, { color: [250, 222, 60], half: 5, power: 0.9, reach: 1 }],
]);

/** One flat step of a light's column, the same on both sides of its centre line. */
export type Step = {
  readonly id: number;
  readonly color: Rgb;
  readonly top: number;
  readonly bottom: number;
  readonly center: number;
  readonly half: number;
  readonly tone: number;
};

/** The core and the darker rings around it, from the widest in. */
const RINGS = [
  { wider: 5, tone: 0.16 },
  { wider: 2, tone: 0.42 },
  { wider: 0, tone: 1 },
] as const;

const FLATTER = 0.6;
/** On a road with fewer rows than this a column runs on past the picture, so it keeps its shape. */
const SHORTEST = 60;

/** Each light in the road as one column of touching steps, straight under its sign. */
export function mirrorLights(
  { columns, rows, kerb }: Scene,
  lamps: ReadonlyMap<number, readonly number[]>,
): readonly Step[] {
  const depth = rows - kerb;
  if (depth < 4) return [];
  return [...lamps].flatMap(([id, pixels]) => {
    const pool = POOLS.get(id);
    if (!pool) return [];
    let [left, right] = [columns, 0];
    for (const at of pixels) {
      left = Math.min(left, at % columns);
      right = Math.max(right, at % columns);
    }
    const half = Math.min(pool.half, Math.max(3, Math.round((right - left) / 2)));
    const roll = dice(id * 131 + 5);
    return stepsDown(Math.round(Math.max(depth, SHORTEST) * pool.reach)).map(
      ({ row, thick, tone, wide }) => ({
        id,
        color: pool.color,
        top: Math.min(rows, kerb + row),
        bottom: Math.min(rows, kerb + row + thick),
        center: Math.round((left + right) / 2),
        half: Math.max(2, Math.round(half * wide + roll() * 2 - 1)),
        tone: pool.power * tone ** FLATTER,
      }),
    );
  });
}

/** Calls back for every pixel of the steps with the light it gets there, widest ring first. */
export function eachLit(
  steps: readonly Step[],
  columns: number,
  draw: (at: number, color: Rgb, tone: number) => void,
  breathe?: (step: Step) => number,
) {
  for (const ring of RINGS) {
    for (const step of steps) {
      const half = step.half + ring.wider + (breathe?.(step) ?? 0);
      const from = Math.max(0, step.center - half);
      const to = Math.min(columns - 1, step.center + half);
      for (let y = step.top; y < step.bottom; y++) {
        for (let x = from; x <= to; x++) draw(y * columns + x, step.color, step.tone * ring.tone);
      }
    }
  }
}
