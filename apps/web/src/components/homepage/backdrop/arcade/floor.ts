import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { blend, glowing, mainInk } from "./ink";
import type { Hall } from "./layout";
import { lit, poolLight, strongest } from "./light";
import type { Pool, Rgb } from "./light";
import { readable } from "./shapes";

/** The part of a patch, from this strength on, that takes the colour of the screen's picture. */
const CORE = 0.45;
/** How quickly a patch follows its screen, for each time it is drawn. */
const FOLLOW = 0.12;
/** How far a patch's heart leans from its machine's own colour to its screen's. */
const LEAN = 0.3;

type Patch = {
  readonly core: HTMLCanvasElement;
  readonly tint: Pen;
  readonly left: number;
  readonly own: Rgb;
  ink: Rgb | undefined;
};

/** The light of the machines on the polished floor: one patch for each, in its own colour. The
    patches are drawn once, and only their hearts are coloured anew as the games go on. */
export class Floor {
  readonly #pen: Pen;
  readonly #still: HTMLCanvasElement;
  readonly #patches: readonly Patch[];
  readonly #glimpse = readable(9, 9);

  constructor({ width, height, base }: Hall, cover: number, pools: readonly Pool[]) {
    const depth = height - base;
    const { light, ink } = poolLight(pools);
    this.#pen = sheet(width, depth);
    this.#still = lit(width, depth, { light, ink, cover, stops: 2 });
    this.#patches = pools.map((pool, i) => {
      const left = Math.floor((pool.x - pool.across) / 8) * 8;
      const wide = Math.ceil(pool.across * 2) + 8;
      const core = lit(wide, depth, {
        light: (x, y) =>
          strongest(pools, x + left, y) === i ? (light(x + left, y) - CORE) / (1 - CORE) : 0,
        ink: () => [255, 255, 255],
        cover: 1,
      });
      return { core, tint: sheet(wide, depth), left, own: pool.ink, ink: undefined };
    });
  }

  /** Colours the heart of patch `i` by what `screen` shows now. */
  follow(i: number, screen: HTMLCanvasElement): void {
    const patch = this.#patches[i];
    if (!patch) return;
    const { canvas } = this.#glimpse;
    this.#glimpse.drawImage(screen, 0, 0, canvas.width, canvas.height);
    const seen = mainInk(this.#glimpse.getImageData(0, 0, canvas.width, canvas.height).data);
    if (seen) patch.ink = patch.ink ? blend(patch.ink, seen, FOLLOW) : seen;
  }

  draw(to: Pen, y: number): void {
    const pen = this.#pen;
    pen.globalCompositeOperation = "copy";
    pen.drawImage(this.#still, 0, 0);
    pen.globalCompositeOperation = "source-atop";
    for (const { core, tint, left, own, ink } of this.#patches) {
      if (!ink) continue;
      tint.globalCompositeOperation = "copy";
      tint.drawImage(core, 0, 0);
      tint.globalCompositeOperation = "source-in";
      tint.fillStyle = `rgb(${glowing(blend(own, ink, LEAN))
        .map(Math.round)
        .join(" ")})`;
      tint.fillRect(0, 0, tint.canvas.width, tint.canvas.height);
      pen.drawImage(tint.canvas, left, 0);
    }
    to.drawImage(pen.canvas, 0, y);
  }
}
