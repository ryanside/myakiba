import { PLASTICS } from "../backdrop/capsules/palette";
import type { Ink, Paper } from "../backdrop/capsules/palette";
import { toneAt } from "../backdrop/capsules/shade";
import { facing } from "../backdrop/capsules/sprite";
import type { Sprite } from "../backdrop/capsules/surface";

const RIDGES = 14;
/** The grip stands upright between turns. */
const REST = Math.PI / 2;
const [RED] = PLASTICS;
const METAL = PLASTICS[6];
const PIP = METAL.tones[3];

/** How far a point is inside a bar with round ends, and which way out is nearest. */
function insideBar(along: number, across: number, half: number, thick: number) {
  const past = Math.max(0, Math.abs(along) - (half - thick));
  const away = Math.hypot(past, across) || 0.01;
  return { depth: thick - away, along: (past * Math.sign(along)) / away, across: across / away };
}

/** Whether a point of the dial is on one of the two arrows that show which way it turns. */
function onArrow(out: number, turn: number): boolean {
  const middle = Math.sign(turn) * (Math.PI / 2);
  const toTip = middle + 0.86 - turn;
  if (toTip < 0 || toTip > 1.6) return false;
  return Math.abs(out - 0.63) < (toTip < 0.3 ? toTip * 0.42 : 0.024);
}

/**
 * Paints the crank from the front: a metal ring, a red dial with a ridged edge and a grip across
 * it, all one moulding. The light stays put as the crank turns.
 */
export function paintCrank(to: Sprite, radius: number, angle: number, paper: Paper): void {
  const { width, height, pixels } = to;
  const dial = radius - 5;
  const top = dial - 7;
  const half = dial - 5;
  const thick = Math.round(radius * 0.23);
  const alongX = Math.cos(angle - REST);
  const alongY = Math.sin(angle - REST);
  const along = (dx: number, dy: number) => dx * alongX + dy * alongY;
  const across = (dx: number, dy: number) => -dx * alongY + dy * alongX;
  const bar = (dx: number, dy: number) => insideBar(along(dx, dy), across(dx, dy), half, thick);

  const colourAt = (x: number, y: number): Ink => {
    const dx = x + 0.5 - width / 2;
    const dy = y + 0.5 - height / 2;
    const out = Math.hypot(dx, dy);
    if (out > radius) return 0;
    const nx = dx / (out || 1);
    const ny = dy / (out || 1);
    if (out > radius - 1) return paper.outline;
    if (out > dial + 1) return toneAt(METAL.tones, 0.45 + 0.6 * facing(nx * 0.8, ny * 0.8), x, y);
    if (out > dial) return paper.outline;

    const grip = bar(dx, dy);
    if (grip.depth > 0) {
      if (grip.depth < 1) return paper.outline;
      const lean = Math.max(0, 1 - grip.depth / (thick * 0.7)) * 0.95;
      const outX = grip.along * alongX - grip.across * alongY;
      const outY = grip.along * alongY + grip.across * alongX;
      if (Math.hypot(along(dx, dy) - half + thick, across(dx, dy)) < thick * 0.34) return PIP;
      return toneAt(RED.tones, 0.46 + 0.62 * facing(outX * lean, outY * lean), x, y);
    }
    const shaded = bar(dx - 3, dy - 4).depth > 0;
    if (out > top) {
      const ridge = Math.sin((Math.atan2(dy, dx) - angle) * RIDGES) > 0.35;
      const lit = 0.34 + 0.62 * facing(nx * 0.75, ny * 0.75) - (ridge ? 0.42 : 0);
      return toneAt(RED.tones, lit, x, y);
    }
    if (out > top - 1.2) return RED.tones[nx + ny < 0 ? 0 : 3];
    if (onArrow(out / dial, Math.atan2(across(dx, dy), along(dx, dy)))) return RED.tones[3];
    const dish = 0.36 - 0.12 * ((-dx - dy) / top);
    return toneAt(RED.tones, shaded ? 0.06 : dish, x, y);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels[y * width + x] = colourAt(x, y);
  }
}
