import { box } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";
import { WIDE } from "./game";

const COLORS = ["#ff3b4e", "#ff9a1f", "#ffe14d", "#2fd16b", "#2fa8ff"] as const;
const COLUMNS = 7;
const TOP = 3;

/** A ball eats its way up a rainbow wall. */
export class Bricks implements Game {
  readonly #gone = new Set<number>();
  #ball = { x: 14, y: 22, dx: 13, dy: -17 };
  #bat = 14;

  constructor(seed: number) {
    this.#ball.dx = 11 + (seed % 5) * 1.3;
    for (let i = 0; i < 9; i++) this.#gone.add((seed * 7 + i * 11) % (COLUMNS * 5));
  }

  tick(seconds: number): void {
    const ball = this.#ball;
    ball.x += ball.dx * seconds;
    ball.y += ball.dy * seconds;
    if (ball.x < 1 || ball.x > WIDE.width - 2) {
      ball.dx = -ball.dx;
      ball.x = Math.min(WIDE.width - 2, Math.max(1, ball.x));
    }
    if (ball.y < 1) {
      ball.dy = Math.abs(ball.dy);
      ball.y = 1;
    }
    if (ball.y > WIDE.height - 5 && ball.dy > 0) {
      ball.dy = -ball.dy;
      ball.dx += (ball.dx > 0 ? -1 : 1) * 2.2;
      if (Math.abs(ball.dx) < 6) ball.dx = ball.dx > 0 ? 17 : -17;
    }
    const target = ball.dy > 0 ? ball.x : WIDE.width / 2;
    this.#bat +=
      Math.sign(target - this.#bat) * Math.min(Math.abs(target - this.#bat), seconds * 24);
    const row = Math.floor((ball.y - TOP) / 2);
    const brick = row * COLUMNS + Math.floor((ball.x - 0.5) / 5);
    if (row >= 0 && row < COLORS.length && !this.#gone.has(brick)) {
      this.#gone.add(brick);
      ball.dy = -ball.dy;
    }
    if (this.#gone.size > COLUMNS * 4) this.#gone.clear();
  }

  draw(pen: Pen): void {
    box(pen, "#101010", 0, 0, WIDE.width, WIDE.height);
    for (const [row, color] of COLORS.entries()) {
      for (let column = 0; column < COLUMNS; column++) {
        if (this.#gone.has(row * COLUMNS + column)) continue;
        box(pen, color, 1 + column * 5, TOP + row * 2, 4, 2);
      }
    }
    box(pen, "#ffffff", Math.round(this.#ball.x), Math.round(this.#ball.y), 2, 2);
    box(pen, "#4de3ff", Math.round(this.#bat) - 3, WIDE.height - 3, 7, 2);
  }
}
