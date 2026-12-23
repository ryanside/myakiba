import type { Group } from "three";
import type { Cast } from "./items/cast";
import { makeFigure, makePlush } from "./items/figure";
import {
  makeBlindBox,
  makeBooks,
  makeCalendar,
  makeKeycaps,
  makeParcels,
  makePig,
  makePodium,
  makePuzzle,
  makeRobot,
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
    make: makeRobot,
    scale: 1.15,
    prototype: true,
  },
] as const satisfies readonly Cube[];

export type CubeName = (typeof CUBES)[number]["name"];

/** Where the cubes stand and how the camera looks at them. */
export type Arrangement = {
  readonly cols: number;
  readonly rows: number;
  readonly places: Partial<Record<CubeName, readonly [col: number, row: number]>>;
  /** Cubes whose name tag hangs on the right, because a neighbour's item covers the left. */
  readonly tagsRight?: readonly CubeName[];
};

/** The hero's wall: it stands at an angle and runs off the top, the bottom and the right. */
export const WALL: Arrangement = {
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
  cols: 7,
  rows: 2,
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
