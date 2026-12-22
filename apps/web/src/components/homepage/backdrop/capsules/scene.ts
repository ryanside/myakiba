import type { Heap } from "./heap";
import { PLASTICS } from "./palette";
import { makeBall } from "./physics";
import type { Ball } from "./physics";
import type { Prizes } from "./prizes";

/** CSS pixels to one canvas pixel. */
export const PIXEL = 2;

export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** The section as the capsules meet it, in canvas pixels. */
export type Layout = {
  readonly width: number;
  readonly height: number;
  /** The windows, which capsules stand on and lean against. */
  readonly shelves: readonly Box[];
  readonly captions: readonly Box[];
  /** The words and buttons, which capsules keep clear of. */
  readonly words: readonly Box[];
  /** Where the machine above lets its capsules in. */
  readonly hatch: number | null;
};

export type Pointer = { readonly x: number; readonly y: number };

export type Scene = {
  readonly balls: readonly Ball[];
  readonly step: () => void;
  /** Whether anything still moves or waits to. */
  readonly busy: () => boolean;
  /** Fits the scene to a new layout, or answers false when that takes a new scene. */
  readonly fit: (layout: Layout) => boolean;
  /** The height of the ground under a ball, for its shadow. */
  readonly groundUnder: (ball: Ball) => number;
  readonly point?: (pointer: Pointer | null) => void;
  readonly heap?: Heap;
  /** What the scene shows in front of its capsules. */
  readonly prizes?: Pick<Prizes, "paint" | "reach" | "busy">;
};

/** A seeded random number from 0 to 1, so that each visit opens on the same picture. */
export function seeded(seed: number): () => number {
  let state = seed;
  const next = () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
  next();
  return next;
}

export type Dispenser = (radius: number, x: number, y: number, angle: number) => Ball;

/** Hands out capsules so that every colour comes round before one repeats. */
export function makeDispenser(random: () => number, firstColour: number, toys: number): Dispenser {
  let colour = firstColour;
  let toy = 0;
  return (radius, x, y, angle) => {
    const plastic = PLASTICS[colour % PLASTICS.length] ?? PLASTICS[0];
    const lean = 0.08 + random() * 0.4;
    const ball = makeBall({ radius, plastic, toy: toy % toys, lean }, x, y, angle);
    colour += 1;
    toy += 1 + Math.floor(random() * 2);
    return ball;
  };
}

/** The room a falling capsule has beside the words, on one side of a section. */
export function laneBeside(
  words: readonly Box[],
  side: -1 | 1,
  width: number,
  gap: number,
): { readonly from: number; readonly to: number } {
  const edges = words.map((box) => (side < 0 ? box.left : box.right));
  return side < 0
    ? { from: 0, to: Math.min(width / 2, ...edges) - gap }
    : { from: Math.max(width / 2, ...edges) + gap, to: width };
}
