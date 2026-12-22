import { CATCH_MS, catchLevel } from "@/components/homepage/dither";
import type { Sign } from "./ink";

/** Which signs are on. A sign catches like a tube light, and goes out in a slow breath. */
export type Lights = {
  readonly on: (id: number, now: number) => void;
  readonly off: (id: number, now: number) => void;
  readonly level: (sign: Sign, now: number) => number;
  readonly lit: () => readonly number[];
  readonly moving: (now: number) => boolean;
};

const OUT_MS = 900;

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
      return catchLevel(elapsed);
    },
    lit: () => [...changes].filter(([, change]) => change.on).map(([id]) => id),
    moving: (now) =>
      [...changes.values()].some(({ on, at }) => now - at < (on ? CATCH_MS : OUT_MS) + 50),
  };
}
