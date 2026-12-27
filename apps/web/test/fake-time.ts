import { jest } from "bun:test";
import { act } from "@testing-library/react";

const STEP_MS = 10;
const FRAME_MS = 20;

export async function elapse(ms: number) {
  await act(async () => {});
  for (let left = ms; left > 0; left -= STEP_MS)
    await act(async () => {
      jest.advanceTimersByTime(Math.min(STEP_MS, left));
    });
}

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
