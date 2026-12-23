import type { Pen } from "../../train/pixels";

/** One invented game that plays itself in a few dozen dots. */
export type Game = {
  readonly tick: (seconds: number) => void;
  readonly draw: (pen: Pen) => void;
};

/** Shooters and puzzles turn the monitor on its side, as game centres do. */
export const WIDE = { width: 36, height: 28 } as const;
export const TALL = { width: 28, height: 36 } as const;
export type Screen = typeof WIDE | typeof TALL;
