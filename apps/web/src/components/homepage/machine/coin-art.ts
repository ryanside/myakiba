import { ink } from "../backdrop/capsules/palette";
import type { Paper } from "../backdrop/capsules/palette";
import { toneAt } from "../backdrop/capsules/shade";
import { facing } from "../backdrop/capsules/sprite";
import { dot, makeSprite, stamp } from "../backdrop/capsules/surface";
import type { Sprite } from "../backdrop/capsules/surface";

/** Brass, as a five-yen coin is. */
const BRASS = [ink("5b3a08"), ink("9c6c14"), ink("d3a02e"), ink("f3cf6a")] as const;
const RADIUS = 9;
/** How far a coin that lies down rises above the one under it. */
const THICK = 5;
const FLAT_RADIUS = 3.6;

/** A coin from the front. */
function paintCoin(paper: Paper): Sprite {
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

/** A coin that lies on the floor, seen from a little above. */
function paintFlatCoin(paper: Paper): Sprite {
  const height = Math.ceil(FLAT_RADIUS * 2) + THICK + 1;
  const coin = makeSprite(RADIUS * 2, height);
  const reach = (dx: number, dy: number) => Math.hypot(dx / RADIUS, dy / FLAT_RADIUS);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < coin.width; x++) {
      const dx = x + 0.5 - RADIUS;
      const dy = y + 0.5 - FLAT_RADIUS;
      const face = reach(dx, dy);
      const wall = Math.abs(dy - THICK / 2) < THICK / 2 && Math.abs(dx) < RADIUS;
      if (face < 0.24) dot(coin, x, y, paper.outline);
      else if (face < 0.86) dot(coin, x, y, toneAt(BRASS, 0.92 - 0.25 * (dx / RADIUS), x, y));
      else if (face < 1) dot(coin, x, y, BRASS[3]);
      else if (wall || reach(dx, dy - THICK) < 1) {
        const under = reach(dx, dy - THICK + 1) > 1 && dy > THICK / 2;
        const lit = 0.55 - 0.4 * (dx / RADIUS) - (x % 3 === 0 ? 0.3 : 0);
        dot(coin, x, y, under ? paper.outline : toneAt(BRASS, lit, x, y));
      } else if (reach(dx, dy - THICK) < 1.24 && dy > THICK / 2) dot(coin, x, y, paper.outline);
    }
  }
  return coin;
}

export type Coins = {
  /** Paints the coins that are left, one on the other. */
  readonly stack: (to: Sprite, x: number, floor: number, coins: number) => void;
  /** Paints a coin on its way from the stack to the slot, from 0 to 1. */
  readonly pay: (to: Sprite, from: Place, slot: Place, part: number) => void;
};
type Place = { readonly x: number; readonly y: number };

export const topOfStack = (floor: number, coins: number) => floor - 5 - (coins - 1) * THICK;

export function makeCoins(paper: Paper): Coins {
  const face = paintCoin(paper);
  const flat = paintFlatCoin(paper);
  return {
    stack(to, x, floor, coins) {
      for (let at = 0; at < coins; at++) {
        const askew = [0, 1, -1, 0, 1][at] ?? 0;
        stamp(to, flat, x + askew, floor - at * THICK - flat.height / 2);
      }
    },
    pay(to, from, slot, part) {
      const going = part * part * (3 - 2 * part);
      const x = from.x + (slot.x - from.x) * going;
      const y = from.y + (slot.y - from.y) * part - Math.sin(Math.PI * part) * 42;
      const spin = part < 0.86 ? Math.abs(Math.cos(part * 11)) : 0;
      stamp(to, face, x, y, 1, Math.max(0.17, spin));
    },
  };
}
