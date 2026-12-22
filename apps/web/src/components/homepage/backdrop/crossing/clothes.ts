import type { Turned } from "./sprite";

/**
 * Clothes without their arms, twelve wide, from the collar down. c cloth, w white trim, a a second
 * cloth, k a crease.
 */
export const CLOTHES = {
  jacket: {
    toward: `
...aaaaaa...
..caaaaacc..
.vccccckccC.
.vccccckccC.
.kkkkkkkkkC.
.vccccckccC.
.vccccckccC.
.kkkkkkkkkC.
.vccccckccC.
.CCCCCCkCCC.`,
    away: `
...aaaaaa...
..cAAAAAAc..
.vcccccccCC.
.vcccccccCC.
.kkkkkkkkkk.
.vcccccccCC.
.vcccccccCC.
.kkkkkkkkkk.
.vcccccccCC.
.CCCCCCCCCC.`,
  },
  coat: {
    toward: `
...cwwwwc...
..cccwwkcc..
.vcccckkccC.
.vcccckcccC.
.vcccckcccC.
.vcccckcccC.
.kkkkkkkkkk.
.vcccckcccC.
.vcccckcccC.
.vcccckcccC.
.vcccckcccCC
vccccckcccCC
vccccckcccCC
vCCCCCkCCCCC`,
    away: `
...cccccc...
..cccccccc..
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.kkkkkkkkkk.
.vccckcccCC.
.vccckcccCC.
.vccckcccCC.
vcccckcccCCC
vcccckccccCC
vcccckccccCC
vCCCCkCCCCCC`,
  },
  hoodie: {
    toward: `
..CCCCCCCC..
.cCkkkkkkCc.
.vccwcccwcC.
.vccwcccwcC.
.vccwcccccC.
.vccccccccC.
.vckkkkkkcC.
.vkcccccckC.
.vkcccccckC.
..CkCkCkCk..`,
    away: `
...cccccc...
..cvccccCc..
.vkvccccCkC.
.vckccccKCC.
.vcckkkkcCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
..CkCkCkCk..`,
  },
  cardigan: {
    toward: `
...wwwwww...
..cwwaawwc..
.vcwwaawccC.
.vccwaawccC.
.vcccwwcccC.
.vccccwcccC.
.vccccwcccC.
.vCCCCwCCCC.
.bbBbbbBbbb.
bbbBbbbBbbBb
bbBbbbBbbbBb
bbBbbbBbbbBb`,
    away: `
...wwwwww...
..cccccccc..
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vCCCCCCCCC.
.bbBbbbBbbb.
bbbBbbbBbbBb
bbBbbbBbbbBb
bbBbbbBbbbBb`,
  },
  suit: {
    toward: `
...wwwwww...
..cwwkkwwc..
.vckwkkwkcC.
.vcckkkkccC.
.vccckkcccC.
.vcccckcccC.
.vcccckcccC.
.vcccckcccC.
.vcccckcccC.
.CCCCCkCCCC.`,
    away: `
...wwwwww...
..cccccccc..
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vcccccccCC.
.vccckcccCC.
.vccckcccCC.
.CCCCkCCCCC.`,
  },
  dress: {
    toward: `
...wwwwww...
..cwwkkwwc..
.wcwwkkwwcw.
.wwwwwwwwww.
..cwwwwwwc..
..cwwwwwwc..
..kkkkkkkk..
.ccwwwwwwcc.
.cwwwwwwwwC.
ccwwwwwwwwCC
ccwwwwwwwwCC
cccwwwwwwCCC
wwwwwwwwwwww`,
    away: `
...wwwwww...
..cccccccc..
.wcwccccwcw.
.wccwccwccw.
..cccwwccC..
..ccwccwcC..
..wwwwwwww..
.cwwwwwwwwC.
.ccwwccwwCC.
cccwccccwCCC
cccwccccwCCC
ccccccccCCCC
wwwwwwwwwwww`,
  },
} as const satisfies Record<string, Turned>;

export type ClothesName = keyof typeof CLOTHES;

/** Legs, twelve wide. The walk plays them in order: far leg out, passing, near leg out, passing. */
const TROUSERS = [
  `
.bbbbbbbbbb.
.bbbbbBbbbb.
.BBbb..bbbbb
BBBb...bbbbb
BBB.....bbbb
BBB.....bbbb
ff......bbbb
.ff.....ffff
.........fff`,
  `
.bbbbbbbbbb.
.bbbbBbbbbb.
.bbbbBBbbbb.
.bbbb.Bbbbb.
.bbbb.BBbbb.
.bbbb.BBbbb.
.bbbb..BBbb.
.ffff..ffff.
..fff..ffff.`,
  `
.bbbbbbbbbb.
.bbbbbBBBBB.
..bbbbbBBBB.
..bbbbbBBBB.
...bbbb.BBB.
...bbbb.fff.
...bbbb..ff.
...ffff.....
....fff.....`,
] as const;

const TROUSERS_AWAY = [
  `
.bbbbbbbbbb.
.bbbbBbbbbb.
.bbbb.bbbbb.
.bbbb..bbbb.
bbbb...bbbb.
bbbb...ffff.
bbbb....ff..
ffff........
ffff........`,
  TROUSERS[1],
  `
.bbbbbbbbbb.
.bbbbbBbbbb.
.bbbbb.bbbb.
.bbbbb.bbbbb
..bbbb..bbbb
..ffff..bbbb
...ff...bbbb
........ffff
........ffff`,
] as const;

const BARE = [
  `
............
............
.dss...sss..
.dss....sss.
.www....sss.
.ww.....www.
fff.....www.
.ff.....ffff
.........fff`,
  `
............
............
..sss.dss...
..sss.dss...
..sss.dss...
..www.www...
..www.www...
..fff.ffff..
..fff..fff..`,
  `
............
............
...sss.dss..
...sss.dss..
....sss.ww..
....www.fff.
....www..ff.
....ffff....
.....fff....`,
] as const;

const BARE_AWAY = [
  `
............
............
..sss..dss..
..sss..dss..
.sss...www..
.www...fff..
.www....f...
.fff........
.fff........`,
  BARE[1],
  `
............
............
..dss..sss..
..dss..sss..
..www...sss.
..fff...www.
...f....www.
........fff.
........fff.`,
] as const;

export const LEGS = {
  trousers: { toward: TROUSERS, away: TROUSERS_AWAY },
  bare: { toward: BARE, away: BARE_AWAY },
} as const;

/** One arm, four wide with the hand at its end: swung out, hanging and swung back. */
export const ARMS = {
  out: `
.vcC
.vcC
.vcCk
.vccC
..vcC
..vcC
...ss
...sd`,
  down: `
.vcC
.vcC
.vcC
.vcC
.vcC
.vcC
.vcC
..ss
..sd`,
  back: `
.vcC
.vcC
vvcC
vccC
vcC.
vcC.
ss..
sd..`,
  bent: `
.vcC
.vcC
.vcC
.vccC
.vcccs
..CCss`,
} as const;
