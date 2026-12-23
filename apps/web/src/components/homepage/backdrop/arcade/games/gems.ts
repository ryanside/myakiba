import { box, seeded } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";
import { TALL } from "./game";

const COLORS = [
  ["#ff3b4e", "#ffb3ba"],
  ["#22c55e", "#b6f5cb"],
  ["#2f8cff", "#bcdcff"],
  ["#ffd21f", "#fff3b0"],
] as const;
const COLUMNS = 6;
const ROWS = 8;
const CELL = 4;
const LEFT = 2;
const TOP = 2;

type Gem = number | undefined;
type Pair = { readonly column: number; y: number; readonly gems: readonly [number, number] };

/** Pairs of gems drop into a well, and four that touch go away. */
export class Gems implements Game {
  readonly #random: () => number;
  readonly #well: Gem[][] = Array.from({ length: COLUMNS }, () => []);
  #pair: Pair;
  /** Gems about to go, and for how long they still show. */
  #leaving: readonly string[] = [];
  #pause = 0;

  constructor(seed: number) {
    this.#random = seeded(seed);
    for (const column of this.#well) {
      const filled = 2 + Math.floor(this.#random() * 3);
      for (let i = 0; i < filled; i++) column.push(this.#gem());
    }
    this.#pair = this.#next();
  }

  #gem = () => Math.floor(this.#random() * COLORS.length);

  #next(): Pair {
    const gems = [this.#gem(), this.#gem()] as const;
    const scores = this.#well.map((stack, column) => {
      const same = stack.at(-1) === gems[0] ? 3 : 0;
      return { column, score: same - stack.length + this.#random() };
    });
    const best = scores.reduce((left, right) => (left.score > right.score ? left : right));
    return { column: best.column, y: -2, gems };
  }

  tick(seconds: number): void {
    if (this.#pause > 0) {
      this.#pause -= seconds;
      if (this.#pause <= 0) this.#clear();
      return;
    }
    const stack = this.#well[this.#pair.column];
    if (!stack) return;
    this.#pair.y += seconds * 5;
    if (this.#pair.y < ROWS - stack.length - 2) return;
    stack.push(...this.#pair.gems);
    this.#pair = this.#next();
    this.#look();
    if (this.#well.some((column) => column.length > ROWS - 2)) {
      for (const column of this.#well) column.splice(0, 3);
    }
  }

  #look() {
    const seen = new Set<string>();
    const leaving: string[] = [];
    for (const [x, column] of this.#well.entries()) {
      for (const [y, gem] of column.entries()) {
        const group = this.#touching(x, y, gem, seen);
        if (group.length >= 4) leaving.push(...group);
      }
    }
    this.#leaving = leaving;
    if (leaving.length > 0) this.#pause = 0.5;
  }

  #touching(x: number, y: number, gem: Gem, seen: Set<string>): readonly string[] {
    const key = `${x} ${y}`;
    if (gem === undefined || seen.has(key) || this.#well[x]?.[y] !== gem) return [];
    seen.add(key);
    return [
      key,
      ...this.#touching(x + 1, y, gem, seen),
      ...this.#touching(x - 1, y, gem, seen),
      ...this.#touching(x, y + 1, gem, seen),
      ...this.#touching(x, y - 1, gem, seen),
    ];
  }

  #clear() {
    for (const [x, column] of this.#well.entries()) {
      const kept = column.filter((_, y) => !this.#leaving.includes(`${x} ${y}`));
      column.splice(0, column.length, ...kept);
    }
    this.#leaving = [];
    this.#look();
  }

  draw(pen: Pen): void {
    const { width, height } = TALL;
    box(pen, "#ff9a1f", 0, 0, width, height);
    box(pen, "#ffd27a", 0, 0, width, 1);
    box(pen, "#20130a", LEFT - 1, TOP - 1, COLUMNS * CELL + 2, ROWS * CELL + 2);
    for (const [x, column] of this.#well.entries()) {
      for (const [y, gem] of column.entries()) {
        const bright = this.#leaving.includes(`${x} ${y}`);
        this.#drawGem(pen, x, ROWS - 1 - y, gem, bright);
      }
    }
    const { column, y, gems } = this.#pair;
    this.#drawGem(pen, column, y + 1, gems[0], false);
    this.#drawGem(pen, column, y, gems[1], false);
  }

  #drawGem(pen: Pen, column: number, row: number, gem: Gem, bright: boolean) {
    const color = gem === undefined ? undefined : COLORS[gem];
    if (!color || row < -0.5) return;
    const x = LEFT + column * CELL;
    const y = Math.round(TOP + row * CELL);
    box(pen, bright ? "#ffffff" : color[0], x, y, CELL - 1, CELL - 1);
    box(pen, color[1], x, y, 1, 1);
  }
}
