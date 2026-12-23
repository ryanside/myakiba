import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Seat } from "./layout";

const FALL = 0.6;
const THANKS = 1.6;
/** The slot in a cabinet's door, from its top left corner. */
const SLOT = { x: 35, y: 80 } as const;
/** The coin turns as it flies: its width at each quarter. */
const TURNS = [7, 5, 2, 5] as const;

type Coin = { readonly seat: Seat; readonly x: number; readonly y: number; age: number };

/** Hundred-yen coins on their way from the visitor's hand to a machine. */
export class Coins {
  #coins: Coin[] = [];

  drop(seat: Seat, x: number, y: number): void {
    if (this.#coins.length < 6) this.#coins.push({ seat, x, y, age: 0 });
  }

  /** Returns how many coins went into a slot. */
  tick(seconds: number): number {
    let paid = 0;
    for (const coin of this.#coins) {
      const before = coin.age;
      coin.age += seconds;
      if (before < FALL && coin.age >= FALL) paid += 1;
    }
    this.#coins = this.#coins.filter(({ age }) => age < FALL + THANKS);
    return paid;
  }

  /** `top` is the row on which the cabinets begin. */
  draw(pen: Pen, top: number): void {
    for (const { seat, x, y, age } of this.#coins) {
      const flown = age / FALL;
      if (flown < 1) {
        const at = x + (seat.x + SLOT.x - x) * flown;
        const rise = Math.sin(flown * Math.PI) * 14;
        const w = TURNS[Math.floor(age * 16) % TURNS.length] ?? 7;
        drawCoin(pen, Math.round(at), Math.round(y + (top + SLOT.y - y) * flown - rise), w);
        continue;
      }
      const lamp = Math.floor((age - FALL) * 12) % 8;
      for (let i = 0; i < 8; i++) {
        box(pen, i === lamp ? "#ffffff" : "#ffd21f", seat.x + 11 + i * 4, top + 4, 3, 4);
      }
    }
  }
}

function drawCoin(pen: Pen, x: number, y: number, w: number) {
  const left = x - Math.floor(w / 2);
  box(pen, "#141414", left - 1, y - 3, w + 2, 7);
  box(pen, "#141414", left, y - 4, w, 9);
  box(pen, "#c9c9c9", left, y - 3, w, 7);
  box(pen, "#f7f7f7", left, y - 2, Math.max(1, w - 2), 4);
  if (w > 4) box(pen, "#8f8f8f", x, y - 1, 1, 3);
}
