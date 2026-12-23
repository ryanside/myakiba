import { box, sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { bordered, drawFigure, pictureOf } from "./figures";
import type { FigureName, Picture } from "./figures";

const EDGE = "#1c1c1c";

/** A printed carton with a clear front, the way scale figures are sold. */
type Carton = {
  readonly figure: FigureName;
  readonly width: number;
  readonly height: number;
  readonly card: string;
  readonly shade: string;
  readonly light: string;
  /** The printed scene behind the figure, from the top down. */
  readonly scene: readonly string[];
  readonly spark: string;
  readonly ink: string;
  /** Which of the made-up titles it wears. */
  readonly title: 0 | 1 | 2;
  readonly motif: "stars" | "rays" | "dots" | "grid";
};

const CARTONS = {
  mage: {
    figure: "mage",
    width: 42,
    height: 61,
    card: "#ff5c9c",
    shade: "#c42f6d",
    light: "#ffa3c9",
    scene: ["#fff3c9", "#ffe2dc", "#ffc9de"],
    spark: "#ffffff",
    ink: "#ffffff",
    title: 0,
    motif: "stars",
  },
  knight: {
    figure: "knight",
    width: 42,
    height: 58,
    card: "#1f7be0",
    shade: "#1254a3",
    light: "#74b4f7",
    scene: ["#d9f1ff", "#bfe4fb", "#eaf7ff"],
    spark: "#ffffff",
    ink: "#ffffff",
    title: 1,
    motif: "rays",
  },
  idol: {
    figure: "idol",
    width: 42,
    height: 58,
    card: "#ffcf1f",
    shade: "#d19a00",
    light: "#ffe886",
    scene: ["#ff9cc4", "#ffb9d5", "#ffd7e6"],
    spark: "#ffffff",
    ink: "#1c1c1c",
    title: 2,
    motif: "dots",
  },
  fox: {
    figure: "fox",
    width: 40,
    height: 58,
    card: "#f7f4ee",
    shade: "#c9c2b6",
    light: "#ffffff",
    scene: ["#2fae8f", "#4cc3a5", "#86dcc5"],
    spark: "#ffffff",
    ink: "#c4161c",
    title: 0,
    motif: "rays",
  },
  mecha: {
    figure: "mecha",
    width: 46,
    height: 52,
    card: "#2b2e33",
    shade: "#131518",
    light: "#5d636b",
    scene: ["#ff9a2e", "#ffb14a", "#ffd07a"],
    spark: "#ffe3ab",
    ink: "#ffcf1f",
    title: 1,
    motif: "grid",
  },
  mint: {
    figure: "chibiMint",
    width: 34,
    height: 43,
    card: "#ff8a1c",
    shade: "#c45a00",
    light: "#ffbe7a",
    scene: ["#fff6dd", "#fff0c8", "#ffe6a8"],
    spark: "#ffc21f",
    ink: "#ffffff",
    title: 2,
    motif: "dots",
  },
  navy: {
    figure: "chibiNavy",
    width: 36,
    height: 43,
    card: "#00a99d",
    shade: "#00756e",
    light: "#6fdcd2",
    scene: ["#e4fbf7", "#cdf5ee", "#b5ece3"],
    spark: "#ffffff",
    ink: "#ffffff",
    title: 0,
    motif: "stars",
  },
  gold: {
    figure: "chibiGold",
    width: 34,
    height: 43,
    card: "#e8302a",
    shade: "#a11217",
    light: "#ff8078",
    scene: ["#dff3ff", "#cbe9fb", "#b5dcf4"],
    spark: "#ffffff",
    ink: "#ffffff",
    title: 1,
    motif: "dots",
  },
} as const satisfies Readonly<Record<string, Carton>>;

export const DEPTH = 6;
export const LID = 5;
const FOOT = 11;

function drawScene(pen: Pen, carton: Carton, x: number, y: number, w: number, h: number) {
  const { scene, spark, motif } = carton;
  const band = Math.ceil(h / scene.length);
  for (const [i, color] of scene.entries()) {
    box(pen, color, x, y + i * band, w, Math.min(band, h - i * band));
  }
  pen.save();
  pen.beginPath();
  pen.rect(x, y, w, h);
  pen.clip();
  if (motif === "stars") {
    for (const [sx, sy] of [
      [3, 7],
      [w - 6, 4],
      [5, 24],
      [w - 5, 30],
    ] as const) {
      box(pen, spark, x + sx - 1, y + sy, 3, 1);
      box(pen, spark, x + sx, y + sy - 1, 1, 3);
    }
  }
  if (motif === "rays") {
    for (let i = 0; i < w + h; i += 9) {
      for (let d = 0; d < h; d++) box(pen, spark, x + i - d, y + d, 3, 1);
    }
  }
  if (motif === "dots") {
    for (let dy = 2; dy < h; dy += 5) {
      for (let dx = 2 + (dy % 2) * 3; dx < w; dx += 6) box(pen, spark, x + dx, y + dy, 2, 2);
    }
  }
  if (motif === "grid") {
    for (let dy = 3; dy < h; dy += 6) box(pen, spark, x, y + dy, w, 1);
    for (let dx = 3; dx < w; dx += 6) box(pen, spark, x + dx, y, 1, h);
  }
  pen.restore();
}

/** Letter-like blocks, so no carton names a real title. */
const TITLES = [
  ["##.#..###.#.#.##..", "#..#..#.#.###.#.#.", "##.##.###.#.#.##.."],
  ["#.#.##.#.#.###.###", "##..#..###..#...#.", "#.#.##.#.#..#..###"],
  [".#..###.#.#.##.#..", "###..#..#.#.#..#..", "#.#..#..###.##.##."],
] as const;

type Body = {
  readonly width: number;
  readonly height: number;
  readonly card: string;
  readonly shade: string;
  readonly light: string;
};

/** A closed carton seen a little from above and from its right. `y` is the top of its front. */
export function drawBody(
  pen: Pen,
  { width, height, card, shade, light }: Body,
  x: number,
  y: number,
) {
  for (let i = 0; i <= LID; i++) {
    const lean = x + Math.round((i * DEPTH) / LID);
    box(pen, EDGE, lean, y - i, width, 1);
    if (i > 0 && i < LID) box(pen, light, lean + 1, y - i, width - 2, 1);
  }
  for (let i = 0; i < DEPTH; i++) {
    const rise = Math.round(((i + 1) * LID) / DEPTH);
    box(pen, EDGE, x + width + i, y - rise, 1, height);
    if (i < DEPTH - 1) box(pen, shade, x + width + i, y - rise + 1, 1, height - 2);
  }
  box(pen, EDGE, x, y, width, height);
  box(pen, card, x + 1, y + 1, width - 2, height - 2);
  box(pen, light, x + 1, y + 1, width - 2, 1);
  box(pen, light, x + 1, y + 1, 1, height - 2);
}

function drawCarton(carton: Carton): Picture {
  const { width, height, ink } = carton;
  const pen = sheet(width + DEPTH, height + LID);
  const front = LID;
  drawBody(pen, carton, 0, front);
  const [wx, wy, ww, wh] = [3, front + 4, width - 6, height - FOOT - 5];
  box(pen, EDGE, wx + 1, wy - 1, ww - 2, wh + 2);
  box(pen, EDGE, wx, wy, ww, wh);
  drawScene(pen, carton, wx + 1, wy, ww - 2, wh);
  const { image, width: fw, height: fh } = drawFigure(carton.figure);
  const stand = wy + wh - 3;
  box(pen, "#ffffff", wx + 5, stand, ww - 10, 1);
  box(pen, "#d7d7d7", wx + 4, stand + 1, ww - 8, 2);
  pen.drawImage(image, Math.round(width / 2 - fw / 2), stand + 1 - fh);
  for (let i = 0; i < 9; i++)
    box(pen, "rgb(255 255 255 / 0.55)", wx + ww - 4 - i, wy + 1 + i, 2, 1);
  for (let i = 0; i < 5; i++)
    box(pen, "rgb(255 255 255 / 0.55)", wx + ww - 3 - i, wy + 6 + i, 1, 1);
  const label = front + height - FOOT + 2;
  stamp(pen, TITLES[carton.title], { "#": ink }, 4, label);
  box(pen, ink, 4, label + 5, 12, 1);
  box(pen, "#ffd23f", width - 9, label, 5, 5);
  box(pen, "#fff6c8", width - 8, label + 1, 2, 2);
  return pictureOf(pen);
}

export const CAT = `
...dd..........
..drrd.........
..drrrd........
..drpprd...dddd
..drpprrdddrrrr
..drrrrrrrrrrrr
.drirrrrrrrrrrr
.diirrrrrrrrrrr
drirrrrrrrrrrrr
drrrrrdrrrrrrrr
drrrrdddrrrrrrr
drrrrdwdrrrrwww
drrrrdddrrrwwwd
drrpprrrrrrwdwd
.drpprrrrrrwwdw
.dRrrrrrrrrrwww
..dRRrrrrrrrrrr
...ddRRrrrrrrrr
....drddddddddd
...drrrdaaaaaaa
..drrrRdrrrwwgg
..drrrdrrrwwwgg
..dRrrdrrrwwwww
...dddrrrrwwwww
....drrrrrwwwww
...drrrdddrwwww
..drrrdrrrdrrrr
..drrdrwwrrdrrr
..dRrdrwwrrdRRR
...ddddddddd...`;

export const BUNNY = `
...ddd.........
..drrrd........
..drprd........
..drpprd.......
..drpprd.......
..drpprd.......
...drprd.......
...drrrd...dddd
....drrrdddrrrr
...drrrrrrrrrrr
..drirrrrrrrrrr
.driirrrrrrrrrr
.drirrrrrrrrrrr
drrrrrrrrrrrrrr
drrrrrddrrrrrrr
drrrrdddrrrrrrr
drrrrddrrrrrrdd
drrpprrrrrrrdrd
.drpprrrrrrrrdr
.dRrrrrrrrrrrrr
..dRRrrrrrrrrrr
...dddrrrrrrrrr
....ddddddddddd
...drrdaaaaaaaa
..drrrdaaaaaaaa
..drrddaaaaaaww
...dddaaaaaaaww
....daaaaaaaaaa
...drrrdddaaaaa
..drrpprrrddddd
..drpppprrrd...
..dRrpprrRd....
...dddddddd....`;

export function drawPlush(half: string, inks: Readonly<Record<string, string>>): Picture {
  const rows = half
    .split("\n")
    .slice(1)
    .map((row) => row + [...row].toReversed().join(""));
  const pen = sheet(30, rows.length);
  stamp(pen, rows, inks, 0, 0);
  return pictureOf(pen);
}

/** Printed on clear acrylic, with the clear rim left round the drawing. */
function drawAcrylic(name: FigureName, print: string): Picture {
  const cut = bordered(bordered(drawFigure(name), "#ffffff", 1), "#cfe6ee", 2);
  const rim = bordered(cut, "#7f9aa5", 1);
  const base = 26;
  const pen = sheet(Math.max(rim.width, base), rim.height + 3);
  const middle = Math.round(pen.canvas.width / 2);
  pen.drawImage(rim.image, middle - Math.round(rim.width / 2), 0);
  const y = rim.height - 3;
  box(pen, "#7f9aa5", middle - base / 2, y, base, 6);
  box(pen, "#e6f4f9", middle - base / 2 + 1, y + 1, base - 2, 4);
  box(pen, print, middle - base / 2 + 3, y + 2, base - 6, 2);
  return pictureOf(pen);
}

const ink = "#2b1a1c";

/** What gets paid for: each picture's lower left corner is where the thing touches the counter. */
export const GOODS = {
  mage: { price: 21_780, draw: () => drawCarton(CARTONS.mage) },
  knight: { price: 19_800, draw: () => drawCarton(CARTONS.knight) },
  idol: { price: 18_480, draw: () => drawCarton(CARTONS.idol) },
  fox: { price: 24_200, draw: () => drawCarton(CARTONS.fox) },
  mecha: { price: 8250, draw: () => drawCarton(CARTONS.mecha) },
  mint: { price: 6380, draw: () => drawCarton(CARTONS.mint) },
  navy: { price: 5940, draw: () => drawCarton(CARTONS.navy) },
  gold: { price: 6600, draw: () => drawCarton(CARTONS.gold) },
  cat: {
    price: 3960,
    draw: () =>
      drawPlush(CAT, {
        d: ink,
        r: "#ffb23e",
        R: "#dd7f14",
        i: "#ffd894",
        p: "#ff8f8f",
        w: "#fff6e6",
        a: "#1f7be0",
        g: "#ffe04a",
      }),
  },
  bunny: {
    price: 3300,
    draw: () =>
      drawPlush(BUNNY, {
        d: ink,
        r: "#ff9cc4",
        R: "#e0648f",
        i: "#ffd3e5",
        p: "#ff5c8f",
        a: "#35c3f2",
        w: "#ffffff",
      }),
  },
  standee: { price: 1650, draw: () => drawAcrylic("chibiGold", "#ff8fbc") },
  standeeFox: { price: 1980, draw: () => drawAcrylic("chibiMint", "#27c08a") },
} as const satisfies Readonly<
  Record<string, { readonly price: number; readonly draw: () => Picture }>
>;

export type GoodName = keyof typeof GOODS;

const drawn = new Map<GoodName, Picture>();

export function pictureFor(name: GoodName): Picture {
  const known = drawn.get(name);
  if (known) return known;
  const picture = GOODS[name].draw();
  drawn.set(name, picture);
  return picture;
}
