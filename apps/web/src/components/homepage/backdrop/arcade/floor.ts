import { hasFlank } from "../flank";
import { AMBER, CREAM, RED, layLamps } from "../lamps";
import type { Pen } from "../train/pixels";
import type { Hall } from "./layout";

const TILES = { light: [255, 236], dark: [10, 30] } as const;
/** How wide a tile is at the machines, and how much wider for each row nearer to us. */
const TILE = 27;
const NEARER = 0.009;
/** Where each row of tiles ends, below the machines. */
const ROWS = [6, 14, 24, 36, 51, 70] as const;

/** Checked tiles that lead away from us to the machines, and the hall's own light on them. */
export function drawFloor(pen: Pen, dark: boolean, { width, height, base, window }: Hall) {
  const deep = height - base;
  const image = pen.createImageData(width, deep);
  const tones = TILES[dark ? "dark" : "light"];
  for (let y = 0; y < deep; y++) {
    const row = ROWS.findIndex((end) => y < end);
    const wide = TILE * (1 + y * NEARER);
    for (let x = 0; x < width; x++) {
      const column = Math.floor((x - width / 2) / wide + 0.5);
      const tone = tones[Math.abs(column + row) % 2 === 0 ? 0 : 1];
      image.data.set([tone, tone, tone, 255], (y * width + x) * 4);
    }
  }
  pen.putImageData(image, 0, base);
  if (!dark) return;
  const reach = Math.max(64, width * 0.32);
  const lamp = { x: width / 2, y: base + deep * 0.5, reach: reach * 0.76, color: CREAM };
  const edges = [
    { x: -reach * 0.12, y: base + deep * 0.6, reach, color: AMBER },
    { x: width + reach * 0.1, y: base + deep * 0.4, reach, color: RED },
  ];
  layLamps(pen, { x: 0, y: base, w: width, h: deep }, hasFlank(window) ? [lamp, ...edges] : [lamp]);
}
