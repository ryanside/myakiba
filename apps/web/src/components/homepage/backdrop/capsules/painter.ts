import { PAPERS } from "./palette";
import type { Paper } from "./palette";
import type { Ball } from "./physics";
import type { Scene } from "./scene";
import { paintCapsule, spriteSize, threshold } from "./sprite";

export type Theme = keyof typeof PAPERS;

const TURN_STEPS = 80;
const SHADOW_ROWS = 3;
/** How far off the ground a capsule still casts one. */
const SHADOW_FADES = 5;

type Sprite = { turn: number; readonly pixels: Uint32Array };

/** Paints a scene into a canvas and sends the screen only the part that changed. */
export function makePainter(canvas: HTMLCanvasElement, theme: Theme) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const { width, height } = canvas;
  const image = context.createImageData(width, height);
  const page = new Uint32Array(image.data.buffer);
  const paper: Paper = PAPERS[theme];
  const sprites = new WeakMap<Ball, Sprite>();
  let before: Reach | null = null;

  const spriteOf = (ball: Ball) => {
    const size = spriteSize(ball.radius);
    let sprite = sprites.get(ball);
    if (!sprite) {
      sprite = { turn: Number.NaN, pixels: new Uint32Array(size * size) };
      sprites.set(ball, sprite);
    }
    const turn = Math.round((ball.angle / (Math.PI * 2)) * TURN_STEPS);
    if (turn !== sprite.turn) {
      sprite.turn = turn;
      paintCapsule(ball.look, (turn / TURN_STEPS) * Math.PI * 2, paper, sprite.pixels);
    }
    return sprite.pixels;
  };

  const shadow = (ball: Ball, ground: number) => {
    const gap = ground - ball.y - ball.radius;
    if (gap > SHADOW_FADES) return;
    const near = 1 - Math.max(0, gap) / SHADOW_FADES;
    const floor = Math.round(ground);
    for (let row = 0; row < SHADOW_ROWS; row++) {
      const y = floor - 1 - row;
      if (y < 0 || y >= height) continue;
      const core = ball.radius * (0.46 - row * 0.06) * near;
      const reach = ball.radius * (0.95 - row * 0.17) * near;
      for (let x = Math.max(0, Math.ceil(ball.x - reach)); x < ball.x + reach && x < width; x++) {
        const out = Math.abs(x - ball.x);
        const fade = (reach - out) / (reach - core);
        if (out < core) page[y * width + x] = paper.shadow;
        else if (threshold(x, y) < fade * 1.5)
          page[y * width + x] = ball.look.plastic.tones[paper.glow];
      }
    }
  };

  const stamp = (ball: Ball) => {
    const pixels = spriteOf(ball);
    const size = spriteSize(ball.radius);
    const left = Math.round(ball.x - size / 2);
    const top = Math.round(ball.y - size / 2);
    for (let y = Math.max(0, -top); y < size && top + y < height; y++) {
      for (let x = Math.max(0, -left); x < size && left + x < width; x++) {
        const colour = pixels[y * size + x] ?? 0;
        if (colour !== 0) page[(top + y) * width + left + x] = colour;
      }
    }
  };

  return {
    paint(scene: Scene) {
      page.fill(0);
      for (const ball of scene.balls) shadow(ball, scene.groundUnder(ball));
      for (const ball of scene.balls) stamp(ball);
      const now = reachOf(scene.balls);
      const all = before ? join(before, now) : { left: 0, top: 0, right: width, bottom: height };
      before = now;
      const wide = all.right - all.left;
      const tall = all.bottom - all.top;
      if (wide > 0 && tall > 0) context.putImageData(image, 0, 0, all.left, all.top, wide, tall);
    },
  };
}

export type Painter = NonNullable<ReturnType<typeof makePainter>>;

type Reach = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

const NOWHERE: Reach = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };

function join(a: Reach, b: Reach): Reach {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

/** The box around every ball that can move. */
function reachOf(balls: readonly Ball[]): Reach {
  let reach = NOWHERE;
  for (const ball of balls) {
    if (ball.asleep) continue;
    const room = Math.ceil(ball.radius * 1.2) + 18;
    const left = Math.floor(ball.x) - room;
    const top = Math.floor(ball.y) - room;
    reach = join(reach, { left, top, right: left + room * 2 + 1, bottom: top + room * 2 + 1 });
  }
  return reach;
}
