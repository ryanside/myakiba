/* The closing's loop, in seconds: the train comes in, stands with its doors open, and leaves. */
export const ARRIVE = 7;
export const DWELL = 7.5;
const DOORS = 0.8;
const LEAVE = 8;
const EMPTY = 2;
export const CYCLE = ARRIVE + DWELL + LEAVE + EMPTY;
/** The first look finds the nose of the train already half way across. */
export const OPENING = 2.7;
/** A still for people who asked for less motion: the train is in and its doors are open. */
export const STILL = ARRIVE + 1.3;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** How far the train still has to come, below 0, or has gone, above it, as a share of its run. */
export function offsetAt(time: number): number {
  if (time < ARRIVE) return -((1 - time / ARRIVE) ** 2);
  const gone = Math.max(0, time - ARRIVE - DWELL) / LEAVE;
  return gone ** 2;
}

/** How far the doors stand open, from 0 to 1. */
export function doorsAt(time: number): number {
  const open = smooth((time - ARRIVE - 0.4) / DOORS);
  const shut = smooth((time - ARRIVE - DWELL + DOORS + 0.4) / DOORS);
  return open - shut;
}
