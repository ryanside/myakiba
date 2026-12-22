import { sheet, sized } from "../train/pixels";
import type { Pen } from "../train/pixels";

/** The rows of the show that have a screen on them, from its top. */
const SCREENS = { top: 20, height: 50 } as const;

/** How much of a colour the two stripes beside its own let through. */
const LEAK = 0.76;
/** From this many screen pixels to a dot on, there is room for a seam between two rows. */
const ROOMY = 5;
const SEAM = 0.87;

/** What to add to a game to make good the light that the stripes and the seams take. */
function gainOf(cell: number): number {
  const through = LEAK + (1 - LEAK) / 3;
  return 1 / (through * (cell < ROOMY ? 1 : 1 - (1 - SEAM) / cell)) - 1;
}

/** The share of the pixel from `x` to `x + 1` that the stripe from `from` to `to` covers. */
const covered = (x: number, from: number, to: number) =>
  Math.max(0, Math.min(x + 1, to) - Math.max(x, from));

/** A red, a green and a blue stripe to every dot, so that they never drift against the picture. */
function drawStripes(width: number, height: number, cell: number): HTMLCanvasElement {
  const pen = sheet(width * cell, height * cell);
  for (let x = 0; x < cell; x++) {
    const channels = [0, 1, 2].map((stripe) => {
      const share = covered(x, (stripe * cell) / 3, ((stripe + 1) * cell) / 3);
      return Math.round(255 * (LEAK + (1 - LEAK) * share));
    });
    pen.fillStyle = `rgb(${channels.join(" ")})`;
    for (let dot = 0; dot < width; dot++) pen.fillRect(dot * cell + x, 0, 1, height * cell);
  }
  if (cell < ROOMY) return pen.canvas;
  pen.fillStyle = `rgb(0 0 0 / ${1 - SEAM})`;
  for (let row = 1; row <= height; row++) pen.fillRect(0, row * cell - 1, width * cell, 1);
  return pen.canvas;
}

/** The arcade's monitors seen close, on a canvas finer than the scene and behind its players. */
export class CloseUp {
  readonly #pen: Pen;
  readonly #stripes: HTMLCanvasElement;
  readonly #cell: number;

  /** Lays `canvas`, `width` dots wide, over the rows with screens. The show starts at `top`. */
  constructor(canvas: HTMLCanvasElement, width: number, scale: number, top: number) {
    const exact = scale * window.devicePixelRatio;
    const cell = Math.max(2, Math.round(exact));
    this.#cell = cell;
    this.#pen = sized(canvas, width * cell, SCREENS.height * cell);
    this.#pen.imageSmoothingEnabled = false;
    this.#stripes = drawStripes(width, SCREENS.height, cell);
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${SCREENS.height * scale}px`;
    canvas.style.top = `${(top + SCREENS.top) * scale}px`;
    canvas.style.imageRendering = cell === exact ? "" : "auto";
  }

  /** Shows a screen's picture with its top left corner at a dot of the show. */
  put(screen: HTMLCanvasElement, left: number, top: number): void {
    const [pen, cell] = [this.#pen, this.#cell];
    const [x, y] = [left * cell, (top - SCREENS.top) * cell];
    const [w, h] = [screen.width * cell, screen.height * cell];
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
    pen.drawImage(screen, x, y, w, h);
    pen.save();
    pen.beginPath();
    pen.rect(x, y, w, h);
    pen.clip();
    pen.globalCompositeOperation = "multiply";
    pen.drawImage(this.#stripes, 0, 0);
    pen.globalCompositeOperation = "lighter";
    pen.globalAlpha = gainOf(cell);
    pen.drawImage(pen.canvas, 0, 0);
    pen.restore();
  }
}
