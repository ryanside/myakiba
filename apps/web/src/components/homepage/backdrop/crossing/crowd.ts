import { LOOK_NAMES } from "./people";
import type { LookName } from "./people";
import { TILT, toScreen } from "./street";
import type { Route, Street } from "./street";
import { THINGS } from "./things";
import type { ThingName } from "./things";

/** Something falling into a walker's hands. */
type Gift = { readonly thing: ThingName; age: number };

export type Walker = {
  look: LookName;
  thing: ThingName | undefined;
  gift: Gift | undefined;
  route: number;
  /** 1 walks from the route's start to its end, -1 walks back. */
  way: 1 | -1;
  u: number;
  v: number;
  /** Art pixels a second. */
  speed: number;
  stride: number;
  /** Seconds left standing still. */
  rest: number;
  /** Seconds until this walker steps into the street. */
  wait: number;
  /** Walks beside this one. */
  beside: Walker | undefined;
};

export type Crowd = {
  readonly walkers: readonly Walker[];
  readonly closing: boolean;
  readonly random: () => number;
  clock: number;
};

/** How close people come before they step aside, in art pixels on the screen. */
const REACH = { x: 32, y: 46 } as const;
export const FALL = 0.42;
const ADMIRE = 1.5;
/** In the closing the light turns: people pour over, then the crossing empties. */
const LIGHT = { cycle: 56, green: 26 } as const;

/** Chosen so the first seconds look composed: spread out, with colour on both sides. */
const SEED = { hero: 278, closing: 49 };

const ALL_THINGS = Object.keys(THINGS) as ThingName[];

/** A repeatable stream of numbers from 0 to 1, so the first frame is always the same. */
function stream(seed: number): () => number {
  let state = seed * 7919;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const pick = <T>(random: () => number, list: readonly T[]): T => {
  const found = list[Math.floor(random() * list.length)];
  if (found === undefined) throw new Error("pick needs a list with something in it");
  return found;
};

const SMALL: ReadonlySet<LookName> = new Set(["child", "sister"]);
const CHILDREN = LOOK_NAMES.filter((name) => SMALL.has(name));
const GROWN = LOOK_NAMES.filter((name) => !SMALL.has(name));

const TALL: ReadonlySet<LookName> = new Set(["parasol", "tote"]);

const across = (route: Route, share: number) => share * (route.rise + route.spread) - route.rise;

function dress(walker: Walker, crowd: Crowd, low: boolean): void {
  const { random } = crowd;
  const taken = new Set(crowd.walkers.map((other) => (other === walker ? "" : other.look)));
  const pool = walker.beside && random() < 0.6 ? CHILDREN : GROWN;
  const fits = pool.filter((name) => !low || !TALL.has(name));
  const fresh = fits.filter((name) => !taken.has(name));
  walker.look = pick(random, fresh.length > 0 ? fresh : fits.filter((name) => name !== "maid"));
  const carries = crowd.closing || random() < 0.35;
  const shown = new Set(crowd.walkers.map((other) => other.thing));
  const unseen = ALL_THINGS.filter((name) => !shown.has(name));
  walker.thing = carries ? pick(random, unseen.length > 0 ? unseen : ALL_THINGS) : undefined;
  walker.gift = undefined;
}

export function gather(street: Street, closing: boolean): Crowd {
  const random = stream(closing ? SEED.closing : SEED.hero);
  const walkers: Walker[] = [];
  const crowd: Crowd = { walkers, closing, random, clock: 0 };
  street.routes.forEach((route, index) => {
    for (let i = 0; i < route.people; i++) {
      const last = walkers.at(-1);
      const beside = route.striped && i % 6 === 5 && last && !last.beside ? last : undefined;
      const alternate = i % 2 === 0 ? 1 : -1;
      const place = ((i + 0.2 + random() * 0.6) / route.people) * 2 - 1;
      const walker: Walker = {
        look: "puffer",
        thing: undefined,
        gift: undefined,
        route: index,
        way: beside?.way ?? alternate,
        u: place * route.reach,
        v: across(route, (i * 0.618) % 1),
        speed: 11 + random() * 6,
        stride: random() * 4,
        rest: 0,
        wait: 0,
        beside,
      };
      walkers.push(walker);
      dress(walker, crowd, route.low);
    }
  });
  for (let i = 0; i < 60; i++) advance(crowd, street, 0.1);
  return crowd;
}

function enter(walker: Walker, crowd: Crowd, street: Street): void {
  const route = street.routes[walker.route];
  if (!route) return;
  walker.way = crowd.random() < 0.5 ? 1 : -1;
  walker.u = -walker.way * route.reach;
  walker.v = across(route, crowd.random());
  walker.speed = 11 + crowd.random() * 6;
  walker.wait = crowd.random() * 5;
  dress(walker, crowd, route.low);
}

export function advance(crowd: Crowd, street: Street, seconds: number): void {
  crowd.clock += seconds;
  const green = !crowd.closing || crowd.clock % LIGHT.cycle < LIGHT.green;
  const { scale } = street;
  const spots = crowd.walkers.map((walker) => {
    const route = street.routes[walker.route];
    return route ? toScreen(route, walker.u, walker.v) : { x: 0, y: 0 };
  });
  crowd.walkers.forEach((walker, index) => {
    const route = street.routes[walker.route];
    const spot = spots[index];
    if (!route || !spot) return;
    if (walker.wait > 0) {
      if (green) walker.wait -= seconds;
      return;
    }
    if (walker.gift) {
      walker.gift.age += seconds;
      if (walker.gift.age >= FALL) walker.thing = walker.gift.thing;
      if (walker.gift.age >= FALL + ADMIRE) walker.gift = undefined;
      return;
    }
    const { beside } = walker;
    if (beside && beside.wait <= 0) {
      const side = beside.v > 0 ? -1 : 1;
      walker.way = beside.way;
      const goal = beside.u - beside.way * 5 * scale;
      const behind = (goal - walker.u) * walker.way;
      walker.v += (beside.v + side * 20 * scale - walker.v) * Math.min(1, seconds * 2);
      const pace = Math.max(0, Math.min(1.8, 1 + behind / (14 * scale)));
      const moves = beside.rest > 0 || beside.gift ? pace - 1 : pace;
      walk(walker, Math.max(0, moves) * beside.speed * scale * seconds, scale);
    } else if (walker.rest > 0) {
      walker.rest -= seconds;
    } else {
      let pace = 1;
      let aside = 0;
      crowd.walkers.forEach((other, at) => {
        const there = spots[at];
        if (other === walker || other.beside === walker || other.wait > 0 || !there) return;
        const dx = (there.x - spot.x) / scale;
        const dy = (there.y - spot.y) / scale;
        const distance = Math.hypot(dx / REACH.x, dy / REACH.y);
        if (distance > 1) return;
        const push = 1 - distance;
        const along = (dx * route.alongX + (dy / TILT) * route.alongY) * walker.way;
        const beyond = (dy / TILT) * route.alongX - dx * route.alongY;
        aside -= Math.sign(beyond || index - at) * push;
        pace -= Math.sign(along) * push;
      });
      walker.v += Math.max(-1, Math.min(1, aside * 3)) * 26 * scale * seconds;
      walker.v = Math.max(-route.rise, Math.min(route.spread, walker.v));
      walk(walker, Math.max(0.3, Math.min(1.5, pace)) * walker.speed * scale * seconds, scale);
      if (walker.thing && crowd.random() < seconds * 0.012) walker.rest = 1.8 + crowd.random() * 2;
    }
    if (walker.u * walker.way > route.reach) enter(walker, crowd, street);
  });
}

function walk(walker: Walker, distance: number, scale: number): void {
  walker.u += walker.way * distance;
  walker.stride += distance / scale / 3.6;
}

/** What the sentence's pictures look like once someone carries them. */
const GIFTS = new Map<string, ThingName>(
  Object.entries({
    "/example-item1.webp": "book",
    "/example-item2.webp": "figure",
    "/example-item3.webp": "plush",
    "/example-item4.webp": "figureBlue",
    "/example-item5.webp": "figureOrange",
    "/example-item6.webp": "yellowBox",
    "/example-item7.webp": "figure",
  }),
);

/** People over the window come first, as they are on the first screen, then empty hands and faces. */
function welcome(walker: Walker, y: number, street: Street): number {
  const above = street.window && y < street.window.top + 4 * street.scale ? 4 : 0;
  const faces = (street.routes[walker.route]?.alongY ?? 0) * walker.way >= 0 ? 1 : 0;
  return above + (walker.thing ? 0 : 2) + faces;
}

/** Hands each added item to a different walker in plain sight. */
export function give(crowd: Crowd, street: Street, figures: readonly string[]): void {
  const { scale, window, width, height } = street;
  const free = crowd.walkers
    .filter((walker) => !walker.gift && walker.wait <= 0 && walker.look !== "parasol")
    .map((walker) => {
      const route = street.routes[walker.route];
      const spot = route ? toScreen(route, walker.u, walker.v) : { x: -1, y: -1 };
      return { walker, spot };
    })
    .filter(({ spot }) => {
      const margin = 12 * scale;
      const inside =
        spot.x > margin && spot.x < width - margin && spot.y > 40 * scale && spot.y < height;
      const hidden =
        window &&
        spot.x > window.left - margin &&
        spot.x < window.right + margin &&
        spot.y > window.top + 4 * scale &&
        spot.y < window.bottom + 26 * scale;
      return inside && !hidden;
    })
    .toSorted((a, b) => welcome(b.walker, b.spot.y, street) - welcome(a.walker, a.spot.y, street));
  figures.forEach((figure, index) => {
    const lucky = free[index];
    const thing = GIFTS.get(figure);
    if (lucky && thing) lucky.walker.gift = { thing, age: -index * 0.09 };
  });
}
