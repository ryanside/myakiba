import { box, stamp } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";
import { WIDE } from "./game";

const CAR = ["..RRRRR..", ".RKKKKKR.", "RRRRRRRRR", "RYRWWWRYR", "KKRRRRRKK", "KK.....KK"] as const;
const INKS = { R: "#ff2e3a", K: "#141414", Y: "#ffe14d", W: "#ffffff" } as const;
const SKY = 11;

/** A red car follows a winding road to the sea. */
export class Racer implements Game {
  #time: number;

  constructor(seed: number) {
    this.#time = seed * 3;
  }

  tick(seconds: number): void {
    this.#time += seconds;
  }

  draw(pen: Pen): void {
    const { width, height } = WIDE;
    const time = this.#time;
    const bend = Math.sin(time * 0.5) * 9;
    box(pen, "#48c4ff", 0, 0, width, SKY);
    box(pen, "#a5e6ff", 0, SKY - 4, width, 3);
    for (const [at, y, w] of [
      [4, 2, 7],
      [24, 4, 9],
    ] as const) {
      const x = Math.round(at - bend * 0.5);
      box(pen, "#ffffff", x, y, w, 1);
      box(pen, "#ffffff", x + 1, y - 1, w - 3, 1);
    }
    box(pen, "#1f78d8", 0, SKY - 1, width, 1);
    for (let y = SKY; y < height; y++) {
      const near = (y - SKY + 1) / (height - SKY);
      const stripe = Math.floor(6 / near + time * 9) % 2 === 0;
      const middle = width / 2 + bend * (1 - near) ** 2;
      const half = 2 + near * 15;
      box(pen, stripe ? "#2fbf4a" : "#27a640", 0, y, width, 1);
      box(
        pen,
        stripe ? "#ffffff" : "#ff3b4e",
        Math.round(middle - half) - 1,
        y,
        Math.round(half * 2) + 2,
        1,
      );
      box(pen, "#5b5f6b", Math.round(middle - half), y, Math.round(half * 2), 1);
      if (stripe) box(pen, "#ffffff", Math.round(middle), y, 1, 1);
    }
    stamp(pen, CAR, INKS, Math.round(width / 2 - 4 - bend * 0.35), height - 8);
  }
}
