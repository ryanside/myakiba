import {
  BODY,
  CAR,
  DOOR,
  TRAIN_HEIGHT,
  doorsOf,
  drawCar,
  drawDoor,
  drawGangway,
  drawPane,
  panesOf,
} from "./car";
import type { CarPlan, Pane } from "./car";
import type { Palette } from "./palette";
import { seeded, sheet } from "./pixels";
import type { Pen } from "./pixels";
import { seatRiders } from "./riders";

const CARS = 10;
const PANTOGRAPHS = new Set([2, 5, 8]);
export const TRAIN_LENGTH = CARS * CAR - (CAR - BODY);
const HEADLIGHT = "#fff3b8";
const TAILLIGHT = "#ff2a1f";

export type Heading = "left" | "right";

/** One ten-car train, drawn on its own canvas and repainted only where it changes. */
export class Train {
  readonly panes: readonly Pane[];
  /** The left edge of each door, from the left end of the train. */
  readonly doors: readonly number[];
  readonly #plans: readonly CarPlan[];
  readonly #heading: Heading;
  readonly #lit = new Map<Pane, string>();
  #pen: Pen | undefined;
  #palette: Palette;

  constructor(seed: number, heading: Heading, palette: Palette) {
    const random = seeded(seed);
    this.#heading = heading;
    this.#palette = palette;
    this.#plans = Array.from({ length: CARS }, (_, i) => ({
      cab: i === 0 || i === CARS - 1,
      motor: i % 3 !== 0,
      pantograph: PANTOGRAPHS.has(i),
    }));
    this.panes = this.#plans.flatMap((plan, i) =>
      panesOf(plan).map(({ x, w }) => ({
        x: i * CAR + (i === CARS - 1 ? BODY - x - w : x),
        w,
        riders: seatRiders(w, random),
      })),
    );
    this.doors = this.#plans.flatMap((_, i) =>
      doorsOf().map((x) => i * CAR + (i === CARS - 1 ? BODY - x - DOOR : x)),
    );
  }

  paint(pen: Pen, palette: Palette) {
    this.#pen = pen;
    this.#palette = palette;
    pen.clearRect(0, 0, TRAIN_LENGTH, TRAIN_HEIGHT);
    for (const [i, plan] of this.#plans.entries()) {
      const last = i === CARS - 1;
      const car = sheet(BODY, TRAIN_HEIGHT);
      const leads = this.#heading === (last ? "right" : "left");
      if (last) {
        car.translate(BODY, 0);
        car.scale(-1, 1);
      }
      drawCar(car, palette, plan, leads ? HEADLIGHT : TAILLIGHT);
      pen.drawImage(car.canvas, i * CAR, 0);
      if (!last) drawGangway(pen, palette, i * CAR + BODY);
    }
    for (const x of this.doors) drawDoor(pen, palette, x);
    for (const pane of this.panes) drawPane(pen, palette, pane, this.#lit.get(pane));
  }

  /** Turns a window's light to `color`, or back to white without one. */
  light(pane: Pane, color?: string) {
    if (color) this.#lit.set(pane, color);
    else this.#lit.delete(pane);
    if (this.#pen) drawPane(this.#pen, this.#palette, pane, color);
  }

  isLit(pane: Pane) {
    return this.#lit.has(pane);
  }

  slideDoor(x: number, open: number) {
    if (this.#pen) drawDoor(this.#pen, this.#palette, x, open);
  }
}
