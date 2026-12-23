import { FRINGE, LONG_BACK, PARTED, TWIN_BACK } from "../counter/figure-art";
import { bordered, pictureOf } from "../counter/figures";
import type { Picture } from "../counter/figures";
import { sheet, stamp } from "../train/pixels";

/* Letters as in the counter's figures: h hair, H its shade, i its light, s skin, S its shade,
   I the eye's colour, c cloth, C its shade, w white, a and g trims, k trousers, b shoes. */
const DRESS = `
.....ss.....
...ccaacc...
..cccaaccc..
.ssCccccCss.
.ss.cccc.ss.
....gggg....
...cccccc...
..cccccccc..
.cCccCCccCc.
...ss..ss...
...bb..bb...`;

const COAT = `
.....ss.....
...ccwwcc...
..cccaaccc..
.cCccccccCc.
.cC.cccc.Cc.
.ss.gggg.ss.
...kkkkkk...
...kkkkkk...
...kk..kk...
...bb..bb...
..bbb..bbb..`;

const KIMONO = `
.....ss.....
...ccwwcc...
..cccwcccc..
.cccccccccc.
cccaaaaaaccc
ccCaaggaaCcc
CC.cccccc.CC
...cccCcc...
...cccCcc...
...ccCccc...
...bb..bb...`;

const EARS = `
.h........h.
hph......hph`;

const ROBOT = `
.....g......g.....
......gg..gg......
.......wkkw.......
......wwkkww......
......kttttk......
......wwrrww......
..yyy..kkkk..yyy..
.yyyyyyyyyyyyyyyy.
.yyYyykttttkyyYyy.
.YYk.yyykkyyy.kYY.
..kk.YyyyyyyY.kk..
.www..kkkkkk..www.
.wWw.wwwkkwww.wWw.
.www.wwwkkwww.www.
..k..wWw..wWw..k..
.....kkk..kkk.....
....yyyy..yyyy....
....yYyy..yyYy....
....wwww..wwww....
...wwwww..wwwww...
...kkkkk..kkkkk...`;

const FACE = { s: "#ffdcc4", S: "#f0b596", p: "#ff9d95", e: "#2a1a1f", m: "#c9515a", w: "#ffffff" };

type Part = readonly [rows: string, x: number, y: number];
type Figure = { readonly parts: readonly Part[]; readonly inks: Readonly<Record<string, string>> };

const [WIDTH, HEIGHT] = [26, 23];
const LONG: Part = [LONG_BACK, 4, 2];
const TWIN: Part = [TWIN_BACK, 0, 2];
const LOOSE: Part = [FRINGE, 7, 1];
const SPLIT: Part = [PARTED, 7, 1];

/** The lower shelf and then the upper one. Someone stands in front of the lower one's last case. */
const SHELVES: readonly (readonly Figure[])[] = [
  [
    {
      parts: [LONG, [KIMONO, 7, 12], SPLIT],
      inks: {
        ...FACE,
        h: "#33303c",
        H: "#17151d",
        i: "#6d6a78",
        I: "#c4312f",
        c: "#d8404a",
        C: "#9c2230",
        a: "#ffd23f",
        g: "#2f9e7a",
        b: "#2a1a1f",
      },
    },
    {
      parts: [[DRESS, 7, 12], LOOSE, [EARS, 7, 0]],
      inks: {
        ...FACE,
        h: "#f7f3ea",
        H: "#c3b6a2",
        i: "#ffffff",
        I: "#e8302a",
        c: "#e8302a",
        C: "#ad1a1f",
        a: "#ffffff",
        g: "#ffc21f",
        b: "#2b2b2b",
      },
    },
    {
      parts: [TWIN, [COAT, 7, 12], LOOSE],
      inks: {
        ...FACE,
        h: "#2f6fc4",
        H: "#1c437c",
        i: "#86b6f0",
        I: "#e0a010",
        c: "#ffffff",
        C: "#c3cdd6",
        a: "#1f7be0",
        g: "#33353b",
        k: "#33353b",
        b: "#111111",
      },
    },
  ],
  [
    {
      parts: [LONG, [DRESS, 7, 12], LOOSE],
      inks: {
        ...FACE,
        h: "#ffd766",
        H: "#d49a2c",
        i: "#fff4c4",
        I: "#1f7be0",
        c: "#2f6fd0",
        C: "#1d4b98",
        a: "#ffffff",
        g: "#ffffff",
        b: "#5a3216",
      },
    },
    {
      parts: [[ROBOT, 4, 2]],
      inks: {
        w: "#f4f4f4",
        W: "#a8adb3",
        k: "#30343a",
        y: "#e8302a",
        Y: "#a81a20",
        t: "#22e0d0",
        r: "#ffc21f",
        g: "#ffc21f",
      },
    },
    {
      parts: [TWIN, [DRESS, 7, 12], LOOSE],
      inks: {
        ...FACE,
        h: "#ff8fbc",
        H: "#d94c88",
        i: "#ffd0e2",
        I: "#19a7a0",
        c: "#2b2b30",
        C: "#111114",
        a: "#ffffff",
        g: "#e8302a",
        b: "#111111",
      },
    },
    {
      parts: [[COAT, 7, 12], SPLIT],
      inks: {
        ...FACE,
        h: "#27a87c",
        H: "#126b4c",
        i: "#7fdcb8",
        I: "#c9515a",
        c: "#f2f2f2",
        C: "#bcc6ce",
        a: "#e8302a",
        g: "#5a3216",
        k: "#25306f",
        b: "#5a3216",
      },
    },
  ],
];

const rowsOf = (text: string) => text.split("\n").slice(1);

function paintFigure({ parts, inks }: Figure): Picture {
  const pen = sheet(WIDTH, HEIGHT);
  for (const [rows, x, y] of parts) stamp(pen, rowsOf(rows), inks, x, y);
  return bordered(pictureOf(pen), "#4a4038", 1);
}

/** The figures on a shelf, counted from the bottom. Their feet are on the last row but one. */
export const figuresOn = (shelf: number): readonly Picture[] =>
  (SHELVES[shelf] ?? []).map((figure) => paintFigure(figure));
