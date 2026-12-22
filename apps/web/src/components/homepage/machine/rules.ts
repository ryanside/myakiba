import { PLASTICS } from "../backdrop/capsules/palette";
import type { Look } from "../backdrop/capsules/sprite";
import { TOYS } from "../backdrop/capsules/toys";

export const COINS = 5;

/** What the machine is doing. Everything but "ready" has a capsule or its toy in it. */
type Phase =
  | { readonly kind: "ready" }
  | {
      readonly kind: "turning" | "falling" | "opening" | "shown" | "empty";
      readonly prize: Look;
      /** Whether the shelf had this toy before the turn. */
      readonly again: boolean;
    };

/** A toy on the shelf, as places in `TOYS` and `PLASTICS`. */
export type Found = { readonly toy: number; readonly colour: number };

export type Visit = {
  readonly coins: number;
  readonly phase: Phase;
  readonly shelf: readonly Found[];
  /** The capsules this visit has opened, which lie on the heap. */
  readonly won: readonly Look[];
};

export const startVisit = (shelf: readonly Found[]): Visit => ({
  coins: COINS,
  phase: { kind: "ready" },
  shelf,
  won: [],
});

export const canTurn = ({ phase }: Visit) => phase.kind === "ready" || phase.kind === "shown";

const holds = (shelf: readonly Found[], toy: number) => shelf.some((found) => found.toy === toy);

/** The first offered capsule with a toy the shelf misses. A full shelf takes any. */
function choose(shelf: readonly Found[], offers: readonly Look[]): Look | undefined {
  const missing = offers.find((look) => !holds(shelf, look.toy));
  if (missing) return missing;
  const [nearest] = offers;
  const toy = TOYS.findIndex((_, index) => !holds(shelf, index));
  return nearest && toy !== -1 ? { ...nearest, toy } : nearest;
}

/** Spends a coin on one of the offered capsules, unless a turn is under way or the coins are gone. */
export function turn(visit: Visit, offers: readonly Look[]): Visit {
  const prize = canTurn(visit) ? choose(visit.shelf, offers) : undefined;
  if (!prize) return visit;
  const again = holds(visit.shelf, prize.toy);
  return { ...visit, coins: visit.coins - 1, phase: { kind: "turning", prize, again } };
}

/** Moves a turn on to its next part. Between turns it changes nothing. */
export function advance(visit: Visit): Visit {
  const { phase, coins, shelf, won } = visit;
  switch (phase.kind) {
    case "turning":
      return { ...visit, phase: { ...phase, kind: "falling" } };
    case "falling":
      return { ...visit, phase: { ...phase, kind: "opening" } };
    case "opening": {
      const colour = PLASTICS.indexOf(phase.prize.plastic);
      return {
        coins,
        phase: { ...phase, kind: coins === 0 ? "empty" : "shown" },
        won: [...won, phase.prize],
        shelf: phase.again ? shelf : [...shelf, { toy: phase.prize.toy, colour }],
      };
    }
    case "ready":
    case "shown":
    case "empty":
      return visit;
  }
}

/** Finishes a turn that nobody will see the rest of. */
export function finish(visit: Visit): Visit {
  const next = advance(visit);
  return next === visit ? visit : finish(next);
}
