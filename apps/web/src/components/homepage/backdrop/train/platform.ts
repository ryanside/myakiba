import { HEIGHT } from "./car";
import { LENGTH } from "./consist";
import { pools, shine } from "./light";
import type { Palette } from "./palette";
import { drawPerson } from "./person";
import { box } from "./pixels";
import type { Pen } from "./pixels";
import { SIGN, drawSign } from "./sign";

/** How deep the platform is, from its edge to the foot of the page's section. */
export const DEPTH = 32;
const TACTILE = { from: 6, to: 10 } as const;
/** Where people and the sign stand, below the edge. */
const FEET = 24;
/** The light's room past each end of the train. */
export const MARGIN = 40;
/** The least that parts the train's nose from the sign. */
const APART = 14;
/** The person stands beside a door of the front car. */
const WAITS = 236;

export type Places = {
  readonly width: number;
  readonly sign: number;
  /** Where the train's left end comes to rest. */
  readonly stop: number;
};

/** The sign stands under the app window's right side, and the train midway from there to its left.
    On a page too narrow for both, a good part of the train's rear runs off the page. */
export function placeStation(width: number, left: number, right: number): Places {
  const sign = right - SIGN;
  const clear = sign - APART - LENGTH;
  const middle = Math.round((left + sign - LENGTH) / 2);
  const cut = Math.round(-LENGTH / 4);
  return { width, sign, stop: Math.min(clear, clear < APART ? cut : middle) };
}

/** Everything that stays: the platform's edge, its yellow line, the sign and the one who waits. */
export function drawPlatform(pen: Pen, palette: Palette, { width, sign, stop }: Places) {
  pen.translate(0, pen.canvas.height - DEPTH);
  box(pen, palette.ink, 0, 0, width, 1);
  box(pen, palette.slab, 0, 1, width, 2);
  box(pen, palette.yellow, 0, TACTILE.from, width, TACTILE.to - TACTILE.from);
  for (let x = 1; x < width; x += 3) {
    for (const y of [TACTILE.from + 1, TACTILE.from + 3]) box(pen, palette.yellowShade, x, y, 1, 1);
  }
  drawSign(pen, palette, sign, FEET);
  drawPerson(pen, palette, stop + WAITS, FEET);
}

/** The lit train's light on the floor. It moves with the train, whose left end is at `MARGIN`. */
export function drawSpill(pen: Pen, { spill }: Palette) {
  if (!spill) return;
  const middle = MARGIN + LENGTH / 2;
  const light = pools([middle], 0, { flat: LENGTH / 2 - 24, across: 44, down: DEPTH - 4 });
  const area = { x: 0, y: TACTILE.to, width: LENGTH + 2 * MARGIN, height: DEPTH - TACTILE.to };
  pen.save();
  pen.translate(0, HEIGHT);
  shine(pen, area, spill, light);
  pen.restore();
}
