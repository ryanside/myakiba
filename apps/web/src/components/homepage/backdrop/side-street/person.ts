import { bordered, pictureOf } from "../counter/figures";
import type { Picture } from "../counter/figures";
import { sheet, stamp } from "../train/pixels";

/* h hair, H its shade, i its light, c coat, C its shade, s skin, k skirt, K its shade, l tights,
   b shoes. */
const HAIR = [
  "....hhhhhh....",
  "..hhhhhhhhhh..",
  ".hhhiihhhhhhh.",
  ".hhiihhhhhhhh.",
  "hhiihhhhhhhhhH",
  "hhihhhhhhhhhhH",
  "hhihhhhhhhhhhH",
  "hhhhhhhhhhhhhH",
  "hhhhhhhhhhhhHH",
  "hhhhHhhhhHhhHH",
  "hhhhHhhhhHhhHH",
  ".hhhHhhhhHhhH.",
  ".hhHhhhhhHhHH.",
  "..h.hhh.hhh...",
] as const;

const COAT = [
  "....cccccccc....",
  "..ccccccccccCC..",
  ".ccccccccccccCC.",
  ".cccCcccccccCcC.",
  ".ccCccccccccCcC.",
  ".ccCcccccccCCcC.",
  ".ccCcccccccCCcC.",
  ".ccCccccccCCCcC.",
  ".ccCccccccCCCcC.",
  ".ssCccccccCCCss.",
  "...cccccccCCC...",
  "...kkkKkkKkkK...",
  "...kkkKkkKkkK...",
  "..kkkKkkkkKkkK..",
  "..kkkKkkkkKkkK..",
] as const;

const LEGS = [
  "....lll..lll....",
  "....lll..lll....",
  "....lll..lll....",
  "....lll..lll....",
  "....lll..lll....",
  "....lll..lll....",
  "....bbb..bbb....",
  "...bbbb..bbbb...",
] as const;

/** The left knee is bent, so its heel is off the ground. */
const LEGS_AT_EASE = [
  "....lll..lll....",
  "....lll..lll....",
  "...lll...lll....",
  "...lll...lll....",
  "...lll...lll....",
  "....bbb..lll....",
  "....bbb..bbb....",
  "....bbb..bbbb...",
] as const;

const INKS = {
  h: "#6b4330",
  H: "#472a1d",
  i: "#97674b",
  c: "#4a6178",
  C: "#334557",
  s: "#f3c7a5",
  k: "#a3a5ab",
  K: "#7c7e85",
  l: "#2a2b31",
  b: "#5a3823",
};

export type Pose = "still" | "tilt" | "ease";

/** How far the head leans at the top, the middle and the chin. */
const TILTS = { still: [0, 0, 0], tilt: [2, 1, 0], ease: [1, 1, 1] } as const satisfies Record<
  Pose,
  readonly number[]
>;

/** Someone with their back to us. Their feet are on the last row but one. */
export function paintPerson(pose: Pose, ink: string): Picture {
  const pen = sheet(20, 36);
  stamp(pen, pose === "ease" ? LEGS_AT_EASE : LEGS, INKS, 2, 28);
  stamp(pen, COAT, INKS, pose === "ease" ? 3 : 2, 13);
  for (const [i, lean] of TILTS[pose].entries())
    stamp(pen, HAIR.slice(i * 5, i * 5 + 5), INKS, 3 + lean, i * 5);
  return bordered(pictureOf(pen), ink, 1);
}
