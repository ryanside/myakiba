import type { Ink, Paper, Plastic } from "../backdrop/capsules/palette";
import { TOYS, TOY_SIZE } from "../backdrop/capsules/toys";
import { dot, facing, makeSprite, toneAt } from "./surface";
import type { Sprite } from "./surface";

/** How many canvas pixels one of a toy's cells takes on the shelf. */
const SHELF_CELL = 3;
/** The side of a toy's square, with room for its outline. */
const sideOf = (cell: number) => TOY_SIZE * cell + 2;
export const SHELF_TOY = sideOf(SHELF_CELL);

type Mask = (x: number, y: number) => boolean;

const markOf = (toy: number, x: number, y: number) => TOYS[toy]?.[y]?.[x] ?? ".";
/** The robot and the cabinet are made of boxes. */
const isSquare = (toy: number) => toy === 6 || toy === 7;

/** A toy's silhouette at a larger size. All but the square ones get round corners. */
function enlarge(toy: number, cell: number): Mask {
  const filled = (x: number, y: number) => (markOf(toy, x, y) === "." ? 0 : 1);
  if (isSquare(toy)) return (x, y) => filled(Math.floor(x / cell), Math.floor(y / cell)) === 1;
  return (x, y) => {
    const across = (x + 0.5) / cell - 0.5;
    const down = (y + 0.5) / cell - 0.5;
    const left = Math.floor(across);
    const top = Math.floor(down);
    const right = across - left;
    const low = down - top;
    const upper = filled(left, top) * (1 - right) + filled(left + 1, top) * right;
    const lower = filled(left, top + 1) * (1 - right) + filled(left + 1, top + 1) * right;
    return upper * (1 - low) + lower * low > 0.49;
  };
}

/** How far inside its silhouette a pixel is, up to where the toy stops rounding. */
function depthIn(mask: Mask, x: number, y: number, round: number): number {
  let depth = round;
  for (let dy = -round; dy <= round; dy++) {
    for (let dx = -round; dx <= round; dx++) {
      if (!mask(x + dx, y + dy)) depth = Math.min(depth, Math.hypot(dx, dy));
    }
  }
  return depth;
}

/** A toy cast in one plastic, as it comes out of its capsule. */
export function paintToy(
  toy: number,
  plastic: Plastic,
  paper: Paper,
  cell: number = SHELF_CELL,
): Sprite {
  const mask = enlarge(toy, cell);
  const side = sideOf(cell);
  const sprite = makeSprite(side, side);
  const { tones } = plastic;
  const round = isSquare(toy) ? cell - 1 : cell + 2;
  const heights = Array.from({ length: side * side }, (_, at) => {
    const out = 1 - depthIn(mask, (at % side) - 1, Math.floor(at / side) - 1, round) / round;
    return Math.sqrt(1 - out * out) * round;
  });
  const rise = (x: number, y: number) =>
    x < 0 || y < 0 || x >= side || y >= side ? 0 : (heights[y * side + x] ?? 0);

  const colourAt = (x: number, y: number): Ink => {
    if (!mask(x, y)) {
      const beside = mask(x - 1, y) || mask(x + 1, y) || mask(x, y - 1) || mask(x, y + 1);
      return beside ? paper.outline : 0;
    }
    const mark = markOf(toy, Math.floor(x / cell), Math.floor(y / cell));
    if (mark === "o") return x % cell === 0 && y % cell === 0 ? paper.glint : tones[0];
    const slopeX = (rise(x, y + 1) - rise(x + 2, y + 1)) / 2;
    const slopeY = (rise(x + 1, y) - rise(x + 1, y + 2)) / 2;
    const steep = Math.hypot(slopeX, slopeY, 1);
    const lit = 0.38 + 0.6 * facing(slopeX / steep, slopeY / steep);
    if (mark === "-") return toneAt(tones, lit * 0.3, x + 1, y + 1);
    return toneAt(tones, mark === "+" ? lit + 0.3 : lit, x + 1, y + 1);
  };

  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) dot(sprite, x, y, colourAt(x - 1, y - 1));
  }
  return sprite;
}

/** The place a toy will take on the shelf, in one flat colour. */
export function paintSilhouette(toy: number, colour: Ink): Sprite {
  const mask = enlarge(toy, SHELF_CELL);
  const sprite = makeSprite(SHELF_TOY, SHELF_TOY);
  for (let y = 0; y < SHELF_TOY; y++) {
    for (let x = 0; x < SHELF_TOY; x++) if (mask(x - 1, y - 1)) dot(sprite, x, y, colour);
  }
  return sprite;
}
