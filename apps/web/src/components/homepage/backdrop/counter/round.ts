import { GOODS } from "./goods";
import type { GoodName } from "./goods";
import type { Message } from "./till";

/** What each customer in turn puts down, the first to be scanned, the carton, at the right. */
const PILES = [
  ["standee", "cat", "mage"],
  ["bunny", "mint", "knight"],
  ["standeeFox", "navy", "mecha"],
  ["cat", "gold", "idol"],
  ["standee", "bunny", "fox"],
] as const satisfies readonly (readonly [GoodName, GoodName, GoodName])[];

export const pileOf = (round: number) => PILES[round % PILES.length] ?? PILES[0];

const PUT_DOWN = 0.6;
/** A pile is put down while the one before it is being paid for. */
const EARLY = 3.4;
const FIRST_SCAN = 0.8;
/** Seconds one thing takes from its place in the pile into the bag. */
const EACH = 3;
const ALL_IN = FIRST_SCAN + EACH * 3;
const PAY = ALL_IN + 2;
const TAKE = PAY + 1;
const RECEIPT = TAKE + 0.8;
const BOW = RECEIPT + 1.6;
const LEAVE = BOW + 1.7;
const NEXT = LEAVE + 1.1;
/** Seconds from one pile to the next. */
export const ROUND = NEXT + 0.4;
/** The moment shown when nothing may move: one thing in the bag, one under the light. */
export const STILL = FIRST_SCAN + EACH + 1.35;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const drop = (value: number) => clamp(value) ** 2;

/** Where a thing is on its way: each share runs from 0 to 1. */
export type Trip = {
  readonly placed: number;
  readonly toScan: number;
  readonly toBag: number;
  readonly fall: number;
};

export type Moment = {
  readonly trips: readonly Trip[];
  /** The pile after this one, as it is put down. */
  readonly next: readonly Trip[];
  /** The thing the clerk is busy with. */
  readonly busy: number | undefined;
  /** How strong the red light is. */
  readonly beam: number;
  readonly message: Message;
  readonly total: number;
  readonly count: number;
  readonly money: number;
  readonly paper: number;
  readonly bow: number;
  /** The clerk's hand on its way to the money and back. */
  readonly take: number;
  /** The point card, from in your wallet, 0, to on the counter, 1. */
  readonly card: number;
  /** The bag, from standing on the counter, 0, to carried off, 1. */
  readonly away: number;
  /** How far the next bag is opened out, once the last one is gone. */
  readonly fresh: number | undefined;
};

function tripAt(index: number, time: number): Trip {
  const start = FIRST_SCAN + (2 - index) * EACH;
  return {
    placed: ease((time + EARLY - (2 - index) * PUT_DOWN) / 0.75),
    toScan: ease((time - start) / 0.8),
    toBag: ease((time - start - 1.75) / 0.75),
    fall: drop((time - start - 2.45) / 0.4),
  };
}

export function momentAt(time: number, round: number): Moment {
  const pile = pileOf(round);
  const turn = Math.floor((time - FIRST_SCAN) / EACH);
  const inTurn = time - FIRST_SCAN - turn * EACH;
  const busy = turn >= 0 && turn < 3 ? 2 - turn : undefined;
  const count = Math.max(0, Math.min(3, turn + (inTurn > 1.3 ? 1 : 0)));
  const bought = time >= FIRST_SCAN ? pile.slice(3 - count) : [];
  const say = (): Message => {
    if (time < FIRST_SCAN) return "welcome";
    if (time < ALL_IN + 0.3) return "sum";
    if (time < PAY - 0.2) return "points";
    if (time < BOW - 0.3) return "sum";
    return time < NEXT ? "thanks" : "welcome";
  };
  return {
    fresh: time >= NEXT ? ease((time - NEXT) / 0.35) : undefined,
    trips: pile.map((_, index) => tripAt(index, time)),
    next: time > ROUND - EARLY ? pile.map((_, index) => tripAt(index, time - ROUND)) : [],
    busy,
    beam: busy === undefined ? 0 : clamp((inTurn - 0.85) / 0.12) * clamp((1.65 - inTurn) / 0.12),
    message: say(),
    total: bought.reduce((sum, name) => sum + GOODS[name].price, 0),
    count: bought.length,
    money: time < TAKE + 0.45 ? ease((time - PAY) / 0.7) : 0,
    take: ease((time - TAKE) / 0.45) * (1 - ease((time - TAKE - 0.5) / 0.45)),
    card: ease((time - ALL_IN - 0.7) / 0.6) * (1 - ease((time - TAKE - 0.7) / 0.6)),
    paper: 20 * clamp((time - RECEIPT) / 0.9) * (time < LEAVE - 0.4 ? 1 : 0),
    bow: ease((time - BOW) / 0.5) * (1 - ease((time - BOW - 1) / 0.6)),
    away: time < NEXT ? ease((time - LEAVE) / 0.9) : 0,
  };
}
