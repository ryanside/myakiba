import type { Turned } from "./sprite";

/** Heads, ten wide, turned three quarters towards the right. h hair, s skin, e eye, w white. */
export const HEADS = {
  short: {
    toward: `
...hhhhh..
.hhLLLhhh.
hhLLLhhhhh
hhLhhhhhhh
hhhhhhhshh
hhhhshssss
hhhsssssss
hdssesssed
.dssesssed
..dssssss.
...dddd...`,
    away: `
...hhhhh..
.hhLLLhhh.
hhLLLhhhhh
hhLLhhhhhh
hhhhhhhhhh
hhhhhhhhhH
hhhhhhhhds
HhhhhhhHds
.Hhhhhhhd.
..HhHhHd..
...dddd...`,
  },
  long: {
    toward: `
...hhhhh..
.hhLLLhhh.
hhLLLhhhhh
hhLhhhhhhh
hhhhhhshhh
hhhhssssss
hhhsssssss
hhhsesssed
hhhsesssed
hhhdsssss.
hhh.dddd..
hhhh....h.
hhhh......
hhhH......
.hhH......`,
    away: `
...hhhhh..
.hhLLLhhh.
hhLLLLhhhh
hhLLLhhhhh
hhhhhhhhhh
hhhhhhhhhh
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhH.
.hhhhhhhH.
.hhhhhhHH.
.hhHhhHhH.
..hH.hH...`,
  },
  bob: {
    toward: `
...hhhhh..
.hhLLLhhh.
hhLLLLhhhh
hhLLhhhhhh
hhhhhhhhhh
hhhhhhhhhh
hhhsssssss
hhhsesssed
hhhsesssed
hhhdssssH.
.hh.ddddH.`,
    away: `
...hhhhh..
.hhLLLhhh.
hhLLLLhhhh
hhLLLhhhhh
hhhhhhhhhh
hhhhhhhhhh
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhhH
HhhhhhhhH.
.HHhhHHH..`,
  },
  tails: {
    toward: `
....hhhhh...
..hhLLLhhh..
.hhLLLhhhhh.
whhLhhhhhhhw
hhhhhhhshhhh
hhhhhssssshh
hhhsssssssHh
hhhsesssed.h
hh.sesssed.h
hh.dsssss..h
hhh.dddd..hh
hhh.......h.
.hh.......h.
.hh.........
..h.........`,
    away: `
....hhhhh...
..hhLLLhhh..
.hhLLLhLhhh.
whhLLhLhhhhw
hhhhhhLhhhhh
hhhhhhLhhhhh
hhhhhhLhhhHh
hhhhhhLhhhHh
hh.hhhLhhHhh
hh..HHHHH.hh
hhh.dddd..hh
hhh.......hh
.hh.......h.
.hh.......h.
..h.........`,
  },
  cap: {
    toward: `
...ggggg..
.ggIIIggg.
.gIIIggggg
ggIIgggggg
gggggggggGG
hhGGGGGGGGGG
hhhsssssss
hdssesssed
.dssesssed
..dssssss.
...dddd...`,
    away: `
...ggggg..
.ggIIIggg.
.gIIIggggg
ggIIgggggg
gggggggggg
ggggwwgggG
hhhwhhwhhh
hhhhhhhhds
.Hhhhhhhd.
..HhHhHd..
...dddd...`,
  },
  beanie: {
    toward: `
....www...
...ggggg..
.ggIIIggg.
ggIIgggggg
ggIggggggg
GgGgGgGgGg
gGgGgGgGgG
hhsssssssd
hhssesssed
.hssesssed
..dssssss.
...dddd...`,
    away: `
....www...
...ggggg..
.ggIIIggg.
ggIIgggggg
ggIggggggg
GgGgGgGgGg
gGgGgGgGgG
hhhhhhhhhh
hhhhhhhhds
.HhhhhhHd.
..HhHhHd..
...dddd...`,
  },
  bun: {
    toward: `
...hhh....
..hLLhh...
...hhhh...
.hhLLLhhh.
hhLLLhhhhh
hhLhhhhhhh
hhhhhhshhh
hhhssssssh
hdddddsddd
.dsdedsded
..dddssddd
...sssss..
...dddd...`,
    away: `
...hhh....
..hLLhh...
..hhhhH...
.hhHHHhhh.
hhLLLhhhhh
hhLLhhhhhh
hhhhhhhhhh
hhhhhhhhhH
hhhhhhhhds
.Hhhhhhhd.
..Hhhhhd..
...ssss...
...dddd...`,
  },
  phones: {
    toward: `
..ggggggg.
.ghhLLhhhg
ghhLLhhhhh
ghLLhhhhhh
ghhhhhhshh
gghhhssshs
gIGsssssss
gIGsesssed
gGGsesssed
..dssssss.
...dddd...`,
    away: `
..ggggggg.
.ghhLLhhhg
ghhLLhhhhg
ghLLhhhhhg
ghhhhhhhhg
gghhhhhhgg
gIhhhhhhIG
gIhhhhhhIG
GGHhhhhHGG
..HhHhHd..
...dddd...`,
  },
  maid: {
    toward: `
...wwwww..
.wwhhhhhww
whhLLLhhhw
hhLLLhhhhh
hhLhhhhhhh
hhhhhhhshh
hhhhssssss
hhhsesssed
hhhsesssed
hhhdsssssh
hh..dddd.h
hh.......h
hh........`,
    away: `
...wwwww..
.wwhhhhhww
whhLLLhhhw
hhLLLhhhhh
hhLLhhhhhh
hhhhhhhhhh
hhhhhhhhhH
hhhhhhhhhH
hhhhhhhhhH
hhhhHHhhhH
hhhh..hhhH
hhh....hhH
.hh....hh.`,
  },
} as const satisfies Record<string, Turned>;

export type HeadName = keyof typeof HEADS;
