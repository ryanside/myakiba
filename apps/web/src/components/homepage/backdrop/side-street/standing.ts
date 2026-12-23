import { box, sheet } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { limb, oval, poly, ring, solid, tonesOf } from "./draw";
import type { Tones } from "./draw";
import { BODY, SKIN } from "./walker";

const { middle: X, foot: F } = BODY;

const BLACK = tonesOf("#2a2b31", 0.5);
const LOAFER = tonesOf("#2c2c2c");

/** Both legs, straight down to shoes that point at us or away. */
function drawLegs(pen: Pen, legs: Tones, sock: Tones | undefined, shoe: Tones, apart: number) {
  for (const side of [-1, 1] as const) {
    const x = X + side * apart;
    solid(pen, legs, (own, color) => limb(own, color, [x, F - 40], [x, F - 5], 4.3, 3));
    if (sock) {
      solid(pen, sock, (own, color) => box(own, color, x - 3, F - 16, 7, 12), [-1, 0]);
    }
    solid(
      pen,
      shoe,
      (own, color) => {
        oval(own, color, x + side * 0.6, F - 2, 4.8, 4);
        box(own, color, x - 4, F - 2, 9, 2);
      },
      [-1, -1],
    );
  }
}

/** Pins behind the clear front of an ita-bag, each with somebody's face on it. */
const PINS = [
  ["#ff7db0", "#fff3c9"],
  ["#35c3f2", "#ffffff"],
  ["#ffcf4a", "#d9f1ff"],
  ["#ff7db0", "#ffffff"],
  ["#8a5cd0", "#ffe2dc"],
  ["#ff7db0", "#fff3c9"],
  ["#2fae8f", "#ffffff"],
  ["#ff7db0", "#d9f1ff"],
  ["#ff8a1c", "#ffffff"],
] as const;

function drawItaBag(pen: Pen, x: number, y: number) {
  const tones = tonesOf("#f4c3d6", 0.2);
  limb(pen, "#8c4a66", [x - 7, y - 23], [x - 8, y + 1], 0.8, 0.8);
  limb(pen, "#8c4a66", [x - 5, y - 23], [x + 12, y + 1], 0.8, 0.8);
  solid(pen, tones, (own, color) =>
    poly(own, color, [
      [x - 12, y],
      [x + 16, y],
      [x + 17, y + 27],
      [x + 15, y + 29],
      [x - 12, y + 29],
      [x - 14, y + 27],
    ]),
  );
  box(pen, "#9a5674", x - 11, y + 4, 26, 23);
  box(pen, "#fffafc", x - 10, y + 5, 24, 21);
  for (const [i, [hair, ground]] of PINS.entries()) {
    const at: Point = [x - 6 + (i % 3) * 8, y + 9 + Math.floor(i / 3) * 7];
    oval(pen, "#b9a3b2", at[0], at[1], 3.6, 3.6);
    oval(pen, ground, at[0], at[1], 3, 3);
    box(pen, hair, at[0] - 2, at[1] - 2, 4, 2);
    box(pen, hair, at[0] - 2, at[1], 1, 2);
    box(pen, hair, at[0] + 1, at[1], 1, 2);
    box(pen, "#ffdcc4", at[0] - 1, at[1], 2, 1);
  }
  for (const [dx, dy] of [
    [-3, 0],
    [3, 0],
    [0, -3],
    [0, 3],
  ] as const) {
    oval(pen, "#ff4f93", x - 10 + dx, y + 1 + dy, 2.4, 2.4);
  }
  oval(pen, "#ffffff", x - 10, y + 1, 1.8, 1.8);
}

/** Someone at a shop window with their back to us. `lean` moves the head from side to side. */
export function drawLooker(lean: -1 | 0 | 1, ink: string): HTMLCanvasElement {
  const pen = sheet(BODY.width, BODY.height);
  const coat = tonesOf("#4c4c4c", 0.36);
  const hair = tonesOf("#303030", 0.42);
  const skirt = tonesOf("#8c8c8c", 0.34);
  const y = F - 64;
  drawLegs(pen, BLACK, undefined, LOAFER, 5);
  solid(pen, skirt, (own, color) =>
    poly(own, color, [
      [X - 9, F - 42],
      [X + 9, F - 42],
      [X + 14, F - 26],
      [X - 14, F - 26],
    ]),
  );
  for (const dx of [-8, -3, 2, 7]) {
    limb(pen, skirt.shade, [X + dx * 0.8, F - 37], [X + dx * 1.2, F - 28], 0.6, 0.6);
  }
  solid(pen, coat, (own, color) =>
    poly(own, color, [
      [X - 4, y - 2],
      [X + 4, y - 2],
      [X + 12, y + 2],
      [X + 13, y + 12],
      [X + 11, y + 20],
      [X + 12, y + 29],
      [X - 12, y + 29],
      [X - 11, y + 20],
      [X - 13, y + 12],
      [X - 12, y + 2],
    ]),
  );
  box(pen, coat.shade, X, y + 12, 1, 15);
  box(pen, coat.light, X - 9, y + 3, 4, 1);
  // The hand by the glass, and the arm that holds the bag's strap.
  solid(pen, SKIN, (own, color) => limb(own, color, [X - 19, y + 18], [X - 19, y + 15], 2.4, 2));
  solid(pen, coat, (own, color) => {
    limb(own, color, [X - 11, y + 6], [X - 15, y + 24], 4, 3.6);
    limb(own, color, [X - 15, y + 24], [X - 19, y + 20], 3.6, 3);
  });
  solid(pen, coat, (own, color) => {
    limb(own, color, [X + 11, y + 6], [X + 16, y + 21], 4, 3.6);
    limb(own, color, [X + 16, y + 21], [X + 13, y + 31], 3.6, 3);
  });
  drawItaBag(pen, X + 18, y + 25);
  const h = X + lean;
  box(pen, SKIN.shade, X - 3, y - 6, 7, 5);
  solid(pen, hair, (own, color) => {
    oval(own, color, h, y - 14, 13.5, 12.5);
    poly(own, color, [
      [h - 13, y - 15],
      [h + 13, y - 15],
      [h + 14, y - 4],
      [h + 11, y + 1],
      [h + 4, y - 1],
      [h, y + 1],
      [h - 5, y - 1],
      [h - 11, y + 1],
      [h - 14, y - 4],
    ]);
  });
  for (const dx of [-7, 1, 8]) {
    limb(pen, hair.shade, [h + dx, y - 9], [h + dx * 1.1, y - 2], 0.6, 0.6);
  }
  limb(pen, hair.light, [h - 9, y - 18], [h - 3, y - 23], 1.2, 0.9);
  box(pen, "#ffd92e", h + 9, y - 14, 4, 2);
  ring(pen, ink);
  return pen.canvas;
}

/** What she does with her hands: holds her flyers, holds one out, or bows. */
export type MaidPose = "wait" | "offer" | "bow";

function drawFlyers(pen: Pen, x: number, y: number) {
  box(pen, "#5a4a50", x - 6, y - 8, 13, 17);
  box(pen, "#ffffff", x - 5, y - 7, 11, 15);
  box(pen, "#ff9cc4", x - 5, y - 7, 11, 4);
  oval(pen, "#ff4f93", x + 0.5, y + 1, 2.4, 2.4);
  box(pen, "#9a9a9a", x - 3, y + 5, 7, 1);
}

function drawMaidHead(pen: Pen, x: number, y: number, blink: boolean, bowed: boolean) {
  const hair = tonesOf("#303030", 0.4);
  for (const side of [-1, 1] as const) {
    solid(pen, hair, (own, color) => {
      limb(own, color, [x + side * 12, y - 5], [x + side * 17, y + 9], 4.4, 4);
      limb(own, color, [x + side * 17, y + 9], [x + side * 15, y + 22], 4, 1.4);
    });
    box(pen, "#e8302a", x + side * 13 - 2, y - 7, 4, 4);
  }
  solid(pen, hair, (own, color) => oval(own, color, x, y - 3, 13, 12.5));
  solid(
    pen,
    SKIN,
    (own, color) => {
      oval(own, color, x, y + 1, 9.5, 9.5);
      box(own, color, x - 9, y - 4, 19, 6);
    },
    [0, -1],
  );
  const eye = y + (bowed ? 3 : 0);
  for (const side of [-1, 1] as const) {
    const at = x + side * 5 - 1;
    if (blink || bowed) box(pen, "#17131c", at - 1, eye + 3, 4, 1);
    else {
      box(pen, "#17131c", at, eye - 1, 3, 6);
      box(pen, "#5a5a5a", at + 1, eye + 2, 1, 2);
      box(pen, "#ffffff", at, eye, 1, 2);
    }
    box(pen, "#cfcfcf", x + side * 8 - 1, eye + 5, 3, 2);
  }
  box(pen, "#7a7a7a", x - 1, eye + 7, 3, 1);
  solid(pen, hair, (own, color) =>
    poly(own, color, [
      [x - 13, y - 4],
      [x - 10, y - 12],
      [x, y - 15],
      [x + 10, y - 12],
      [x + 13, y - 4],
      [x + 11, y + 4],
      [x + 9, y - 1],
      [x + 6, y - 4],
      [x + 4, y - 1],
      [x, y - 5],
      [x - 4, y - 1],
      [x - 6, y - 4],
      [x - 9, y - 1],
      [x - 11, y + 4],
    ]),
  );
  limb(pen, hair.light, [x - 7, y - 8], [x - 2, y - 11], 1, 0.8);
  // The frill she wears over her hair.
  for (let i = -5; i <= 5; i++) {
    const rise = Math.round(Math.sqrt(1 - (i / 6.4) ** 2) * 12);
    oval(pen, "#8f8f96", x + i * 2, y - 3 - rise, 2.4, 2.6);
  }
  for (let i = -5; i <= 5; i++) {
    const rise = Math.round(Math.sqrt(1 - (i / 6.4) ** 2) * 12);
    oval(pen, "#ffffff", x + i * 2, y - 3 - rise, 1.8, 2);
  }
}

/** The maid from the café upstairs, facing us. */
export function drawMaid(pose: MaidPose, blink: boolean, ink: string): HTMLCanvasElement {
  const pen = sheet(BODY.width, BODY.height);
  const white = tonesOf("#fbfbfb", 0.2);
  const bowed = pose === "bow";
  const drop = bowed ? 5 : 0;
  const y = F - 64 + drop;
  drawLegs(pen, white, undefined, BLACK, 5);
  solid(pen, BLACK, (own, color) =>
    poly(own, color, [
      [X - 8, F - 44],
      [X + 8, F - 44],
      [X + 18, F - 23],
      [X - 18, F - 23],
    ]),
  );
  for (let x = X - 16; x <= X + 16; x += 4) oval(pen, "#ffffff", x, F - 22, 2.4, 1.6);
  solid(pen, white, (own, color) => {
    poly(own, color, [
      [X - 6, F - 44],
      [X + 6, F - 44],
      [X + 11, F - 30],
      [X + 7, F - 26],
      [X - 7, F - 26],
      [X - 11, F - 30],
    ]);
  });
  solid(pen, BLACK, (own, color) =>
    poly(own, color, [
      [X - 4, y - 1],
      [X + 4, y - 1],
      [X + 11, y + 3],
      [X + 9, y + 12],
      [X + 8, F - 42],
      [X - 8, F - 42],
      [X - 9, y + 12],
      [X - 11, y + 3],
    ]),
  );
  solid(pen, white, (own, color) =>
    poly(own, color, [
      [X - 7, y],
      [X - 4, y],
      [X - 3, y + 9],
      [X + 3, y + 9],
      [X + 4, y],
      [X + 7, y],
      [X + 6, F - 43],
      [X - 6, F - 43],
    ]),
  );
  box(pen, "#e8302a", X - 4, y + 1, 9, 3);
  box(pen, "#a81a20", X, y + 1, 1, 4);
  const sleeve = (side: -1 | 1, elbow: Point, hand: Point) => {
    solid(pen, SKIN, (own, color) => limb(own, color, elbow, hand, 2.7, 2.3), [-1, -1]);
    solid(pen, BLACK, (own, color) => limb(own, color, [X + side * 10, y + 6], elbow, 4.8, 3.4));
    oval(pen, "#ffffff", elbow[0], elbow[1], 3.2, 2.2);
  };
  if (pose === "offer") {
    drawFlyers(pen, X - 32, y + 14);
    sleeve(-1, [X - 18, y + 14], [X - 27, y + 15]);
  } else sleeve(-1, [X - 14, y + 18], [X - 4, y + 23]);
  drawFlyers(pen, X + 5, y + 19);
  sleeve(1, [X + 15, y + 18], [X + 7, y + 25]);
  box(pen, SKIN.shade, X - 3, y - 5, 7, 5);
  drawMaidHead(pen, X, y - 12 + (bowed ? 2 : 0), blink, bowed);
  ring(pen, ink);
  return pen.canvas;
}
