import { GRAVITY, STEP, floorAt, isAwake, makeBall, settle, step, wake, wallAt } from "./physics";
import type { Ball, Solid, World } from "./physics";
import { makePrizes } from "./prizes";
import type { Look } from "./sprite";
import { TOYS } from "./toys";
import { laneBeside, makeDispenser, seeded } from "./scene";
import type { Layout, Pointer, Scene } from "./scene";

/** How far the heap goes on past the page's sides, so a small change of width shows more of it. */
const SPILL = 34;
const HAND = 26;
const HAND_SPEED = 620;
const SETTLE_STEPS = 420;
/** How fast a capsule from the machine falls at most, so that an eye can follow it. */
const FALL = 265;
/** How far its landing is felt, and how hard. */
const JOLT_REACH = 74;
const JOLT = 190;
/** How much higher the heap is where the machine has dropped its capsules, and how steep. */
const MOUND = 0.34;
const SLOPE = 0.62;

/** Where each of the machine's capsules comes down, in capsule radii from the hatch. */
const SPREAD = [0, 2.8, -2.8, 5.2, -5.4] as const;

export function makeClosingScene(first: Layout, won: readonly Look[]): Scene {
  const random = seeded(300);
  const dispense = makeDispenser(random, 3, TOYS.length);
  const world: World = { balls: [], solids: [] };
  const { balls } = world;
  let layout = first;
  let slide = 0;
  let hand: (Pointer & { readonly vx: number; readonly vy: number }) | null = null;
  let grown = 0;
  /** How many capsules the machine has dropped here. */
  let dropped = 0;
  /** The capsule on its way down from the machine. */
  let falling: { readonly ball: Ball; readonly aim: number } | null = null;
  const prizes = makePrizes(() => layout.height);

  const narrow = layout.width < 320;
  const sizes = narrow ? [12, 14, 16, 18] : [14, 16, 18, 21, 21];
  const wordsEnd = Math.max(0, ...layout.words.map((box) => box.bottom));
  const room = layout.height - wordsEnd;
  const height = room * 0.96;
  /** The heap is low under the words and climbs to the page's sides. */
  const heapTop = (at: number) => {
    const low = narrow ? 0.64 : 0.5;
    return height * (low + (1 - low) * (Math.abs(at - 0.5) * 2) ** 2);
  };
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

  /** The room beside the words under the machine, or null where they fill the page. */
  const laneFor = (radius: number) => {
    const lane = laneBeside(layout.words, -1, layout.width, 12 + radius);
    return lane.to - lane.from > radius ? lane : null;
  };

  const pour = () => {
    const width = layout.width + SPILL * 2;
    const { hatch } = layout;
    const under = (x: number) => heapTop((x + SPILL) / width);
    // With no lane beside the words, the mound stays under them.
    const highest = laneFor(40) ? layout.height * MOUND : room - 58 - under(hatch ?? 0);
    const peak = hatch === null ? 0 : highest;
    const top = (x: number) => under(x) + Math.max(0, peak - Math.abs(x - (hatch ?? 0)) * SLOPE);
    let area = 0;
    for (let at = 0; at < 1; at += 0.02) area += top(at * width - SPILL) * width * 0.02;
    let y = layout.height;
    while (area > 0) {
      y -= 40;
      for (let x = -SPILL + 22; x < layout.width + SPILL - 20 && area > 0; x += 43) {
        if (y < layout.height - top(x) * 1.25 - 60) continue;
        const radius = size();
        area -= Math.PI * radius * radius * 1.2;
        balls.push(dispense(radius, x + (random() - 0.5) * 3, y, (random() - 0.5) * 2.4));
      }
      if (y < layout.height - height * 3) break;
    }
    settleAll();
  };

  /** A capsule lands with weight: what lies around it jumps. */
  const jolt = (ball: Ball) => {
    for (const other of balls) {
      const dx = other.x - ball.x;
      const away = Math.hypot(dx, other.y - ball.y);
      if (other === ball || away > JOLT_REACH) continue;
      const share = 1 - away / JOLT_REACH;
      wake(other);
      other.vy -= JOLT * share;
      other.vx += JOLT * 0.6 * share * Math.sign(dx);
    }
  };

  const hasLanded = (ball: Ball) =>
    ball.y + ball.radius > layout.height - 1 ||
    balls.some(
      (other) =>
        other !== ball &&
        Math.hypot(other.x - ball.x, other.y - ball.y) < other.radius + ball.radius + 1,
    );

  /** Slows the fall and steers it past the words. */
  const guide = () => {
    if (!falling) return;
    const { ball, aim } = falling;
    if (hasLanded(ball)) {
      falling = null;
      prizes.land(ball);
      jolt(ball);
      return;
    }
    ball.vy = Math.min(FALL, ball.vy);
    ball.vx += ((aim - ball.x) * 60 - ball.vx * 13) * STEP;
  };

  /** Where a capsule dropped here would come to lie. */
  const surfaceAt = (x: number, radius: number) =>
    balls.reduce((y, other) => {
      const reach = other.radius + radius;
      const dx = other.x - x;
      return Math.abs(dx) < reach ? Math.min(y, other.y - Math.sqrt(reach * reach - dx * dx)) : y;
    }, layout.height - radius);

  /** Beside the capsules that came before it, and never under the words when it can be helped. */
  const aimFor = (radius: number, hatch: number) => {
    const aim = Math.max(radius, hatch + (SPREAD[dropped % SPREAD.length] ?? 0) * radius);
    dropped += 1;
    const lane = laneFor(radius);
    return lane && hatch < lane.to ? Math.min(lane.to - radius, aim) : aim;
  };

  const place = (look: Look) => {
    const x = aimFor(look.radius, layout.hatch ?? layout.width / 2);
    const ball = makeBall(look, x, surfaceAt(x, look.radius), 0);
    balls.push(ball);
    prizes.add(ball);
  };

  const settleAll = () => {
    for (let i = 0; i < SETTLE_STEPS && isAwake(world); i++) step(world);
    for (const ball of balls) settle(ball);
  };

  setSolids();
  pour();
  for (const look of won) place(look);
  settleAll();

  return {
    get balls() {
      return balls.filter((ball) => !prizes.isOpened(ball));
    },
    step() {
      guide();
      grown = Math.min(1, grown + STEP * 5);
      step(world);
      for (const ball of balls) if (!ball.asleep && ball !== falling?.ball) holdDown(ball);
      prizes.step();
      if (hand) hand = { ...hand, vx: hand.vx * 0.86, vy: hand.vy * 0.86 };
    },
    busy: () => prizes.busy() || isAwake(world),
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
    prizes,
    heap: {
      receive(look, { x, y, angle }) {
        const ball = makeBall(look, x, y, angle);
        ball.spin = -2.5;
        balls.push(ball);
        falling = { ball, aim: aimFor(look.radius, x) };
        return prizes.follow(ball, () => ball);
      },
      place(look) {
        place(look);
        settleAll();
      },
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
