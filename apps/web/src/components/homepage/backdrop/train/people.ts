import type { Palette } from "./palette";
import { sheet, stamp } from "./pixels";
import type { Pen } from "./pixels";

/* People waiting with their backs to us. H hair, S skin, C and D coat, P and Q legs, W shoes,
   B and G what they carry, K its lines, L its white. */
const BACKPACK = [
  "....HHHHH.....",
  "...HHHHHHH....",
  "...HHHHHHH....",
  "...HHHHHHH....",
  "...SHHHHHS....",
  "....HHHHH.....",
  ".....SSS......",
  "...CCCCCCC....",
  "..CCGBBBGCC...",
  "..CGBBBBBGC...",
  ".CCBBBBBBBCC..",
  ".CCBBBBBBBCC..",
  ".CCBGGGGGBCC..",
  ".CCBBBBBBBCC..",
  ".CDBBLLBBBDC..",
  ".CDBBLLBBBDC..",
  ".SDGBBBBBGDS..",
  "...PPPPPPP....",
  "...PPPPPPP....",
  "...PPPQPPP....",
  "...PPP.PPP....",
  "...PPP.PPP....",
  "...PPP.PPP....",
  "...PPQ.PPQ....",
  "...PPQ.PPQ....",
  "...PPQ.PPQ....",
  "...WWW.WWW....",
  "..WWWW.WWWW...",
] as const;

const TOTE = [
  ".....HHHH.....",
  "....HHHHHH....",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "..CHHHHHHHHC..",
  "..CCHHHHHHCC..",
  ".CCCHHHHHHCCC.",
  ".CCCCHHHHCCCC.",
  ".CDCCCHHCCCDC.",
  ".CDCCCCCCCCDC.",
  ".CDCCCCCCCCDC.",
  ".CDDDDDDDDDDC.",
  ".CDCCCCCCCCDK.",
  ".SCCCCCCCCCKSK",
  "..CCCCCCCCBBBB",
  "..CCCCCCCCBBBB",
  "..CCCCCCCDBBBB",
  "...PPPPPP.BLLB",
  "....PP.PP.BLLB",
  "....PP.PP.BBBB",
  "....PP.PP.GGGG",
  "....PP.PP.....",
  "....WW.WW.....",
  "....WW.WW.....",
  "...WWW.WWW....",
] as const;

const SHOPPER = [
  ".....HHHHH......",
  "....HHHHHHH.....",
  "....HHHHHHH.....",
  "....HHHHHHS.....",
  "....HHHHHSS.....",
  ".....HHHHS......",
  "......SS........",
  "....CCCCCC......",
  "...CCCCCCCC.....",
  "..CCCCCCCCCC....",
  "..CCDCCCCDCC....",
  "..CCDCCCCDCC....",
  "..CCDCCCCDCC....",
  "..CCDCCCCDCC....",
  "..CCDCCCCDCC....",
  "..CCDDDDDDCC....",
  "..SSCCCCCCSS....",
  "...KPPPPPPPK....",
  "..K.KPPPPPK.K...",
  ".BBBBBPPQBBBBBB.",
  ".BBBBBPPQBBBBBB.",
  ".BLLLBPPQBLLLLB.",
  ".BLLLBPPQBLLLLB.",
  ".BBBBBPPQBBBBBB.",
  ".BBBBBPPQBBBBBB.",
  ".GGGGGPPQGGGGGG.",
  "....WWWWWW......",
  "...WWWW.WWWW....",
] as const;

const PLUSH = [
  "......HH........",
  "....HHHHHH......",
  "...HHHHHHHH.....",
  "...HHHHHHHH.....",
  "...HHHHHHHH.....",
  "....HHHHHH......",
  "...HH.SS.HH.....",
  "...HH.CC.HH.....",
  "...HCCCCCCH.....",
  "..CCCCCCCCCC....",
  "..CDCCCCCCDCB.B.",
  "..CDCCCCCCDCBBB.",
  "..CDCCCCCCDBBBBB",
  "..CDCCCCCCDBKBKB",
  "..CDCCCCCCSBBBBB",
  "..SCCCCCCCCSBBB.",
  "...PPPPPPPPBBBBB",
  "..PPQPPQPPPPBBB.",
  "..PPQPPQPPQPB.B.",
  "..PPQPPQPPQP....",
  "....SS..SS......",
  "....SS..SS......",
  "....KK..KK......",
  "....KK..KK......",
  "....KK..KK......",
  "....KK..KK......",
  "....WW..WW......",
  "...WWW..WWW.....",
] as const;

const BOXED = [
  "....HHHHHH....",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...KKKKKKKK...",
  "...SHHHHHHS...",
  "....HHHHHH....",
  ".....SSSS.....",
  "...CCCCCCCC...",
  "..CCCCCCCCCC..",
  "..CCCCCCCCCC..",
  ".CCDCCCCCCDCC.",
  "BBBBBBCCCCDCC.",
  "BLLLLBCCCCDCC.",
  "BLGGLBCCCCDCC.",
  "BLGGLBCCCCDCC.",
  "BGGGGBCCCCDCC.",
  "BLGGLBDDDDDCC.",
  "BLGLGBCCCCCSS.",
  "BLLLLBPPPPP...",
  "BBBBBBPPPPP...",
  "....PPPQPPP...",
  "....PPP.PPP...",
  "....PPP.PPP...",
  "....PPQ.PPQ...",
  "....PPQ.PPQ...",
  "....PPQ.PPQ...",
  "....WWW.WWW...",
  "...WWWW.WWWW..",
] as const;

const CHILD = [
  "....HHHH....",
  "...HHHHHH...",
  "..HHHHHHHH..",
  "..HHHHHHHH..",
  "..SHHHHHHS..",
  "...HHHHHH...",
  "....CCCC....",
  "..CCBBBBCC..",
  ".CCBBGGBBCC.",
  ".CCBBBBBBCC.",
  ".SCBBLLBBCS.",
  "..CGBBBBGC..",
  "...PPPPPP...",
  "...PPPPPP...",
  "...PP..PP...",
  "...SS..SS...",
  "...LL..LL...",
  "...WW..WW...",
  "..WWW..WWW..",
] as const;

const FIGURES = {
  backpack: BACKPACK,
  tote: TOTE,
  shopper: SHOPPER,
  plush: PLUSH,
  boxed: BOXED,
  child: CHILD,
} as const satisfies Record<string, readonly string[]>;

export type Figure = keyof typeof FIGURES;

/** Standing still, or one of the two steps of a walk. */
export type Stride = 0 | 1 | 2;

export type Pose = {
  readonly figure: Figure;
  readonly goods: string;
  readonly stride: Stride;
  readonly facing: "away" | "toward" | "aside";
};

const LEGS = 7;
const HEADROOM = 1;

/** Turns the back of a head into a face, by the skin that shows under the fringe. */
function faceOf(row: string, index: number): string {
  if (index < 3 || index > 5) return row;
  const from = row.search(/[HKS]/);
  const to = row.search(/[HKS][^HKS]*$/) + 1;
  if (to - from < 5) return row;
  return `${row.slice(0, from + 1)}${"S".repeat(to - from - 2)}${row.slice(to - 1)}`;
}

function drawPerson(palette: Palette, { figure, goods, stride, facing }: Pose): HTMLCanvasElement {
  const plain: readonly string[] = FIGURES[figure];
  const rows = facing === "toward" ? plain.map(faceOf) : plain;
  const width = rows[0]?.length ?? 0;
  const pen = sheet(width + 4, rows.length + HEADROOM);
  const { hair, skin, coat, coatShade, legs, legsShade, shoes } = palette.people;
  const colors = {
    H: hair,
    S: skin,
    C: coat,
    D: coatShade,
    P: legs,
    Q: legsShade,
    W: shoes,
    B: goods,
    G: `color-mix(in srgb, ${goods}, #000 22%)`,
    K: palette.person,
    L: "#ffffff",
  };
  const knee = rows.length - LEGS;
  const middle = Math.floor(width / 2);
  stamp(pen, rows.slice(knee - 1, knee), colors, 2, knee - 1 + HEADROOM);
  stamp(pen, rows.slice(0, knee), colors, 2, HEADROOM - (stride === 2 ? 1 : 0));
  const left = rows.slice(knee).map((row) => row.slice(0, middle));
  const right = rows.slice(knee).map((row) => row.slice(middle));
  const apart = facing === "aside" && stride === 1 ? 2 : 0;
  const lifted = apart === 0 ? stride : 0;
  const top = knee + HEADROOM;
  stamp(pen, left, colors, 2 - apart, top - (lifted === 1 ? 1 : 0));
  stamp(pen, right, colors, 2 + middle + apart, top - (lifted === 2 ? 1 : 0));
  return pen.canvas;
}

/** Draws people from a cache, because the same few poses come back every frame. */
export class Wardrobe {
  readonly #drawn = new Map<string, HTMLCanvasElement>();

  readonly #palette: Palette;

  constructor(palette: Palette) {
    this.#palette = palette;
  }

  draw(pen: Pen, pose: Pose, center: number, feet: number) {
    const key = `${pose.figure} ${pose.goods} ${pose.stride} ${pose.facing}`;
    const canvas = this.#drawn.get(key) ?? drawPerson(this.#palette, pose);
    this.#drawn.set(key, canvas);
    pen.drawImage(canvas, Math.round(center - canvas.width / 2), Math.round(feet - canvas.height));
  }
}
