import { CABINET } from "./cabinet";
import { DANCE } from "./dance";

/** A box on the page, in the scene's own pixels. */
export type Box = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** What the page puts in the hall. */
export type Room = {
  readonly width: number;
  readonly height: number;
  readonly window: Box;
  /** The heading's lines. No lamp hangs behind them. */
  readonly words: readonly Box[];
};

/** A cabinet in the first row, counted from the dance machine: to the right the places are negative. */
export type Seat = { readonly x: number; readonly place: number };

export type Hall = Room & {
  /** The point everything runs to, behind the app window. */
  readonly center: number;
  readonly horizon: number;
  /** Where the machines of the first row meet the floor. */
  readonly base: number;
  readonly seats: readonly Seat[];
  readonly dance: number;
};

/** The floor in front of the machines. */
const FLOOR = 62;
const PITCH = CABINET.width + 1;
const GAP = 4;
/** How high the ceiling is over the horizon, where things have the size of the first row. */
export const CEILING = 150;

/** The row of the page where a thing of this size touches the floor. */
export const floorAt = ({ horizon, base }: Hall, scale: number) =>
  horizon + (base - horizon) * scale;

export const ceilingAt = ({ horizon }: Hall, scale: number) => horizon - CEILING * scale;

/** The dance machine under the middle of the app window, and a row of cabinets on both sides. */
export function layHall(room: Room): Hall {
  const { height, window } = room;
  const dance = Math.round((window.left + window.right - DANCE.width) / 2);
  const seats: Seat[] = [];
  for (let place = 1; dance - GAP - (place - 1) * PITCH > 0; place++) {
    const out = GAP + (place - 1) * PITCH;
    seats.push(
      { x: dance - out - CABINET.width, place },
      { x: dance + DANCE.width + out, place: -place },
    );
  }
  return {
    ...room,
    center: Math.round((window.left + window.right) / 2),
    horizon: Math.round(window.top + (window.bottom - window.top) * 0.44),
    base: height - FLOOR,
    seats,
    dance,
  };
}
