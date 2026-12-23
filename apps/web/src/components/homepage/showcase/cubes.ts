import type { Group } from "three";
import type { Cast } from "./items/cast";
import { makeFigure, makeMecha, makePlush } from "./items/figure";
import {
  makeBlindBox,
  makeBooks,
  makeCalendar,
  makeKeycaps,
  makeParcels,
  makePig,
  makePodium,
  makePuzzle,
} from "./items/things";
import type { Painter } from "./toon";

/** One rented cube of the showcase: what stands in it and the part of the page it opens. */
export type Cube = {
  readonly name: string;
  readonly href: string;
  readonly wide: number;
  readonly tall: number;
  readonly back: string;
  readonly make: (paint: Painter, cast: Cast) => Group;
  /** Stays unpainted: the one still on its way. */
  readonly prototype?: boolean;
  readonly scale: number;
};

export const CUBES = [
  { name: "Search", href: "#more", wide: 1, tall: 1, back: "#ff7a1a", make: makeKeycaps, scale: 1 },
  { name: "Wishlist", href: "#more", wide: 1, tall: 1, back: "#8a3dff", make: makePlush, scale: 1 },
  { name: "Lists", href: "#more", wide: 1, tall: 1, back: "#a4e21a", make: makeBooks, scale: 1 },
  {
    name: "Collection",
    href: "#collection",
    wide: 1,
    tall: 2,
    back: "#19a7ff",
    make: makeFigure,
    scale: 1,
  },
  {
    name: "Orders",
    href: "#orders",
    wide: 2,
    tall: 1,
    back: "#12c06a",
    make: makeParcels,
    scale: 0.92,
  },
  {
    name: "Releases",
    href: "#releases",
    wide: 1,
    tall: 1,
    back: "#ff3b30",
    make: (paint) => makeCalendar(paint, new Date()),
    scale: 1.02,
  },
  {
    name: "Expenses",
    href: "#expenses",
    wide: 1,
    tall: 1,
    back: "#ffc800",
    make: makePig,
    scale: 1,
  },
  {
    name: "Analytics",
    href: "#analytics",
    wide: 2,
    tall: 1,
    back: "#00c8d7",
    make: makePodium,
    scale: 0.94,
  },
  {
    name: "How it works",
    href: "#how-it-works",
    wide: 1,
    tall: 1,
    back: "#ff3f8e",
    make: makePuzzle,
    scale: 1.1,
  },
  {
    name: "Questions",
    href: "#faqs",
    wide: 1,
    tall: 1,
    back: "#2f5bff",
    make: makeBlindBox,
    scale: 1,
  },
  {
    name: "Next preorder",
    href: "/signup",
    wide: 1,
    tall: 2,
    back: "#c9ccd6",
    make: makeMecha,
    scale: 1,
    prototype: true,
  },
] as const satisfies readonly Cube[];

export type CubeName = (typeof CUBES)[number]["name"];

/** Where the cubes stand and how the camera looks at them. */
export type Arrangement = {
  /** A wall stands at an angle and runs off the canvas. A shelf is seen from the front, and a strip
      is a shelf that fills its canvas from end to end, so the page can slide it. */
  readonly view: "wall" | "shelf" | "strip";
  readonly cols: number;
  readonly rows: number;
  readonly places: Partial<Record<CubeName, readonly [col: number, row: number]>>;
  /** Cubes whose name tag hangs on the right, because a neighbour's item covers the left. */
  readonly tagsRight?: readonly CubeName[];
  /** Name tags grow where the cubes are drawn small. */
  readonly tagSize?: number;
};

/** The hero's wall: it stands at an angle and runs off the top, the bottom and the right. */
export const WALL: Arrangement = {
  view: "wall",
  cols: 3,
  rows: 5,
  places: {
    Search: [0, 0],
    Expenses: [1, 0],
    Lists: [2, 0],
    Collection: [0, 1],
    Orders: [1, 1],
    Wishlist: [1, 2],
    Releases: [2, 2],
    Analytics: [0, 3],
    "How it works": [0, 4],
    Questions: [1, 4],
    "Next preorder": [2, 3],
  },
};

/** The page's last picture: the same cubes as one long low shelf. */
export const SHELF: Arrangement = {
  view: "shelf",
  cols: 7,
  rows: 2,
  tagSize: 1.25,
  tagsRight: ["Orders"],
  places: {
    "How it works": [0, 0],
    Questions: [0, 1],
    Collection: [1, 0],
    Orders: [2, 0],
    Releases: [2, 1],
    Expenses: [3, 1],
    Wishlist: [4, 0],
    Lists: [5, 0],
    Analytics: [4, 1],
    "Next preorder": [6, 0],
  },
};

/** The hero's cubes on a small screen. The figure and what stands by it come first. */
export const HERO_STRIP: Arrangement = {
  view: "strip",
  cols: 7,
  rows: 2,
  tagSize: 1.5,
  tagsRight: ["Orders"],
  places: {
    Collection: [0, 0],
    Orders: [1, 0],
    Wishlist: [1, 1],
    Releases: [2, 1],
    Expenses: [3, 0],
    Lists: [4, 0],
    Analytics: [3, 1],
    "Next preorder": [5, 0],
    "How it works": [6, 0],
    Questions: [6, 1],
  },
};

/** The hero's cubes on a phone: the four that show what the app keeps, whole on the screen. */
export const HERO_SHELF: Arrangement = {
  view: "shelf",
  cols: 3,
  rows: 2,
  tagSize: 1.7,
  tagsRight: ["Orders"],
  places: {
    Collection: [0, 0],
    Orders: [1, 0],
    Wishlist: [1, 1],
    Releases: [2, 1],
  },
};

/** The page's last picture on a phone: every cube in one tall cabinet that fits the screen. */
export const CABINET: Arrangement = {
  view: "shelf",
  cols: 3,
  rows: 5,
  tagSize: 1.7,
  tagsRight: ["Orders"],
  places: {
    Collection: [0, 0],
    Orders: [1, 0],
    Wishlist: [1, 1],
    Releases: [2, 1],
    Analytics: [0, 2],
    "Next preorder": [2, 2],
    Expenses: [0, 3],
    Lists: [1, 3],
    Search: [0, 4],
    "How it works": [1, 4],
    Questions: [2, 4],
  },
};

/** The page's last picture on a tablet. It starts at the preorder still on its way. */
export const CLOSING_STRIP: Arrangement = {
  view: "strip",
  cols: 7,
  rows: 2,
  tagSize: 1.5,
  places: {
    "Next preorder": [0, 0],
    Wishlist: [1, 0],
    Lists: [2, 0],
    Analytics: [1, 1],
    Collection: [3, 0],
    Releases: [4, 0],
    Expenses: [5, 0],
    Orders: [4, 1],
    "How it works": [6, 0],
    Questions: [6, 1],
  },
};
