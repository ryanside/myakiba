import { mix } from "../arcade/palette";
import { box, sheet } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { limb, oval, poly, ring, solid, tonesOf } from "./draw";
import type { Tones } from "./draw";

/** One picture of a person. Their feet stand on `foot`, and `middle` is over them. */
export const BODY = { width: 92, height: 112, middle: 44, foot: 104 } as const;
/** Pictures in one whole walk, left foot to left foot. */
export const STRIDE = 12;
/** How far one whole walk carries a person, in dots. */
export const REACH = 62;

export const SKIN = tonesOf("#f3c7a5", 0.2);

export type Outfit = {
  readonly hair: string;
  readonly style: "long" | "short" | "cap" | "bob";
  readonly hat?: string;
  readonly glasses?: boolean;
  readonly top: string;
  /** How far down the coat hangs, from the feet. */
  readonly hem: number;
  readonly legs: string;
  /** Bare or stockinged legs under a skirt of this colour. */
  readonly skirt?: string;
  readonly shoes: string;
  readonly carries: "paperBag" | "posters" | "carton";
  readonly bag: string;
};

const { middle: X, foot: F } = BODY;
const HIP = 39;
const SHOULDER = 64;
const THIGH = 19;
const SHIN = 18;

const from = ([x, y]: Point, angle: number, length: number): Point => [
  x + Math.sin(angle) * length,
  y + Math.cos(angle) * length,
];

type Leg = { readonly knee: Point; readonly ankle: Point; readonly pitch: number };

function legAt(hip: Point, turn: number): Leg {
  const swing = 0.44 * Math.sin(turn) + 0.05;
  const flex = 0.95 * Math.max(0, Math.cos(turn + 0.35)) ** 1.6;
  const knee = from(hip, swing, THIGH);
  const ankle = from(knee, swing - flex, SHIN);
  const heel = swing > 0.3 && flex < 0.3 ? -0.3 : 0;
  return { knee, ankle, pitch: flex > 0.25 ? Math.min(0.8, flex) : heel };
}

function drawShoe(pen: Pen, tones: Tones, { ankle, pitch }: Leg) {
  const [x, y] = ankle;
  const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
  const at = (dx: number, dy: number): Point => [x + dx * c - dy * s, y + dx * s + dy * c];
  solid(
    pen,
    tones,
    (own, color) => poly(own, color, [at(-4, -3), at(3, -3), at(9, 1), at(10, 4), at(-4, 4)]),
    [0, -1],
  );
  const sole = [at(-4, 3), at(10, 3), at(10, 5), at(-4, 5)];
  poly(pen, "#f4f4f4", sole);
}

function drawLeg(pen: Pen, tones: Tones, shoe: Tones, hip: Point, leg: Leg, thin: boolean) {
  const [r0, r1, r2] = thin ? [4, 3.1, 2.5] : [5.6, 4.7, 3.9];
  drawShoe(pen, shoe, leg);
  solid(pen, tones, (own, color) => {
    limb(own, color, hip, leg.knee, r0, r1);
    limb(own, color, leg.knee, leg.ankle, r1, r2);
  });
}

function drawArm(pen: Pen, tones: Tones, shoulder: Point, swing: number, bend: number): Point {
  const elbow = from(shoulder, swing, 13);
  const wrist = from(elbow, swing + bend, 12);
  const hand = from(wrist, swing + bend, 2.5);
  solid(pen, SKIN, (own, color) => limb(own, color, wrist, hand, 2.7, 2.4), [-1, -1]);
  solid(pen, tones, (own, color) => {
    limb(own, color, shoulder, elbow, 4.4, 3.8);
    limb(own, color, elbow, wrist, 3.8, 3.3);
  });
  return hand;
}

/** The shop's own bag: white band, one star. */
function drawPaperBag(pen: Pen, color: string, x: number, y: number) {
  const tones = tonesOf(color);
  box(pen, "#2b2b2b", x - 4, y, 1, 5);
  box(pen, "#2b2b2b", x + 4, y, 1, 5);
  box(pen, "#2b2b2b", x - 3, y - 1, 7, 1);
  box(pen, tones.line, x - 10, y + 4, 21, 23);
  box(pen, tones.base, x - 9, y + 5, 19, 21);
  box(pen, tones.light, x - 9, y + 5, 14, 1);
  box(pen, tones.shade, x + 5, y + 5, 5, 21);
  box(pen, "#ffffff", x - 7, y + 10, 10, 10);
  for (const [row, half] of [0, 1, 4, 3, 2, 3, 3].entries()) {
    if (row === 6) {
      box(pen, tones.base, x - 5, y + 17, 2, 1);
      box(pen, tones.base, x, y + 17, 2, 1);
      continue;
    }
    box(pen, tones.base, x - 2 - half, y + 11 + row, half * 2 + 1, 1);
  }
}

/** A backpack with two rolled posters in it. */
function drawPack(pen: Pen, color: string, x: number, y: number) {
  for (const [dx, tip, print] of [
    [-3, -23, "#ff4f93"],
    [3, -18, "#35c3f2"],
  ] as const) {
    solid(
      pen,
      tonesOf("#fafafa", 0.2),
      (own, ink) => limb(own, ink, [x + dx, y + 6], [x + dx - 5, y + tip], 2.6, 2.6),
      [-2, 0],
    );
    limb(pen, print, [x + dx - 2.4, y + tip / 2], [x + dx - 3.4, y + tip / 2 - 5], 2.6, 2.6);
  }
  solid(pen, tonesOf(color), (own, ink) => {
    oval(own, ink, x, y + 6, 9, 8);
    poly(own, ink, [
      [x - 9, y + 6],
      [x + 9, y + 6],
      [x + 9, y + 24],
      [x + 6, y + 27],
      [x - 6, y + 27],
      [x - 9, y + 23],
    ]);
  });
  const { light, line } = tonesOf(color);
  box(pen, line, x - 8, y + 15, 12, 1);
  box(pen, light, x - 7, y + 2, 6, 1);
  oval(pen, "#ffd92e", x - 4, y + 20, 2.6, 2.6);
}

/** Goods in a clear-fronted box, held against the side. */
function drawCarton(pen: Pen, color: string, x: number, y: number) {
  const { base, shade, light, line } = tonesOf(color);
  box(pen, line, x - 12, y - 1, 27, 32);
  box(pen, base, x - 11, y, 20, 30);
  box(pen, light, x - 11, y, 20, 1);
  box(pen, shade, x + 9, y, 5, 30);
  box(pen, line, x - 9, y + 3, 16, 20);
  box(pen, "#e4f4fb", x - 8, y + 4, 14, 18);
  oval(pen, "#8a5cd0", x - 1, y + 10, 5, 5);
  oval(pen, "#ffdcc4", x - 1, y + 11, 3.2, 3.2);
  box(pen, "#8a5cd0", x - 4, y + 8, 7, 2);
  box(pen, "#241a2e", x - 3, y + 11, 1, 2);
  box(pen, "#241a2e", x + 1, y + 11, 1, 2);
  box(pen, "#2f55b4", x - 4, y + 15, 7, 5);
  box(pen, "#ffffff", x - 9, y + 25, 9, 2);
}

/** A face from the side. The hair leaves it free from the temple forward. */
function drawFace(pen: Pen, y: number, brow: string) {
  box(pen, SKIN.shade, X - 3, y + 8, 7, 7);
  solid(
    pen,
    SKIN,
    (own, color) =>
      poly(own, color, [
        [X - 6, y - 9],
        [X + 9, y - 9],
        [X + 11, y - 3],
        [X + 11, y + 2],
        [X + 13, y + 4],
        [X + 11, y + 6],
        [X + 10, y + 9],
        [X + 6, y + 12],
        [X + 1, y + 11],
        [X - 6, y + 6],
      ]),
    [1, -1],
  );
  box(pen, "#17131c", X + 6, y - 1, 3, 6);
  box(pen, "#17131c", X + 5, y - 1, 1, 1);
  box(pen, "#ffffff", X + 7, y, 1, 2);
  box(pen, brow, X + 5, y - 4, 4, 1);
  box(pen, "#f4a08e", X + 3, y + 6, 4, 2);
  box(pen, "#b4594f", X + 8, y + 8, 2, 1);
}

/** Straight locks with a fringe over the brow. `back` is how far the hair falls behind the neck. */
function drawHair(pen: Pen, hair: Tones, y: number, back: number) {
  solid(pen, hair, (own, color) => {
    poly(own, color, [
      [X - 14, y - 4],
      [X - 12, y - 10],
      [X - 7, y - 14],
      [X + 1, y - 15],
      [X + 7, y - 13],
      [X + 11, y - 9],
      [X + 12, y - 3],
      [X + 10, y - 2],
      [X + 8, y - 5],
      [X + 6, y - 2],
      [X + 4, y - 5],
      [X + 2, y - 2],
      [X + 1, y + 5],
      [X - 2, y + (back > 6 ? 9 : 5)],
      [X - 4, y + 2],
      [X - 6, y + back],
      [X - 12, y + back],
      [X - 14, y + 4],
    ]);
  });
  limb(pen, hair.light, [X - 8, y - 9], [X - 2, y - 12], 1.1, 0.8);
  box(pen, hair.light, X, y - 12, 2, 1);
}

function drawHead(pen: Pen, outfit: Outfit, y: number) {
  const hair = tonesOf(outfit.hair, 0.4);
  const { style } = outfit;
  if (style === "long") {
    solid(pen, hair, (own, color) =>
      poly(own, color, [
        [X - 13, y],
        [X, y],
        [X - 1, y + 14],
        [X - 4, y + 27],
        [X - 8, y + 30],
        [X - 13, y + 29],
        [X - 15, y + 24],
        [X - 14, y + 10],
      ]),
    );
    for (const dx of [-10, -6])
      limb(pen, hair.shade, [X + dx, y + 12], [X + dx - 1, y + 26], 0.6, 0.6);
  }
  drawFace(pen, y, hair.line);
  drawHair(pen, hair, y, { long: 12, bob: 12, short: 7, cap: 7 }[style]);
  if (style === "short" || style === "cap") {
    oval(pen, SKIN.shade, X - 2, y + 4, 2.4, 3.2);
    oval(pen, SKIN.base, X - 2, y + 3.4, 2, 2.6);
  }
  if (outfit.glasses) {
    ringed(pen, "#141414", X + 3, y - 2, 8, 7);
    box(pen, "#141414", X - 2, y - 1, 5, 1);
  }
  if (style !== "cap" || outfit.hat === undefined) return;
  const hat = tonesOf(outfit.hat);
  solid(pen, hat, (own, color) =>
    poly(own, color, [
      [X - 14, y - 4],
      [X - 13, y - 11],
      [X - 7, y - 17],
      [X + 3, y - 17],
      [X + 10, y - 12],
      [X + 12, y - 7],
      [X + 20, y - 4],
      [X + 20, y - 2],
      [X + 9, y - 3],
    ]),
  );
  box(pen, hat.light, X - 7, y - 15, 7, 1);
  box(pen, hat.shade, X - 12, y - 5, 22, 1);
}

function ringed(pen: Pen, color: string, x: number, y: number, w: number, h: number) {
  box(pen, color, x + 1, y, w - 2, 1);
  box(pen, color, x + 1, y + h - 1, w - 2, 1);
  box(pen, color, x, y + 1, 1, h - 2);
  box(pen, color, x + w - 1, y + 1, 1, h - 2);
}

function drawCoat(pen: Pen, { top, hem }: Outfit, lift: number, sway: number) {
  const y = F - lift;
  const tones = tonesOf(top);
  solid(pen, tones, (own, color) => {
    poly(own, color, [
      [X - 5, y - SHOULDER - 1],
      [X + 5, y - SHOULDER - 1],
      [X + 9, y - SHOULDER + 7],
      [X + 10, y - SHOULDER + 15],
      [X + 8, y - HIP],
      [X + 9 + Math.max(0, sway), y - hem],
      [X - 9 + Math.min(0, sway), y - hem],
      [X - 8, y - HIP - 2],
      [X - 9, y - SHOULDER + 10],
      [X - 8, y - SHOULDER + 3],
    ]);
  });
  box(pen, tones.shade, X + 6, y - SHOULDER + 5, 1, SHOULDER - hem - 7);
}

/** Someone who walks to the right. `step` runs from 0 to STRIDE. */
export function drawWalker(outfit: Outfit, step: number, ink: string): HTMLCanvasElement {
  const pen = sheet(BODY.width, BODY.height);
  const turn = (step / STRIDE) * Math.PI * 2;
  const reach = Math.max(...[turn, turn + Math.PI].map((at) => legAt([0, 0], at).ankle[1] + 5));
  const lift = Math.round(reach) - HIP;
  const hip: Point = [X, F - lift - HIP];
  const thin = outfit.skirt !== undefined;
  const shoe = tonesOf(outfit.shoes);
  const cloth = tonesOf(thin && outfit.legs === "skin" ? SKIN.base : outfit.legs);
  const dim = tonesOf(mix(cloth.base, "#0c0a12", 0.34));
  const sleeve = tonesOf(outfit.top);
  const far = tonesOf(sleeve.shade);
  const shoulder: Point = [X - 1, F - lift - SHOULDER + 5];
  const swing = Math.sin(turn);

  drawArm(pen, far, [X + 2, shoulder[1]], swing * 0.42, 0.3);
  drawLeg(pen, dim, shoe, [hip[0] + 1, hip[1]], legAt([hip[0] + 1, hip[1]], turn + Math.PI), thin);
  if (outfit.carries === "posters") drawPack(pen, outfit.bag, X - 15, F - lift - SHOULDER + 1);
  drawLeg(pen, cloth, shoe, hip, legAt(hip, turn), thin);
  if (outfit.skirt !== undefined) {
    const skirt = tonesOf(outfit.skirt);
    const y = F - lift;
    solid(pen, skirt, (own, color) =>
      poly(own, color, [
        [X - 7, y - HIP - 3],
        [X + 7, y - HIP - 3],
        [X + 13 + swing * 1.5, y - 26],
        [X - 13 + swing * 1.5, y - 26],
      ]),
    );
    for (const dx of [-6, 0, 6])
      limb(pen, skirt.shade, [X + dx / 2, y - 36], [X + dx, y - 28], 0.6, 0.6);
  }
  drawCoat(pen, outfit, lift, swing * 1.6);
  const strap = outfit.carries === "posters";
  if (strap)
    limb(pen, "#1c1c1c", [X - 3, F - lift - SHOULDER + 1], [X - 5, F - lift - 46], 1.2, 1.2);
  drawHead(pen, outfit, F - lift - 77);
  if (outfit.carries === "carton") {
    drawCarton(pen, outfit.bag, X + 7, F - lift - 62);
    drawArm(pen, sleeve, [shoulder[0] - 2, shoulder[1]], -0.12, 1.3);
  } else if (outfit.carries === "paperBag") {
    const hand = drawArm(pen, sleeve, shoulder, -swing * 0.16 - 0.24, 0.62);
    drawPaperBag(pen, outfit.bag, Math.round(hand[0]), Math.round(hand[1]));
  } else drawArm(pen, sleeve, shoulder, -swing * 0.42, 0.3);
  ring(pen, ink);
  return pen.canvas;
}
