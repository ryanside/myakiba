import type { GoodName } from "./goods";

/** What waits on the counter in each round, the first to go into the bag first. */
const ORDERS = [
  ["mint", "ginger"],
  ["snow", "navy"],
] as const satisfies readonly (readonly [GoodName, GoodName])[];

export const orderOf = (round: number) => ORDERS[round % ORDERS.length] ?? ORDERS[0];

/** Seconds in which nothing moves, and seconds one thing takes to go into the bag. */
export const QUIET = 9;
const MOVE = 3;
/** Seconds from one empty bag to the next. The full bag has its own quiet spell. */
export const ROUND = 2 * (QUIET + MOVE) + QUIET;
/** The moment shown when nothing may move: one thing in the bag, one still to go. */
export const STILL = QUIET + MOVE;

export type Moment = {
  readonly round: number;
  /** How many things are in the bag. */
  readonly bagged: number;
  /** How far the next thing is on its way, from 0, waiting, to 1. */
  readonly share: number;
};

export function momentAt(time: number): Moment {
  const round = Math.floor(time / ROUND);
  const into = time - round * ROUND;
  const bagged = Math.floor(into / (QUIET + MOVE));
  return { round, bagged, share: Math.max(0, into - bagged * (QUIET + MOVE) - QUIET) / MOVE };
}
