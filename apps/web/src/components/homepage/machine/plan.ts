import type { Box } from "../backdrop/capsules/scene";
import { TOYS } from "../backdrop/capsules/toys";

/** Where everything on the machine is, in canvas pixels from the stage's upper left corner. */
export type Plan = {
  readonly width: number;
  readonly height: number;
  readonly hood: Box;
  /** The lit sign in the hood, which shows the toys found so far. */
  readonly sign: Box;
  /** The side of the square that one toy has on the sign. */
  readonly toy: number;
  readonly caption: Box;
  readonly body: Box;
  readonly glass: Box;
  readonly slot: Box;
  readonly count: Box;
  readonly dial: { readonly x: number; readonly y: number; readonly radius: number };
  readonly label: Box;
  readonly chute: Box;
  /** Where a coin that the slot refuses comes back. A narrow machine has no room for it. */
  readonly refund: Box | null;
  readonly foot: Box;
  /** The middle of the coins that stand beside the machine. */
  readonly coins: number;
  /** The middle of the hatch in the line under the chute. */
  readonly hatch: number;
};

const WIDEST = 200;
const WIDE_STAGE = 190;
const FOOT = 19;
const CONTROLS = 90;

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** Fits a machine to its stage. The window takes the height that the other parts leave. */
export function planMachine(width: number, height: number): Plan {
  const wide = width >= WIDE_STAGE;
  const left = wide ? 32 : 25;
  const across = Math.min(WIDEST, width - left - 1);
  const right = left + across;
  const toy = Math.min(23, Math.floor((across - 18) / TOYS.length));
  const sign = box(left + 6, 8, across - 12, toy + 19);
  const hood = box(left, 0, across, sign.bottom + 6);
  const foot = box(left, height - FOOT, across, FOOT);
  const body = box(left + 4, hood.bottom - 3, across - 8, foot.top - hood.bottom + 6);
  const controls = foot.top - CONTROLS;
  const glass = box(left + 10, hood.bottom, across - 20, controls - hood.bottom);
  const slot = box(left + 13, controls + 8, 18, 27);
  const chute = box(left + 13, slot.bottom + 7, wide ? 56 : 46, foot.top - slot.bottom - 9);
  const radius = wide ? 31 : 28;
  const middle = Math.min(right - radius - 11, Math.round((chute.right + right) / 2) + 5);
  const dial = { x: middle, y: controls + 7 + radius, radius };
  return {
    width,
    height,
    hood,
    sign,
    toy,
    caption: box(sign.left, sign.bottom - 15, sign.right - sign.left, 14),
    body,
    glass,
    slot,
    count: box(slot.right + 4, slot.top, middle - radius - slot.right - 5, 27),
    dial,
    label: box(middle - 30, dial.y + radius + 4, 60, 16),
    chute,
    refund: across > 180 ? box(right - 29, foot.top - 22, 17, 17) : null,
    foot,
    coins: left - 14,
    hatch: Math.round((chute.left + chute.right) / 2),
  };
}
