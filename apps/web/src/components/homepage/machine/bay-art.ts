import { PLASTICS, ink } from "../backdrop/capsules/palette";
import type { Paper } from "../backdrop/capsules/palette";
import { paintCapsule, spriteSize } from "../backdrop/capsules/sprite";
import type { Half, Look } from "../backdrop/capsules/sprite";
import { dot, makeSprite, toneAt } from "./surface";
import type { Sprite } from "./surface";

/** The dark inside the machine, and the light that comes down the chute with the capsules. */
const DARK = [ink("0c0c0c"), ink("1b1b1b"), ink("333333"), ink("5a5a5a")] as const;
/** The tray's floor, up from the bay's lower edge. */
export const FLOOR = 24;
const LIP = 11;
const LIP_RISE = 13;

export function paintBay(width: number, height: number): Sprite {
  const bay = makeSprite(width, height);
  const floor = height - FLOOR;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = Math.abs(x + 0.5 - width / 2) / (width / 2);
      const down = y / floor;
      const beam = Math.max(0, 1 - across * (0.72 + 0.5 * down));
      const lit = y > floor - 8 ? 0.16 + 0.42 * beam : (0.12 + 0.62 * beam) * (1 - down) ** 1.5;
      dot(bay, x, y, toneAt(DARK, lit, x, y));
    }
  }
  return bay;
}

/** The front of the tray, low in the middle so that what lands behind it shows. */
export function paintLip(width: number): Sprite {
  const lip = makeSprite(width, LIP + LIP_RISE);
  const { tones } = PLASTICS[6];
  const ground = ink("141414");
  for (let x = 0; x < width; x++) {
    const across = Math.abs(x + 0.5 - width / 2) / (width / 2);
    const slope = Math.min(1, Math.max(0, (across - 0.62) / 0.26));
    const top = Math.round(LIP_RISE * (1 - slope * slope * (3 - 2 * slope)));
    for (let y = top; y < lip.height; y++) {
      const down = y - top;
      const lit = down < 3 ? 1 : 0.86 - (down / lip.height) * 0.5 - across * 0.1;
      dot(lip, x, y, down === 0 ? ground : toneAt(tones, lit, x, y));
    }
  }
  return lip;
}

export function paintHalf(look: Look, angle: number, paper: Paper, half: Half): Sprite {
  const size = spriteSize(look.radius);
  const sprite = makeSprite(size, size);
  paintCapsule(look, angle, paper, sprite.pixels, half);
  return sprite;
}
