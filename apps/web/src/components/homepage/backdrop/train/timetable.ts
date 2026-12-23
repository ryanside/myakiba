/* The loop, in seconds: the train glides in, stands for a long time, and leaves an empty platform. */
const ARRIVE = 12;
const DWELL = 20;
const DOORS = 1.2;
const LEAVE = 14;
const EMPTY = 14;
export const CYCLE = ARRIVE + DWELL + LEAVE + EMPTY;
/** The train is in and its doors are open. The first look finds this, and it is the still. */
export const STANDING = ARRIVE + 4;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** How far the train still has to come, below 0, or has gone, above it, as a share of its run. */
export function offsetAt(time: number): number {
  if (time < ARRIVE) return -((1 - time / ARRIVE) ** 2);
  return clamp((time - ARRIVE - DWELL) / LEAVE) ** 2;
}

/** How far the doors stand open, from 0 to 1. */
export function doorsAt(time: number): number {
  const open = smooth((time - ARRIVE - 0.8) / DOORS);
  const shut = smooth((time - ARRIVE - DWELL + DOORS + 0.8) / DOORS);
  return open - shut;
}
