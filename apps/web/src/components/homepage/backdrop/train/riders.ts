import type { Palette } from "./palette";
import { GOODS } from "./palette";
import { box } from "./pixels";
import type { Pen } from "./pixels";

type Goods = { readonly kind: "plush" | "box" | "tote" | "fan"; readonly color: string };

export type Rider = {
  readonly x: number;
  readonly pose: "stand" | "sit" | "far";
  readonly hair: "short" | "long" | "bun" | "cap";
  readonly goods?: Goods;
};

const HAIR = ["short", "long", "short", "bun", "cap", "long"] as const;
const POSES = ["stand", "sit", "stand", "far", "sit", "stand", "far"] as const;
const KINDS = ["plush", "box", "tote", "plush", "fan"] as const;

const pick = <T>(from: readonly [T, ...T[]], random: () => number): T =>
  from[Math.floor(random() * from.length)] ?? from[0];

/** Seats people across a window `width` pixels wide. */
export function seatRiders(width: number, random: () => number): readonly Rider[] {
  const riders: Rider[] = [];
  let x = 1 + Math.floor(random() * 7);
  while (x < width - 9) {
    const pose = pick(POSES, random);
    const carries = pose === "stand" && random() < 0.55;
    riders.push({
      x,
      pose,
      hair: pick(HAIR, random),
      goods: carries ? { kind: pick(KINDS, random), color: pick(GOODS, random) } : undefined,
    });
    x += (carries ? 15 : 10) + Math.floor(random() * 8);
  }
  return riders;
}

function drawGoods(pen: Pen, { kind, color }: Goods, x: number, foot: number) {
  switch (kind) {
    case "plush":
      box(pen, color, x, foot - 6, 5, 6);
      box(pen, color, x, foot - 8, 1, 2);
      box(pen, color, x + 4, foot - 8, 1, 2);
      box(pen, "#141414", x + 1, foot - 5, 1, 1);
      box(pen, "#141414", x + 3, foot - 5, 1, 1);
      break;
    case "box":
      box(pen, color, x, foot - 8, 6, 8);
      box(pen, "#ffffff", x + 1, foot - 7, 4, 5);
      box(pen, color, x + 2, foot - 6, 2, 4);
      break;
    case "tote":
      box(pen, color, x, foot - 5, 6, 5);
      box(pen, color, x + 1, foot - 7, 1, 2);
      box(pen, color, x + 4, foot - 7, 1, 2);
      break;
    case "fan":
      box(pen, color, x + 1, foot - 9, 3, 5);
      box(pen, color, x, foot - 8, 5, 3);
      box(pen, "#141414", x + 2, foot - 4, 1, 4);
      break;
  }
}

/** Draws one rider from the window sill up. The caller clips to the glass. */
export function drawRider(pen: Pen, palette: Palette, rider: Rider, left: number, sill: number) {
  const x = left + rider.x;
  const color = rider.pose === "far" ? palette.personFar : palette.person;
  const head = sill - (rider.pose === "sit" ? 5 : 11) + (rider.pose === "far" ? 1 : 0);
  box(pen, color, x + 2, head, 4, 5);
  box(pen, color, x + 1, head + 1, 6, 3);
  if (rider.hair === "long") box(pen, color, x + 1, head + 1, 6, 7);
  if (rider.hair === "bun") box(pen, color, x + 3, head - 1, 2, 1);
  if (rider.hair === "cap") box(pen, color, x + 5, head + 1, 3, 1);
  box(pen, color, x + 1, head + 6, 6, 1);
  box(pen, color, x, head + 7, 8, 12);
  if (rider.goods) drawGoods(pen, rider.goods, x + 8, sill);
}
