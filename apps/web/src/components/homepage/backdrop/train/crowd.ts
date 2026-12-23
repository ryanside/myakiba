import { DOOR } from "./car";
import { GOODS } from "./palette";
import type { Figure } from "./people";
import type { Pen } from "./pixels";
import type { Platform } from "./platform";
import { ARRIVE, CYCLE, DWELL, smooth } from "./timetable";
import type { Pose, Wardrobe } from "./wardrobe";

const PACE = 27;
const BOARDING = 1.5;
/** The share of boarding spent on the platform. The rest is inside the train. */
const THRESHOLD = 0.69;
/** How far below the platform's edge people stand, and walk past them. */
const LINE = 21;
const AISLE = 27;
const DOOR_HEIGHT = 26;

type Waiting = {
  readonly figure: Figure;
  /** Counted from the front of the train. */
  readonly door: number;
  readonly aside: number;
  /** Boards this many seconds after the train stops. The others wait for the next one. */
  readonly boards?: number;
};

const QUEUE: readonly Waiting[] = [
  { figure: "shopper", door: 0, aside: -15, boards: 1.6 },
  { figure: "child", door: 0, aside: 3, boards: 2.8 },
  { figure: "plush", door: 2, aside: -2, boards: 1.7 },
  { figure: "backpack", door: 2, aside: 16 },
  { figure: "tote", door: 3, aside: -17 },
  { figure: "boxed", door: 5, aside: 15 },
  { figure: "tote", door: 7, aside: -14, boards: 1.8 },
  { figure: "backpack", door: 8, aside: 15 },
];

type Alighting = {
  readonly figure: Figure;
  readonly door: number;
  readonly leaves: number;
  readonly side: 1 | -1;
};

const ALIGHTING: readonly Alighting[] = [
  { figure: "shopper", door: 1, leaves: 1.2, side: -1 },
  { figure: "boxed", door: 4, leaves: 1.5, side: -1 },
];

const goodsAt = (index: number) => GOODS[index % GOODS.length] ?? GOODS[0];

/** Draws the part of a person that shows through an open door. */
function inDoorway(pen: Pen, door: number, edge: number, draw: () => void) {
  pen.save();
  pen.beginPath();
  pen.rect(door - DOOR / 2 + 1, edge - DOOR_HEIGHT, DOOR - 2, DOOR_HEIGHT);
  pen.clip();
  draw();
  pen.restore();
}

const ELBOW = 17;

/** The nearest free place to `wanted`, clear of the columns and of people already standing. */
function findSpot(wanted: number, taken: readonly number[]): number {
  for (let away = 0; away < 48; away += 4) {
    for (const spot of [wanted - away, wanted + away]) {
      if (taken.every((other) => Math.abs(other - spot) >= ELBOW)) return spot;
    }
  }
  return wanted;
}

type Placed = Waiting & { readonly at: number; readonly spot: number };

/** The people on the platform, laid out once for its size and drawn at any moment. */
export class Crowd {
  readonly #platform: Platform;
  readonly #wardrobe: Wardrobe;
  readonly #waiting: readonly Placed[];
  readonly #alighting: readonly (Alighting & { readonly at: number })[];

  /** `doors` are the door centres of the stopped train, from its front. */
  constructor(platform: Platform, wardrobe: Wardrobe, doors: readonly number[]) {
    this.#platform = platform;
    this.#wardrobe = wardrobe;
    const taken = [...platform.columns];
    this.#waiting = QUEUE.flatMap((person) => {
      const at = doors[person.door];
      if (at === undefined || at < 0) return [];
      const spot = findSpot(at + person.aside, taken);
      taken.push(spot);
      return [{ ...person, at, spot }];
    });
    this.#alighting = ALIGHTING.flatMap((person) => {
      const at = doors[person.door];
      return at === undefined || at < 0 ? [] : [{ ...person, at }];
    });
  }

  draw(pen: Pen, time: number, round: number) {
    const { width, height } = this.#platform;
    pen.clearRect(0, 0, width, height);
    const inFront: (() => void)[] = [];
    for (const [i, person] of this.#waiting.entries()) {
      const walk = this.#drawWaiting(pen, person, i, time, round);
      if (walk) inFront.push(walk);
    }
    for (const walk of inFront) walk();
    for (const [i, person] of this.#alighting.entries()) {
      this.#drawAlighting(pen, person, goodsAt(i * 3 + 7 + round), time);
    }
  }

  get #line() {
    return this.#platform.edge + LINE;
  }

  /** Someone between the waiting line and the inside of the train, `inward` from 0 to 1. */
  #drawStep(pen: Pen, pose: Pose, door: number, from: number, inward: number) {
    const { edge } = this.#platform;
    const walk = Math.min(1, inward / THRESHOLD);
    const stepping = { ...pose, walked: inward * BOARDING * PACE };
    if (walk < 1) {
      const feet = this.#line + (edge - this.#line) * walk;
      this.#wardrobe.draw(pen, stepping, from + (door - from) * smooth(walk), feet);
      return;
    }
    const aside = ((inward - THRESHOLD) / (1 - THRESHOLD)) * DOOR * 1.1;
    inDoorway(pen, door, edge, () => this.#wardrobe.draw(pen, stepping, door + aside, edge));
  }

  /** Returns the drawing of someone still on the way, who passes in front of those who stand. */
  #drawWaiting(
    pen: Pen,
    { figure, at, spot, boards }: Placed,
    i: number,
    time: number,
    round: number,
  ): (() => void) | undefined {
    const standing = { figure, facing: "away" } as const;
    if (boards === undefined) {
      this.#wardrobe.draw(pen, { ...standing, goods: goodsAt(i) }, spot, this.#line);
      return undefined;
    }
    const comes = ARRIVE + DWELL + 1 + (i % 3) * 0.7;
    const inward = (time - ARRIVE - boards) / BOARDING;
    if (time < comes && inward >= 1) return undefined;
    const goods = goodsAt(i + 3 * (time < comes ? round : round + 1));
    if (time < comes && inward >= 0) {
      this.#drawStep(pen, { figure, goods, facing: "away" }, at, spot, inward);
      return undefined;
    }
    const { width } = this.#platform;
    const side = spot > width / 2 ? 1 : -1;
    const start = side > 0 ? width + 12 : -12;
    const walked = ((time - comes + CYCLE) % CYCLE) * PACE;
    const left = Math.abs(spot - start) - walked;
    if (left <= 0) {
      this.#wardrobe.draw(pen, { ...standing, goods }, spot, this.#line);
      return undefined;
    }
    const pose = { figure, goods, walked, facing: side > 0 ? "left" : "right" } as const;
    const feet = this.#line + Math.min(AISLE - LINE, left / 2);
    return () => this.#wardrobe.draw(pen, pose, spot + side * left, feet);
  }

  #drawAlighting(
    pen: Pen,
    { figure, at, leaves, side }: Alighting & { readonly at: number },
    goods: string,
    time: number,
  ) {
    const out = (time - ARRIVE - leaves) / BOARDING;
    if (out < 0) return;
    if (out < 1) {
      this.#drawStep(pen, { figure, goods, facing: "toward" }, at, at + side * 14, 1 - out);
      return;
    }
    const walked = (out - 1) * BOARDING * PACE;
    const feet = this.#line + Math.min(AISLE - LINE, walked / 3);
    const pose = { figure, goods, walked, facing: side > 0 ? "right" : "left" } as const;
    this.#wardrobe.draw(pen, pose, at + side * (14 + walked), feet);
  }
}
