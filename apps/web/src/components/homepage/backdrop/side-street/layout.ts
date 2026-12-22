import { BOOKSHOP } from "./bookshop";
import { FIGURE_SHOP } from "./figure-shop";
import type { Shop } from "./front";
import { PLUSH_SHOP } from "./plush-shop";
import { SHUT_SHOP } from "./shut-shop";
import { STAIRS } from "./stairs";

type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** What the street has to fit, in CSS pixels from the section's top left corner. */
export type Room = { readonly width: number; readonly height: number; readonly window: Box };

type Lot = { readonly shop: Shop; readonly x: number };

/** The street in its own dots. */
export type Street = {
  readonly width: number;
  readonly height: number;
  readonly window: Box;
  /** Where the walls meet the pavement, the pavement the kerb, and the kerb the road. */
  readonly foot: number;
  readonly kerb: number;
  readonly road: number;
  /** The top of the doors and the shop windows. */
  readonly glass: number;
  readonly lots: readonly Lot[];
  /** Where people stand: at the showcase, and with flyers at the foot of the stairs. */
  readonly looker: number;
  readonly maid: number;
  /** The utility poles at the kerb. */
  readonly poles: readonly number[];
};

/** CSS pixels to one of the street's dots. */
export const DOT = 2;

const KERB = 5;
/** From this height up, the ground floor has its tall windows. */
const TALL = 170;

const ROW = [SHUT_SHOP, PLUSH_SHOP, FIGURE_SHOP, STAIRS, BOOKSHOP] as const;
const LENGTH = ROW.reduce((sum, { width }) => sum + width, 0);
const FIGURES_AT = SHUT_SHOP.width + PLUSH_SHOP.width;
const STAIRS_AT = FIGURES_AT + FIGURE_SHOP.width;

/** Which dot of the row stands in the middle of the screen: the showcases alone on a phone. */
const middleOf = (width: number) => FIGURES_AT + (width < FIGURE_SHOP.width ? 166 : 181);

function lotsFrom(start: number, width: number): readonly Lot[] {
  const lots: Lot[] = [];
  let x = start - Math.ceil(Math.max(0, start) / LENGTH) * LENGTH;
  while (x < width) {
    for (const shop of ROW) {
      if (x + shop.width > 0 && x < width) lots.push({ shop, x });
      x += shop.width;
    }
  }
  return lots;
}

export function layStreet({ width: across, height: down, window }: Room): Street {
  const width = Math.ceil(across / DOT);
  const height = Math.ceil(down / DOT);
  const box = {
    left: Math.round(window.left / DOT),
    top: Math.round(window.top / DOT),
    right: Math.round(window.right / DOT),
    bottom: Math.round(window.bottom / DOT),
  };
  const tall = height - box.bottom > 240;
  const [pavement, asphalt] = tall ? [22, 60] : [19, 38];
  const road = height - asphalt;
  const kerb = road - KERB;
  const foot = kerb - pavement;
  const start = Math.round(width / 2) - middleOf(width);
  return {
    width,
    height,
    window: box,
    foot,
    kerb,
    road,
    glass: foot - (foot - box.bottom > TALL ? 137 : 106),
    lots: lotsFrom(start, width),
    looker: start + FIGURES_AT + 188,
    maid: start + STAIRS_AT + STAIRS.width + 1,
    poles: [-1, 0, 1, 2].map((i) => start + SHUT_SHOP.width - 9 + i * LENGTH),
  };
}
