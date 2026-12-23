import { box, seeded } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import { write } from "../font";
import type { Game } from "./game";
import { WIDE } from "./game";

type Entry = { name: string; color: string; score: number; shown: number };

const PLAYERS = [
  ["AKI", "#ffe14d"],
  ["YUI", "#ff6fae"],
  ["KEN", "#4de3ff"],
  ["MEI", "#7dff8a"],
  ["RIN", "#ffb35c"],
] as const;
const ROW = 6;

/** The table of high scores. Every few seconds someone plays again and climbs it. */
export class Ranking implements Game {
  readonly #random: () => number;
  readonly #entries: Entry[];
  #next = 2.5;

  constructor(seed: number) {
    const random = seeded(seed);
    this.#random = random;
    this.#entries = PLAYERS.map(([name, color], i) => {
      const score = 9400 - i * 900 - Math.floor(random() * 500);
      return { name, color, score, shown: i };
    });
  }

  tick(seconds: number): void {
    this.#next -= seconds;
    if (this.#next <= 0) this.#play();
    const order = this.#entries.toSorted((left, right) => right.score - left.score);
    for (const [place, entry] of order.entries()) {
      entry.shown +=
        Math.sign(place - entry.shown) * Math.min(Math.abs(place - entry.shown), seconds * 2.4);
    }
  }

  /** Puts the visitor in the last place, from where they climb to the first. */
  enter(): void {
    const order = this.#entries.toSorted((left, right) => right.score - left.score);
    const you = order.find(({ name }) => name === "YOU") ?? order.at(-1);
    const top = order[0];
    if (!you || !top) return;
    you.name = "YOU";
    you.color = "#ffffff";
    you.score = Math.min(9999, top.score + 77);
    this.#next = 6;
  }

  #play() {
    this.#next = 3 + this.#random() * 2;
    const order = this.#entries.toSorted((left, right) => right.score - left.score);
    const climber = order[2 + Math.floor(this.#random() * 3)];
    const top = order[Math.floor(this.#random() * 2)];
    if (climber && top) climber.score = top.score + 10 + Math.floor(this.#random() * 90);
    if (climber && climber.score > 9900) {
      for (const entry of this.#entries) entry.score = Math.max(1000, entry.score - 4000);
    }
  }

  draw(pen: Pen): void {
    const { width, height } = WIDE;
    box(pen, "#0c1a4a", 0, 0, width, height);
    box(pen, "#e8203a", 0, 0, width, 3);
    box(pen, "#ffffff", 11, 1, 14, 1);
    for (const { name, color, score, shown } of this.#entries) {
      const y = Math.round(5 + shown * ROW);
      write(pen, color, name, 2, y);
      write(pen, "#ffffff", String(score), 19, y);
    }
  }
}
