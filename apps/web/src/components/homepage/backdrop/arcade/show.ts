import { hex } from "../crossing/sprite";
import { box, seeded } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { CABINET, drawCabinet, screenAt } from "./cabinet";
import { CHANGER, drawChanger } from "./changer";
import { DANCE, DANCE_SCREEN, drawDance, drawStage } from "./dance";
import { DANCER, drawDancer } from "./dancer";
import { Coins } from "./coins";
import { Floor } from "./floor";
import type { Game } from "./games/game";
import { Ranking } from "./games/ranking";
import { BEAT, STAGE_SCREEN, Steps, stepAt } from "./games/steps";
import type { Lane } from "./games/steps";
import type { Hall, Seat } from "./layout";
import { poolLight, shine } from "./light";
import type { Pool } from "./light";
import { gameAt, machineOf } from "./machines";
import type { Palette } from "./palette";
import { PLAYER, drawPlayer, drawStool } from "./player";
import type { Lean, Look } from "./player";
import { readable } from "./shapes";

/** Who sits where, counted from the dance machine. The ranking stays free, so that it can be read. */
const LOOKS: readonly (Look | undefined)[] = [
  { style: "short", hair: "#161616", cloth: "#f0f0f0" },
  undefined,
  { style: "long", hair: "#2a2320", cloth: "#e9e9e9", bag: "#ff4f93" },
  undefined,
  undefined,
  { style: "bun", hair: "#241d1b", cloth: "#bdbdbd" },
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

const DANCE_LIGHT = "#ff4f93";
const CHANGER_LIGHT = "#ffd21f";

/** The dark a stool leaves on the shining floor. */
function drawShade(pen: Pen, middle: number) {
  box(pen, "rgba(0,0,0,0.4)", middle - 12, STAGE + STOOL - 3, 24, 3);
  box(pen, "rgba(0,0,0,0.4)", middle - 9, STAGE + STOOL, 18, 1);
}

type Spread = Pick<Pool, "y" | "across" | "down">;

/** One pool for each machine: the cabinets first, then the dance machine and the changer. */
function poolsOf(
  { seats, dance, changer }: Hall,
  spread: { readonly cabinet: Spread; readonly dance: Spread; readonly changer: Spread },
): readonly Pool[] {
  return [
    ...seats.map(({ x, place }) => ({
      ...spread.cabinet,
      x: x + CABINET.width / 2,
      ink: hex(machineOf(gameAt(place)).trim.sign),
    })),
    { ...spread.dance, x: dance + DANCE.width / 2, ink: hex(DANCE_LIGHT) },
    { ...spread.changer, x: changer + CHANGER.width / 2, ink: hex(CHANGER_LIGHT) },
  ];
}

const floorPools = (hall: Hall) =>
  poolsOf(hall, {
    cabinet: { y: 7, across: 32, down: 34 },
    dance: { y: 28, across: 66, down: 30 },
    changer: { y: 7, across: 28, down: 34 },
  });

const glowPools = (hall: Hall) =>
  poolsOf(hall, {
    cabinet: { y: hall.base - CABINET.height + 12, across: 38, down: 44 },
    dance: { y: hall.base - DANCE.height + 12, across: 66, down: 46 },
    changer: { y: hall.base - CHANGER.height + 12, across: 32, down: 40 },
  });

/** At night each machine of the first row lights the dark behind it in its sign's colour. */
function drawGlow(pen: Pen, hall: Hall, pools: readonly Pool[]) {
  const y = Math.min(...pools.map((pool) => pool.y - pool.down));
  const area = { x: 0, y, width: hall.width, height: hall.base - y };
  const near = pools.map((pool) => ({ ...pool, y: pool.y - y }));
  shine(pen, area, { ...poolLight(near), cover: 0.42, stops: 2 });
}

/** The row of machines, the people at them and the light they throw. */
export class Show {
  readonly #hall: Hall;
  readonly #palette: Palette;
  readonly #floor: Floor;
  readonly #played: readonly Played[];
  readonly #coins = new Coins();
  readonly #steps = new Steps();
  readonly #stepsScreen = readable(STAGE_SCREEN.width, STAGE_SCREEN.height);
  readonly #dancer: readonly (readonly HTMLCanvasElement[])[];
  #time = 0;

  constructor(hall: Hall, palette: Palette) {
    this.#hall = hall;
    this.#palette = palette;
    this.#floor = new Floor(hall, palette.floor, floorPools(hall));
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
    const { base, seats, dance, changer } = this.#hall;
    if (this.#palette.dark) drawGlow(pen, this.#hall, glowPools(this.#hall));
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
  draw(pen: Pen): void {
    const { dance } = this.#hall;
    const put = (screen: HTMLCanvasElement, x: number, y: number) => pen.drawImage(screen, x, y);
    pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
    for (const [i, { game, screen, at }] of this.#played.entries()) {
      game.draw(screen);
      this.#floor.follow(i, screen.canvas);
      put(screen.canvas, ...at);
    }
    this.#steps.draw(this.#stepsScreen);
    this.#floor.follow(this.#played.length, this.#stepsScreen.canvas);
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
