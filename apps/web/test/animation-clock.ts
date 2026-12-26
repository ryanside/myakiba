import { spyOn } from "bun:test";
import { act } from "@testing-library/react";

/**
 * Stops the page's animation clock. The returned function runs it for `ms`, one 16 ms frame at a
 * time. `mock.restore()` ends it.
 */
export function stubAnimationClock() {
  let now = 0;
  let nextFrame = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  spyOn(performance, "now").mockImplementation(() => now);
  spyOn(globalThis, "requestAnimationFrame").mockImplementation((onFrame) => {
    const id = ++nextFrame;
    callbacks.set(id, onFrame);
    return id;
  });
  spyOn(globalThis, "cancelAnimationFrame").mockImplementation((id) => {
    callbacks.delete(id);
  });
  return async (ms = 32) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 16) {
      now += 16;
      const timestamp = now;
      const pending = [...callbacks.values()];
      callbacks.clear();
      await act(async () => {
        for (const onFrame of pending) onFrame(timestamp);
      });
    }
  };
}
