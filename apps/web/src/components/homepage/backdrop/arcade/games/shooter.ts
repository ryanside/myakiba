import { box, seeded, stamp } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";
import { TALL } from "./game";

type Mover = { x: number; y: number; readonly dx: number; readonly dy: number };
type Island = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
type Enemy = { readonly lane: number; age: number; hits: number };

const SHIP = ["..W..", ".CWC.", "RWWWR", "R.Y.R"] as const;
const FOE = [".P.P.P.", "PPPPPPP", "POOYOOP", ".PPPPP.", "..P.P.."] as const;
const INKS = {
  W: "#ffffff",
  C: "#35c3f2",
  R: "#ff3b30",
  Y: "#ffe14d",
  P: "#ff4f93",
  O: "#7d1f4a",
} as const;
const { width, height } = TALL;

/** A small ship weaves up through rings of bullets over green islands. */
export class Shooter implements Game {
  readonly #random: () => number;
  readonly #islands: readonly Island[];
  #shots: Mover[] = [];
  #bullets: Mover[] = [];
  #sparks: { readonly x: number; readonly y: number; age: number }[] = [];
  #enemies: Enemy[] = [];
  #time = 0;
  #nextShot = 0;
  #nextEnemy = 0;
  #nextRing = 0.8;

  constructor(seed: number) {
    const random = seeded(seed);
    this.#random = random;
    this.#islands = Array.from({ length: 5 }, (_, i) => ({
      x: Math.floor(random() * 24) - 6,
      y: i * 16 + Math.floor(random() * 5),
      w: 9 + Math.floor(random() * 10),
      h: 7 + Math.floor(random() * 6),
    }));
  }

  get #ship() {
    return width / 2 + Math.sin(this.#time * 1.1) * 7 + Math.sin(this.#time * 2.7) * 3;
  }

  tick(seconds: number): void {
    this.#time += seconds;
    if (this.#time > this.#nextShot) {
      this.#nextShot = this.#time + 0.16;
      this.#shots.push({ x: this.#ship, y: height - 7, dx: 0, dy: -46 });
    }
    if (this.#time > this.#nextEnemy) {
      this.#nextEnemy = this.#time + 2.2;
      this.#enemies.push({ lane: 7 + this.#random() * 14, age: 0, hits: 0 });
    }
    for (const enemy of this.#enemies) enemy.age += seconds;
    if (this.#time > this.#nextRing) this.#ring();
    this.#shots = this.#fly(this.#shots, seconds).filter((shot) => !this.#hit(shot));
    this.#bullets = this.#fly(this.#bullets, seconds);
    this.#enemies = this.#enemies.filter(({ hits, age }) => hits < 7 && age < 9);
    for (const spark of this.#sparks) spark.age += seconds;
    this.#sparks = this.#sparks.filter(({ age }) => age < 0.5);
  }

  #ring() {
    this.#nextRing = this.#time + 1.3;
    const foe = this.#enemies[0];
    if (!foe) return;
    const [x, y] = this.#where(foe);
    for (let i = 0; i < 9; i++) {
      const turn = (i / 9) * Math.PI * 2 + this.#time;
      this.#bullets.push({ x, y, dx: Math.cos(turn) * 9, dy: Math.sin(turn) * 9 + 3 });
    }
  }

  #where({ lane, age }: Enemy): readonly [x: number, y: number] {
    return [lane + Math.sin(age * 1.6) * 4, Math.min(8, age * 9 - 3) + age * 0.6];
  }

  #hit(shot: Mover): boolean {
    for (const enemy of this.#enemies) {
      const [x, y] = this.#where(enemy);
      if (Math.abs(shot.x - x) > 4 || Math.abs(shot.y - y) > 3) continue;
      enemy.hits += 1;
      if (enemy.hits >= 7) this.#sparks.push({ x, y, age: 0 });
      return true;
    }
    return false;
  }

  #fly(movers: readonly Mover[], seconds: number): Mover[] {
    return movers
      .map(({ x, y, dx, dy }) => ({ x: x + dx * seconds, y: y + dy * seconds, dx, dy }))
      .filter(({ x, y }) => x > -2 && y > -3 && x < width + 2 && y < height + 2);
  }

  draw(pen: Pen): void {
    box(pen, "#0a7f86", 0, 0, width, height);
    for (const { x, y, w, h } of this.#islands) {
      const top = Math.floor((y + this.#time * 9) % 80) - 20;
      box(pen, "#e9d38a", x, top, w, h + 1);
      box(pen, "#e9d38a", x + 2, top - 1, w - 4, h + 3);
      box(pen, "#2fae4a", x + 1, top + 1, w - 2, h - 2);
      box(pen, "#1f8a3a", x + 3, top + 3, w - 6, h - 5);
    }
    for (const { x, y } of this.#shots) box(pen, "#9dfcff", Math.round(x), Math.round(y), 1, 3);
    for (const foe of this.#enemies) {
      const [x, y] = this.#where(foe);
      stamp(pen, FOE, INKS, Math.round(x) - 3, Math.round(y) - 2);
    }
    for (const { x, y } of this.#bullets) {
      box(pen, "#ff5aa8", Math.round(x), Math.round(y), 2, 2);
      box(pen, "#ffe8f3", Math.round(x), Math.round(y), 1, 1);
    }
    for (const { x, y, age } of this.#sparks) {
      const reach = Math.round(1 + age * 9);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.7, 0.7],
        [-0.7, 0.7],
        [0.7, -0.7],
        [-0.7, -0.7],
      ] as const) {
        const color = age < 0.25 ? "#ffe14d" : "#ff8a1c";
        box(pen, color, Math.round(x + dx * reach), Math.round(y + dy * reach), 2, 2);
      }
    }
    stamp(pen, SHIP, INKS, Math.round(this.#ship) - 2, height - 6);
    for (let life = 0; life < 3; life++) box(pen, "#ffe14d", 1 + life * 2, 1, 1, 2);
    box(pen, "#ffffff", 16, 1, 11, 1);
  }
}
