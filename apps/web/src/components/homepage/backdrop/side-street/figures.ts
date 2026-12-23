import { FRINGE, LONG_BACK, PARTED, TWIN_BACK } from "../counter/figure-art";
import { drawFigure, pictureOf } from "../counter/figures";
import type { FigureName as CounterFigureName, Picture } from "../counter/figures";
import { sheet, stamp } from "../train/pixels";

/* Letters as in the counter's figures: h hair, H its shade, i its light, s skin, S its shade,
   I the eye's colour, c cloth, C its shade, w white, W its shade, a and g trims, b shoes. */
const KIMONO = `
..........ss..........
.......cccwwccc.......
......cccCwwCccc......
.....ccccCwwCcccc.....
....cccccCwCcccccc....
...ccCccccCcccccCcc...
...ccC.aaaaaaaa.Ccc...
..ccaC.aaggggaa.Cacc..
..cccC.aaaaaaaa.Cccc..
..cacC.cccCcccc.Ccac..
..cccC.cccCcccc.Cccc..
..CCCC.caCCccac.CCCC..
....s..cccCcccc..s....
.......cccCcacc.......
.......cacCcccc.......
.......ccCCcccc.......
.......ccCcccac.......
......cccCcccccc......
......cacCcacccc......
......CCCCCCCCCC......
.......ww....ww.......
......bbb....bbb......`;

const SAILOR = `
..........ss..........
.......wwcccccw.......
......wwwcaacwwww.....
.....wwWwwaawwWwww....
....sswWwaaaawWwss....
...ss..wwwaawww..ss...
..ss...wwwwwwww...s...
..s....WwwwwwwW...ss..
.......cccccccc....s..
......cCccCccCcc......
.....ccCccCccCccc.....
.....cCcccCcccCcc.....
....ccCcccCcccCccc....
.......ss....ss.......
.......ss....ss.......
.......sS....sS.......
.......kk....kk.......
.......kk....kk.......
.......kk....kk.......
.......kk....kk.......
.......bb....bb.......
......bbb....bbb......`;

const GOWN = `
..........ss..........
.......ccswwscc.......
......cccccccccc......
.....ssCccaaccCss.....
....ss.CccaaccC.ss....
....ss..cccccc..ss....
.....ss.gggggg.ss.....
......sscccccccs......
......cccCccCccc......
.....ccccCccCcccc.....
.....cccCccccCccc.....
....ccccCccccCcccc....
....cccCccccccCccc....
...ccccCccccccCcccc...
...cccCccccccccCccc...
..ccccCccccccccCcccc..
..cccCccccccccccCccc..
.ccccCccccccccccCcccc.
.cccCccccccccccccCccc.
wwwwwwwwwwwwwwwwwwwwww
.WwwWwwWwwWwwWwwWwwWw.`;

const WINGS = `
.ww..........................ww.
wwww........................wwww
wwwww......................wwwww
wwwwww....................wwwwww
wWwwwww..................wwwwwWw
wwWwwwww................wwwwwWww
.wwWwwwww..............wwwwwWww.
.wwwWwwwww............wwwwwWwww.
..wwwWwwwww..........wwwwwWwww..
..WwwwWwwwww........wwwwwWwwwW..
...WwwwWwwwww......wwwwwWwwwW...
....WwwwWwwww......wwwwWwwwW....
.....WwwwWwww......wwwWwwwW.....
......WWwwWww......wwWwwWW......
........WWwWw......wWwWW........
..........WW........WW..........`;

const DRAGON = `
.....gg........gg...........
......gg......gg............
......ggcccccccg............
.....ccccccccccccc..........
....cccciiccccccccc.........
...ccccccccccccccccc........
...ccwwccccccwwcccccc.......
...ccwkccccccwkccccccc......
...cccccccccccccccccc.......
...accccccccccaccccc...rr...
....cckkkkkkkccccccC..rrr...
.....cwcwcwcwcccccC..rrrrr..
......ccccccccccCC.rrrrrRr..
.......CCcccccCC..rrrrrRRr..
......cccccccccccrrrrrRRrr..
.....ccaaaaaaccccccrrRR.rr..
....cccaaaaaacccccCC.R...r..
...ccccaaaaaaccccccC........
..ccCccaaaaaaccCccccC.......
..cC.ccaaaaaacc.CccccC......
.ggg.caaaaaaaac..gggccC.....
.....ccaaaaaaccccccccccC....
....ccccaaaacccccccccccCC...
....cccccccccccccC.CccccCC..
....ccccCCccccccC...CcccccCc
...ccccC...CccccC.....CCccC.
...ggggg...ggggg............`;

const GUITAR = `
..............kk
.............kgk
............kk..
...........kk...
..........kk....
.....rr..kk.....
...rrrrrkk......
..rrwrrkkrr.....
.rrrrrkkrrr.....
.rrrwkkwrrr.....
..rrrrkrrr......
...RRRRRR.......`;

type Part = readonly [rows: string, x: number, y: number];
type Doll = {
  readonly width: number;
  readonly height: number;
  readonly parts: readonly Part[];
  readonly inks: Readonly<Record<string, string>>;
};

const FACE = {
  s: "#ffdcc4",
  S: "#f0b596",
  p: "#ff9d95",
  e: "#2a1a1f",
  m: "#c9515a",
  w: "#ffffff",
  W: "#c9d3dc",
};

/** Made up for this street, and stood in its showcases beside the ones the till sells. */
const DOLLS = {
  camellia: {
    width: 26,
    height: 38,
    parts: [
      [LONG_BACK, 4, 7],
      [KIMONO, 2, 16],
      [PARTED, 7, 5],
    ],
    inks: {
      ...FACE,
      h: "#2b2440",
      H: "#15101f",
      i: "#6b5a9c",
      I: "#c4312f",
      c: "#d8404a",
      C: "#9c2230",
      a: "#ffe3a0",
      g: "#2f9e7a",
      b: "#2a1a1f",
    },
  },
  band: {
    width: 28,
    height: 38,
    parts: [
      [TWIN_BACK, 1, 5],
      [SAILOR, 3, 16],
      [FRINGE, 8, 5],
      [GUITAR, 8, 18],
    ],
    inks: {
      ...FACE,
      h: "#e2574a",
      H: "#a8322f",
      i: "#ffa793",
      I: "#2f55b4",
      c: "#2b3a6b",
      C: "#1a2446",
      a: "#e8302a",
      k: "#22242e",
      b: "#4a2c20",
      r: "#ffb81c",
      R: "#c67c00",
      g: "#e9e9e9",
    },
  },
  angel: {
    width: 34,
    height: 38,
    parts: [
      [WINGS, 1, 9],
      [LONG_BACK, 8, 7],
      [GOWN, 6, 16],
      [FRINGE, 11, 5],
    ],
    inks: {
      ...FACE,
      h: "#c9a7f0",
      H: "#9372d2",
      i: "#f0e2ff",
      I: "#b0389a",
      c: "#f6f7fb",
      C: "#bfc9de",
      a: "#ffd23f",
      g: "#ffc21f",
    },
  },
  rose: {
    width: 26,
    height: 38,
    parts: [
      [LONG_BACK, 4, 7],
      [GOWN, 2, 16],
      [PARTED, 7, 5],
    ],
    inks: {
      ...FACE,
      h: "#f1e6c4",
      H: "#c9b27a",
      i: "#ffffff",
      I: "#2fae55",
      c: "#24306b",
      C: "#141b42",
      a: "#ffd23f",
      g: "#ffd23f",
      w: "#e9efff",
    },
  },
  dragon: {
    width: 28,
    height: 28,
    parts: [[DRAGON, 0, 0]],
    inks: {
      c: "#3fae5a",
      C: "#23753a",
      i: "#a6e6a0",
      a: "#f6e3a2",
      g: "#f2f0e2",
      w: "#ffffff",
      k: "#1d2b20",
      r: "#ff9a2e",
      R: "#c9601a",
    },
  },
} as const satisfies Readonly<Record<string, Doll>>;

type DollName = keyof typeof DOLLS;
export type FigureName = DollName | CounterFigureName;

const isDoll = (name: FigureName): name is DollName => name in DOLLS;

const rowsOf = (text: string) => text.split("\n").slice(1);

function drawDoll({ width, height, parts, inks }: Doll): Picture {
  const pen = sheet(width, height);
  for (const [rows, x, y] of parts) stamp(pen, rowsOf(rows), inks, x, y);
  return pictureOf(pen);
}

const drawn = new Map<FigureName, Picture>();

export function figureFor(name: FigureName): Picture {
  const known = drawn.get(name);
  if (known) return known;
  const picture = isDoll(name) ? drawDoll(DOLLS[name]) : drawFigure(name);
  drawn.set(name, picture);
  return picture;
}
