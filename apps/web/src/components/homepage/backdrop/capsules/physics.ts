import type { Look } from "./sprite";

/** A round body. Lengths are canvas pixels, time is seconds, and a positive angle is clockwise. */
export type Ball = {
  readonly look: Look;
  readonly radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** A steady sideways pull, for a ball on its way out. */
  drift: number;
  asleep: boolean;
  /** Its speed, evened out over a few steps, so a jolt in a settled heap doesn't count as moving. */
  bustle: number;
  quiet: number;
};

/** Where a ball presses into something fixed: the way out, how deep, and how fast that thing moves. */
type Touch = {
  readonly nx: number;
  readonly ny: number;
  readonly depth: number;
  readonly vx?: number;
  readonly vy?: number;
};

export type Solid = (ball: Ball) => Touch | null;

export type World = {
  readonly balls: Ball[];
  solids: readonly Solid[];
};

type Contact = {
  readonly a: Ball;
  readonly b: Ball | null;
  readonly nx: number;
  readonly ny: number;
  readonly depth: number;
  readonly startX: number;
  readonly startY: number;
  readonly vx: number;
  readonly vy: number;
  readonly bounce: number;
  push: number;
  drag: number;
};

export const STEP = 1 / 120;
export const GRAVITY = 1050;

const ITERATIONS = 10;
const UNTANGLES = 4;
const RESTITUTION = 0.42;
const FRICTION = 0.5;
const INERTIA = 0.5;
/** The coloured half is the heavy one, so a ball rocks back towards it. */
const RIGHTING = 15;
const BOUNCE_SPEED = 34;
const WAKE_SPEED = 20;
const SLEEP_SPEED = 9;
const SLEEP_AFTER = 0.35;
const SLOP = 0.12;

export function makeBall(look: Look, x: number, y: number, angle: number): Ball {
  const still = { vx: 0, vy: 0, spin: 0, drift: 0, asleep: false, bustle: 40, quiet: 0 };
  return { look, radius: look.radius, x, y, angle, ...still };
}

export function wake(ball: Ball): void {
  if (ball.asleep) ball.bustle = SLEEP_SPEED;
  ball.asleep = false;
  ball.quiet = 0;
}

export function settle(ball: Ball): void {
  ball.asleep = true;
  ball.bustle = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.spin = 0;
}

const weightOf = (ball: Ball) => ball.radius * ball.radius;
const inverse = (ball: Ball | null) => (ball === null || ball.asleep ? 0 : 1 / weightOf(ball));

/** Visits each pair of balls that could touch, once. */
function eachNearPair(balls: readonly Ball[], visit: (a: Ball, b: Ball) => void): void {
  const sorted = balls.toSorted((a, b) => a.x - a.radius - (b.x - b.radius));
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (!a) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (!b || b.x - b.radius > a.x + a.radius + 1) break;
      if (a.asleep && b.asleep) continue;
      if (Math.abs(a.y - b.y) <= a.radius + b.radius + 1) visit(a, b);
    }
  }
}

function meet(a: Ball, b: Ball | null, touch: Touch): Contact {
  const vx = touch.vx ?? 0;
  const vy = touch.vy ?? 0;
  const closing = (a.vx - (b?.vx ?? vx)) * touch.nx + (a.vy - (b?.vy ?? vy)) * touch.ny;
  const bounce = closing < -BOUNCE_SPEED ? -closing * RESTITUTION : 0;
  const startX = a.x - (b?.x ?? 0);
  const startY = a.y - (b?.y ?? 0);
  const { nx, ny, depth } = touch;
  return { a, b, nx, ny, depth, startX, startY, vx, vy, bounce, push: 0, drag: 0 };
}

function findContacts({ balls, solids }: World): Contact[] {
  const contacts: Contact[] = [];
  eachNearPair(balls, (a, b) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const gap = Math.hypot(dx, dy) || 0.01;
    const depth = a.radius + b.radius - gap;
    if (depth < -1) return;
    if (Math.max(a.bustle, b.bustle) > WAKE_SPEED) {
      if (a.asleep) wake(a);
      if (b.asleep) wake(b);
    }
    if (depth > 0) contacts.push(meet(a, b, { nx: dx / gap, ny: dy / gap, depth }));
  });
  for (const ball of balls) {
    if (ball.asleep) continue;
    for (const solid of solids) {
      const touch = solid(ball);
      if (touch && touch.depth > 0) contacts.push(meet(ball, null, touch));
    }
  }
  return contacts;
}

function applyImpulse(ball: Ball, px: number, py: number, armX: number, armY: number): void {
  const share = inverse(ball);
  ball.vx += px * share;
  ball.vy += py * share;
  ball.spin += ((armX * py - armY * px) * share) / (INERTIA * weightOf(ball));
}

function solve(contact: Contact): void {
  const { a, b, nx, ny } = contact;
  const total = inverse(a) + inverse(b);
  if (total === 0) return;
  const surface = a.vx * -ny + a.vy * nx - a.spin * a.radius;
  const other = b ? b.vx * -ny + b.vy * nx + b.spin * b.radius : contact.vx * -ny + contact.vy * nx;
  const closing = (a.vx - (b?.vx ?? contact.vx)) * nx + (a.vy - (b?.vy ?? contact.vy)) * ny;

  const push = Math.max(0, contact.push + (contact.bounce - closing) / total);
  const grip = FRICTION * push;
  const wanted = contact.drag - (surface - other) / (total * (1 + 1 / INERTIA));
  const drag = Math.min(grip, Math.max(-grip, wanted));
  const along = push - contact.push;
  const side = drag - contact.drag;
  contact.push = push;
  contact.drag = drag;

  const px = nx * along - ny * side;
  const py = ny * along + nx * side;
  applyImpulse(a, px, py, -nx * a.radius, -ny * a.radius);
  if (b) applyImpulse(b, -px, -py, nx * b.radius, ny * b.radius);
}

/** Eases two bodies apart by what is left of their overlap. */
function separate({ a, b, nx, ny, depth, startX, startY }: Contact): void {
  const total = inverse(a) + inverse(b);
  const moved = (a.x - (b?.x ?? 0) - startX) * nx + (a.y - (b?.y ?? 0) - startY) * ny;
  const left = depth - moved - SLOP;
  if (total === 0 || left <= 0) return;
  const move = (0.4 * left) / total;
  a.x += nx * move * inverse(a);
  a.y += ny * move * inverse(a);
  if (!b) return;
  b.x -= nx * move * inverse(b);
  b.y -= ny * move * inverse(b);
}

function rest(ball: Ball, touching: boolean): void {
  if (touching) {
    ball.spin *= 1 - 2.6 * STEP;
    ball.spin -= Math.sign(ball.spin) * Math.min(Math.abs(ball.spin), 1.2 * STEP);
  }
  const speed = Math.hypot(ball.vx, ball.vy) + Math.abs(ball.spin) * ball.radius * 0.5;
  ball.bustle += (speed - ball.bustle) * 0.12;
  if (!touching || ball.bustle > SLEEP_SPEED || ball.drift !== 0) {
    ball.quiet = 0;
    return;
  }
  ball.quiet += STEP;
  if (ball.quiet < SLEEP_AFTER) return;
  settle(ball);
}

/** Moves the world on by one fixed step. */
export function step(world: World): void {
  for (const ball of world.balls) {
    if (ball.asleep) continue;
    ball.vy += GRAVITY * STEP;
    ball.vx += ball.drift * STEP;
    if (ball.drift === 0) ball.spin -= Math.sin(ball.angle) * RIGHTING * STEP;
  }
  const contacts = findContacts(world);
  for (let i = 0; i < ITERATIONS; i++) for (const contact of contacts) solve(contact);
  const touching = new Set<Ball>();
  for (const contact of contacts) {
    touching.add(contact.a);
    if (contact.b) touching.add(contact.b);
  }
  for (let i = 0; i < UNTANGLES; i++) for (const contact of contacts) separate(contact);
  for (const ball of world.balls) {
    if (ball.asleep) continue;
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    ball.angle += ball.spin * STEP;
    rest(ball, touching.has(ball));
  }
}

export const isAwake = (world: World) => world.balls.some((ball) => !ball.asleep);

export const floorAt =
  (y: number): Solid =>
  (ball) => ({ nx: 0, ny: -1, depth: ball.y + ball.radius - y });

export const wallAt =
  (x: number, inward: 1 | -1): Solid =>
  (ball) => ({ nx: inward, ny: 0, depth: ball.radius - (ball.x - x) * inward });
