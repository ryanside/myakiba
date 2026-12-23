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
import { GOODS } from "./palette";
import type { Palette } from "./palette";
import { seeded, sheet } from "./pixels";
import type { Pen } from "./pixels";
import { seatRiders } from "./riders";

/* Four cars run past the edge of any page. */
const CARS = 4;
const PANTOGRAPHS = new Set([1, 2]);
export const TRAIN_LENGTH = CARS * CAR - (CAR - BODY);
const HEADLIGHT = "#fff3b8";
const TAILLIGHT = "#ff2a1f";

/** One train bound for the right, drawn on its own canvas and repainted only at its doors. */
export class Train {
  readonly #panes: readonly Pane[];
  /** The left edge of each door, from the left end of the train. */
  readonly doors: readonly number[];
  /** The middle of each wide window. */
  readonly windows: readonly number[];
  readonly #plans: readonly CarPlan[];
  #pen: Pen | undefined;
  #palette: Palette;

  constructor(seed: number, palette: Palette) {
    const random = seeded(seed);
    let given = 0;
    const nextColor = () => GOODS[given++ % GOODS.length] ?? GOODS[0];
    this.#palette = palette;
    this.#plans = Array.from({ length: CARS }, (_, i) => ({
      cab: i === 0 || i === CARS - 1,
      motor: i % 3 !== 0,
      pantograph: PANTOGRAPHS.has(i),
    }));
    this.#panes = this.#plans.flatMap((plan, i) =>
      panesOf(plan).map(({ x, w }) => ({
        x: i * CAR + (i === CARS - 1 ? BODY - x - w : x),
        w,
        posters: w > 20 ? [nextColor(), nextColor()] : [],
        riders: seatRiders(w, random, nextColor),
      })),
    );
    this.windows = this.#panes.filter(({ w }) => w > 20).map(({ x, w }) => x + w / 2);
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
      if (last) {
        car.translate(BODY, 0);
        car.scale(-1, 1);
      }
      drawCar(car, palette, plan, last ? HEADLIGHT : TAILLIGHT);
      pen.drawImage(car.canvas, i * CAR, 0);
      if (!last) drawGangway(pen, palette, i * CAR + BODY);
    }
    for (const x of this.doors) drawDoor(pen, palette, x);
    for (const pane of this.#panes) drawPane(pen, palette, pane);
  }

  slideDoor(x: number, open: number) {
    if (this.#pen) drawDoor(this.#pen, this.#palette, x, open);
  }
}
