import { afterEach, beforeEach, jest } from "bun:test";
import { act, configure, getConfig } from "@testing-library/react";

const STEP_MS = 10;
const FRAME_MS = 20;
const SETTLE_MS = 50;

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

/**
 * Every key and click waits on a timer. Fake time spares a file full of them those waits.
 *
 * On the real clock a wait or a click also gave what follows it time to happen, such as a second toast or a write
 * sent twice. Fake time stands still, so each wait and click here lets that much time pass once it is done.
 */
export function runOnFakeTime() {
  const { asyncWrapper } = getConfig();
  // Two waits at once share one, because React breaks when two `act` calls overlap.
  let settling: Promise<void> | undefined;
  const settle = async () => {
    settling ??= elapse(SETTLE_MS);
    try {
      await settling;
    } finally {
      settling = undefined;
    }
  };
  beforeEach(() => {
    jest.useFakeTimers();
    configure({
      asyncWrapper: async (work) => {
        const result = await asyncWrapper(work);
        if (jest.isFakeTimers()) await settle();
        return result;
      },
    });
  });
  afterEach(() => {
    configure({ asyncWrapper });
    stopFakeTime();
  });
}
