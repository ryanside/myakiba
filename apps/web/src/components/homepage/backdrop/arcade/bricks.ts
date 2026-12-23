import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { SCREEN } from "./cabinet";

const COLORS = ["#ff3b4e", "#ffd21f", "#2fd16b"] as const;
const COLUMNS = 6;
const TOP = 3;
const BAT = SCREEN.height - 4;
/** Ways the bat sends the ball off, one after the other. */
const TURNS = [2, -1, 1, -2] as const;
/** So many bricks are gone at a time. The first one gone then comes back. */
const HOLES = 6;

/** A ball that takes bricks out of a wall, one short step at a time. */
export class Bricks {
  #gone: readonly number[] = [1, 8, 13, 14, 16];
  #ball = { x: 23, y: 14, dx: 2, dy: -2 };
  #bat = 16;
  #turn = 0;

  step(): void {
    const ball = this.#ball;
    ball.x += ball.dx;
    ball.y += ball.dy;
    if (ball.x < 1 || ball.x > SCREEN.width - 3) {
      ball.dx = -ball.dx;
      ball.x += ball.dx * 2;
    }
    if (ball.y < 1) ball.dy = 2;
    if (ball.y >= BAT - 2) {
      ball.dy = -2;
      ball.dx = TURNS[this.#turn % TURNS.length] ?? 2;
      this.#turn += 1;
    }
    this.#bat += Math.max(-2, Math.min(2, ball.x - this.#bat));
    this.#hit(Math.floor((ball.y - TOP) / 3), Math.floor(ball.x / 5));
  }

  #hit(row: number, column: number) {
    const brick = row * COLUMNS + column;
    if (row < 0 || row >= COLORS.length || this.#gone.includes(brick)) return;
    this.#gone = [...this.#gone, brick].slice(-HOLES);
    this.#ball.dy = -this.#ball.dy;
  }

  draw(pen: Pen): void {
    box(pen, "#101010", 0, 0, SCREEN.width, SCREEN.height);
    for (const [row, color] of COLORS.entries()) {
      for (let column = 0; column < COLUMNS; column++) {
        if (this.#gone.includes(row * COLUMNS + column)) continue;
        box(pen, color, 1 + column * 5, TOP + row * 3, 4, 2);
      }
    }
    box(pen, "#ffffff", this.#ball.x, this.#ball.y, 2, 2);
    box(pen, "#ffffff", this.#bat - 3, BAT, 7, 1);
  }
}
