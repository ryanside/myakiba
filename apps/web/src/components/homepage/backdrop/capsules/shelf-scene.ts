import { STEP, floorAt, isAwake, settle, step, wake, wallAt } from "./physics";
import type { Ball, Solid, World } from "./physics";
import { makeDispenser, seeded } from "./scene";
import type { Box, Layout, Scene } from "./scene";

type Side = -1 | 1;
type Span = { readonly from: number; readonly to: number };

type Plan = {
  /** Each shelf's capsules, as places along it and radii. */
  readonly shelves: readonly (readonly (readonly [at: number, radius: number])[])[];
  readonly floor: readonly number[];
  readonly falling: readonly number[];
  /** Room to keep beside the words. */
  readonly gap: number;
};

/** How far past the page's sides the floor goes on. */
const SPILL = 40;
const CORNER = 8;
const CAPTION_ROOM = 12;
const SMALLEST = 12;
/** The height over the floor where the drifts at the page's sides begin. */
const BANK_FROM = 78;
const LEAVE_PULL = 110;
const SHUFFLE_PULL = 42;
const TURN_EVERY = 3.2;
const FIRST_TURN = 1.4;
const SETTLE_STEPS = 420;
/** How many of the toys these capsules hold. */
const TOYS_HELD = 5;

const WIDE: Plan = {
  shelves: [
    [
      [0.07, 24],
      [0.2, 17],
      [0.68, 14],
      [0.79, 21],
    ],
    [
      [0.34, 18],
      [0.78, 26],
      [0.93, 15],
    ],
  ],
  floor: [24, 17, 30, 20, 14, 27, 18, 22, 32, 16, 25],
  falling: [21, 16, 24, 18, 14],
  gap: 16,
};

const NARROW: Plan = {
  shelves: [
    [
      [0.12, 17],
      [0.34, 13],
      [0.86, 19],
    ],
    [
      [0.2, 13],
      [0.8, 18],
    ],
  ],
  floor: [17, 13, 22, 15, 19, 12, 24, 16],
  falling: [14, 17, 12, 15],
  gap: 8,
};

/** A box with rounded corners that a capsule rests on or leans against. */
const boxSolid =
  (box: Box): Solid =>
  (ball) => {
    const x = Math.min(box.right - CORNER, Math.max(box.left + CORNER, ball.x));
    const y = Math.min(box.bottom - CORNER, Math.max(box.top + CORNER, ball.y));
    const dx = ball.x - x;
    const dy = ball.y - y;
    const away = Math.hypot(dx, dy);
    if (away === 0) return null;
    return { nx: dx / away, ny: dy / away, depth: ball.radius + CORNER - away };
  };

/** Where nothing is written, from one side of the page to the other. */
function clearLanes(words: readonly Box[], width: number, gap: number): Span[] {
  const lanes: Span[] = [];
  let from = 0;
  for (const box of words.toSorted((a, b) => a.left - b.left)) {
    if (box.left - gap > from) lanes.push({ from, to: box.left - gap });
    from = Math.max(from, box.right + gap);
  }
  if (from < width) lanes.push({ from, to: width });
  return lanes;
}

/** Capsules that stand on the windows' tops and in a loose row along the floor. */
export function makeShelfScene(first: Layout): Scene {
  const random = seeded(41);
  const dispense = makeDispenser(random, 1, TOYS_HELD);
  const plan = first.width < 480 ? NARROW : WIDE;
  const world: World = { balls: [], solids: [] };
  const { balls } = world;
  /** Capsules on their way to a place on their shelf. */
  const bound = new Map<Ball, number>();
  /** Capsules on their way over a shelf's end. */
  const falling = new Set<Ball>();
  let layout = first;
  let slide = 0;
  let untilTurn = FIRST_TURN;
  let turn = 0;
  let onFloorAtFirst = 0;

  const tilt = () => (random() - 0.5) * 1.3;
  const shelfUnder = (ball: Ball) =>
    layout.shelves.findIndex(
      (box) =>
        ball.x > box.left &&
        ball.x < box.right &&
        ball.y < box.top &&
        ball.y > box.top - ball.radius * 4,
    );
  const standingOn = (shelf: number) =>
    balls.filter((ball) => ball.drift === 0 && shelfUnder(ball) === shelf);
  const quota = (shelf: number) => plan.shelves[shelf % plan.shelves.length]?.length ?? 0;
  const topShelf = () => Math.min(...layout.shelves.map((box) => box.top));
  const isLow = (ball: Ball) => shelfUnder(ball) === -1 && ball.y > topShelf();
  const lowBalls = () => balls.filter((ball) => ball.drift === 0 && isLow(ball));

  const wall = (x: number, inward: Side): Solid => {
    const solid = wallAt(x, inward);
    return (ball) => (ball.drift === 0 ? solid(ball) : null);
  };
  const setSolids = () => {
    world.solids = [
      floorAt(layout.height),
      wall(slide - SPILL, 1),
      wall(slide + first.width + SPILL, -1),
      ...layout.shelves.map(boxSolid),
      ...layout.captions.map((box) =>
        boxSolid({ ...box, left: box.left - CAPTION_ROOM, right: box.right + CAPTION_ROOM }),
      ),
    ];
  };

  const standOnShelves = () => {
    for (const [index, box] of layout.shelves.entries()) {
      for (const [at, radius] of plan.shelves[index % plan.shelves.length] ?? []) {
        const inset = Math.max(radius, at * (box.right - box.left));
        const x = Math.min(box.left + inset, box.right - radius);
        balls.push(dispense(radius, x, box.top - radius, tilt()));
      }
    }
  };

  /** Capsules drift up in the page's margins, as high as there is room beside the windows. */
  const bankUp = () => {
    const margin = layout.shelves[0]?.left ?? 0;
    const height = Math.min(layout.height * 0.36, margin * 1.6);
    for (let up = BANK_FROM; up < height; up += 40) {
      const reach = SPILL + margin * (1 - (up - BANK_FROM) / height);
      for (let out = 22; out < reach - 20; out += 44) {
        for (const side of [-1, 1] as const) {
          const x = side < 0 ? out - SPILL : layout.width + SPILL - out;
          const radius = plan.falling[Math.floor(random() * plan.falling.length)] ?? 16;
          const y = layout.height - up - random() * 8;
          balls.push(dispense(radius, x + (random() - 0.5) * 6, y, (random() - 0.5) * 3));
        }
      }
    }
  };

  const lineTheFloor = () => {
    const sizes = plan.floor;
    let x = -SPILL / 2;
    let placed = 0;
    while (x < layout.width + SPILL / 2) {
      const together = 2 + Math.floor(random() * 3);
      for (let i = 0; i < together; i++) {
        const room = (layout.width + SPILL - x) / 2;
        const radius = Math.min(sizes[placed % sizes.length] ?? 16, Math.floor(room));
        if (radius < SMALLEST) return;
        placed += 1;
        x += radius;
        balls.push(dispense(radius, x, layout.height - radius, tilt()));
        if (i > 0 && random() < 0.5) {
          const small = Math.round(radius * 0.7);
          const y = layout.height - radius * 2 - small;
          balls.push(dispense(small, x - radius, y, tilt()));
        }
        x += radius;
      }
      x += 8 + random() * 44;
    }
  };

  const compose = () => {
    standOnShelves();
    lineTheFloor();
    bankUp();
    for (let i = 0; i < SETTLE_STEPS && isAwake(world); i++) step(world);
    for (const ball of balls) settle(ball);
    onFloorAtFirst = lowBalls().length;
  };

  const sideOf = (x: number): Side => (x < layout.width / 2 ? -1 : 1);
  const turnSide = (): Side => (turn % 2 === 0 ? 1 : -1);
  const outermost = (among: readonly Ball[], side: Side) =>
    among.reduce<Ball | null>((a, b) => (a && a.x * side > b.x * side ? a : b), null);
  const leave = (ball: Ball | null, side: Side) => {
    if (!ball) return;
    wake(ball);
    ball.drift = side * LEAVE_PULL;
  };

  /** Falls between the words onto a shelf, or comes in under them from the page's side. */
  const drop = () => {
    const radius = plan.falling[turn % plan.falling.length] ?? 14;
    const lanes = clearLanes(layout.words, layout.width, plan.gap + radius);
    const spot = layout.shelves
      .map((box, shelf) => ({ box, spare: quota(shelf) - standingOn(shelf).length }))
      .filter(({ box }) => box.top < topShelf() + 4)
      .toSorted((a, b) => b.spare - a.spare)
      .flatMap(({ box }) =>
        lanes.map(({ from, to }) => ({
          from: Math.max(from, box.left + radius * 2),
          to: Math.min(to, box.right - radius * 2),
        })),
      )
      .find(({ from, to }) => to > from);
    if (spot) {
      const x = spot.from + random() * (spot.to - spot.from);
      const ball = dispense(radius, x, -radius * 2, tilt());
      ball.spin = (random() - 0.5) * 3;
      balls.push(ball);
      return;
    }
    const side = turnSide();
    const x = side < 0 ? -radius : layout.width + radius;
    const ball = dispense(radius, x, topShelf() - radius * 1.7, side * 1.2);
    ball.vx = -side * 110;
    balls.push(ball);
  };

  const isOffPage = (ball: Ball) =>
    ball.x < -ball.radius - 2 || ball.x > layout.width + ball.radius + 2;

  /** Takes a capsule away, and what leaned on it settles into its place. */
  const remove = (gone: Ball) => {
    balls.splice(balls.indexOf(gone), 1);
    for (const ball of balls) {
      if (Math.hypot(ball.x - gone.x, ball.y - gone.y) < ball.radius + gone.radius + 4) wake(ball);
    }
  };

  /** The capsules left on a shelf roll outwards to the places the first picture gave them. */
  const closeRanks = (shelf: number, side: Side, box: Box) => {
    const row = standingOn(shelf).toSorted((a, b) => (b.x - a.x) * side);
    const places = (plan.shelves[shelf % plan.shelves.length] ?? [])
      .map(([at]) => box.left + at * (box.right - box.left))
      .toSorted((a, b) => (b - a) * side);
    for (const [index, ball] of row.entries()) {
      const to = places[index];
      if (to === undefined || (to - ball.x) * side < ball.radius) continue;
      wake(ball);
      ball.drift = side * SHUFFLE_PULL;
      bound.set(ball, to);
    }
  };

  const stopWhereBound = () => {
    for (const [ball, to] of bound) {
      if ((to - ball.x) * ball.drift > 0) continue;
      ball.drift = 0;
      bound.delete(ball);
    }
  };

  /** One thing at a time: a full floor sends one away, a full shelf lets one roll off, or one drops. */
  const takeTurn = () => {
    for (const ball of bound.keys()) ball.drift = 0;
    bound.clear();
    const low = lowBalls();
    if (low.length > onFloorAtFirst) {
      const hidden = low.find(isOffPage);
      const side = sideOf(low.reduce((sum, ball) => sum + ball.x, 0) / low.length);
      if (hidden) remove(hidden);
      else leave(outermost(low, side), side);
      return;
    }
    const full = layout.shelves.findIndex((_, index) => standingOn(index).length > quota(index));
    const box = layout.shelves[full];
    if (box) {
      const middle = (box.left + box.right) / 2;
      const centred = Math.abs(middle - layout.width / 2) < 20;
      const side = centred ? turnSide() : sideOf(middle);
      const next = outermost(standingOn(full), side);
      if (next) falling.add(next);
      leave(next, side);
      if (!centred) closeRanks(full, side, box);
      return;
    }
    drop();
    turn += 1;
  };

  /** A capsule that has gone over a shelf's end stays wherever it lands. */
  const landFallen = () => {
    for (const ball of falling) {
      if (ball.y < topShelf() + CORNER) continue;
      ball.drift = 0;
      falling.delete(ball);
    }
  };

  setSolids();
  compose();

  return {
    balls,
    step() {
      untilTurn -= STEP;
      if (untilTurn <= 0) {
        untilTurn = TURN_EVERY;
        takeTurn();
      }
      step(world);
      landFallen();
      stopWhereBound();
      const gone = balls.find((ball) => ball.drift !== 0 && isOffPage(ball));
      if (gone) remove(gone);
    },
    busy: () => true,
    fit(next) {
      const moved = Math.round((next.width - first.width) / 2) - slide;
      const same = next.shelves.every((box, index) => {
        const old = layout.shelves[index];
        return old && Math.abs(old.right - old.left - (box.right - box.left)) < 2;
      });
      if (!same || next.shelves.length !== layout.shelves.length) return false;
      if (Math.abs(slide + moved) > SPILL) return false;
      const low = new Set(balls.filter(isLow));
      const rise = (next.shelves[0]?.top ?? 0) - (layout.shelves[0]?.top ?? 0);
      const fall = next.height - layout.height;
      for (const ball of balls) {
        ball.x += moved;
        ball.y += low.has(ball) ? fall : rise;
      }
      slide += moved;
      layout = next;
      setSolids();
      return true;
    },
    groundUnder(ball) {
      const shelf = layout.shelves[shelfUnder(ball)];
      return shelf ? shelf.top : layout.height;
    },
  };
}
