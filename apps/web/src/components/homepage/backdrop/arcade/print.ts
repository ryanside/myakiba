import type { Pen } from "../train/pixels";
import { readable } from "./shapes";

/** How much of a machine's lit sign joins the light of its screen. */
const LAMP = 0.16;

/** A tiny copy of a screen with clear edges, so that it fades out sideways when it is drawn large. */
export class Print {
  readonly #pen: Pen;

  constructor(columns: number, rows: number) {
    const pen = readable(columns + 2, rows);
    pen.imageSmoothingQuality = "high";
    this.#pen = pen;
  }

  /** Keeps only the light of `screen` and its `lamp`: what is black there is clear here. */
  take(screen: HTMLCanvasElement, lamp: string): HTMLCanvasElement {
    const pen = this.#pen;
    const { width, height } = pen.canvas;
    pen.clearRect(0, 0, width, height);
    pen.drawImage(screen, 1, 0, width - 2, height);
    pen.globalCompositeOperation = "lighter";
    pen.globalAlpha = LAMP;
    pen.fillStyle = lamp;
    pen.fillRect(1, 0, width - 2, height);
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
    const image = pen.getImageData(0, 0, width, height);
    const { data } = image;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = data.subarray(i, i + 3);
      const light = Math.max(r, g, b, 1);
      for (let c = 0; c < 3; c++) data[i + c] = ((data[i + c] ?? 0) * 255) / light;
      data[i + 3] = ((data[i + 3] ?? 0) * light) / 255;
    }
    pen.putImageData(image, 0, 0);
    return pen.canvas;
  }
}
