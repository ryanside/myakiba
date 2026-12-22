import { box, stamp } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import type { Palette } from "./palette";

/* d outline, h hair, H its shade, i its light, s skin, S its shade, m mouth, w shirt, W its shade,
   a apron, A its shade, y and g the mark new drivers and new staff wear. */
const HEAD = `
.........dddddddd.........
......ddddhhhhhhdddd......
.....dhhhhhhhhhhhhhhd.....
....dhhhhhiiiiihhhhhhd....
...dhhhhiiiiiiihhhhhhhd...
..dhhhhiiihhhhhhhhhhhhhd..
..dhhhhihhhhhhhhhhhhhhhd..
.dhhhhhhhhhhhhhhhhhhhhhhd.
.dhhhhhhhhhhshhhhhhhhhhhd.
.dhhhhhhhhhsshhhhshhhhhhd.
.dhhhhhshhsssshhssshhhhhd.
.dhhhhsssSsssssssssshhhhd.
.dhhhsssddddssddddssshhhd.
.dhhhsssssssssssssssshhhd.
.dhhhsssssssssssssssshhhd.
.dhhhsssssssssssssssshhhd.
.dhhhsssssssssssssssshhhd.
.dhHhsSSSsssssssSSSsshHhd.
.dhHhhssssssssssssssShHhd.
.dhHhhhssssssssssssShhHhd.
.dhHHhhhsssssssssSShhHHhd.
..dhHHdddSSSSSSSSdddHHhd..
...dddd.dSSSSSSSSd.dddd...`;

const EYES = {
  open: `
eee.....eee
ewe.....ewe
eee.....eee
eee.....eee`,
  shut: `
...........
...........
eee.....eee
...........`,
  glad: `
...........
.e.......e.
e.e.....e.e
...........`,
} as const;

const SMILE = `
m....m
.mmmm.`;

const TORSO = `
...............dSSSSSSSSd...............
........ddddddddWSSSSSSWdddddddd........
.....dddwwwwaawwwWSSSSWwwwaawwwwddd.....
...ddwwwwwwwaawwwwWSSWwwwwaawwwwwwwdd...
..dwwwwwwwwwaaWwwwwWWwwwwWaawwwwwwwwwd..
.dwwwwwwwwwwaawWwwwwwwwwWwaawwwwwwwwwwd.
.dwwwwwwwwwwaawwWwwwwwwWwwaawwwwwwwwwwd.
.dwwwwwwwwwwaawwwWwwwwWwwwaawwwwwwwwwwd.
.dwwwwwwwwwwaaaaaaaaaaaaaaaawwwwwwwwwwd.
.dwwwwwwwwwwaaaaaaaaaaaaaaaawwwwwwwwwwd.
.dwwwwwwwwwwaaaaaaaaaaaaaaaawwwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
.dwwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwwd.
..dwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwd..
..dwwwwwwwWaaaaaaaaaaaaaaaaaaWwwwwwwwd..
..ddWWWWWWWaaaaaaaaaaaaaaaaaaWWWWWWWdd..
...dddddddWaaaaaaaaaaaaaaaaaaWddddddd...
.........dWaAAAAAAAAAAAAAAAAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........
.........dWaAaaaaaaaaaaaaaaAaWd.........`;

/** 若葉マーク, the young leaf: be kind, this one is new. */
const NEW_HERE = `
w.....w
yw...wg
yyw.wgg
yyywggg
yyywggg
.yywgg.
..ywg..
...w...`;

const rowsOf = (text: string) => text.split("\n").slice(1);

export const CLERK = { width: 40, height: 68, shoulder: 28 } as const;

type Mood = keyof typeof EYES;
export type Pose = {
  readonly mood: Mood;
  /** How far the eyes look to the side, in pixels. */
  readonly look: number;
  /** How far the head and shoulders come down in a bow. */
  readonly bow: number;
  /** The hands, from the middle of the clerk's shoulders. */
  readonly left: Point;
  readonly right: Point;
};

function limb(pen: Pen, color: string, from: Point, to: Point, width: number) {
  const steps = Math.ceil(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]), 1));
  const half = Math.floor(width / 2);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(from[0] + ((to[0] - from[0]) * i) / steps);
    const y = Math.round(from[1] + ((to[1] - from[1]) * i) / steps);
    box(pen, color, x - half, y - half + 1, width, width - 2);
    box(pen, color, x - half + 1, y - half, width - 2, width);
  }
}

/** Bends the elbow outward, more when the hand is near. */
function elbowOf(shoulder: Point, hand: Point, side: -1 | 1): Point {
  const reach = Math.hypot(hand[0] - shoulder[0], hand[1] - shoulder[1]);
  const bend = Math.max(2, 17 - reach / 2.2);
  return [
    (shoulder[0] + hand[0]) / 2 + side * bend * 0.7,
    (shoulder[1] + hand[1]) / 2 + bend * 0.7,
  ];
}

export function drawArm(
  pen: Pen,
  { clerk }: Palette,
  at: Point,
  { bow, left, right }: Pose,
  side: "left" | "right",
) {
  const way = side === "left" ? -1 : 1;
  const hand = side === "left" ? left : right;
  const shoulder: Point = [at[0] + way * 14, at[1] + CLERK.shoulder + 6 + bow];
  const end: Point = [at[0] + hand[0], at[1] + CLERK.shoulder + hand[1]];
  const elbow = elbowOf(shoulder, end, way);
  const ink = clerk["d"] ?? "";
  const along = (share: number): Point => [
    end[0] + (elbow[0] - end[0]) * share,
    end[1] + (elbow[1] - end[1]) * share,
  ];
  const [sleeve, fold, skin] = [clerk["w"] ?? "", clerk["W"] ?? "", clerk["s"] ?? ""];
  limb(pen, ink, shoulder, elbow, 10);
  limb(pen, ink, elbow, end, 8);
  limb(pen, sleeve, shoulder, elbow, 8);
  limb(pen, skin, elbow, end, 6);
  limb(pen, fold, elbow, along(0.42), 6);
  limb(pen, sleeve, elbow, along(0.5), 6);
}

/** The clerk from the apron up, the top middle of the head at `at`. */
export function drawClerk(pen: Pen, { clerk }: Palette, at: Point, pose: Pose) {
  const x = at[0] - CLERK.width / 2;
  const y = at[1] + pose.bow;
  stamp(pen, rowsOf(TORSO), clerk, x, y + 22);
  stamp(pen, rowsOf(NEW_HERE), clerk, x + 14, y + 34);
  box(pen, clerk["w"] ?? "", x + 24, y + 36, 6, 4);
  box(pen, clerk["A"] ?? "", x + 25, y + 37, 4, 1);
  const nod = Math.round(pose.bow / 2);
  stamp(pen, rowsOf(HEAD), clerk, at[0] - 13, y + nod);
  stamp(pen, rowsOf(EYES[pose.mood]), clerk, at[0] - 6 + pose.look, y + nod + 13);
  stamp(pen, rowsOf(SMILE), clerk, at[0] - 3 + Math.sign(pose.look), y + nod + 18);
}

/** A hand scanner, its window at the left. */
const SCANNER = `
..ddddddddd..
.dKkkkkkkkkd.
drkkkkkkkkkkd
drkkkkkkkkkkd
.dKKKKkkkkkd.
..dddddkkkd..
......dkkd...
.....dkkkd...
.....dkkd....
.....dddd....`;

export function drawScanner(pen: Pen, { dark }: Palette, x: number, y: number) {
  const inks = {
    d: "#080808",
    k: dark ? "#4a4a4a" : "#3a3a3a",
    K: dark ? "#8a8a8a" : "#6a6a6a",
    r: "#ff2a2a",
  };
  stamp(pen, rowsOf(SCANNER), inks, x, y);
}
