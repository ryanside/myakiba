import { box, seeded } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { CABINET, drawCabinet, screenAt } from "./cabinet";
import { CHANGER, drawChanger } from "./changer";
import type { CloseUp } from "./close-up";
import { DANCE, DANCE_SCREEN, drawDance, drawStage } from "./dance";
import { DANCER, drawDancer } from "./dancer";
import { Coins } from "./coins";
import { Floor } from "./floor";
import type { Game } from "./games/game";
import { Ranking } from "./games/ranking";
import { BEAT, STAGE_SCREEN, Steps, stepAt } from "./games/steps";
import type { Lane } from "./games/steps";
import type { Hall, Seat } from "./layout";
import { gameAt, machineOf } from "./machines";
import type { Palette } from "./palette";
import { PLAYER, drawPlayer, drawStool } from "./player";
import type { Lean, Look } from "./player";
import { drawRoom } from "./room";
import { readable } from "./shapes";

/** Who sits where, counted from the dance machine. The ranking stays free, so that it can be read. */
const LOOKS: readonly (Look | undefined)[] = [
  { style: "short", hair: "#161616", cloth: "#f0f0f0" },
  undefined,
  { style: "long", hair: "#2a2320", cloth: "#e9e9e9", bag: "#ff4f93" },
  { style: "cap", hair: "#1a1a1a", cloth: "#2c2c2c", hat: "#e6e6e6", hood: true },
  undefined,
  { style: "bun", hair: "#241d1b", cloth: "#bdbdbd" },
  { style: "phones", hair: "#1d1d1d", cloth: "#7a7a7a", bag: "#1f7be0" },
  undefined,
];

type Played = {
  readonly seat: Seat;
  readonly game: Game;
  readonly sign: string;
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

const DANCE_LIGHT = "#ff4f93";
const CHANGER_LIGHT = "#ffd21f";

/** The dark a stool leaves on the shining floor. */
function drawShade(pen: Pen, middle: number) {
  box(pen, "rgba(0,0,0,0.4)", middle - 12, STAGE + STOOL - 3, 24, 3);
  box(pen, "rgba(0,0,0,0.4)", middle - 9, STAGE + STOOL, 18, 1);
}

/** The first row of machines, the people at them and the light they throw. */
export class Show {
  readonly #hall: Hall;
  readonly #palette: Palette;
  readonly #floor: Floor;
  readonly #played: readonly Played[];
  readonly #coins = new Coins();
  readonly #steps = new Steps();
  readonly #stepsScreen = readable(STAGE_SCREEN.width, STAGE_SCREEN.height);
  readonly #dancer: readonly (readonly HTMLCanvasElement[])[];
  /** A dark screen for the machine that has none: only its sign shines. */
  readonly #sign = readable(1, 1).canvas;
  #time = 0;

  constructor(hall: Hall, palette: Palette) {
    this.#hall = hall;
    this.#palette = palette;
    this.#floor = new Floor(hall, palette.floor);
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
        sign: trim.sign,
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
    const { base, seats, dance, changer } = this.#hall;
    drawRoom(pen, this.#palette, this.#hall);
    for (const { x, place } of seats) {
      const { trim } = machineOf(gameAt(place));
      drawCabinet(pen, this.#palette, x, base - CABINET.height, trim);
    }
    drawDance(pen, this.#palette, dance, base - DANCE.height);
    drawChanger(pen, this.#palette, changer, base - CHANGER.height);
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
  draw(pen: Pen, closeUp?: CloseUp): void {
    const { dance, changer } = this.#hall;
    const put = (screen: HTMLCanvasElement, x: number, y: number) =>
      closeUp ? closeUp.put(screen, x, y) : pen.drawImage(screen, x, y);
    pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
    this.#floor.begin();
    for (const { seat, game, sign, screen, at } of this.#played) {
      game.draw(screen);
      this.#floor.add(screen.canvas, sign, seat.x + CABINET.width / 2);
      put(screen.canvas, ...at);
    }
    this.#steps.draw(this.#stepsScreen);
    this.#floor.add(this.#stepsScreen.canvas, DANCE_LIGHT, dance + DANCE.width / 2, 1.7);
    this.#floor.add(this.#sign, CHANGER_LIGHT, changer + CHANGER.width / 2, 0.8);
    this.#floor.draw(pen, STAGE);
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
