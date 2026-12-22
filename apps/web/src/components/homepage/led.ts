import { box, sheet, sized } from "./backdrop/train/pixels";
import type { Pen } from "./backdrop/train/pixels";

type Size = {
  /** In lamps. A lamp is as large as one of the scene's dots. */
  readonly width: number;
  readonly height: number;
  /** CSS pixels to one lamp. */
  readonly scale: number;
};

type Glass = {
  /** The board between its lamps. */
  readonly board: string;
  /** A lamp that is off. */
  readonly unlit: string;
};

/** The board in front of its lamps, with a round hole for each. */
function drawGaps({ width, height }: Size, cell: number, board: string): HTMLCanvasElement {
  const pen = sheet(width * cell, height * cell);
  const gap = Math.max(1, Math.round(cell / 6));
  const radius = (cell - gap) / 2;
  // A lit lamp shines a little on the board beside it, and more so where it has no room for a gap.
  pen.globalAlpha = cell < 3 ? 0.36 : 0.56;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (Math.hypot(x + 0.5 - radius, y + 0.5 - radius) <= radius + 0.25) continue;
      for (let row = 0; row < height; row++) {
        for (let lamp = 0; lamp < width; lamp++) {
          box(pen, board, lamp * cell + x, row * cell + y, 1, 1);
        }
      }
    }
  }
  return pen.canvas;
}

/** A real screen in a scene: rows of round lamps, drawn finer than the scene around them. */
export class LampBoard {
  readonly #pen: Pen;
  readonly #lamps: Pen;
  readonly #gaps: HTMLCanvasElement;
  readonly #unlit: string;
  #says = "";

  constructor(canvas: HTMLCanvasElement, size: Size, { board, unlit }: Glass) {
    const { width, height, scale } = size;
    const exact = scale * window.devicePixelRatio;
    const cell = Math.max(2, Math.round(exact));
    this.#pen = sized(canvas, width * cell, height * cell);
    this.#pen.imageSmoothingEnabled = false;
    this.#lamps = sheet(width, height);
    this.#gaps = drawGaps(size, cell, board);
    this.#unlit = unlit;
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
    canvas.style.imageRendering = cell === exact ? "" : "auto";
  }

  /**
   * Shows what `draw` draws, one dot to a lamp. Where it draws nothing the lamps are off. A board
   * that `says` the same as before stays as it is.
   */
  show(says: string, draw: (lamps: Pen) => void): void {
    if (says === this.#says) return;
    this.#says = says;
    const lamps = this.#lamps;
    const { width, height } = this.#pen.canvas;
    box(lamps, this.#unlit, 0, 0, lamps.canvas.width, lamps.canvas.height);
    draw(lamps);
    this.#pen.drawImage(lamps.canvas, 0, 0, width, height);
    this.#pen.drawImage(this.#gaps, 0, 0);
  }
}
