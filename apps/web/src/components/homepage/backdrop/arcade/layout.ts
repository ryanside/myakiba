import { CABINET } from "./cabinet";
import { CHANGER } from "./changer";
import { DANCE } from "./dance";

/** What the page puts in the hall, in the scene's own pixels. */
export type Room = {
  readonly width: number;
  readonly height: number;
  readonly window: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  };
};

/** A cabinet in the first row, counted from the dance machine. */
export type Seat = { readonly x: number; readonly place: number };

export type Hall = Room & {
  readonly center: number;
  /** Where the machines of the first row meet the floor. */
  readonly base: number;
  readonly horizon: number;
  /** The height of the eye above the floor. */
  readonly eye: number;
  readonly seats: readonly Seat[];
  readonly dance: number;
  readonly changer: number;
};

/** The floor in front of the machines. */
const FLOOR = 62;
const PITCH = CABINET.width + 1;
const GAP = 4;

export function layHall(room: Room): Hall {
  const { width, height, window } = room;
  const base = height - FLOOR;
  const horizon = Math.round(window.top + (window.bottom - window.top) * 0.4);
  const dance = window.right - DANCE.width;
  const changer = window.right + GAP;
  const seats: Seat[] = [];
  for (let place = 1; dance - GAP - (place - 1) * PITCH > 0; place++) {
    seats.push({ x: dance - GAP + 1 - place * PITCH, place });
  }
  const after = changer + CHANGER.width + GAP;
  for (let i = 0; after + i * PITCH < width; i++) seats.push({ x: after + i * PITCH, place: -i });
  return {
    ...room,
    base,
    horizon,
    center: Math.round((window.left + window.right) / 2),
    eye: base - horizon,
    seats,
    dance,
    changer,
  };
}
