import { mixed, stepsDown } from "../../mix";
import type { Step } from "../../mix";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Hall } from "./layout";
import { Print } from "./print";
import { dither } from "./shapes";

const LEVELS = 5;
/** In the mix a screen lies on the floor in layers, from the outside in. */
const LAYERS = [
  { half: 24, share: 0.3 },
  { half: 19, share: 0.3 },
  { half: 12, share: 0.45 },
] as const;

/** The light of the screens on the polished floor in front of them. */
export class Floor {
  readonly #pen: Pen;
  readonly #polish: HTMLCanvasElement | undefined;
  readonly #steps: readonly Step[];
  readonly #haze = new Print(3, 3);
  readonly #streaks = new Print(9, 5);
  readonly #strength: number;

  constructor({ width, height, base }: Hall, strength: number) {
    const depth = height - base;
    this.#pen = sheet(width, depth);
    this.#steps = mixed() ? stepsDown(depth) : [];
    this.#polish = mixed()
      ? undefined
      : dither(
          width,
          depth,
          ["#000000", LEVELS],
          (_, y) => Math.min(1, (y + 2) / 6) * (1 - y / depth) ** 0.8,
        );
    this.#strength = strength;
  }

  begin(): void {
    const { canvas } = this.#pen;
    this.#pen.globalCompositeOperation = "source-over";
    this.#pen.clearRect(0, 0, canvas.width, canvas.height);
  }

  /** Lays one screen on the floor, upside down and pulled long. */
  add(screen: HTMLCanvasElement, lamp: string, middle: number, spread = 1): void {
    if (!this.#polish) {
      this.#addSteps(screen, lamp, middle, spread);
      return;
    }
    const pen = this.#pen;
    const { height } = pen.canvas;
    pen.save();
    pen.scale(1, -1);
    pen.imageSmoothingEnabled = true;
    pen.globalCompositeOperation = "lighter";
    for (const [print, half, share] of [
      [this.#haze, 52 * spread, 0.62],
      [this.#streaks, 23 * spread, 0.62],
    ] as const) {
      pen.globalAlpha = Math.min(1, share * this.#strength);
      pen.drawImage(print.take(screen, lamp), middle - half, -height, half * 2, height);
    }
    pen.restore();
  }

  /** Lays one screen on the floor in flat steps. The core takes on what the screen shows. */
  #addSteps(screen: HTMLCanvasElement, lamp: string, middle: number, spread: number): void {
    const pen = this.#pen;
    const print = this.#haze.take(screen, lamp);
    pen.save();
    pen.imageSmoothingEnabled = false;
    pen.globalCompositeOperation = "lighter";
    pen.fillStyle = lamp;
    for (const { row, thick, tone, wide } of this.#steps) {
      for (const { half, share } of LAYERS) {
        const reach = Math.round(half * spread * wide);
        pen.globalAlpha = Math.min(1, tone * share * this.#strength);
        pen.fillRect(middle - reach, row, reach * 2, thick);
        if (half === LAYERS[2].half)
          pen.drawImage(print, 2, 1, 1, 1, middle - reach, row, reach * 2, thick);
      }
    }
    pen.restore();
  }

  draw(to: Pen, y: number): void {
    if (this.#polish) {
      this.#pen.globalCompositeOperation = "destination-in";
      this.#pen.drawImage(this.#polish, 0, 0);
    }
    to.drawImage(this.#pen.canvas, 0, y);
  }
}
