import type { LookName } from "./people";
import { toScreen } from "./street";
import type { Lane, Street } from "./street";
import type { ThingName } from "./things";

type Person = readonly [look: LookName, thing: ThingName];

/** Who walks in each lane, over and over. No two people on the scramble look the same. */
const LANES: readonly (readonly Person[])[] = [
  [
    ["parasol", "figureOrange"],
    ["black", "yellowBag"],
    ["cap", "plush"],
    ["student", "redBag"],
    ["music", "figureBlue"],
  ],
  [
    ["trench", "figure"],
    ["hoodie", "blueBag"],
    ["twin", "yellowBox"],
    ["scarf", "greenBag"],
    ["maid", "rabbit"],
  ],
  [
    ["camel", "book"],
    ["tails", "pinkBag"],
    ["traveller", "figure"],
    ["cream", "blueBag"],
    ["office", "plush"],
  ],
  [
    ["tote", "redBag"],
    ["puffer", "poster"],
    ["plain", "badges"],
    ["knit", "yellowBag"],
    ["driver", "figureOrange"],
  ],
  [
    ["cream", "yellowBag"],
    ["office", "greenBag"],
    ["puffer", "figureOrange"],
    ["trench", "redBag"],
    ["knit", "plush"],
  ],
  [
    ["black", "rabbit"],
    ["cap", "blueBag"],
    ["plain", "book"],
    ["student", "figure"],
    ["scarf", "yellowBox"],
  ],
];

export type Walker = {
  readonly look: LookName;
  readonly thing: ThingName;
  /** The point between the feet, in CSS pixels. */
  readonly x: number;
  readonly y: number;
  readonly right: boolean;
  readonly facing: "toward" | "away";
  /** Art pixels walked so far. */
  readonly walked: number;
};

/** Art pixels a second. */
const SPEED = 13;

type Spot = {
  readonly x: number;
  readonly y: number;
  readonly walked: number;
  readonly count: number;
};

/** Everyone in a lane once `gaps` gaps have gone by. Each person is counted from the first. */
function spotsIn(lane: Lane, gap: number, gaps: number): readonly Spot[] {
  const long = lane.on.reach * 2;
  const last = Math.floor(gaps);
  const spots: Spot[] = [];
  for (let count = last; (gaps - count) * gap < long; count--) {
    const walked = (gaps - count) * gap;
    spots.push({
      ...toScreen(lane.on, lane.way * (walked - lane.on.reach), lane.v),
      walked,
      count,
    });
  }
  return spots;
}

/** The room each person likes to keep, in art pixels on the screen. */
const ROOM = { x: 34, y: 44 } as const;

/** How far two people stand in each other's room, from 0 to 1. */
const press = (a: Spot, b: Spot, scale: number) =>
  Math.max(0, 1 - Math.abs(a.x - b.x) / scale / ROOM.x) *
  Math.max(0, 1 - Math.abs(a.y - b.y) / scale / ROOM.y);

/** A gap is timed in this many steps. */
const STEPS = 12;
const STEP_LIST = Array.from({ length: STEPS }, (_, step) => step);

/** How tight two lanes get, for every step the first has walked and every step of the second. */
function pressOf(one: Lane, other: Lane, { gap, scale }: Street): readonly (readonly number[])[] {
  const files = STEP_LIST.map((step) => spotsIn(other, gap, step / STEPS));
  return STEP_LIST.map((step) => {
    const file = spotsIn(one, gap, step / STEPS);
    return files.map((there) =>
      file.reduce(
        (sum, a) => sum + there.reduce((more, b) => more + press(a, b, scale) ** 2, 0),
        0,
      ),
    );
  });
}

/**
 * Times the scramble's lanes so people pass through each other's gaps where they cross, and starts
 * them at their calmest moment.
 */
export function weave(street: Street): readonly number[] {
  const scramble = street.lanes.slice(0, 4);
  const pairs = scramble.flatMap((one, first) =>
    scramble.slice(first + 1).map((other, index) => ({
      first,
      second: first + 1 + index,
      table: pressOf(one, other, street),
    })),
  );
  const tightAt = (starts: readonly number[]) =>
    STEP_LIST.map((now) =>
      pairs.reduce((sum, { first, second, table }) => {
        const row = table[((starts[first] ?? 0) + now) % STEPS];
        return sum + (row?.[((starts[second] ?? 0) + now) % STEPS] ?? 0);
      }, 0),
    );
  let best: readonly number[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i < STEPS ** 3; i++) {
    const starts = [0, i % STEPS, Math.floor(i / STEPS) % STEPS, Math.floor(i / STEPS ** 2)];
    const tight = Math.max(...tightAt(starts));
    if (tight < least) {
      least = tight;
      best = starts;
    }
  }
  const moments = tightAt(best);
  const calmest = moments.indexOf(Math.min(...moments));
  return [...best.map((step) => (step + calmest) / STEPS), 0.1, 0.6];
}

/** Everyone in the street at a moment, the furthest away first. */
export function crowdAt(
  street: Street,
  starts: readonly number[],
  seconds: number,
): readonly Walker[] {
  const gaps = (seconds * SPEED * street.scale) / street.gap;
  return street.lanes
    .flatMap((lane, index) => {
      const people = LANES[index] ?? [];
      const right = lane.way === 1;
      const facing = lane.on.alongY * lane.way >= 0 ? "toward" : "away";
      return spotsIn(lane, street.gap, gaps + (starts[index] ?? 0)).flatMap((spot) => {
        const person = people.at(spot.count % people.length);
        if (!person) return [];
        const [look, thing] = person;
        const walked = spot.walked / street.scale;
        return [{ look, thing, x: spot.x, y: spot.y, right, facing, walked } as const];
      });
    })
    .toSorted((a, b) => a.y - b.y);
}
