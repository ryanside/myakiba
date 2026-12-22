import { STEP, isAwake, settle, step, wake } from "../backdrop/capsules/physics";
import type { Ball, Solid, World } from "../backdrop/capsules/physics";
import type { Paper } from "../backdrop/capsules/palette";
import { makeDispenser, seeded } from "../backdrop/capsules/scene";
import type { Box } from "../backdrop/capsules/scene";
import type { Look } from "../backdrop/capsules/sprite";
import { stampCapsule } from "../backdrop/capsules/surface";
import type { Sprite } from "../backdrop/capsules/surface";
import { TOYS } from "../backdrop/capsules/toys";
import { GLASS_ROUND } from "./body-art";

const SIZES = [15, 13, 16, 14] as const;
const SETTLE_STEPS = 600;
const SHAKE = 120;
/** How fast a capsule goes down into the works. */
const SINK = 190;

/** Keeps a capsule in the window: its floor, its sides and the round corners between them. */
const windowSolid =
  (glass: Box): Solid =>
  (ball) => {
    const reach = GLASS_ROUND + 2;
    const x = Math.min(glass.right - reach, Math.max(glass.left + reach, ball.x));
    const y = Math.min(glass.bottom - reach, ball.y);
    const dx = ball.x - x;
    const dy = ball.y - y;
    const away = Math.hypot(dx, dy);
    if (away === 0) return null;
    return { nx: -dx / away, ny: -dy / away, depth: away + ball.radius - reach };
  };

/** The capsules behind the glass, of which each turn takes one. */
export function makeStock(glass: Box, spent: number) {
  const random = seeded(6);
  const dispense = makeDispenser(random, 0, TOYS.length);
  const world: World = { balls: [], solids: [windowSolid(glass)] };
  const { balls } = world;
  let leaving: Ball | null = null;

  const settleAll = () => {
    for (let i = 0; i < SETTLE_STEPS && isAwake(world); i++) step(world);
    for (const ball of balls) settle(ball);
  };

  const fill = () => {
    let room = (glass.right - glass.left) * (glass.bottom - glass.top) * 1.12;
    for (let y = glass.bottom - 18; room > 0; y -= 31) {
      for (let x = glass.left + 18; x < glass.right - 15 && room > 0; x += 31) {
        const radius = SIZES[Math.floor(random() * SIZES.length)] ?? 14;
        balls.push(dispense(radius, x + random() * 2, y, (random() - 0.5) * 2.2));
        room -= Math.PI * radius * radius * 1.16;
      }
    }
    balls.splice(balls.length - spent);
    settleAll();
  };

  fill();

  return {
    settle: settleAll,
    busy: () => leaving !== null || isAwake(world),
    /** The capsules that could come out next, by chance. */
    offers: (): readonly Look[] =>
      balls
        .filter((ball) => ball.y > glass.bottom - 34)
        .map(({ look }) => ({ look, chance: Math.random() }))
        .toSorted((a, b) => a.chance - b.chance)
        .map(({ look }) => look),
    shake() {
      for (const ball of balls) {
        wake(ball);
        ball.vy -= SHAKE * (0.4 + random() * 0.6);
        ball.vx += (random() - 0.5) * SHAKE;
      }
    },
    /** Lets one capsule down into the works. */
    release(look: Look) {
      const at = balls.findIndex((ball) => ball.look === look);
      const ball = balls[at === -1 ? 0 : at];
      if (!ball) return;
      balls.splice(balls.indexOf(ball), 1);
      for (const other of balls) wake(other);
      leaving = ball;
    },
    step() {
      step(world);
      if (!leaving) return;
      leaving.y += SINK * STEP;
      if (leaving.y - leaving.radius > glass.bottom) leaving = null;
    },
    paint(to: Sprite, paper: Paper) {
      if (leaving) stampCapsule(to, leaving.look, leaving, paper);
      for (const ball of balls) stampCapsule(to, ball.look, ball, paper);
    },
  };
}
