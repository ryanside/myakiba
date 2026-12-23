import { drawHouses, lightFlank } from "../flank";
import { box, sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { oval } from "./draw";
import { DOT } from "./layout";
import type { Street } from "./layout";
import { drawGround } from "./ground";
import { lightGround } from "./light";
import { Mirror } from "./mirror";
import type { Palette } from "./palette";
import { drawLooker, drawMaid } from "./standing";
import type { MaidPose } from "./standing";
import { BODY, REACH, STRIDE, drawWalker } from "./walker";
import type { Outfit } from "./walker";

const PASSERS = [
  {
    hair: "#2a2a2a",
    style: "long",
    top: "#ececec",
    hem: 33,
    legs: "#2a2a2e",
    skirt: "#4a4c55",
    shoes: "#3a3a3a",
    carries: "paperBag",
    bag: "#ff4f93",
  },
  {
    hair: "#232026",
    style: "short",
    glasses: true,
    top: "#8f9196",
    hem: 36,
    legs: "#3c3c3c",
    shoes: "#e9e9e9",
    carries: "posters",
    bag: "#33353b",
  },
  {
    hair: "#262626",
    style: "cap",
    hat: "#ececec",
    top: "#3a3c42",
    hem: 37,
    legs: "#a8a8a8",
    shoes: "#3a3a3a",
    carries: "carton",
    bag: "#1f7be0",
  },
  {
    hair: "#3a3a3a",
    style: "bob",
    top: "#f4f4f2",
    hem: 38,
    legs: "#6a6a6a",
    shoes: "#2f2f2f",
    carries: "paperBag",
    bag: "#ffd23f",
  },
] as const satisfies readonly Outfit[];

/** Dots a second. */
const PACE = 25;
/** How much street each passer-by has to themselves. */
const APART = 700;
/** Where they are when the street opens, from the one at the window, and which way they walk. */
const OPENING = [
  [-150, -1],
  [460, 1],
] as const;

type Passer = {
  readonly way: 1 | -1;
  readonly start: number;
  readonly pace: number;
  /** How far below the walls' foot they walk. */
  readonly lane: number;
};

type Greeting = { readonly pose: MaidPose; readonly side: 1 | -1 };

export type Canvases = { readonly street: HTMLCanvasElement; readonly people: HTMLCanvasElement };

/** Where the people's canvas starts, over the tallest head. */
const HEADROOM = 104;

export class Stage {
  readonly street: Street;
  readonly #palette: Palette;
  readonly #pen: Pen;
  readonly #mirror: Mirror;
  readonly #top: number;
  readonly #lap: number;
  readonly #passers: readonly Passer[];
  readonly #drawn = new Map<string, Dressed>();
  #time: number;

  constructor(canvases: Canvases, street: Street, palette: Palette, time: number) {
    this.street = street;
    this.#palette = palette;
    this.#time = time;
    this.#top = street.foot - HEADROOM;
    paint(canvases.street, street, palette);
    this.#pen = size(canvases.people, street.width, street.height - this.#top);
    this.#pen.translate(0, -this.#top);
    this.#mirror = new Mirror(street.width, street.height - street.road);
    this.#lap = Math.max(street.width + BODY.width, APART * 1.4);
    const count = Math.max(1, Math.round(street.width / APART));
    this.#passers = OPENING.slice(0, count).map(([spot, way], i) => {
      const x = Math.max(BODY.middle, street.looker + spot);
      return {
        way,
        start: (way > 0 ? x : street.width - x) + BODY.width / 2,
        pace: PACE + (i % 3) * 2,
        lane: i % 2 === 0 ? 16 : 11,
      };
    });
    this.draw();
  }

  get time() {
    return this.#time;
  }

  tick(seconds: number) {
    this.#time += seconds;
    this.draw();
  }

  draw() {
    const pen = this.#pen;
    const { street } = this;
    pen.clearRect(0, this.#top, street.width, street.height - this.#top);
    this.#mirror.clear();
    const time = this.#time;
    const passing = this.#passers.map((passer, i) => {
      const walked = passer.start + time * passer.pace;
      const along = (walked % this.#lap) - BODY.width / 2;
      /* Someone else comes by on every lap. */
      const look = (i + Math.floor(walked / this.#lap)) % PASSERS.length;
      return { ...passer, look, walked, x: passer.way > 0 ? along : street.width - along };
    });
    this.#show(
      "looker",
      street.looker,
      street.foot + 4,
      1,
      (ink) => drawLooker(leanAt(time), ink),
      String(leanAt(time)),
    );
    const { pose, side } = this.#maidPose(passing);
    const blink = time % 4.3 > 4.15;
    this.#show(
      "maid",
      street.maid,
      street.foot + 8,
      side,
      (ink) => drawMaid(pose, blink, ink),
      `${pose} ${blink}`,
    );
    for (const { look, way, walked, x, lane } of passing.toSorted((a, b) => a.lane - b.lane)) {
      const step = Math.floor((walked / REACH) * STRIDE) % STRIDE;
      const outfit = PASSERS[look];
      if (!outfit) continue;
      this.#show(
        `walker ${look}`,
        x,
        street.foot + lane,
        way,
        (ink) => drawWalker(outfit, step, ink),
        String(step),
      );
    }
    if (this.#palette.dark) this.#mirror.lay(pen, street.road);
  }

  /** She holds a flyer out to whoever comes near, and bows when they have gone by. */
  #maidPose(passing: readonly { readonly x: number; readonly way: 1 | -1 }[]): Greeting {
    for (const { x, way } of passing) {
      const past = (x - this.street.maid) * way;
      if (past > -84 && past < -18) return { pose: "offer", side: way };
      if (past > 20 && past < 56) return { pose: "bow", side: 1 };
    }
    return { pose: "wait", side: 1 };
  }

  #show(
    who: string,
    x: number,
    feet: number,
    way: 1 | -1,
    draw: (ink: string) => HTMLCanvasElement,
    pose: string,
  ) {
    const key = `${who} ${pose} ${way}`;
    const { dark } = this.#palette;
    let known = this.#drawn.get(key);
    if (!known) {
      known = dress(draw(dark ? "#0a0a0b" : this.#palette.ink), way, dark);
      this.#drawn.set(key, known);
    }
    const left = Math.round(x - (way > 0 ? BODY.middle : BODY.width - BODY.middle));
    const pen = this.#pen;
    const { ground, up } = known;
    if (dark) {
      oval(pen, "rgb(5 5 6 / 0.5)", x, feet + 1, 19, 4);
      this.#mirror.pen.drawImage(ground, left, feet - this.street.road);
    } else pen.drawImage(ground, left, feet - up);
    pen.drawImage(known.person, left, feet - BODY.foot);
  }
}

type Dressed = {
  readonly person: HTMLCanvasElement;
  /** Their shadow in the sun, or their picture upside down for the wet road at night, with `up`
      rows of it over their feet. */
  readonly ground: HTMLCanvasElement;
  readonly up: number;
};

/** Turns a drawn person the way they walk, and finds what they leave on the ground. */
function dress(drawn: HTMLCanvasElement, way: 1 | -1, dark: boolean): Dressed {
  const own = sheet(drawn.width, drawn.height);
  if (way < 0) {
    own.translate(drawn.width, 0);
    own.scale(-1, 1);
  }
  own.drawImage(drawn, 0, 0);
  return { person: own.canvas, ...(dark ? reflectionOf(own.canvas) : shadowOf(own.canvas)) };
}

/** The sun is behind us and to the left, so a shadow falls away over the pavement. */
function shadowOf(person: HTMLCanvasElement) {
  const { width, height } = person;
  const flat = sheet(width, height);
  flat.drawImage(person, 0, 0);
  flat.globalCompositeOperation = "source-in";
  box(flat, "#15161f", 0, 0, width, height);
  const up = 17;
  const pen = sheet(width * 2, up + 2);
  pen.globalAlpha = 0.34;
  for (let row = 0; row <= up; row++) {
    const high = Math.round(row / 0.16);
    pen.drawImage(
      flat.canvas,
      0,
      BODY.foot - high,
      width,
      1,
      Math.round(high * 0.62),
      up - row,
      width,
      1,
    );
  }
  return { ground: pen.canvas, up };
}

/** At night the wet ground holds them upside down. */
function reflectionOf(person: HTMLCanvasElement) {
  const pen = sheet(person.width, BODY.foot);
  pen.scale(1, -1);
  pen.drawImage(person, 0, -BODY.foot);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalCompositeOperation = "source-atop";
  box(pen, "rgb(6 6 9 / 0.4)", 0, 0, person.width, BODY.foot);
  return { ground: pen.canvas, up: 0 };
}

const LEANS = [0, 0, 1, 1, 0, 0, 0, -1, -1, -1, 0] as const;
const leanAt = (time: number) => LEANS[Math.floor(time / 1.6) % LEANS.length] ?? 0;

function size(canvas: HTMLCanvasElement, width: number, height: number): Pen {
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width * DOT}px`;
  canvas.style.height = `${height * DOT}px`;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser has no 2D canvas");
  return pen;
}

/** The ledge along the top of the shops, which the app window stands on. */
function drawLedge(pen: Pen, palette: Palette, { lots, window }: Street) {
  const y = window.bottom - 6;
  for (const { shop, x } of lots) {
    box(pen, palette.ink, x - 1, y - 1, shop.width + 2, 9);
    box(pen, palette.tone("#dcdad5", 0.74), x, y, shop.width, 3);
    box(pen, palette.tone("#b3b0a9", 0.74), x, y + 3, shop.width, 4);
  }
}

/** Everything that stands still. */
function paint(canvas: HTMLCanvasElement, street: Street, palette: Palette) {
  const pen = size(canvas, street.width, street.height);
  const { foot, glass, window, width } = street;
  drawHouses(pen, palette.dark, window, { width, foot: window.bottom, grain: 2 });
  lightFlank(pen, palette.dark, window, width);
  drawGround(pen, palette, street);
  const lights = street.lots.flatMap(({ shop, x }) =>
    shop.draw(pen, palette, {
      x,
      foot,
      glass,
      top: window.bottom,
      seen: { from: 0, to: width },
    }),
  );
  drawLedge(pen, palette, street);
  if (palette.dark) lightGround(pen, street, lights);
}
