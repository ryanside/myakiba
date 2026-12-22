import { PAPERS, PLASTICS, ink } from "../backdrop/capsules/palette";
import type { Theme } from "../backdrop/capsules/palette";
import { makeSprite, stamp } from "../backdrop/capsules/surface";
import type { Sprite } from "../backdrop/capsules/surface";
import { paintSilhouette, paintToy } from "../backdrop/capsules/toy-art";
import { TOYS } from "../backdrop/capsules/toys";
import { paintBack, paintFront } from "./body-art";
import { makeCoins, topOfStack } from "./coin-art";
import { paintCrank } from "./crank-art";
import type { Plan } from "./plan";
import type { Found } from "./rules";

const MISSING = ink("383838");

export type Pose = {
  readonly angle: number;
  readonly pressed: boolean;
  /** The coins that stand beside the machine. */
  readonly coins: number;
  /** How far the coin of this turn is on its way to the slot, or 1 when it is in. */
  readonly paid: number;
  readonly shelf: readonly Found[];
  /** The toy that has just come out, and how far it is from filling its place on the sign. */
  readonly arriving: { readonly toy: number; readonly part: number } | null;
};

type Layers = {
  readonly inside: (to: Sprite) => void;
  readonly before: (to: Sprite) => void;
};

function lay(to: Sprite, from: Sprite): void {
  for (let at = 0; at < from.pixels.length; at++) {
    const colour = from.pixels[at] ?? 0;
    if (colour !== 0) to.pixels[at] = colour;
  }
}

/** Paints the machine in one theme, from its back wall to the coin in front of it. */
export function makeCabinet(plan: Plan, theme: Theme) {
  const paper = PAPERS[theme];
  const back = paintBack(plan, theme);
  const front = paintFront(plan, theme);
  const coins = makeCoins(paper);
  const { dial, sign, slot } = plan;
  const crank = makeSprite(dial.radius * 2, dial.radius * 2);
  const toys = new Map<string, Sprite>();
  const shadows = TOYS.map((_, toy) => paintSilhouette(toy, MISSING, plan.toy));

  const toyOf = ({ toy, colour }: Found) => {
    const key = `${toy}-${colour}`;
    const known = toys.get(key);
    if (known) return known;
    const painted = paintToy(toy, PLASTICS[colour] ?? PLASTICS[0], PAPERS.dark, plan.toy);
    toys.set(key, painted);
    return painted;
  };

  const paintSign = (to: Sprite, { shelf, arriving }: Pose) => {
    const place = (sign.right - sign.left - 8) / TOYS.length;
    const y = sign.top + 3 + plan.toy / 2;
    for (const [toy, shadow] of shadows.entries()) {
      const x = sign.left + 4 + place * (toy + 0.5);
      const found = shelf.find((other) => other.toy === toy);
      const part = arriving?.toy === toy ? arriving.part : 1;
      const picture = found ? toyOf(found) : shadow;
      stamp(to, picture, x, y - Math.sin(Math.PI * part) * 3, Math.min(1, 0.4 + part));
    }
  };

  return {
    paper,
    paint(to: Sprite, pose: Pose, { inside, before }: Layers) {
      to.pixels.set(back.pixels);
      inside(to);
      lay(to, front);
      paintSign(to, pose);
      paintCrank(crank, dial.radius, pose.angle, paper);
      stamp(to, crank, dial.x, dial.y, pose.pressed ? 0.97 : 1);
      coins.stack(to, plan.coins, plan.height, pose.coins);
      if (pose.paid < 1) {
        const from = { x: plan.coins, y: topOfStack(plan.height, pose.coins + 1) };
        const into = { x: (slot.left + slot.right) / 2, y: (slot.top + slot.bottom) / 2 };
        coins.pay(to, from, into, pose.paid);
      }
      before(to);
    },
  };
}
