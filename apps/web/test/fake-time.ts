import { jest } from "bun:test";
import { act } from "@testing-library/react";

const STEP_MS = 10;
const FRAME_MS = 20;

/**
 * Lets `ms` of fake time pass, in steps with promises settling before each one. One jump would
 * leave a timer that a promise sets on the way, such as a request after a debounce, unfired.
 */
export async function elapse(ms: number) {
  await act(async () => {});
  for (let left = ms; left > 0; left -= STEP_MS)
    await act(async () => {
      jest.advanceTimersByTime(Math.min(STEP_MS, left));
    });
}

/** Starts work that needs the clock to move, lets `ms` pass and returns what the work settles with. */
export async function elapseDuring<T>(ms: number, work: () => Promise<T>): Promise<T> {
  let settled: Promise<T> | undefined;
  act(() => {
    settled = work();
  });
  await elapse(ms);
  if (settled === undefined) throw new Error("act did not start the work");
  return settled;
}

/**
 * Ends fake time after one last frame. Base UI shares one animation frame among all its parts, and
 * one that is thrown away with the clock never runs, which hangs the file's next tests.
 * Does nothing on the real clock, so a file with fake time in a few tests can call it after each.
 */
export function stopFakeTime() {
  if (!jest.isFakeTimers()) return;
  try {
    act(() => {
      jest.advanceTimersByTime(FRAME_MS);
    });
  } finally {
    jest.useRealTimers();
  }
}
