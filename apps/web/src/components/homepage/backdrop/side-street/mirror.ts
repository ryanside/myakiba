import { blockAt, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";

/** How many rows of the road hold what stands over it. */
const DEEP = 62;
const STRENGTH = 0.86;

/** What the wet road gives back of a row, less the further it is from the kerb. */
const given: Field = (_, y) => 1 - y / DEEP;

/** The dots of the road that are drawn in blocks of one size, each as clear as the road gives back. */
type Veil = { readonly block: number; readonly picture: HTMLCanvasElement };

function veilsFor(width: number, height: number): readonly Veil[] {
  const blocks = Array.from({ length: height }, (_, y) => blockAt(given, 0, y));
  return [...new Set(blocks)].map((block) => {
    const pen = sheet(width, height);
    const image = pen.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      if (blocks[y] !== block) continue;
      for (let x = 0; x < width; x++)
        image.data[(y * width + x) * 4 + 3] = Math.round(settle(given, x, y) * STRENGTH * 255);
    }
    pen.putImageData(image, 0, 0);
    return { block, picture: pen.canvas };
  });
}

/** The people in the wet road at night. They move, and the pattern they fade in lies still. */
export class Mirror {
  /** Draw them here, upside down, with the first row of the road at 0. */
  readonly pen: Pen;
  readonly #veils: readonly Veil[];
  readonly #small: Pen;
  readonly #part: Pen;

  constructor(width: number, height: number) {
    this.pen = sheet(width, height);
    this.#part = sheet(width, height);
    this.#small = sheet(Math.ceil(width / 2), Math.ceil(height / 2));
    this.#veils = veilsFor(width, height);
  }

  clear() {
    this.pen.clearRect(0, 0, this.pen.canvas.width, this.pen.canvas.height);
  }

  /** Lays the reflections on the road, which starts at this row. */
  lay(onto: Pen, road: number) {
    const { canvas } = this.pen;
    const { width, height } = canvas;
    const [part, small] = [this.#part, this.#small];
    for (const { block, picture } of this.#veils) {
      part.globalCompositeOperation = "copy";
      if (block === 1) part.drawImage(canvas, 0, 0);
      else {
        const [w, h] = [Math.ceil(width / block), Math.ceil(height / block)];
        small.globalCompositeOperation = "copy";
        small.drawImage(canvas, 0, 0, w * block, h * block, 0, 0, w, h);
        part.imageSmoothingEnabled = false;
        part.drawImage(small.canvas, 0, 0, w, h, 0, 0, w * block, h * block);
      }
      part.globalCompositeOperation = "destination-in";
      part.drawImage(picture, 0, 0);
      onto.drawImage(part.canvas, 0, road);
    }
  }
}
