import { GRAVITY, STEP, floorAt, isAwake, settle, step, wake } from "./physics";
import type { Ball, Solid, World } from "./physics";
import { laneBeside, makeDispenser, seeded } from "./scene";
import type { Box, Layout, Scene } from "./scene";

type Side = -1 | 1;

const SMALLEST = 11;
const CORNER = 10;
const LEAVE_PULL = 150;
const DROP_EVERY = 0.24;

type Plan = {
  /** Radii on the window's edge, from its outer corner inwards. */
  readonly left: readonly number[];
  readonly right: readonly number[];
  readonly ground: readonly { readonly at: number; readonly radius: number }[];
  readonly sizes: readonly number[];
  readonly perSide: number;
  /** The room kept beside the words. */
  readonly gap: number;
  readonly onGround: number;
};

const WIDE: Plan = {
  left: [16, 21, 13],
  right: [21, 15],
  ground: [
    { at: 0.045, radius: 18 },
    { at: 0.9, radius: 14 },
    { at: 0.955, radius: 21 },
  ],
  sizes: [18, 21, 14, 16, 21, 12, 18],
  perSide: 3,
  gap: 22,
  onGround: 4,
};

const NARROW: Plan = {
  left: [],
  right: [14],
  ground: [
    { at: 0.16, radius: 13 },
    { at: 0.3, radius: 11 },
  ],
  sizes: [14, 13, 12],
  perSide: 1,
  gap: 7,
  onGround: 3,
};

const MIDDLE: Plan = {
  left: [18, 13],
  right: [15, 18],
  ground: [
    { at: 0.1, radius: 18 },
    { at: 0.86, radius: 15 },
  ],
  sizes: [15, 18, 12, 16],
  perSide: 2,
  gap: 14,
  onGround: 3,
};

function planFor(width: number): Plan {
  if (width < 320) return NARROW;
  return width < 620 ? MIDDLE : WIDE;
}

/** The window's top edge with its rounded corners. A ball that is past the edge falls behind it. */
const windowTop =
  (frame: Box): Solid =>
  (ball) => {
    const x = Math.min(frame.right - CORNER, Math.max(frame.left + CORNER, ball.x));
    const y = frame.top + CORNER;
    if (ball.y > y) return null;
    const dx = ball.x - x;
    const dy = ball.y - y;
    const away = Math.hypot(dx, dy);
    return { nx: dx / away, ny: dy / away, depth: ball.radius + CORNER - away };
  };

export function makeHeroScene(first: Layout, frame: Box): Scene {
  const random = seeded(24);
  const dispense = makeDispenser(random);
  const plan = planFor(first.width);
  const world: World = { balls: [], solids: [] };
  const { balls } = world;
  let layout = first;
  let edge = frame;
  let waiting = 0;
  let sinceDrop = DROP_EVERY;
  let turn = 0;
  let nextSide: Side = 1;

  /** How far in along the window's edge a capsule may rest: up to the words just above it. */
  const inner = (side: Side) => {
    const reach = edge.top - Math.max(...plan.sizes) * 2 - plan.gap;
    const near = layout.words.filter((box) => box.bottom > reach);
    const lane = laneBeside(near, side, layout.width, plan.gap);
    return side < 0 ? lane.to : lane.from;
  };
  const outer = (side: Side) => (side < 0 ? edge.left : edge.right);
  const roomOn = (side: Side) => (inner(side) - outer(side)) * -side;
  const holds = (side: Side) => Math.min(plan.perSide, Math.floor(roomOn(side) / (2 * SMALLEST)));
  const fitted = (radius: number, side: Side) =>
    Math.max(SMALLEST, Math.min(radius, Math.floor(roomOn(side) / 2) - 1));

  const onTop = (ball: Ball) => ball.y < edge.top + CORNER;
  const sideOf = (ball: Ball): Side => (ball.x < layout.width / 2 ? -1 : 1);

  const keepClear: Solid = (ball) => {
    if (!onTop(ball)) return null;
    const side = sideOf(ball);
    const depth =
      side < 0 ? ball.x + ball.radius - inner(side) : inner(side) + ball.radius - ball.x;
    return { nx: side, ny: 0, depth };
  };

  /** On a small screen the edge has a lip, so that only a capsule on its way out goes over. */
  const lip: Solid = (ball) => {
    if (plan === WIDE || ball.drift !== 0 || ball.y < edge.top - ball.radius * 1.5) return null;
    const side = sideOf(ball);
    const depth = (ball.x - outer(side)) * side + ball.radius;
    return onTop(ball) && depth < ball.radius * 1.5 ? { nx: -side, ny: 0, depth } : null;
  };

  const pageSides: Solid = (ball) => {
    if (ball.drift !== 0 || edge.left < 40 || onTop(ball)) return null;
    const side = sideOf(ball);
    const depth = side < 0 ? ball.radius - ball.x : ball.x + ball.radius - layout.width;
    return { nx: -side, ny: 0, depth };
  };

  const setSolids = () => {
    world.solids = [floorAt(layout.height), windowTop(edge), keepClear, lip, pageSides];
  };

  const place = (ball: Ball) => {
    settle(ball);
    balls.push(ball);
  };

  const compose = () => {
    for (const side of [-1, 1] as const) {
      const radii = side < 0 ? plan.left : plan.right;
      let x = outer(side);
      let last = 0;
      for (const wanted of radii) {
        const radius = fitted(wanted, side);
        x -= side * (last === 0 ? radius + 3 : 2 * Math.sqrt(last * radius) + 0.4);
        last = radius;
        if ((inner(side) - x) * -side < radius - 3) break;
        place(dispense(radius, x, edge.top - radius, (random() - 0.5) * 1.1));
      }
    }
    for (const { at, radius } of plan.ground) {
      place(dispense(radius, at * layout.width, layout.height - radius, (random() - 0.5) * 1.6));
    }
  };

  const restingOn = (side: Side) =>
    balls.filter((ball) => onTop(ball) && ball.drift === 0 && sideOf(ball) === side);

  const leave = (ball: Ball, side: Side) => {
    wake(ball);
    ball.drift = side * LEAVE_PULL;
  };

  const sendOutermost = (side: Side) => {
    const here = restingOn(side);
    if (here.length > 0)
      leave(
        here.reduce((a, b) => (a.x * side > b.x * side ? a : b)),
        side,
      );
  };

  /** A capsule falls past the words' end and drifts in over the window's edge. */
  const fall = (radius: number, side: Side): Ball | null => {
    const above = layout.words.filter((box) => box.bottom < edge.top - radius * 2.6);
    const lane = laneBeside(above, side, layout.width, plan.gap + radius);
    const past = side < 0 ? lane.to : lane.from;
    if ((past - outer(side)) * -side < radius) return null;
    const lowest = Math.max(0, ...above.map((box) => box.bottom));
    const start = -radius * 2;
    const seconds = Math.sqrt((2 * (lowest - start)) / GRAVITY);
    const ball = dispense(radius, past, start, (random() - 0.5) * 1.6);
    ball.vx = -side * (80 + random() * 70);
    ball.x -= ball.vx * seconds + side * -12 * random();
    ball.spin = (random() - 0.5) * 4;
    return ball;
  };

  /** Where the words reach across the page, it comes in under them from the page's side. */
  const toss = (radius: number, side: Side): Ball => {
    const above = layout.words.filter((box) => box.bottom < edge.top - radius * 2.6);
    const lowest = Math.max(0, ...above.map((box) => box.bottom));
    const x = side < 0 ? -radius : layout.width + radius;
    const y = Math.max(edge.top - radius * 4.6, lowest + radius + 4);
    const seconds = Math.sqrt((2 * (edge.top - radius - y)) / GRAVITY);
    const ball = dispense(radius, x, y, side * 0.9);
    ball.vx = (outer(side) - side * (radius + 3 + random() * 14) - x) / seconds;
    return ball;
  };

  /** Drops the next capsule. Where only one or two fit, an old one has to roll off first. */
  const drop = (): boolean => {
    const side = holds(nextSide) > 0 ? nextSide : (-nextSide as Side);
    if (holds(side) <= 0) return true;
    if (plan !== WIDE) {
      if (balls.some((ball) => onTop(ball) && ball.drift === side * LEAVE_PULL)) return false;
      if (restingOn(side).length >= holds(side)) {
        sendOutermost(side);
        return false;
      }
    }
    const radius = fitted(plan.sizes[turn % plan.sizes.length] ?? SMALLEST, side);
    turn += 1;
    nextSide = -side as Side;
    balls.push(fall(radius, side) ?? toss(radius, side));
    if (restingOn(side).length > holds(side)) sendOutermost(side);
    return true;
  };

  /** The oldest capsule on the ground rolls off the page when there are too many. */
  const clearGround = () => {
    const low = balls.filter((ball) => ball.drift === 0 && !onTop(ball));
    const oldest = low[0];
    if (oldest && low.length > plan.onGround) leave(oldest, sideOf(oldest));
  };

  /** A capsule that has rolled off the window comes to stay on the ground, as its newest. */
  const landFallen = () => {
    const fallen = balls.filter(
      (ball) => ball.drift !== 0 && !onTop(ball) && ball.y < layout.height - ball.radius * 2,
    );
    for (const ball of fallen) {
      ball.drift = 0;
      ball.vx *= 0.6;
      balls.splice(balls.indexOf(ball), 1);
      balls.push(ball);
    }
  };

  setSolids();
  compose();

  return {
    balls,
    step() {
      if (waiting > 0) {
        sinceDrop += STEP;
        if (sinceDrop >= DROP_EVERY) {
          sinceDrop = 0;
          if (drop()) waiting -= 1;
          clearGround();
        }
      }
      step(world);
      landFallen();
      const gone = balls.findIndex(
        (ball) => ball.x < -ball.radius * 2 || ball.x > layout.width + ball.radius * 2,
      );
      if (gone !== -1) balls.splice(gone, 1);
    },
    busy: () => waiting > 0 || isAwake(world),
    fit(next) {
      if (!next.frame) return;
      const top = next.frame.top - edge.top;
      const ground = next.height - layout.height;
      for (const ball of balls) ball.y += onTop(ball) ? top : ground;
      layout = next;
      edge = next.frame;
      setSolids();
    },
    groundUnder(ball) {
      const above = ball.y < edge.top && ball.x > edge.left && ball.x < edge.right;
      return above ? edge.top : layout.height;
    },
    add(count) {
      waiting = Math.min(4, waiting + (plan === NARROW ? 1 : count));
    },
  };
}
