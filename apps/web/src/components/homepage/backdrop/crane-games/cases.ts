import { box, seeded, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { BOX, lean, wrap } from "./boxes";
import type { FigureBox } from "./boxes";
import { CHUTE, GLASS, RAIL, drawChute } from "./cabinet";
import type { Glass, Trim } from "./cabinet";
import { drawClaw, drawFingers, drawPost } from "./claw";
import { MASCOTS } from "./mascots";
import type { Mascot } from "./mascots";
import { DYES } from "./palette";
import type { Dye, DyeName, Palette } from "./palette";
import { place, sew } from "./plush";
import { JUST_IN } from "./words";

export type Kind = "shibas" | "boxes" | "mascots" | "giants" | "sharks" | "chicks" | "frogs";

export const TRIMS = {
  shibas: { strip: "#ff4f93", button: "#ff4f93", named: true },
  boxes: { strip: "#35a7f2", button: "#ffd92e" },
  mascots: { strip: "#ffc400", button: "#4fb0f0" },
  giants: { strip: "#2fc79f", button: "#e8302a" },
  sharks: { strip: "#ff7a1a", button: "#ff4f93" },
  chicks: { strip: "#e8302a", button: "#7ccc3f" },
  frogs: { strip: "#7ccc3f", button: "#ffd92e" },
} as const satisfies Readonly<Record<Kind, Trim>>;

const BALL = ["..xxx..", ".xlppx.", "xlppppx", "xppppsx", "xpppssx", ".xpssx.", "..xxx.."] as const;

/** How high the balls lie over the floor of a case. */
export const BED = 13;

const inkOf = ([l, p, s, x]: Dye) => ({ l, p, s, x });

/** Soft balls from `from` to the right wall, `rows` deep. */
export function drawBalls(
  pen: Pen,
  { x, y, width }: Glass,
  colors: readonly [DyeName, DyeName],
  from: number,
  rows: number,
) {
  const random = seeded(from * 31 + rows);
  const floor = y + GLASS;
  for (let row = rows - 1; row >= 0; row--) {
    for (let at = from - (row % 2) * 3; at < width + 2; at += 6) {
      const name = random() < 0.55 ? colors[0] : colors[1];
      const lift = row * 5 + Math.round(random() * 1.4);
      stamp(pen, BALL, inkOf(DYES[name]), x + at, floor - 5 - lift);
    }
  }
}

function drawStack(
  pen: Pen,
  { x, y, width }: Glass,
  mascot: Mascot,
  radius: number,
  heights: readonly number[],
) {
  const upright = sew(MASCOTS[mascot], radius);
  const across = radius * 1.92;
  const down = radius * 1.5;
  const right = x + width - radius - 4;
  for (let row = 0; row < Math.max(...heights); row++) {
    for (const [i, height] of heights.entries()) {
      if (row >= height) continue;
      const nudge = ((i * 5 + row * 3) % 3) - 1;
      place(
        pen,
        upright,
        right - (heights.length - 1 - i) * across + nudge,
        y + GLASS - BED + 1 - radius * 0.6 - row * down,
      );
    }
  }
}

const DISPLAY: readonly FigureBox[] = [
  { figure: 0, card: "blue", hair: "yellow", dress: "navy" },
  { figure: 1, card: "rose", hair: "lilac", dress: "black" },
  { figure: 2, card: "mint", hair: "red", dress: "white" },
];

function drawShelf(pen: Pen, { x, width }: Glass, y: number) {
  box(pen, "#9c9c9c", x + 5, y + 2, width - 10, 1);
  box(pen, "#ffffff", x + 5, y, width - 10, 2);
}

function drawBar(pen: Pen, palette: Palette, { x, width }: Glass, y: number, thick: number) {
  box(pen, palette.shell, x, y - 1, width, thick + 2);
  box(pen, "#f4f4f4", x, y, width, thick);
  box(pen, "#bdbdbd", x, y + thick - 1, width, 1);
  for (const ring of [x + 12, x + 18, x + width - 21, x + width - 15]) {
    box(pen, "#ff4f93", ring, y - 1, 3, thick + 2);
  }
}

/** Hashiwatashi: the box lies over a gap between two bars, and has to be tipped through it. */
function fillBoxes(pen: Pen, palette: Palette, glass: Glass) {
  const { x, y, width } = glass;
  const floor = y + GLASS;
  const shelf = y + 51;
  drawShelf(pen, glass, shelf);
  const step = 37;
  const shown = DISPLAY.slice(0, width > 145 ? 3 : 2);
  for (const [i, figureBox] of shown.entries()) {
    pen.drawImage(wrap(figureBox), Math.round(x + 8 + i * step), shelf - BOX.height - 3);
  }
  box(pen, "#7e7e7e", x, floor - 13, width, 13);
  box(pen, "#5e5e5e", x, floor - 13, width, 2);
  drawBar(pen, palette, glass, floor - 21, 2);
  const middle = x + Math.round(width / 2);
  const prize = wrap({ figure: 0, card: "orange", hair: "pink", dress: "red" });
  lean(pen, prize, middle - 26, floor - 15, 0.2);
  drawBar(pen, palette, glass, floor - 13, 3);
  drawParked(pen, palette, glass, width - 24, "head");
}

function drawParked(
  pen: Pen,
  palette: Palette,
  { x, y }: Glass,
  at: number,
  kind: "head" | "fingers",
) {
  drawPost(pen, palette, x + at, y + RAIL, y + RAIL + 8);
  if (kind === "head") drawClaw(pen, palette, x + at, y + RAIL + 8, 0);
  else drawFingers(pen, palette, x + at, y + RAIL + 8);
}

const HANDFUL: readonly Mascot[] = [
  "frog",
  "rosebear",
  "chick",
  "bluecat",
  "cat",
  "mintbear",
  "lilacbunny",
  "shiba",
  "bunny",
  "bear",
];

/** A heap of small mascots, high at the back wall and low by the chute. */
function fillMascots(pen: Pen, palette: Palette, glass: Glass) {
  const { x, y, width } = glass;
  const random = seeded(12);
  const pick = () => HANDFUL[Math.floor(random() * HANDFUL.length)] ?? "chick";
  for (let row = 4; row >= 0; row--) {
    const start = CHUTE.width + 5 + row * 10;
    for (let at = start + (row % 2) * 8; at < width; at += 17) {
      const angle = (random() - 0.5) * 1.1;
      const rise = 6 + row * 10.5 + random() * 4;
      place(pen, sew(MASCOTS[pick()], 11.5, angle), x + at, y + GLASS - rise);
    }
  }
  drawChute(pen, glass);
  drawParked(pen, palette, glass, 22, "fingers");
}

function fillGiants(pen: Pen, palette: Palette, glass: Glass) {
  const { x, y, width } = glass;
  const floor = y + GLASS;
  drawParked(pen, palette, glass, 22, "head");
  place(pen, sew(MASCOTS.lilacbunny, 27, -0.16), x + width - 62, floor - 42);
  place(pen, sew(MASCOTS.bear, 31, 0.1), x + width - 30, floor - 34);
  place(pen, sew(MASCOTS.mintbear, 22, -0.3), x + width - 68, floor - 20);
  drawBalls(pen, glass, ["mint", "white"], CHUTE.width, 1);
  drawChute(pen, glass);
}

function fillSharks(pen: Pen, palette: Palette, glass: Glass) {
  const { x, y, width } = glass;
  const floor = y + GLASS;
  const lying = sew(MASCOTS.shark, 21);
  drawBalls(pen, glass, ["yellow", "white"], CHUTE.width - 2, 3);
  for (const [at, rise, angle] of [
    [width - 26, 25, 0],
    [width - 46, 37, 0],
    [width - 28, 50, 0],
    [width - 62, 20, 0.12],
  ] as const) {
    place(pen, angle === 0 ? lying : sew(MASCOTS.shark, 24, angle), x + at, floor - rise);
  }
  drawBalls(pen, glass, ["yellow", "white"], CHUTE.width - 2, 1);
  drawChute(pen, glass);
  drawParked(pen, palette, glass, 24, "head");
}

/** One mascot many times over, stacked against the wall. */
function fillWall(pen: Pen, palette: Palette, glass: Glass, mascot: Mascot, balls: DyeName) {
  drawBalls(pen, glass, [balls, "white"], CHUTE.width - 2, 3);
  drawStack(pen, glass, mascot, 12, [2, 3, 3]);
  drawBalls(pen, glass, [balls, "white"], CHUTE.width - 2, 1);
  drawChute(pen, glass);
  drawParked(pen, palette, glass, 30, "head");
}

/** What the claw that plays reaches into. Its prize and its front row of balls are drawn live. */
function fillShibas(pen: Pen, glass: Glass) {
  drawBalls(pen, glass, ["pink", "white"], CHUTE.width - 2, 3);
  drawStack(pen, glass, "shiba", 12, glass.width > 130 ? [1, 2, 3] : [2, 3]);
  drawBalls(pen, glass, ["pink", "white"], CHUTE.width - 2, 2);
}

function drawPop(pen: Pen, { x, y }: Glass, at: number, top: number) {
  const width = JUST_IN[0].length + 8;
  box(pen, "#7a0c0c", x + at, y + top, width, 18);
  box(pen, "#e8302a", x + at + 1, y + top + 1, width - 2, 16);
  stamp(pen, JUST_IN, { "#": "#ffffff" }, x + at + 4, y + top + 3);
}

export function fillCase(pen: Pen, palette: Palette, glass: Glass, kind: Kind) {
  switch (kind) {
    case "shibas":
      return fillShibas(pen, glass);
    case "boxes":
      return fillBoxes(pen, palette, glass);
    case "mascots":
      fillMascots(pen, palette, glass);
      return drawPop(pen, glass, glass.width - 54, 18);
    case "giants":
      return fillGiants(pen, palette, glass);
    case "sharks":
      return fillSharks(pen, palette, glass);
    case "chicks":
      return fillWall(pen, palette, glass, "chick", "blue");
    case "frogs":
      return fillWall(pen, palette, glass, "frog", "yellow");
  }
}
