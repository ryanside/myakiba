export type Cube = {
  readonly name: string;
  readonly href: string;
  readonly wide: number;
  readonly tall: number;
  readonly back: string;
  readonly prototype?: boolean;
  readonly scale: number;
};

export const CUBES = [
  { name: "Search", href: "#more", wide: 1, tall: 1, back: "#ff7a1a", scale: 1 },
  { name: "Wishlist", href: "#more", wide: 1, tall: 1, back: "#8a3dff", scale: 1 },
  { name: "Lists", href: "#more", wide: 1, tall: 1, back: "#a4e21a", scale: 1 },
  {
    name: "Collection",
    href: "#collection",
    wide: 1,
    tall: 2,
    back: "#19a7ff",
    scale: 1,
  },
  {
    name: "Orders",
    href: "#orders",
    wide: 2,
    tall: 1,
    back: "#12c06a",
    scale: 0.92,
  },
  {
    name: "Releases",
    href: "#releases",
    wide: 1,
    tall: 1,
    back: "#ff3b30",
    scale: 1.02,
  },
  {
    name: "Expenses",
    href: "#expenses",
    wide: 1,
    tall: 1,
    back: "#ffc800",
    scale: 1,
  },
  {
    name: "Analytics",
    href: "#analytics",
    wide: 2,
    tall: 1,
    back: "#00c8d7",
    scale: 0.94,
  },
  {
    name: "How it works",
    href: "#how-it-works",
    wide: 1,
    tall: 1,
    back: "#ff3f8e",
    scale: 1.1,
  },
  {
    name: "Questions",
    href: "#faqs",
    wide: 1,
    tall: 1,
    back: "#2f5bff",
    scale: 1,
  },
  {
    name: "Next preorder",
    href: "/signup",
    wide: 1,
    tall: 2,
    back: "#c9ccd6",
    scale: 1,
    prototype: true,
  },
] as const satisfies readonly Cube[];

export type CubeName = (typeof CUBES)[number]["name"];

export type Arrangement = {
  readonly view: "wall" | "shelf" | "strip";
  readonly cols: number;
  readonly rows: number;
  readonly places: Partial<Record<CubeName, readonly [col: number, row: number]>>;
  readonly tagsRight?: readonly CubeName[];
  readonly tagSize?: number;
};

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

export const SHELF: Arrangement = {
  view: "shelf",
  cols: 7,
  rows: 2,
  tagSize: 1.6,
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

export const CABINET: Arrangement = {
  view: "shelf",
  cols: 3,
  rows: 5,
  tagSize: 2,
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
