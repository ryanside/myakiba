import { ROAD } from "./scene";
import type { Scene } from "./scene";

/** How bright each part of the road is. */
export type RoadTones = { readonly tar: number; readonly kerb: number; readonly bar: number };

const BAR = 6;
/** Rows from the kerb up to where the bars would meet. Far enough that a bar stays one clean shape. */
const VANISH = 96;

/** A road with fewer rows than this has no room for a crossing under its reflections. */
const SHORTEST = 14;

/** Lays the road afresh in flat shapes: tar, a kerb line, and the crossing at the reader's feet. */
export function layRoad(scene: Scene, { tar, kerb, bar }: RoadTones): Scene {
  const { columns, rows, ground } = scene;
  const surface = Float32Array.from(scene.surface);
  const depth = rows - scene.kerb;
  const first = depth < SHORTEST ? rows : rows - Math.min(30, depth - 7);
  const middle = columns / 2;
  for (const [at, kind] of ground.entries()) {
    if (kind !== ROAD) continue;
    const y = Math.floor(at / columns);
    const spread = (y - scene.kerb + VANISH) / (depth + VANISH);
    const across = ((at % columns) - middle) / (spread * BAR);
    const onBar = y > first && y < rows - 5 && Math.abs(Math.round(across)) % 2 === 1;
    const road = onBar ? bar : tar;
    surface.fill(y < scene.kerb + 2 ? kerb : road, at * 3, at * 3 + 3);
  }
  return { ...scene, surface };
}
