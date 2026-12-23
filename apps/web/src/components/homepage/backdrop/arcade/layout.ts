import { CABINET } from "./cabinet";
import { CHANGER } from "./changer";
import { DANCE } from "./dance";

/** What the page puts in the hall, in the scene's own pixels. */
export type Room = {
  readonly width: number;
  readonly height: number;
  /** The right side of the app window, which the dance machine lines up with. */
  readonly right: number;
};

/** A cabinet in the row, counted from the dance machine. */
export type Seat = { readonly x: number; readonly place: number };

export type Hall = Room & {
  /** Where the machines meet the floor. */
  readonly base: number;
  readonly seats: readonly Seat[];
  readonly dance: number;
  readonly changer: number;
};

/** The floor in front of the machines. */
const FLOOR = 62;
const PITCH = CABINET.width + 1;
const GAP = 4;

export function layHall(room: Room): Hall {
  const { width, height, right } = room;
  const base = height - FLOOR;
  const dance = right - DANCE.width;
  const changer = right + GAP;
  const seats: Seat[] = [];
  for (let place = 1; dance - GAP - (place - 1) * PITCH > 0; place++) {
    seats.push({ x: dance - GAP + 1 - place * PITCH, place });
  }
  const after = changer + CHANGER.width + GAP;
  for (let i = 0; after + i * PITCH < width; i++) seats.push({ x: after + i * PITCH, place: -i });
  return {
    ...room,
    base,
    seats,
    dance,
    changer,
  };
}
