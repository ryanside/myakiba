import { lines, mixed } from "../../mix";
import type { Line } from "../../mix";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Hall } from "./layout";
import { Print } from "./print";
import { dither } from "./shapes";

const LEVELS = 5;
/** Half the width of a screen's reflection, in dots. */
const HALF = 24;
/** By day the lines need more ink than a haze did. */
const MIN = 1;

/** The light of the screens on the polished floor in front of them. */
export class Floor {
  readonly #pen: Pen;
  readonly #polish: HTMLCanvasElement | undefined;
  readonly #lines: readonly Line[];
  readonly #haze = new Print(3, 3);
  readonly #streaks = new Print(9, 5);
  readonly #strength: number;

  constructor({ width, height, base }: Hall, strength: number) {
    const depth = height - base;
    this.#pen = sheet(width, depth);
    this.#lines = mixed() ? lines(depth) : [];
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
      this.#addLines(screen, lamp, middle, spread);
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

  /** Lays one screen on the floor as level lines. The line at the machine's foot shows its bottom. */
  #addLines(screen: HTMLCanvasElement, lamp: string, middle: number, spread: number): void {
    const pen = this.#pen;
    const print = this.#streaks.take(screen, lamp);
    const depth = pen.canvas.height;
    pen.save();
    pen.imageSmoothingEnabled = false;
    pen.globalCompositeOperation = "lighter";
    for (const { row, thick, tone, slip, wide } of this.#lines) {
      const half = Math.round(HALF * spread * wide);
      const from = Math.min(print.height - 1, Math.floor((1 - row / depth) * print.height));
      pen.globalAlpha = Math.min(1, tone * Math.max(MIN, this.#strength * 1.25));
      pen.drawImage(print, 1, from, print.width - 2, 1, middle - half + slip, row, half * 2, thick);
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
