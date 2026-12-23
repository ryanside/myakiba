import { hex } from "../crossing/sprite";
import { box, sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { Bricks } from "./bricks";
import { CABINET, SCREEN, drawCabinet } from "./cabinet";
import { poolLight, shine } from "./light";
import { drawScores, drawSpace } from "./pictures";
import type { Palette } from "./palette";
import { PLAYER, drawPlayer } from "./player";

/** The room under the machines, for their light or shadow and the stool. */
const FLOOR = 13;
export const HEIGHT = CABINET.height + FLOOR;

/** The machines' own colours from left to right: space, the player's bricks and the scores. */
const SIGNS = ["#19c37d", "#ffb01f", "#2f8cff"] as const;
const PLAYED = 1;
const SHADOW = "#d4d4d4";
const GAP = 24;

/** Steps from one move of the player's hand to the next, and how long it takes. */
const REST = 33;
const PRESS = 2;

const screenOf = (left: number) => [left + SCREEN.x, SCREEN.y] as const;

function drawFloor(pen: Pen, palette: Palette, lefts: readonly number[]) {
  if (!palette.dark) {
    for (const x of lefts) box(pen, SHADOW, x + 1, CABINET.height - 1, CABINET.width - 2, 2);
    box(pen, SHADOW, (lefts[PLAYED] ?? 0) + 11, CABINET.height + 6, 22, 2);
    return;
  }
  const pools = SIGNS.map((sign, i) => ({
    x: (lefts[i] ?? 0) + CABINET.width / 2,
    y: CABINET.height + 2,
    across: 31,
    down: 10,
    ink: hex(sign),
  }));
  const area = { x: 0, y: 0, width: pen.canvas.width, height: HEIGHT };
  shine(pen, area, { ...poolLight(pools), cover: 0.5, stops: 2 });
}

/** Three machines side by side. Someone plays one of them. */
export class Stage {
  readonly #still: HTMLCanvasElement;
  readonly #screen = sheet(SCREEN.width, SCREEN.height);
  readonly #poses: readonly [rest: HTMLCanvasElement, press: HTMLCanvasElement];
  readonly #game = new Bricks();
  readonly #seat: number;
  #steps = PRESS;

  constructor(width: number, palette: Palette) {
    const air = Math.min(GAP, Math.floor((width - CABINET.width * SIGNS.length) / 4));
    const pitch = CABINET.width + air;
    const middle = Math.round((width - CABINET.width) / 2);
    const lefts = SIGNS.map((_, i) => middle + (i - 1) * pitch);
    const pen = sheet(width, HEIGHT);
    drawFloor(pen, palette, lefts);
    for (const [i, sign] of SIGNS.entries()) {
      pen.save();
      pen.translate(lefts[i] ?? 0, 0);
      drawCabinet(pen, palette, sign);
      pen.restore();
    }
    for (const [i, draw] of [
      [0, drawSpace],
      [2, drawScores],
    ] as const) {
      draw(this.#screen);
      pen.drawImage(this.#screen.canvas, ...screenOf(lefts[i] ?? 0));
    }
    this.#still = pen.canvas;
    this.#seat = lefts[PLAYED] ?? 0;
    this.#poses = [drawPlayer(palette, 0), drawPlayer(palette, 1)];
  }

  step(): void {
    this.#steps += 1;
    this.#game.step();
  }

  draw(pen: Pen): void {
    pen.clearRect(0, 0, pen.canvas.width, HEIGHT);
    pen.drawImage(this.#still, 0, 0);
    this.#game.draw(this.#screen);
    pen.drawImage(this.#screen.canvas, ...screenOf(this.#seat));
    const pose = this.#poses[this.#steps % REST < PRESS ? 1 : 0];
    const left = this.#seat + (CABINET.width - PLAYER.width) / 2;
    pen.drawImage(pose, left, CABINET.height + 8 - PLAYER.height);
  }
}
