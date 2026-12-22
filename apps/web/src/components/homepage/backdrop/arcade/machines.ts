import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { CABINET, drawCabinet, screenAt } from "./cabinet";
import type { Trim } from "./cabinet";
import { Bricks } from "./games/bricks";
import { Fighter } from "./games/fighter";
import { TALL, WIDE } from "./games/game";
import type { Game, Screen } from "./games/game";
import { Gems } from "./games/gems";
import { Racer } from "./games/racer";
import { Ranking } from "./games/ranking";
import { Shooter } from "./games/shooter";
import type { Palette } from "./palette";

type Machine = {
  readonly screen: Screen;
  readonly trim: Trim;
  readonly start: (seed: number) => Game;
};

const MACHINES = {
  shooter: {
    screen: TALL,
    trim: { light: "#2fd0b0", sign: "#19c37d", emblem: "wings" },
    start: (seed) => new Shooter(seed),
  },
  gems: {
    screen: TALL,
    trim: { light: "#ff9a3d", sign: "#ff9a1f", emblem: "gems" },
    start: (seed) => new Gems(seed),
  },
  fighter: {
    screen: WIDE,
    trim: { light: "#ff8a3a", sign: "#ff3b4e", emblem: "bolt" },
    start: (seed) => new Fighter(seed),
  },
  ranking: {
    screen: WIDE,
    trim: { light: "#5f9bff", sign: "#2f8cff", emblem: "crown" },
    start: (seed) => new Ranking(seed),
  },
  bricks: {
    screen: WIDE,
    trim: { light: "#ffd21f", sign: "#ffd21f", emblem: "wall" },
    start: (seed) => new Bricks(seed),
  },
  racer: {
    screen: WIDE,
    trim: { light: "#6fd06a", sign: "#35c3f2", emblem: "wheel" },
    start: (seed) => new Racer(seed),
  },
} as const satisfies Record<string, Machine>;

export type GameName = keyof typeof MACHINES;
export const machineOf = (name: GameName): Machine => MACHINES[name];

/** What the machines run, from one end of a row to the other. */
const PROGRAMME: readonly GameName[] = [
  "shooter",
  "ranking",
  "gems",
  "fighter",
  "racer",
  "bricks",
  "shooter",
  "gems",
];

export const gameAt = (place: number): GameName =>
  PROGRAMME[((place % PROGRAMME.length) + PROGRAMME.length) % PROGRAMME.length] ?? "shooter";

/** One picture of a machine with its game on, for the rows further off. */
export function pictureOf(palette: Palette, name: GameName): HTMLCanvasElement {
  const { screen, trim, start } = machineOf(name);
  const pen: Pen = sheet(CABINET.width, CABINET.height);
  const game = start(5);
  for (let i = 0; i < 160; i++) game.tick(0.05);
  const picture = sheet(screen.width, screen.height);
  game.draw(picture);
  drawCabinet(pen, palette, 0, 0, trim);
  const { x, y } = screenAt(screen);
  pen.drawImage(picture.canvas, x, y);
  return pen.canvas;
}
