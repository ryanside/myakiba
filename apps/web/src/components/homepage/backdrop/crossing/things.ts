import type { Placed } from "./sprite";

/** What people carry: the only colour in the street. */
export type Thing = {
  /** Where it sits when its owner walks towards us, and away from us. */
  readonly toward: Placed;
  readonly away: Placed;
  /** Held up in both hands, hanging from one, or worn. */
  readonly hold: "hug" | "hang" | "wear";
  readonly inks: Readonly<Record<string, string>>;
};

const BAG = `
..n..n..
.nrnnrn.
rrrrrrrR
rrrrrrrR
rrwwwrrR
rrwwwrrR
rrrrrrrR
rrrrrrrR
rrrrrrRR`;

const SMALL_BAG = `
.n..n.
rrrrrR
rrrrrR
rrwrrR
rrrrrR
rrrrRR`;

const BOX = `
qqqqqqqqQ
rrrrrrrrR
rrwwwrrrR
rrwwwrrrR
rrrrrrrrR
rrrrrrrrR
rrrrrrrRR`;

const FIGURE_BOX = `
rrrrrrrrR
rqqmmqqrR
rqmmmmqrR
rqmsesqrR
rqqssqqrR
rqwwwwqrR
rqwwwwqrR
rqqs.sqrR
rqgggqqrR
rrrrrrrrR`;

const PLUSH = `
rr....rr
rrr..rrr
rrrrrrrr
rnrrrnrR
rrrwrrrR
.rwwwrR.
rrwwwrRR
rrrrrrRR
.rr..RR.`;

const RABBIT = `
.rr.rr..
.rr.rr..
.rq.rq..
rrrrrrr.
rnrrnrR.
rrqqrrR.
.rrrrR..
rrwwrrR.
rrrrrRR.`;

const BOOK = `
nrrrrrrr
nrqqqqrR
nrqwwqrR
nrqwwqrR
nrqqqqrR
nrrrrrrR
nrwwwrrR
nrrrrrrR
.wwwwwww`;

const TUBE = `
........ww.
.......qwwW
......qrrW.
.....qrrR..
....qrrR...
...qrrR....
..qrrR.....
.qrrR......
wwrR.......
.wW........`;

const BADGES = `
.gGGGGg.
gGGGGGGg
grqGgpGg
gqrGpgGg
gGGGGGGg
gygGtqGg
ggyGqtGg
gGGGGGGg
.gggggg.`;

const hang = (rows: string, inks: Thing["inks"]): Thing => ({
  hold: "hang",
  toward: { x: 7, y: 31, rows },
  away: { x: 7, y: 31, rows },
  inks,
});

const hug = (rows: string, inks: Thing["inks"]): Thing => ({
  hold: "hug",
  toward: { x: 13, y: 26, rows },
  away: { x: 18, y: 27, rows },
  inks,
});

export const THINGS = {
  redBag: hang(BAG, { r: "#e5342b", R: "#b01f1f", n: "#8f1717", w: "#ffffff" }),
  yellowBag: hang(BAG, { r: "#ffc916", R: "#dd9a05", n: "#a86e00", w: "#ffffff" }),
  blueBag: hang(BAG, { r: "#1f7ae0", R: "#1257ae", n: "#0c3f82", w: "#ffffff" }),
  greenBag: hang(SMALL_BAG, { r: "#1fae5b", R: "#108043", n: "#0b5c30", w: "#ffffff" }),
  pinkBag: hang(SMALL_BAG, { r: "#ff6fa5", R: "#dc447e", n: "#a62b59", w: "#ffffff" }),
  yellowBox: hug(BOX, { r: "#ffc916", R: "#dd9a05", q: "#ffe27a", Q: "#eab52a", w: "#e5342b" }),
  figure: hug(FIGURE_BOX, {
    r: "#ff5b8d",
    R: "#cf3264",
    q: "#ffe9f0",
    m: "#19b5b0",
    s: "#ffd9bd",
    e: "#5a2b1a",
    w: "#2f4f9e",
    g: "#b9c3cf",
  }),
  figureBlue: hug(FIGURE_BOX, {
    r: "#2f8df0",
    R: "#1a63b8",
    q: "#e4f2ff",
    m: "#ffb21a",
    s: "#ffd9bd",
    e: "#5a2b1a",
    w: "#e5342b",
    g: "#b9c3cf",
  }),
  figureOrange: hug(FIGURE_BOX, {
    r: "#ff8a1f",
    R: "#cc5f06",
    q: "#fff3df",
    m: "#7a3b22",
    s: "#ffd9bd",
    e: "#3a1a10",
    w: "#1fae5b",
    g: "#b9c3cf",
  }),
  plush: hug(PLUSH, { r: "#22bdb2", R: "#128c86", n: "#0b3f3e", w: "#e9fffb" }),
  rabbit: hug(RABBIT, { r: "#ff9ac0", R: "#e26b99", q: "#ffd3e3", n: "#6b2442", w: "#ffffff" }),
  book: hug(BOOK, { r: "#e5342b", R: "#b01f1f", n: "#7d1414", q: "#ffd84a", w: "#ffffff" }),
  poster: {
    hold: "wear",
    toward: { x: 17, y: 14, rows: TUBE },
    away: { x: 12, y: 22, rows: TUBE },
    inks: { r: "#ff8a1f", R: "#cc5f06", q: "#ffc285", w: "#ffffff", W: "#d8d2cc" },
  },
  badges: {
    hold: "wear",
    toward: { x: 7, y: 30, rows: BADGES },
    away: { x: 12, y: 25, rows: BADGES },
    inks: {
      g: "#3b3b3b",
      G: "#242424",
      r: "#e5342b",
      q: "#ff8fb8",
      p: "#1f7ae0",
      y: "#ffc916",
      t: "#22bdb2",
    },
  },
} as const satisfies Record<string, Thing>;

export type ThingName = keyof typeof THINGS;
