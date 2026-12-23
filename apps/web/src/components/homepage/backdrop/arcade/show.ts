import { faded, flankTop, hasFlank, lightFlank } from "../flank";
import { box, seeded } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { CABINET, drawCabinet, screenAt } from "./cabinet";
import { DANCE, DANCE_SCREEN, drawDance, drawStage } from "./dance";
import { DANCER, drawDancer } from "./dancer";
import { Coins } from "./coins";
import { drawFloor } from "./floor";
import type { Game } from "./games/game";
import { Ranking } from "./games/ranking";
import { BEAT, STAGE_SCREEN, Steps, stepAt } from "./games/steps";
import type { Lane } from "./games/steps";
import type { Hall, Seat } from "./layout";
import { gameAt, machineOf, pictureOf } from "./machines";
import type { Palette } from "./palette";
import { PLAYER, drawPlayer, drawStool } from "./player";
import type { Lean, Look } from "./player";
import { readable } from "./shapes";

/** Who sits where, counted from the dance machine. The ranking stays free, so that it can be read. */
const LOOKS: readonly (Look | undefined)[] = [
  { style: "short", hair: "#161616", cloth: "#f0f0f0" },
  undefined,
  { style: "long", hair: "#262626", cloth: "#e9e9e9", bag: "#ff4f93" },
  undefined,
  undefined,
  { style: "bun", hair: "#262626", cloth: "#bdbdbd" },
  undefined,
  undefined,
];

type Played = {
  readonly seat: Seat;
  readonly game: Game;
  readonly screen: Pen;
  readonly at: readonly [x: number, y: number];
  readonly poses: readonly HTMLCanvasElement[] | undefined;
  readonly random: () => number;
  lean: Lean;
  until: number;
};

const LEANS = [-1, 0, 1] as const satisfies readonly Lean[];
const LANES = [0, 1, 2, 3, undefined] as const satisfies readonly (Lane | undefined)[];
/** How far in front of the cabinets the stools stand. */
const STOOL = 13;
/** The moving part of the scene starts this far above the floor line. */
export const STAGE = DANCE.height;
/** The middle of the dance machine's left pad, from its top left corner. */
const PAD_MIDDLE = { x: 27, y: 17 } as const;

/** How far up the page each row further back stands. */
const RISE = 84;

/** The dark a stool leaves on the shining floor. */
function drawShade(pen: Pen, middle: number) {
  box(pen, "rgba(0,0,0,0.4)", middle - 12, STAGE + STOOL - 3, 24, 3);
  box(pen, "rgba(0,0,0,0.4)", middle - 9, STAGE + STOOL, 18, 1);
}

/** The rows behind the first one, as a grey pattern that starts at the app window's two sides. */
function drawBehind(pen: Pen, palette: Palette, { width, base, window }: Hall) {
  if (!hasFlank(window)) return;
  const top = flankTop(window);
  const pictures = new Map(
    [1, 2, 3, 4, 5, 6].map((n) => [gameAt(n), faded(pictureOf(palette, gameAt(n)), palette.dark)]),
  );
  for (let row = Math.floor((base - CABINET.height - top) / RISE); row > 0; row--) {
    const y = base - row * RISE - CABINET.height;
    for (let out = 0; window.right + out < width; out += CABINET.width + 1) {
      const picture = pictures.get(gameAt(out / (CABINET.width + 1) + row));
      if (!picture) continue;
      pen.drawImage(picture, window.right + out, y);
      pen.drawImage(picture, window.left - out - CABINET.width, y);
    }
  }
  lightFlank(pen, palette.dark, window, width);
}

/** The row of machines and the people at them. */
export class Show {
  readonly #hall: Hall;
  readonly #palette: Palette;
  readonly #played: readonly Played[];
  readonly #coins = new Coins();
  readonly #steps = new Steps();
  readonly #stepsScreen = readable(STAGE_SCREEN.width, STAGE_SCREEN.height);
  readonly #dancer: readonly (readonly HTMLCanvasElement[])[];
  #time = 0;

  constructor(hall: Hall, palette: Palette) {
    this.#hall = hall;
    this.#palette = palette;
    this.#dancer = LANES.map((lane) =>
      [false, true].map((down) => drawDancer(palette, "#ff9a3d", lane, down)),
    );
    this.#played = hall.seats.map((seat) => {
      const look = LOOKS[((seat.place % LOOKS.length) + LOOKS.length) % LOOKS.length];
      const { screen, trim, start } = machineOf(gameAt(seat.place));
      const { x, y } = screenAt(screen);
      const game = start(seat.place + 40);
      for (let i = 0; i < 120; i++) game.tick(0.05);
      return {
        seat,
        game,
        screen: readable(screen.width, screen.height),
        at: [seat.x + x, STAGE - CABINET.height + y],
        poses: look && LEANS.map((lean) => drawPlayer(palette, look, trim.light, lean)),
        random: seeded(seat.place + 90),
        lean: 0,
        until: 0,
      };
    });
  }

  drawStill(pen: Pen): void {
    const { base, seats, dance } = this.#hall;
    drawBehind(pen, this.#palette, this.#hall);
    drawFloor(pen, this.#palette.dark, this.#hall);
    for (const { x, place } of seats) {
      const { trim } = machineOf(gameAt(place));
      drawCabinet(pen, this.#palette, x, base - CABINET.height, trim);
    }
    drawDance(pen, this.#palette, dance, base - DANCE.height);
  }

  tick(seconds: number): void {
    this.#time += seconds;
    this.#steps.tick(seconds);
    if (this.#coins.tick(seconds) > 0) {
      for (const { game } of this.#played) if (game instanceof Ranking) game.enter();
    }
    for (const played of this.#played) {
      played.game.tick(seconds);
      if (this.#time < played.until) continue;
      played.lean = LEANS[Math.floor(played.random() * 3)] ?? 0;
      played.until = this.#time + 0.35 + played.random() * 1.6;
    }
  }

  /** `pen` starts `STAGE` above the floor line. With a close-up, that shows the screens. */
  draw(pen: Pen): void {
    const { dance } = this.#hall;
    const put = (screen: HTMLCanvasElement, x: number, y: number) => pen.drawImage(screen, x, y);
    pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
    for (const { game, screen, at } of this.#played) {
      game.draw(screen);
      put(screen.canvas, ...at);
    }
    this.#steps.draw(this.#stepsScreen);
    put(this.#stepsScreen.canvas, dance + DANCE_SCREEN.x, DANCE_SCREEN.y);
    this.#drawPlayers(pen);
    this.#drawDancer(pen);
    this.#coins.draw(pen, STAGE - CABINET.height);
  }

  /** The cabinet at a place in the hall, if there is one. */
  seatAt(x: number, y: number): Seat | undefined {
    const { base, seats } = this.#hall;
    if (y < base - CABINET.height || y > base + STOOL) return undefined;
    return seats.find((seat) => x >= seat.x && x < seat.x + CABINET.width);
  }

  drop(seat: Seat, x: number, y: number): void {
    this.#coins.drop(seat, x, y - this.#hall.base + STAGE);
  }

  #drawPlayers(pen: Pen) {
    for (const { seat, poses, lean } of this.#played) {
      const middle = seat.x + CABINET.width / 2;
      const pose = poses?.[lean + 1];
      drawShade(pen, middle);
      if (pose) pen.drawImage(pose, middle - PLAYER.width / 2, STAGE + STOOL - PLAYER.height);
      else drawStool(pen, this.#palette, middle, STAGE + STOOL - 1);
    }
  }

  #drawDancer(pen: Pen) {
    const { dance } = this.#hall;
    const now = this.#steps.time / BEAT;
    const beat = Math.floor(now);
    const lane = now - beat < 0.7 ? stepAt(beat) : undefined;
    drawStage(pen, this.#palette, dance, STAGE + 4, lane);
    const pose = this.#dancer[lane ?? 4]?.[now - beat < 0.35 ? 1 : 0];
    const { x, y } = PAD_MIDDLE;
    if (pose) pen.drawImage(pose, dance + x - DANCER.x, STAGE + 4 + y - DANCER.y);
  }
}
