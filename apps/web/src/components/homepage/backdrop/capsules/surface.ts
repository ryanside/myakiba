import { Finisher } from "../../effect/finisher";
import { PIXEL } from "./scene";
import { paintCapsule, spriteSize } from "./sprite";
import type { Half, Look } from "./sprite";
import type { Ink, Paper } from "./palette";

/** A picture in canvas pixels, where 0 is clear. */
export type Sprite = {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;
};

type Surface = Sprite & { readonly show: () => void };

export const makeSprite = (width: number, height: number): Sprite => ({
  width,
  height,
  pixels: new Uint32Array(width * height),
});

/** Sizes a canvas to a picture and keeps the two together. */
export function makeSurface(canvas: HTMLCanvasElement, width: number, height: number) {
  const finisher = new Finisher(canvas);
  const context = finisher.source(width, height).getContext("2d");
  if (!context) return null;
  const image = context.createImageData(width, height);
  const surface: Surface = {
    width,
    height,
    pixels: new Uint32Array(image.data.buffer),
    show() {
      context.putImageData(image, 0, 0);
      finisher.show(PIXEL);
    },
  };
  return surface;
}

export function dot(to: Sprite, x: number, y: number, colour: Ink): void {
  if (x >= 0 && y >= 0 && x < to.width && y < to.height) to.pixels[y * to.width + x] = colour;
}

/** Lays a picture on another with its middle at a point, larger or smaller by whole pixels. */
export function stamp(to: Sprite, from: Sprite, x: number, y: number, scale = 1, wide = 1): void {
  const width = Math.max(1, Math.round(from.width * scale * wide));
  const height = Math.max(1, Math.round(from.height * scale));
  const left = Math.round(x - width / 2);
  const top = Math.round(y - height / 2);
  for (let row = 0; row < height; row++) {
    const fromRow = Math.floor(((row + 0.5) / height) * from.height);
    for (let column = 0; column < width; column++) {
      const fromColumn = Math.floor(((column + 0.5) / width) * from.width);
      const colour = from.pixels[fromRow * from.width + fromColumn] ?? 0;
      if (colour !== 0) dot(to, left + column, top + row, colour);
    }
  }
}

type Pose = { readonly x: number; readonly y: number; readonly angle: number };

/** Paints a capsule, or one half of an open one, where it is. */
export function stampCapsule(to: Sprite, look: Look, pose: Pose, paper: Paper, half?: Half): void {
  const size = spriteSize(look.radius);
  const capsule = makeSprite(size, size);
  paintCapsule(look, pose.angle, paper, capsule.pixels, half);
  stamp(to, capsule, pose.x, pose.y);
}
