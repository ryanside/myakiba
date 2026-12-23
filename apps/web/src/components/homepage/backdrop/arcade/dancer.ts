import { box, sheet } from "../train/pixels";
import { mix } from "./palette";
import type { Palette } from "./palette";
import type { Lane } from "./games/steps";
import { drawHair, finish } from "./player";
import type { Look } from "./player";

/** Someone dancing with their back to us, both feet on the pad's middle at `x`, `y`. */
export const DANCER = { width: 56, height: 84, x: 28, y: 70 } as const;

const LOOK: Look = { style: "tails", hair: "#2b211d", cloth: "#f2f2f2" };

/** Where the stepping foot goes, and which foot it is. */
const STEPS = [
  { foot: "left", x: -13, y: 0 },
  { foot: "left", x: -2, y: 7 },
  { foot: "right", x: 2, y: -7 },
  { foot: "right", x: 13, y: 0 },
] as const;

export function drawDancer(palette: Palette, light: string, lane: Lane | undefined, down: boolean) {
  const pen = sheet(DANCER.width, DANCER.height);
  const step = lane === undefined ? undefined : STEPS[lane];
  const dip = down ? 1 : 0;
  const lean = step && Math.abs(step.x) > 5 ? Math.sign(step.x) : 0;
  const middle = DANCER.x + lean * 2;
  const hip = DANCER.y - 27 + dip;
  const cloth = LOOK.cloth;
  const shade = mix(cloth, "#000000", 0.32);
  const skin = "#f0c3a0";
  const feet = {
    left: step?.foot === "left" ? [DANCER.x + step.x, DANCER.y + step.y] : [DANCER.x - 5, DANCER.y],
    right:
      step?.foot === "right" ? [DANCER.x + step.x, DANCER.y + step.y] : [DANCER.x + 4, DANCER.y],
  } as const;
  for (const side of ["right", "left"] as const) {
    const [x = 0, y = 0] = feet[side];
    const from = middle + (side === "left" ? -4 : 4);
    const rows = y - hip;
    for (let i = 0; i < rows; i++) {
      const at = Math.round(from + (x - from) * (i / rows));
      const sock = i > rows - 9;
      box(pen, sock ? "#262626" : skin, at - 2, hip + i, 4, 1);
      box(pen, sock ? "#101010" : "#d79f7b", at + 1, hip + i, 1, 1);
    }
    box(pen, "#e8203a", x - 3, y - 2, 6, 3);
    box(pen, "#ffffff", x - 3, y, 6, 1);
  }
  for (let i = 0; i < 11; i++) {
    const half = 7 + Math.floor(i * 0.5);
    box(pen, "#3a3a3a", middle - half, hip - 5 + i, half * 2, 1);
    box(pen, "#222222", middle + half - 2, hip - 5 + i, 2, 1);
  }
  for (const pleat of [-6, -2, 2, 6]) box(pen, "#1c1c1c", middle + pleat, hip, 1, 6);
  const top = hip - 24;
  for (let i = 0; i < 20; i++) {
    const half = [5, 7, 8, 9][i] ?? (i > 13 ? 8 : 9);
    box(pen, cloth, middle - half, top + i, half * 2, 1);
    box(pen, shade, middle + half - 2, top + i, 2, 1);
  }
  const sway = down ? 2 : 0;
  const lift = lane === 2 ? -9 : sway;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 13; i++) {
      const out = 10 + Math.round(Math.sin((i / 13) * 2.4) * 5);
      const y = top + 3 + i + Math.round((lift * i) / 12);
      box(pen, i > 9 ? skin : cloth, middle + side * out - 2, y, 4, 2);
      if (side > 0 && i <= 9) box(pen, shade, middle + out + 1, y, 1, 2);
    }
  }
  drawHair(pen, LOOK, middle - 9, top - 16);
  return finish(pen, palette, light, hip + 5);
}
