import { PLASTICS, ink } from "../backdrop/capsules/palette";
import type { Paper } from "../backdrop/capsules/palette";
import { COINS } from "./rules";
import { dot, facing, makeSprite, stamp, toneAt } from "./surface";
import type { Sprite } from "./surface";

/** Brass, as a five-yen coin is. */
const BRASS = [ink("5b3a08"), ink("9c6c14"), ink("d3a02e"), ink("f3cf6a")] as const;
const RADIUS = 9;
const PLATE = 20;
const GAP = 4;
export const COINS_HEIGHT = 28;

/** How far apart the queued coins lie: side by side, or overlapping where there is little room. */
export type Pitch = 21 | 12;
export const coinsWidth = (pitch: Pitch) => pitch * (COINS - 1) + RADIUS * 2 + GAP + PLATE;

export function paintCoin(paper: Paper): Sprite {
  const coin = makeSprite(RADIUS * 2, RADIUS * 2);
  for (let y = 0; y < coin.height; y++) {
    for (let x = 0; x < coin.width; x++) {
      const dx = x + 0.5 - RADIUS;
      const dy = y + 0.5 - RADIUS;
      const out = Math.hypot(dx, dy);
      if (out > RADIUS || out < 2) continue;
      const edge = out > RADIUS - 1 || out < 3;
      const raised = out > RADIUS - 2.6;
      const lit = 0.3 + 0.62 * facing((dx / out) * 0.7, (dy / out) * 0.7) + (raised ? 0.2 : 0);
      dot(coin, x, y, edge ? paper.outline : toneAt(BRASS, lit, x, y));
    }
  }
  return coin;
}

/** The place a spent coin leaves in the queue. */
function paintGap(paper: Paper): Sprite {
  const gap = makeSprite(RADIUS * 2, RADIUS * 2);
  for (let y = 0; y < gap.height; y++) {
    for (let x = 0; x < gap.width; x++) {
      const out = Math.hypot(x + 0.5 - RADIUS, y + 0.5 - RADIUS);
      if (out > RADIUS - 2 && out < RADIUS - 1 && (x + y) % 2 === 0) dot(gap, x, y, paper.glass[1]);
    }
  }
  return gap;
}

function paintSlot(to: Sprite, paper: Paper): void {
  const left = to.width - PLATE;
  const { tones } = PLASTICS[6];
  for (let y = 0; y < to.height; y++) {
    for (let x = left; x < to.width; x++) {
      const inX = Math.min(x - left, to.width - 1 - x);
      const inY = Math.min(y, to.height - 1 - y);
      if (inX + inY < 2) continue;
      const slit = Math.abs(x + 0.5 - left - PLATE / 2) < 2 && inY > 4;
      const edge = inX === 0 || inY === 0 || inX + inY === 2;
      const lit = (x - left + y) / (PLATE + to.height);
      const colour = slit || edge ? paper.outline : toneAt(tones, 0.95 - lit * 0.6, x, y);
      dot(to, x, y, colour);
    }
  }
}

/** The queue of coins and the slot. `paid` runs from 0 to 1 as the next coin goes in. */
export function paintCoins(
  to: Sprite,
  coin: Sprite,
  pitch: Pitch,
  coins: number,
  paid: number,
  paper: Paper,
): void {
  const gap = paintGap(paper);
  to.pixels.fill(0);
  paintSlot(to, paper);
  const slit = to.width - PLATE / 2;
  const first = to.width - PLATE - GAP - RADIUS;
  const middle = to.height / 2;
  for (let place = COINS - 1; place >= 0; place--) {
    const queued = first - place * pitch;
    if (place >= coins) {
      stamp(to, gap, queued, middle);
    } else if (place > 0 || paid === 0) {
      stamp(to, coin, queued + Math.max(0, paid - 0.5) * 2 * pitch, middle);
    } else if (paid < 0.6) {
      const gone = paid / 0.6;
      stamp(to, coin, queued + (slit - queued) * gone, middle, 1, 1 - 0.8 * gone * gone);
    }
  }
}
