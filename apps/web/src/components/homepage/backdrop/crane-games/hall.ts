import { MACHINE } from "./cabinet";
import type { Kind } from "./cases";
import type { Mascot } from "./mascots";

const FLOOR = 26;
/** From this page width on, a drawn pixel is three wide. The section's padding steps with it. */
const ROOMY = 1232;
/** A machine's width where no tile stands over it. */
const WIDTH = 127;

type Machine = { readonly left: number; readonly width: number; readonly kind: Kind };

/** A big plush that sits on top of the row, beside the tiles. */
type Sitter = { readonly x: number; readonly radius: number; readonly mascot: Mascot };

export type Hall = {
  readonly width: number;
  readonly height: number;
  /** CSS pixels per art pixel. */
  readonly scale: number;
  readonly top: number;
  readonly floor: number;
  readonly machines: readonly Machine[];
  readonly sitters: readonly Sitter[];
  /** The one in the middle, whose claw plays. */
  readonly playing: Machine;
};

/** What stands to the left and to the right of the machine in the middle, nearest first. */
const LEFT = ["boxes", "giants", "chicks"] as const satisfies readonly Kind[];
const RIGHT = ["mascots", "sharks", "frogs"] as const satisfies readonly Kind[];

/** The middles of the page's three tiles, when they stand still in a row. */
export type Tiles = readonly [number, number, number];

const SITTERS = {
  left: ["bunny", "mintbear", "frog"],
  right: ["chick", "rosebear", "lilacbunny"],
} as const satisfies Readonly<Record<string, readonly Mascot[]>>;

/** Fills the room between the page's edge and the first tile, `room` wide on both sides. */
function seat(width: number, room: number): readonly Sitter[] {
  const sitters: Sitter[] = [];
  let from = room;
  for (const [i, left] of SITTERS.left.entries()) {
    const radius = Math.min(i % 2 === 0 ? 23 : 17, Math.floor(room * 0.43));
    const x = Math.round(from - radius * 1.12);
    if (x < radius * 0.8 || (i === 2 && room < 200)) break;
    sitters.push(
      { x, radius, mascot: left },
      { x: width - x, radius, mascot: SITTERS.right[i] ?? left },
    );
    from -= radius * 2.2;
  }
  return sitters;
}

/** One machine under each tile, and more on both sides until the page ends. */
export function layHall(width: number, height: number, tiles?: Tiles): Hall {
  const scale = width >= ROOMY ? 3 : 2;
  const step = tiles ? (tiles[1] - tiles[0]) / scale : WIDTH;
  const middle = (tiles?.[1] ?? width / 2) / scale;
  const at = (i: number): Machine => {
    const left = Math.round(middle + (i - 0.5) * step);
    const beside = i < 0 ? LEFT[(-i - 1) % LEFT.length] : RIGHT[(i - 1) % RIGHT.length];
    return {
      left,
      width: Math.round(middle + (i + 0.5) * step) - left,
      kind: i === 0 ? "shibas" : (beside ?? "boxes"),
    };
  };
  const reach = Math.ceil(width / scale / 2 / step - 0.5);
  const tall = Math.ceil(height / scale);
  const playing = at(0);
  return {
    width: Math.ceil(width / scale),
    height: tall,
    scale,
    floor: tall - FLOOR,
    top: tall - FLOOR - MACHINE,
    machines: Array.from({ length: reach * 2 + 1 }, (_, i) =>
      i === reach ? playing : at(i - reach),
    ),
    playing,
    sitters: tiles ? seat(Math.ceil(width / scale), playing.left - Math.round(step)) : [],
  };
}
