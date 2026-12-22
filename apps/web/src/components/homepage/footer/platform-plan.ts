import type { Moment, Rgb, Spot, Surface } from "./stage";

/** How far above the picture the floor meets the eye's level, in picture heights. */
const EYE = 1.15;
/** Where the yellow paving starts, in picture heights. */
const EDGE = 0.3;
/** How far the train's light runs on over the plain floor, in picture heights. */
export const FADE = 0.12;
/** How many studs a tile has each way, and how many bars. */
export const STUDS = 5;
export const BARS = 4;
const TILE_PX = { least: 240, share: 0.4, most: 400 } as const;

/** What the train throws on the plain floor behind the paving: shade by day, light by night. */
export const FLOOR = { light: [216, 216, 216], dark: [74, 66, 44] } as const satisfies Record<
  "light" | "dark",
  Rgb
>;

/** A train comes in, stands, leaves, and the platform waits for the next one. */
const ARRIVE_MS = 3400;
const STAND_MS = 11_000;
const LEAVE_MS = 3600;
const EMPTY_MS = 1600;
const ROUND_MS = ARRIVE_MS + STAND_MS + LEAVE_MS + EMPTY_MS;
/** One window with the wall beside it, in paving tiles, and the window's share of that. */
const WINDOW = 1.7;
const GLASS = 0.64;
const SLANT = 0.45;

/** Where the train is, from -1 before it comes in, through 0 where it stands, to 1 when it is gone. */
export function trainAt(age: number): number {
  const time = age % ROUND_MS;
  if (time < ARRIVE_MS) return -((1 - time / ARRIVE_MS) ** 3);
  const leaving = time - ARRIVE_MS - STAND_MS;
  if (leaving < 0) return 0;
  return Math.min(1, leaving / LEAVE_MS) ** 3;
}

export const wrap = (value: number) => value - Math.floor(value);

/** The platform's floor as the eye sees it. Lengths on the floor are paving tiles. */
export function layFloor({ width, height, dot }: Surface) {
  const eye = height * EYE;
  const near = height + eye;
  const wide = Math.min(TILE_PX.most, Math.max(TILE_PX.least, width * dot * TILE_PX.share));
  const tile = wide / dot / near;
  const edge = near / (height * EDGE + eye);
  const first = Math.floor(height * EDGE);
  const across = (x: number, y: number) => (x - width / 2) / (y + eye) / tile;
  const deep = (y: number) => (edge - near / (y + eye)) / tile;
  const half = width / 2 / (first + eye) / tile;
  const slant = SLANT * deep(height - 1);
  /** The train is twice this long, so it covers the picture where it stands. */
  const reach = half + slant + 1;

  /** One where a window lights the floor, zero where the train's wall shades it, else null. */
  const under = (u: number, v: number, train: number): number | null => {
    const at = u + v * SLANT - train * reach * 2.2;
    if (Math.abs(at) > reach) return null;
    return Number(wrap(at / WINDOW + 0.2) < GLASS);
  };
  /** How wide one dot of this row is on the floor. */
  const fine = (y: number) => 1 / (y + eye) / tile;
  return { first, across, deep, under, fine };
}

type Lamp = { readonly lamp: Spot; readonly moved: boolean };

/** The lamp that follows the pointer over the paving. */
export function followLamp(width: number, height: number) {
  let lamp: Spot | null = null;
  return ({ pointer }: Moment): Lamp => {
    const rest = { x: width * 0.3, y: height * 0.1 };
    const aim = pointer ? { x: pointer.x, y: Math.max(height * 0.05, pointer.y) } : rest;
    const before = lamp;
    lamp = lamp
      ? { x: lamp.x + (aim.x - lamp.x) * 0.12, y: lamp.y + (aim.y - lamp.y) * 0.12 }
      : aim;
    const moved = !before || Math.hypot(lamp.x - before.x, lamp.y - before.y) > 0.2;
    return { lamp, moved };
  };
}
