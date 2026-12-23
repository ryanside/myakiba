import { CARRY } from "./ground";
import type { Ground } from "./ground";
import { PAPERS } from "./palette";
import type { Paper, Theme } from "./palette";
import type { Ball } from "./physics";
import type { Box, Scene } from "./scene";
import { paintCapsule, spriteSize } from "./sprite";

const TURN_STEPS = 80;
const SHADOW_ROWS = 3;
/** How far off the ground a capsule still casts one. */
const SHADOW_FADES = 5;

/** How far from a capsule its glow can change a dot, in the widest block of the zoom. */
const GLOW = CARRY + 9;

type Sprite = { turn: number; readonly pixels: Uint32Array };

/** Paints a scene over its ground into a canvas, sends on only the part that changed and answers
    which part that was. */
export function makePainter(canvas: HTMLCanvasElement, theme: Theme, ground: Ground) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const { width, height } = canvas;
  const image = context.createImageData(width, height);
  const page = new Uint32Array(image.data.buffer);
  const paper: Paper = PAPERS[theme];
  const sprites = new WeakMap<Ball, Sprite>();
  let before: Box | null = null;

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

  const shadow = (ball: Ball, floorLine: number) => {
    const gap = floorLine - ball.y - ball.radius;
    if (gap > SHADOW_FADES) return;
    const near = 1 - Math.max(0, gap) / SHADOW_FADES;
    const floor = Math.round(floorLine);
    for (let row = 0; row < SHADOW_ROWS; row++) {
      const y = floor - 1 - row;
      if (y < 0 || y >= height) continue;
      const reach = ball.radius * (0.56 - row * 0.1) * near;
      const from = Math.max(0, Math.ceil(ball.x - reach));
      const to = Math.min(width, Math.floor(ball.x + reach));
      if (to > from) page.fill(paper.shadow, y * width + from, y * width + to);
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
    paint(scene: Scene): Box {
      ground.paint(page, scene.balls);
      for (const ball of scene.balls) shadow(ball, scene.groundUnder(ball));
      for (const ball of scene.balls) stamp(ball);
      scene.prizes?.paint({ width, height, pixels: page }, paper);
      const now = (scene.prizes?.reach() ?? []).reduce(join, reachOf(scene.balls));
      const everything = { left: 0, top: 0, right: width, bottom: height };
      const changed = before ? within(everything, join(before, now)) : everything;
      before = now;
      const wide = changed.right - changed.left;
      const tall = changed.bottom - changed.top;
      if (wide > 0 && tall > 0) {
        context.putImageData(image, 0, 0, changed.left, changed.top, wide, tall);
      }
      return changed;
    },
  };
}

export type Painter = NonNullable<ReturnType<typeof makePainter>>;

const NOWHERE: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };

function join(a: Box, b: Box): Box {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

const within = (area: Box, part: Box): Box => ({
  left: Math.max(area.left, part.left),
  top: Math.max(area.top, part.top),
  right: Math.min(area.right, part.right),
  bottom: Math.min(area.bottom, part.bottom),
});

/** The box around every ball that can move. */
function reachOf(balls: readonly Ball[]): Box {
  let reach = NOWHERE;
  for (const ball of balls) {
    if (ball.asleep) continue;
    const room = Math.ceil(ball.radius) + GLOW;
    const left = Math.floor(ball.x) - room;
    const top = Math.floor(ball.y) - room;
    reach = join(reach, { left, top, right: left + room * 2 + 1, bottom: top + room * 2 + 1 });
  }
  return reach;
}
