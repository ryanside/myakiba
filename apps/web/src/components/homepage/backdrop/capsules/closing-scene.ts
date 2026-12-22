import { GRAVITY, STEP, floorAt, isAwake, settle, step, wake, wallAt } from "./physics";
import type { Ball, Solid, World } from "./physics";
import { TOYS } from "./toys";
import { laneBeside, makeDispenser, seeded } from "./scene";
import type { Layout, Pointer, Scene } from "./scene";

/** How far the heap goes on past the page's sides, so a small change of width shows more of it. */
const SPILL = 34;
const HAND = 26;
const HAND_SPEED = 620;
const LATE = 6;
const LATE_EVERY = 0.55;
const SETTLE_STEPS = 420;
/** How hard a turn of the crank shakes the heap, and how far to each side. */
const STIR = 130;
const STIR_REACH = 50;

/** The heap is low under the words and climbs to the page's sides. */
function heapTop(at: number, height: number): number {
  const side = Math.abs(at - 0.5) * 2;
  return height * (0.5 + 0.5 * side * side);
}

export function makeClosingScene(first: Layout): Scene {
  const random = seeded(300);
  const dispense = makeDispenser(random, 3, TOYS.length);
  const world: World = { balls: [], solids: [] };
  const { balls } = world;
  let layout = first;
  let slide = 0;
  let hand: (Pointer & { readonly vx: number; readonly vy: number }) | null = null;
  let grown = 0;
  let late = 0;
  let sinceDrop = 0;
  /** The capsule on its way through the floor, which nothing touches any more. */
  let sinking: Ball | null = null;

  const sizes = layout.width < 320 ? [12, 14, 16, 18] : [14, 16, 18, 21, 21];
  const wordsEnd = Math.max(0, ...layout.words.map((box) => box.bottom));
  const room = layout.height - wordsEnd;
  const height = room * 0.96;
  const size = () => sizes[Math.floor(random() * sizes.length)] ?? 16;

  /** A shove never throws a capsule up to the words. */
  const holdDown = (ball: Ball) => {
    const inColumn = layout.words.some((box) => ball.x > box.left - 40 && ball.x < box.right + 40);
    const lid = (inColumn ? wordsEnd + 12 : wordsEnd * 0.6) + ball.radius;
    const fastest = Math.sqrt(2 * GRAVITY * Math.max(0, ball.y - lid));
    if (ball.vy < -fastest) ball.vy = -fastest;
  };

  const pushing: Solid = (ball) => {
    if (!hand) return null;
    const dx = ball.x - hand.x;
    const dy = ball.y - hand.y;
    const away = Math.hypot(dx, dy) || 0.01;
    const depth = ball.radius + HAND * grown - away;
    return { nx: dx / away, ny: dy / away, depth, vx: hand.vx, vy: hand.vy };
  };

  const setSolids = () => {
    const sides = [wallAt(slide - SPILL, 1), wallAt(slide + first.width + SPILL, -1)];
    world.solids = [floorAt(layout.height), ...sides, pushing];
  };

  const pour = () => {
    const width = layout.width + SPILL * 2;
    let area = 0;
    for (let at = 0; at < 1; at += 0.02) area += heapTop(at, height) * width * 0.02;
    let y = layout.height;
    while (area > 0) {
      y -= 40;
      for (let x = -SPILL + 22; x < layout.width + SPILL - 20 && area > 0; x += 43) {
        const top = layout.height - heapTop((x + SPILL) / width, height) * 1.25;
        if (y < top - 60) continue;
        const radius = size();
        area -= Math.PI * radius * radius * 1.2;
        balls.push(dispense(radius, x + (random() - 0.5) * 3, y, (random() - 0.5) * 2.4));
      }
      if (y < layout.height - height * 3) break;
    }
    settleAll();
  };

  const drop = () => {
    const side = late % 2 === 0 ? -1 : 1;
    const radius = size();
    const lane = laneBeside(layout.words, side, layout.width, 12 + radius);
    const slack = lane.to - lane.from - radius;
    if (slack > 0) {
      const x = lane.from + (side < 0 ? radius : 0) + slack * random();
      const ball = dispense(radius, x, -radius * 2, random() * 6);
      ball.spin = (random() - 0.5) * 6;
      balls.push(ball);
      return;
    }
    const start = side < 0 ? -radius : layout.width + radius;
    const ball = dispense(radius, start, wordsEnd + radius + 14, random() * 6);
    ball.vx = -side * (60 + random() * 90);
    balls.push(ball);
  };

  const sink = (ball: Ball) => {
    ball.vy += GRAVITY * STEP;
    ball.y += ball.vy * STEP;
    ball.angle += ball.spin * STEP;
    if (ball.y - ball.radius > layout.height) sinking = null;
  };

  const settleAll = () => {
    for (let i = 0; i < SETTLE_STEPS && isAwake(world); i++) step(world);
    for (const ball of balls) settle(ball);
    sinking = null;
  };

  setSolids();
  pour();

  return {
    get balls() {
      return sinking ? [...balls, sinking] : balls;
    },
    step() {
      if (sinking) sink(sinking);
      if (late > 0) {
        sinceDrop += STEP;
        if (sinceDrop > LATE_EVERY) {
          sinceDrop = 0;
          drop();
          late -= 1;
        }
      }
      grown = Math.min(1, grown + STEP * 5);
      step(world);
      for (const ball of balls) if (!ball.asleep) holdDown(ball);
      if (hand) hand = { ...hand, vx: hand.vx * 0.86, vy: hand.vy * 0.86 };
    },
    busy: () => late > 0 || sinking !== null || isAwake(world),
    fit(next) {
      const moved = Math.round((next.width - first.width) / 2) - slide;
      const reach = slide + moved;
      if (reach > SPILL || reach < -first.width / 8) return false;
      const fall = next.height - layout.height;
      for (const ball of balls) {
        ball.x += moved;
        ball.y += fall;
      }
      slide = reach;
      layout = next;
      setSolids();
      return true;
    },
    groundUnder: () => layout.height,
    greet() {
      late = LATE;
      sinceDrop = LATE_EVERY * 0.6;
    },
    give: {
      offers: (from, to) =>
        balls
          .filter((ball) => ball.x - ball.radius > from && ball.x + ball.radius < to)
          .toSorted((a, b) => b.y + b.radius - (a.y + a.radius)),
      stir(from, to) {
        for (const ball of balls) {
          if (ball.x < from - STIR_REACH || ball.x > to + STIR_REACH) continue;
          wake(ball);
          ball.vy -= STIR * (0.5 + random() * 0.5);
          ball.vx += (random() - 0.5) * STIR;
        }
      },
      release(ball) {
        const at = balls.indexOf(ball);
        if (at === -1) return false;
        balls.splice(at, 1);
        for (const other of balls) {
          const away = Math.hypot(other.x - ball.x, other.y - ball.y);
          if (away < other.radius + ball.radius + 6) wake(other);
        }
        wake(ball);
        ball.vx = 0;
        ball.vy = 0;
        sinking = ball;
        return true;
      },
      settle: settleAll,
    },
    point(pointer) {
      if (!pointer) {
        hand = null;
        for (const ball of balls) if (ball.y < layout.height - 60) wake(ball);
        return;
      }
      if (!hand) grown = 0;
      const limit = (speed: number) => Math.max(-HAND_SPEED, Math.min(HAND_SPEED, speed));
      const vx = hand ? limit((pointer.x - hand.x) * 30) : 0;
      const vy = hand ? limit((pointer.y - hand.y) * 30) : 0;
      hand = { ...pointer, vx, vy };
      for (const ball of balls) {
        if (Math.hypot(ball.x - pointer.x, ball.y - pointer.y) < HAND + ball.radius + 6) wake(ball);
      }
    },
  };
}
