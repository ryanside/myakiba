import { cellFor, isGlass, themeNow } from "./cells";
import { effectNow } from "./settle";

type Part = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** Shows a picture that has holes in it, so only what it draws becomes lamps or stripes. Each dot is
    clear or solid. A partly clear one loses colour to the pattern, so only a fading light uses it. */
export class Finisher {
  readonly #canvas: HTMLCanvasElement;
  readonly #sheet = document.createElement("canvas");

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
  }

  /** The canvas to draw square dots on: the visible one, unless its dots become something else. */
  source(width: number, height: number): HTMLCanvasElement {
    const source = isGlass(effectNow()) ? this.#sheet : this.#canvas;
    source.width = width;
    source.height = height;
    return source;
  }

  /** Shows what was drawn, or only a part of it, in dots. `dot` is one dot in CSS pixels. */
  show(dot: number, part?: Part): void {
    const effect = effectNow();
    if (!isGlass(effect)) return;
    const size = Math.max(2, Math.round(dot * window.devicePixelRatio));
    const [width, height] = [this.#sheet.width * size, this.#sheet.height * size];
    const resized = this.#canvas.width !== width || this.#canvas.height !== height;
    if (resized) {
      this.#canvas.width = width;
      this.#canvas.height = height;
    }
    const { left, top, right, bottom } =
      part && !resized
        ? part
        : { left: 0, top: 0, right: this.#sheet.width, bottom: this.#sheet.height };
    if (right <= left || bottom <= top) return;
    const from = [left, top, right - left, bottom - top] as const;
    const to = [left * size, top * size, from[2] * size, from[3] * size] as const;
    const pen = this.#canvas.getContext("2d");
    if (!pen) return;
    pen.save();
    pen.beginPath();
    pen.rect(...to);
    pen.clip();
    pen.imageSmoothingEnabled = false;
    pen.globalCompositeOperation = "copy";
    pen.drawImage(this.#sheet, ...from, ...to);
    const { tile, blend } = cellFor(effect, size, themeNow());
    pen.globalCompositeOperation = blend;
    pen.fillStyle = pen.createPattern(tile, "repeat") ?? "";
    pen.fillRect(...to);
    pen.globalCompositeOperation = "destination-in";
    pen.drawImage(this.#sheet, ...from, ...to);
    pen.restore();
  }
}
