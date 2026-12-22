import { box, seeded, stamp } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";
import { WIDE } from "./game";

const STAND = ["..HH.", "..SS.", "BWWW.", "WWWSS", ".WWS.", ".KKK.", ".W.W.", "WW.WW"] as const;
const PUNCH = [
  ".HH...",
  ".SS...",
  "BWWW..",
  "WWWSSS",
  ".WW...",
  ".KKK..",
  "WW.WW.",
  "W...WW",
] as const;
const KICK = [
  "HH....",
  "SS....",
  "BWW...",
  "WWWW..",
  ".WWWWW",
  ".KW...",
  ".W....",
  ".WW...",
] as const;

/** The row the fighters stand on, above the head of whoever plays. */
const GROUND = 21;

type Side = {
  x: number;
  move: "stand" | "punch" | "kick";
  until: number;
  jump: number;
  health: number;
};

const fresh = (x: number): Side => ({ x, move: "stand", until: 0, jump: 0, health: 13 });
const INKS = [
  { H: "#5a2b10", S: "#ffc896", W: "#ffffff", B: "#ff2e2e", K: "#141414" },
  { H: "#ffd21f", S: "#ffc896", W: "#2456e6", B: "#ffd21f", K: "#ffffff" },
] as const;

/** Two fighters trade blows in front of the evening sun. */
export class Fighter implements Game {
  readonly #random: () => number;
  #sides: readonly [Side, Side] = [fresh(8), fresh(23)];
  #time = 0;
  #over = 0;

  constructor(seed: number) {
    this.#random = seeded(seed);
  }

  tick(seconds: number): void {
    this.#time += seconds;
    if (this.#over > 0) {
      this.#over -= seconds;
      if (this.#over <= 0) this.#sides = [fresh(8), fresh(23)];
      return;
    }
    for (const [i, side] of this.#sides.entries()) {
      const other = this.#sides[1 - i];
      if (other) this.#play(side, other, i === 0 ? 1 : -1, seconds);
    }
  }

  #play(side: Side, other: Side, ahead: 1 | -1, seconds: number) {
    side.jump = Math.max(0, side.jump - seconds * 1.6);
    const gap = Math.abs(other.x - side.x);
    if (this.#time < side.until) return;
    side.move = "stand";
    if (gap > 7) side.x += ahead * seconds * 9;
    if (gap < 4) side.x -= ahead * seconds * 14;
    const luck = this.#random();
    if (gap <= 8 && luck < seconds * 2.4) {
      side.move = luck < seconds * 1.2 ? "punch" : "kick";
      side.until = this.#time + 0.24;
      other.x += ahead * 1.6;
      other.health = Math.max(0, other.health - 0.9);
      if (other.health === 0) this.#over = 2.4;
    } else if (luck > 1 - seconds * 0.5) {
      side.jump = 1;
      side.x -= ahead * 3;
    }
    side.x = Math.min(WIDE.width - 6, Math.max(6, side.x));
  }

  draw(pen: Pen): void {
    const { width, height } = WIDE;
    box(pen, "#ff7a2f", 0, 0, width, height);
    box(pen, "#ffa62e", 0, 8, width, 5);
    box(pen, "#ffd25a", 0, 13, width, 5);
    box(pen, "#fff3b8", 15, 8, 8, 8);
    box(pen, "#fff3b8", 14, 9, 10, 6);
    for (const [x, h] of [
      [0, 6],
      [4, 9],
      [8, 4],
      [27, 5],
      [30, 10],
      [34, 7],
    ] as const) {
      box(pen, "#c2362b", x, 18 - h, 4, h);
    }
    box(pen, "#7b2a4d", 0, 18, width, 10);
    box(pen, "#a83a57", 0, 18, width, 1);
    for (const [i, side] of this.#sides.entries()) this.#drawSide(pen, side, i);
    for (const [i, side] of this.#sides.entries()) {
      const left = i === 0 ? 2 : 20;
      const full = Math.ceil(side.health);
      box(pen, "#141414", left - 1, 1, 16, 4);
      box(pen, "#c4122f", left, 2, 14, 2);
      box(pen, "#ffe14d", i === 0 ? left + 14 - full : left, 2, full, 2);
    }
  }

  #drawSide(pen: Pen, { x, move, jump, health }: Side, i: number) {
    const inks = INKS[i] ?? INKS[0];
    const rise = Math.round(Math.sin(jump * Math.PI) * 6);
    const floor = GROUND - rise;
    if (health === 0) {
      box(pen, inks.W, Math.round(x) - 4, floor - 2, 6, 2);
      box(pen, inks.H, Math.round(x) + 2, floor - 2, 2, 2);
      return;
    }
    const rows = { stand: STAND, punch: PUNCH, kick: KICK }[move];
    pen.save();
    pen.translate(Math.round(x), floor - rows.length);
    if (i === 1) pen.scale(-1, 1);
    stamp(pen, rows, inks, -3, 0);
    pen.restore();
  }
}
