import { BAG, DISPLAY, TILL } from "./till";

/** All in art pixels from the section's top left corner. */
export type Room = {
  readonly width: number;
  readonly height: number;
  readonly window: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  };
};

export type Shop = Room & {
  /** The top of the board the app window stands on. */
  readonly shelf: number;
  /** Where the counter's top starts at the back, and where its front edge is. */
  readonly back: number;
  readonly edge: number;
  readonly clerk: number;
  readonly pile: { readonly left: number; readonly right: number };
  /** Where a thing's right side is while the scanner reads it. */
  readonly scan: number;
  readonly bag: number;
  readonly till: number;
  readonly display: { readonly left: number; readonly top: number };
  readonly tray: number;
  readonly card: number;
  /** The hanging sign's left side, if there is room for one. */
  readonly sign: number | undefined;
};

export const SIGN = 48;

export const BOARD = 12;
const FRONT = 54;
const TOP = 36;

const NARROW = 180;
const WIDE = 336;

/** Sets out the counter: the pile, the clerk, the bag and the till, closer together on a phone. */
export function layShop(room: Room): Shop {
  const { width, height, window } = room;
  const span = Math.min(WIDE, width - 8);
  const start = Math.round((width - span) / 2);
  const roomy = Math.min(1, Math.max(0, (span - NARROW) / (WIDE - NARROW)));
  const at = (tight: number, open: number) => start + Math.round(tight + (open - tight) * roomy);
  const edge = height - FRONT;
  const back = edge - TOP;
  const under = window.bottom + BOARD;
  const till = start + span - TILL.width;
  /* With room to spare under the board, the display goes over the bag and the sign over the pile. */
  const tall = back - under > 84;
  const beside = till + TILL.width + 14;
  const roomBeside = beside + SIGN + 6 < width ? beside : undefined;
  return {
    ...room,
    shelf: window.bottom,
    back,
    edge,
    pile: { left: at(-2, 0), right: at(82, 124) },
    scan: at(71, 159),
    clerk: at(100, 188),
    bag: Math.min(at(122, 204), width - BAG.width - 2),
    till,
    display: {
      left: Math.min(till + TILL.width - DISPLAY.width + 6, width - DISPLAY.width - 4),
      top: tall ? under + 6 : back - 58,
    },
    tray: at(74, 159),
    card: at(43, 128),
    sign: tall ? start + 4 : roomBeside,
  };
}

export const bagMouth = (shop: Shop) => shop.back + 24 - BAG.height;
