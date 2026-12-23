import { hex } from "../crossing/sprite";
import { box, line } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { drawRows } from "./far";
import { drawFloor } from "./floor";
import { CEILING, ceilingAt, floorAt } from "./layout";
import type { Hall } from "./layout";
import { shine } from "./light";
import { PALETTE } from "./palette";
import { drawSigns, signLights } from "./signs";

/** The size things have at the end wall, where 1 is their size in the first row. */
const END = 0.13;
/** A ceiling panel: its width, and its length as a share of the way to the first row. */
const PANEL = { width: 46, long: 0.2 } as const;
/** A phone shows this many panels at least, so that it has lamps to show. */
const SHOWN = 5.6;
/** How far it is from one lamp to the next, in panels. */
const NEXT = { across: 3, along: 2 } as const;
/** How far a lamp lights the panels around its middle, in panels. */
const REACH = { across: 1.45, along: 0.85 } as const;
/** Beyond this the lamps and the gaps between the panels would run together. */
const LAST = 0.42;
/** How far a lamp's light stays away from the heading's letters. */
const CLEAR = 3;
/** The least of a lamp that is worth showing at the page's edge. */
const CRUMB = 10;

/** A lamp by the panel it fills, counted from the hall's middle and from the first row of lamps. */
type Lamp = { readonly column: number; readonly row: number };

/** The ceiling's panels, laid so that the first row of lamps ends over the heading. */
class Ceiling {
  readonly #hall: Hall;
  readonly #start: number;
  readonly #wide: number;
  readonly lamps: readonly Lamp[];
  readonly end: number;

  constructor(hall: Hall) {
    this.#hall = hall;
    const top = Math.min(hall.window.top, ...hall.words.map((text) => text.top)) - CLEAR;
    this.#start = CEILING / (hall.horizon - top) - (0.5 + REACH.along) * PANEL.long;
    this.#wide = Math.min(PANEL.width, hall.width / SHOWN);
    this.end = Math.round(ceilingAt(hall, END));
    this.lamps = this.#hang();
  }

  #hang(): readonly Lamp[] {
    const lamps: Lamp[] = [];
    for (let row = 0; this.scaleOf(row + 1) > LAST; row += NEXT.along) {
      const widest = this.#hall.width / 2 / this.scaleOf(row + 1) / this.#wide;
      for (let column = 1; column < widest; column += NEXT.across) {
        for (const side of [column, -column - 1]) {
          const lamp = { column: side, row };
          if (!this.#touchesWords(lamp) && !this.#isCut(lamp)) lamps.push(lamp);
        }
      }
    }
    return lamps;
  }

  #touchesWords(lamp: Lamp): boolean {
    return this.#hall.words.some(({ left, right, top, bottom }) => {
      for (let y = top - CLEAR; y <= bottom + CLEAR; y++) {
        for (let x = left - CLEAR; x <= right + CLEAR; x += 2) {
          if (this.lightFrom([lamp], x, y) > 0) return true;
        }
      }
      return false;
    });
  }

  /** A lamp half behind the app window or nearly off the page would only be crumbs of light. */
  #isCut({ column, row }: Lamp): boolean {
    const { width, window } = this.#hall;
    const xs = [0, 1].flatMap((side) =>
      [0, 1].map((end) => this.spot(column + side, row + end)[0]),
    );
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    if (right < CRUMB || left > width - CRUMB) return true;
    const low = this.spot(0, row + 1)[1] > window.top - CLEAR;
    return low && right > window.left && left < window.right;
  }

  /** How large things are so many panels down the hall. */
  scaleOf = (along: number) => 1 / Math.max(0.1, this.#start + along * PANEL.long);

  /** The spot of the page that so many panels across and along come to. */
  spot(across: number, along: number): Point {
    const scale = this.scaleOf(along);
    return [
      Math.round(this.#hall.center + across * this.#wide * scale),
      Math.round(ceilingAt(this.#hall, scale)),
    ];
  }

  /** How brightly the nearest of these lamps lights a dot of the page. */
  lightFrom(lamps: readonly Lamp[], x: number, y: number): number {
    const scale = (this.#hall.horizon - y) / CEILING;
    const across = (x - this.#hall.center) / scale / this.#wide;
    const along = (1 / scale - this.#start) / PANEL.long;
    let nearest = 1;
    for (const { column, row } of lamps) {
      const before = Math.abs(along - row - 0.5) / REACH.along;
      if (before >= nearest) continue;
      nearest = Math.min(nearest, Math.hypot((across - column - 0.5) / REACH.across, before));
    }
    return (1 - nearest) * 1.6;
  }
}

/** The gaps between the panels, a shade darker than the panels and fainter with distance. */
function drawGaps(pen: Pen, ceiling: Ceiling, { width }: Hall) {
  const last = Math.floor((1 / LAST - 1 / ceiling.scaleOf(0)) / PANEL.long);
  for (let along = -1; along < last; along++) {
    const [near, far] = [ceiling.spot(0, along)[1], ceiling.spot(0, along + 1)[1]];
    const faint = 1 - (along + 1) / (last + 1);
    const ink = `rgba(0,0,0,${(0.42 * faint).toFixed(2)})`;
    box(pen, ink, 0, far, width, 1);
    const widest = Math.ceil(
      width / 2 / (ceiling.spot(1, along + 1)[0] - ceiling.spot(0, along + 1)[0]),
    );
    for (let across = -widest; across <= widest; across++) {
      const [from, to] = [ceiling.spot(across, along)[0], ceiling.spot(across, along + 1)[0]];
      const step = (to - from) / Math.max(1, far - near);
      for (let y = near + 1; y < far; y++) {
        const x = Math.round(from + step * (y - near));
        box(
          pen,
          ink,
          Math.min(x, x + Math.round(step)),
          y,
          Math.max(1, Math.round(Math.abs(step))),
          1,
        );
      }
    }
  }
}

function drawLamp(pen: Pen, ceiling: Ceiling, { column, row }: Lamp) {
  const nearLeft = ceiling.spot(column + 0.14, row + 0.05);
  const nearRight = ceiling.spot(column + 0.86, row + 0.05);
  const farRight = ceiling.spot(column + 0.86, row + 0.95);
  const farLeft = ceiling.spot(column + 0.14, row + 0.95);
  const rows = Math.max(1, farLeft[1] - nearLeft[1]);
  const slant = Math.abs(farLeft[0] - nearLeft[0]) / rows;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const left = Math.round(nearLeft[0] + (farLeft[0] - nearLeft[0]) * t);
    const right = Math.round(nearRight[0] + (farRight[0] - nearRight[0]) * t);
    box(pen, PALETTE.lampBox, left, nearLeft[1] + i, right - left, 1);
    const tube = Math.max(1, Math.round((right - left) * 0.2), Math.ceil(slant));
    for (const share of right - left > 12 ? [0.28, 0.72] : [0.5]) {
      const x = Math.round(left + (right - left) * share - tube / 2);
      box(pen, PALETTE.lamp, x, nearLeft[1] + i, tube, 1);
    }
  }
  if (rows < 4) return;
  for (const [from, to] of [
    [nearLeft, nearRight],
    [nearRight, farRight],
    [farRight, farLeft],
    [farLeft, nearLeft],
  ] as const) {
    line(pen, PALETTE.lampEdge, from, to);
  }
}

/** The hall from its ceiling to its floor, without the first row of machines. */
export function drawRoom(pen: Pen, hall: Hall) {
  const { width, height } = hall;
  const ceiling = new Ceiling(hall);
  const { end } = ceiling;
  box(pen, PALETTE.wall, 0, 0, width, height);
  box(pen, PALETTE.panel, 0, 0, width, end);
  const area = { x: 0, y: 0, width, height: end };
  const color = hex(PALETTE.lampLight);
  shine(pen, area, {
    light: (x, y) => ceiling.lightFrom(ceiling.lamps, x, y),
    ink: () => color,
    cover: 0.26,
    stops: 2,
  });
  for (const light of signLights(hall)) shine(pen, area, light);
  drawGaps(pen, ceiling, hall);
  for (const lamp of ceiling.lamps) drawLamp(pen, ceiling, lamp);
  drawFloor(pen, hall, Math.round(floorAt(hall, END)));
  drawRows(pen, hall);
  drawSigns(pen, hall);
}
