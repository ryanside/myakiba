import type { Figure } from "./people";
import { stamp } from "./pixels";
import type { Pen } from "./pixels";

/* People walking to the right, seen from the side. The letters are those of the people seen from
   behind. */
const SHORT = [
  "....HHHHH..",
  "...HHHHHHH.",
  "...HHHHHHHH",
  "...HHHHHSS.",
  "...HHHSSKS.",
  "....HSSSSS.",
  ".....SSSS..",
  "....CSSC...",
] as const;

const LONG = [
  "....HHHHH..",
  "...HHHHHHH.",
  "..HHHHHHHHH",
  "..HHHHHHSS.",
  "..HHHHSSKS.",
  "..HHHHSSSS.",
  "..HHHHSSS..",
  "..HHHHSC...",
  "..HHHHCC...",
  "..HHHHCCC..",
  "...HHCCCC..",
  "....HCCCC..",
] as const;

const CAP = [
  "....HHHHH..",
  "...HHHHHHH.",
  "...HHHHHHH.",
  "...KKKKKKKK",
  "...HHHSSKS.",
  "....HSSSSS.",
  ".....SSSS..",
  "....CSSC...",
] as const;

const COAT = [
  "...CCCCCC..",
  "...CCCCCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCDDCCC.",
  "...CCSSCCC.",
] as const;

/** The near arm bent forward around something. */
const HOLDING = ["DD....", "DDD...", ".DDDDS", "..DDDS"] as const;

const SKIRT = ["...PPPPPPP...", "..PPPQPPPQP..", "..PPQPPPQPPP.", "..PPQPPPQPPP."] as const;

/* A step with the near leg in front, then the far leg passing it. The far leg takes Q. */
const REACH = [
  "...PPPPPPP...",
  "...PPPPPPP...",
  "...QQPPPPPP..",
  "...QQQ.PPPP..",
  "..QQQ...PPP..",
  "..QQQ...PPP..",
  ".QQQ....PPPP.",
  ".QQQ.....PPP.",
  "QQQ......PPP.",
  "WWW......WWW.",
  ".WW......WWWW",
] as const;

const PASS = [
  "...PPPPPPP...",
  "...PPPPPPP...",
  "...PPPPPPQ...",
  "....PPPQQQ...",
  "....PPPQQQ...",
  "....PPPQQ....",
  "....PPPQ.....",
  "..QQPPP......",
  ".WQQPPP......",
  ".WW.WWW......",
  "....WWWW.....",
] as const;

const CHILD_BODY = [
  "...HHHH...",
  "..HHHHHH..",
  "..HHHHHHH.",
  "..HHHHSS..",
  "..HHHSKS..",
  "...HSSSS..",
  "....CCC...",
  "...CCCCC..",
  "...CDDCC..",
  "...CDDCC..",
  "...CDDCC..",
  "...CSSCC..",
] as const;

const CHILD_REACH = [
  "...PPPPP..",
  "...PPPPP..",
  "...QQ.PP..",
  "..SS...SS.",
  "..LL...LL.",
  ".WW....WW.",
  ".WW....WWW",
] as const;

const CHILD_PASS = [
  "...PPPPP..",
  "...PPPPP..",
  "...PPPQ...",
  "...SSS....",
  "..LLL.....",
  ".WWWW.....",
  "...WWW....",
] as const;

const PACK = [
  "..BBBB",
  ".BBBBB",
  "GBBBBB",
  "GBBBBB",
  "GBGGGG",
  "GBBBBB",
  "GBLLBB",
  "GBBBBB",
  ".GGGGG",
] as const;

const SATCHEL = [".BBB", "BBBB", "BGGG", "BBBB", ".GGG"] as const;
const BAG = [
  "..KKK..",
  ".K...K.",
  "BBBBBBB",
  "BBLLLBB",
  "BBLLLBB",
  "BBBBBBB",
  "BBBBBBB",
  "GGGGGGG",
];
const FAR_BAG = BAG.map((row) => row.replaceAll(/[BL]/g, "G"));
const BEAR = [
  "B...B",
  "BBBBB",
  "BKBKB",
  "BBBBB",
  ".BBB.",
  "BBBBB",
  "BBBBB",
  ".BBB.",
  "BB.BB",
] as const;
const PARCEL = [
  "BBBBBBB",
  "BLLLLLB",
  "BLLGLLB",
  "BLGGGLB",
  "BLLGLLB",
  "BLGGGLB",
  "BLLLLLB",
  "BBBBBBB",
] as const;

type Colors = Readonly<Record<string, string>>;
type Piece = readonly [rows: readonly string[], x: number, y: number];

type Profile = {
  /** Drawn behind the body, then over it. */
  readonly behind: readonly Piece[];
  readonly body: readonly Piece[];
  readonly front: readonly Piece[];
};

const TORSO: Piece = [COAT, 0, 7];

const PROFILES = {
  backpack: { behind: [[PACK, -2, 8]], body: [TORSO, [SHORT, 0, 0]], front: [] },
  tote: { behind: [], body: [TORSO, [LONG, 0, 0]], front: [[BAG, 2, 16]] },
  shopper: { behind: [[FAR_BAG, 6, 15]], body: [TORSO, [SHORT, 0, 0]], front: [[BAG, 1, 16]] },
  plush: {
    behind: [],
    body: [TORSO, [LONG, 0, 0]],
    front: [
      [BEAR, 8, 8],
      [HOLDING, 5, 11],
    ],
  },
  boxed: {
    behind: [],
    body: [TORSO, [CAP, 0, 0]],
    front: [
      [PARCEL, 8, 9],
      [HOLDING, 5, 12],
    ],
  },
  child: { behind: [[SATCHEL, 0, 7]], body: [[CHILD_BODY, 0, 0]], front: [] },
} as const satisfies Record<Figure, Profile>;

export const PROFILE = { width: 24, height: 29 } as const;
const LEFT = 6;

/** Draws a person at one of the four moments of a walk. */
export function drawProfile(pen: Pen, colors: Colors, figure: Figure, step: number) {
  const small = figure === "child";
  const passing = step % 2 === 1;
  const crossed: Colors = step < 2 ? colors : { ...colors, P: colors.Q ?? "", Q: colors.P ?? "" };
  const [reach, pass] = small ? [CHILD_REACH, CHILD_PASS] : [REACH, PASS];
  const legs = passing ? pass : reach;
  const top = PROFILE.height - legs.length;
  const head = top - (small ? 12 : 17) - (passing ? 1 : 0);
  const put = (pieces: readonly Piece[]) => {
    for (const [rows, x, y] of pieces) stamp(pen, rows, colors, LEFT + x, head + y);
  };
  const { behind, body, front } = PROFILES[figure];
  put(behind);
  if (figure === "plush") {
    const socks = colors.K ?? "";
    const far = colors.D ?? "";
    stamp(
      pen,
      legs,
      { ...crossed, P: step < 2 ? socks : far, Q: step < 2 ? far : socks },
      LEFT,
      top,
    );
    stamp(pen, SKIRT, colors, LEFT, top);
  } else stamp(pen, legs, crossed, LEFT, top);
  put(body);
  put(front);
}
