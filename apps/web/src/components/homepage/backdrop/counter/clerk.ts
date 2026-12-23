import { box, stamp } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import type { Palette } from "./palette";

/* d outline, h hair, i its light, s skin, S its shade, w shirt, a apron. */
const HEAD = `
......dddddd......
....ddhhhhhhdd....
...dhhhhhhhhhhd...
..dhhhiiihhhhhhd..
.dhhhiiihhhhhhhhd.
.dhhhihhhhhhhhhhd.
dhhhhhhhhhhhhhhhhd
dhhhhhhshhhhhhhhhd
dhhhhhsshhhshhhhhd
dhhhsssshhssssshhd
dhhsssssssssssshhd
dhhsssssssssssshhd
dhhsdddssssdddshhd
dhhsssssssssssshhd
dhhsssssssssssshhd
dhhSsssssSssssShhd
.dhhSssssssssShhd.
.dhhdSSSSSSSSdhhd.
..ddd.dSSSSd.ddd..`;

const TORSO = `
.......dSSSSSSd.......
....dddwSSSSSSwddd....
..ddwwaawSSSSwaawwdd..
.dwwwwaawwSSwwaawwwwd.
.dwwwwaawwwwwwaawwwwd.
.dwwwwaawwwwwwaawwwwd.
.dwwwwaaaaaaaaaawwwwd.
.dwwwwaaaaaaaaaawwwwd.
${".dwwwaaaaaaaaaaaawwwd.\n".repeat(22)}`;

const rowsOf = (text: string) => text.split("\n").slice(1);

/** The middle of the clerk. */
const MIDDLE = 32;

/** The longest an upper arm or a forearm is ever drawn. */
export const ARM = 15;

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

/** The arm on our right, from its shoulder over a hanging elbow to the hand. */
export function armTo(hand: Point): readonly [Point, Point, Point] {
  const shoulder: Point = [MIDDLE + 9, 24];
  const half = Math.hypot(hand[0] - shoulder[0], hand[1] - shoulder[1]) / 2;
  const drop = Math.min(6, Math.sqrt(Math.max(0, ARM ** 2 - half ** 2)) / 2);
  const elbow: Point = [(shoulder[0] + hand[0]) / 2 + drop / 2, (shoulder[1] + hand[1]) / 2 + drop];
  return [shoulder, elbow, hand];
}

export function drawArm(pen: Pen, { clerk }: Palette, to: Point) {
  const [shoulder, elbow, hand] = armTo(to);
  limb(pen, clerk.d, shoulder, elbow, 8);
  limb(pen, clerk.d, elbow, hand, 7);
  limb(pen, clerk.s, elbow, hand, 5);
  limb(pen, clerk.w, shoulder, elbow, 6);
}

/** The fingers over the edge of what the hand holds. */
export function drawFingers(pen: Pen, { clerk }: Palette, [x, y]: Point) {
  const left = Math.round(x) - 2;
  const top = Math.round(y);
  box(pen, clerk.d, left - 1, top, 7, 4);
  box(pen, clerk.s, left, top - 1, 5, 4);
}

/** The clerk without the arm that works, looking down at the counter. */
export function drawClerk(pen: Pen, { clerk }: Palette) {
  limb(pen, clerk.d, [MIDDLE - 10, 24], [MIDDLE - 12, 60], 8);
  limb(pen, clerk.w, [MIDDLE - 10, 24], [MIDDLE - 12, 60], 6);
  stamp(pen, rowsOf(TORSO), clerk, MIDDLE - 11, 18);
  stamp(pen, rowsOf(HEAD), clerk, MIDDLE - 9, 0);
}
