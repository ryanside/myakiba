import { afterEach, beforeEach, jest } from "bun:test";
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

/** Every key and click waits on a timer. Fake time spares a file full of them those waits. */
export function runOnFakeTime() {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(stopFakeTime);
}
