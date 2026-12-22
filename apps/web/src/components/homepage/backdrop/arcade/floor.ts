import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Hall } from "./layout";
import { Print } from "./print";
import { lightSheet } from "./shapes";

const LEVELS = 5;

/** The light of the screens on the polished floor in front of them. */
export class Floor {
  readonly #pen: Pen;
  readonly #polish: HTMLCanvasElement;
  readonly #haze = new Print(3, 3);
  readonly #streaks = new Print(9, 5);
  readonly #strength: number;

  constructor({ width, height, base }: Hall, strength: number) {
    const depth = height - base;
    this.#pen = sheet(width, depth);
    this.#polish = lightSheet(
      width,
      depth,
      "#000000",
      (_, y) => Math.min(1, (y + 2) / 6) * (1 - y / depth) ** 0.8,
      LEVELS,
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

  draw(to: Pen, y: number): void {
    this.#pen.globalCompositeOperation = "destination-in";
    this.#pen.drawImage(this.#polish, 0, 0);
    to.drawImage(this.#pen.canvas, 0, y);
  }
}
