import { AMBER, CREAM, RED, layLamps } from "../lamps";
import type { Pen } from "../train/pixels";
import type { Hall } from "./layout";

const TILES = [11, 32] as const;
/** What the two come to where the tiles are too small to see. */
const FAR = 19;
/** A tile's width, and its length as a share of the way to the first row. */
const TILE = { width: 31, long: 0.066 } as const;

/** Checked tiles from row `top` on, all the way under the app window to us, and the hall's own light
    on them. */
export function drawFloor(pen: Pen, { width, height, base, center, horizon }: Hall, top: number) {
  const deep = height - top;
  const image = pen.createImageData(width, deep);
  const eye = base - horizon;
  for (let y = 0; y < deep; y++) {
    const scale = (y + top + 0.5 - horizon) / eye;
    const row = Math.floor((1 / scale - 1) / TILE.long);
    const seen = eye * scale * scale * TILE.long > 1.6;
    for (let x = 0; x < width; x++) {
      const column = Math.floor((x - center) / scale / TILE.width + 0.5);
      const tone = seen ? TILES[Math.abs(column + row) % 2 === 0 ? 0 : 1] : FAR;
      image.data.set([tone, tone, tone, 255], (y * width + x) * 4);
    }
  }
  pen.putImageData(image, 0, top);
  const front = height - base;
  const reach = Math.max(64, width * 0.32);
  layLamps(pen, { x: 0, y: top, w: width, h: deep }, [
    { x: width / 2, y: base + front * 0.5, reach: reach * 0.76, color: CREAM },
    { x: -reach * 0.12, y: base + front * 0.6, reach, color: AMBER },
    { x: width + reach * 0.1, y: base + front * 0.4, reach, color: RED },
  ]);
}
