import { cellFor, isGlass, themeNow } from "./cells";
import { effectNow } from "./settle";

/** Shows a picture that has holes in it, so only what it draws becomes lamps or stripes. Each dot is
    either clear or solid: a dot that is partly clear would lose its colour to the pattern. */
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

  /** Shows what was drawn. `dot` is one dot in CSS pixels. */
  show(dot: number): void {
    const effect = effectNow();
    if (!isGlass(effect)) return;
    const size = Math.max(2, Math.round(dot * window.devicePixelRatio));
    const [width, height] = [this.#sheet.width * size, this.#sheet.height * size];
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    const pen = this.#canvas.getContext("2d");
    if (!pen) return;
    pen.imageSmoothingEnabled = false;
    pen.globalCompositeOperation = "copy";
    pen.drawImage(this.#sheet, 0, 0, width, height);
    const { tile, blend } = cellFor(effect, size, themeNow());
    pen.globalCompositeOperation = blend;
    pen.fillStyle = pen.createPattern(tile, "repeat") ?? "";
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = "destination-in";
    pen.drawImage(this.#sheet, 0, 0, width, height);
  }
}
