import type { AppWindow } from "../flank";
import { CABINET } from "./cabinet";
import { DANCE } from "./dance";

/** What the page puts in the hall, in the scene's own pixels. */
export type Room = {
  readonly width: number;
  readonly height: number;
  readonly window: AppWindow;
};

/** A cabinet in the row, counted from the dance machine: to the right the places are negative. */
export type Seat = { readonly x: number; readonly place: number };

export type Hall = Room & {
  /** Where the machines meet the floor. */
  readonly base: number;
  readonly seats: readonly Seat[];
  readonly dance: number;
};

/** The floor in front of the machines. */
const FLOOR = 62;
const PITCH = CABINET.width + 1;
const GAP = 4;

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
  return { ...room, base: height - FLOOR, seats, dance };
}
