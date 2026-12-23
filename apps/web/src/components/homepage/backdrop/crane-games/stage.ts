import { mainInk } from "../arcade/ink";
import { hex } from "../crossing/sprite";
import { seeded, sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import {
  CHUTE,
  DOOR,
  GLASS,
  MACHINE,
  BASE,
  RAIL,
  drawBody,
  drawChute,
  drawConsole,
  drawDoor,
  drawGlare,
  drawInside,
  drawRail,
  glassOf,
} from "./cabinet";
import type { Glass } from "./cabinet";
import { BED, TRIMS, drawBalls, fillCase } from "./cases";
import { CLAW, drawClaw, drawPost } from "./claw";
import { drawFloor, drawGlow } from "./floor";
import { Game } from "./game";
import type { Hall } from "./hall";
import { MASCOTS } from "./mascots";
import type { Palette } from "./palette";
import { place, sew } from "./plush";
import type { Sprite } from "./plush";

const PRIZE = 14.5;
const TURNS = 40;
/** This stream loses the first round and wins the second, so a visitor sees both. */
const SEED = 13;

function clipTo(pen: Pen, { x, y, width }: Glass, draw: () => void) {
  pen.save();
  pen.beginPath();
  pen.rect(x, y, width, GLASS);
  pen.clip();
  draw();
  pen.restore();
}

/** Draws every machine but the live part of the one that plays. */
export function drawHall(pen: Pen, palette: Palette, hall: Hall) {
  const cases = hall.machines.map(({ left, width, kind }) => {
    const glass = glassOf(left, hall.top, width);
    clipTo(pen, glass, () => {
      drawInside(pen, palette, glass);
      drawRail(pen, palette, glass);
      fillCase(pen, palette, glass, kind);
    });
    const { data } = pen.getImageData(glass.x, glass.y, glass.width, GLASS);
    if (kind !== "shibas") clipTo(pen, glass, () => drawGlare(pen, palette, glass));
    drawBody(pen, palette, left, hall.top, width, TRIMS[kind]);
    return { middle: left + width / 2, width, ink: mainInk(data) ?? hex(TRIMS[kind].strip) };
  });
  if (palette.dark) drawGlow(pen, hall.width, hall.top, cases);
  for (const { x, radius, mascot } of hall.sitters) {
    place(pen, sew(MASCOTS[mascot], radius), x, hall.top - radius + 1);
  }
  drawFloor(pen, palette, hall.width, hall.height, hall.floor, cases);
}

/** The case in the middle, from its rail to its prize door. */
export class Play {
  readonly game: Game;
  private readonly pen: Pen;
  private readonly palette: Palette;
  private readonly glass: Glass;
  private readonly front: HTMLCanvasElement;
  private readonly sprites = new Map<number, Sprite>();

  constructor(canvas: HTMLCanvasElement, palette: Palette, width: number) {
    this.pen = sized(canvas, width, MACHINE);
    this.palette = palette;
    this.glass = glassOf(0, 0, width);
    const inner = this.glass.width;
    this.game = new Game(
      {
        home: CHUTE.left + CHUTE.width / 2,
        right: inner - 40,
        high: RAIL + 6 + CLAW.tall,
        low: GLASS - 12,
        bed: GLASS - BED - 3,
        gone: GLASS + 24,
        edge: CHUTE.left + CHUTE.width + 14,
      },
      seeded(SEED),
    );
    const front = sized(document.createElement("canvas"), width, MACHINE);
    clipTo(front, this.glass, () => {
      drawBalls(front, this.glass, ["pink", "white"], CHUTE.width - 2, 1);
      drawChute(front, this.glass);
      drawGlare(front, palette, this.glass);
    });
    drawConsole(front, palette, this.glass, TRIMS.shibas.button);
    this.front = front.canvas;
  }

  draw() {
    const { pen, palette, glass, game } = this;
    const { x, y } = glass;
    pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
    const at = x + Math.round(game.x);
    const top = y + Math.round(game.y) - CLAW.tall;
    clipTo(pen, glass, () => {
      const { prize } = game;
      if (prize.state === "lies" || prize.state === "falls") this.put(prize.x, prize.y, prize.turn);
      drawPost(pen, palette, at, y + RAIL, top);
      if (prize.state === "held" || prize.state === "down the chute") {
        this.put(prize.x, prize.y, prize.turn);
      }
      drawClaw(pen, palette, at, top, game.open);
    });
    pen.drawImage(this.front, 0, 0);
    if (game.won) this.showWon();
  }

  private put(x: number, y: number, turn: number) {
    const step = Math.round((turn / (Math.PI * 2)) * TURNS);
    const known = this.sprites.get(step);
    const sprite = known ?? sew(MASCOTS.shiba, PRIZE, (step / TURNS) * Math.PI * 2);
    if (!known) this.sprites.set(step, sprite);
    place(this.pen, sprite, this.glass.x + x, this.glass.y + y);
  }

  /** The plush looks out from behind the flap. */
  private showWon() {
    const { pen, palette } = this;
    const x = DOOR.left;
    const y = MACHINE - BASE + DOOR.top;
    drawDoor(pen, palette, x, y);
    pen.save();
    pen.beginPath();
    pen.rect(x + 1, y + 3, DOOR.width - 2, DOOR.height - 4);
    pen.clip();
    place(pen, sew(MASCOTS.shiba, PRIZE), x + DOOR.width / 2, y + DOOR.height - 10);
    pen.restore();
  }
}
