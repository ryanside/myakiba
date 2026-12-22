import type { Sign } from "./ink";

/** Which signs are on. A sign catches like a tube light, and goes out in a slow breath. */
export type Lights = {
  readonly on: (id: number, now: number) => void;
  readonly off: (id: number, now: number) => void;
  readonly level: (sign: Sign, now: number) => number;
  readonly lit: () => readonly number[];
  readonly moving: (now: number) => boolean;
};

const CATCH_MS = 620;
const OUT_MS = 900;

/** A tube's stutter: [share of the time gone, brightness from there on]. */
const STUTTER = [
  [0, 0.55],
  [0.12, 0.08],
  [0.26, 0.8],
  [0.36, 0.2],
  [0.52, 1],
] as const;

type Change = { readonly on: boolean; readonly at: number };

export function createLights(initial: readonly number[]): Lights {
  const changes = new Map<number, Change>(initial.map((id) => [id, { on: true, at: -Infinity }]));
  return {
    on: (id, now) => {
      changes.delete(id);
      changes.set(id, { on: true, at: now });
    },
    off: (id, now) => {
      changes.set(id, { on: false, at: now });
    },
    level: ({ id }, now) => {
      const change = changes.get(id);
      if (!change) return 0;
      const elapsed = now - change.at;
      if (!change.on) return Math.max(0, 1 - elapsed / OUT_MS);
      if (elapsed < 0) return 0;
      const gone = elapsed / CATCH_MS;
      return STUTTER.findLast(([from]) => gone >= from)?.[1] ?? 1;
    },
    lit: () => [...changes].filter(([, change]) => change.on).map(([id]) => id),
    moving: (now) =>
      [...changes.values()].some(({ on, at }) => now - at < (on ? CATCH_MS : OUT_MS) + 50),
  };
}
