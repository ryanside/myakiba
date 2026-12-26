import { setSystemTime } from "bun:test";
import { act } from "@testing-library/react/pure";

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realTimeZone = process.env.TZ;
type HeldTimer = { readonly due: number; readonly callback: () => void };
let midnightTimers: HeldTimer[] = [];

/** Holds each timer of a minute or more until `advanceTo` reaches it. */
export function holdLongTimers() {
  globalThis.setTimeout = ((callback: () => void, delay = 0, ...args: unknown[]) => {
    if (delay < 60_000) return realSetTimeout(callback, delay, ...args);
    const timer: HeldTimer = { due: Date.now() + delay, callback };
    midnightTimers.push(timer);
    return timer;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((timer: HeldTimer | ReturnType<typeof setTimeout> | undefined) => {
    midnightTimers = midnightTimers.filter((entry) => entry !== timer);
    if (timer && !("due" in timer)) realClearTimeout(timer);
  }) as typeof clearTimeout;
}

export function advanceTo(iso: string) {
  act(() => {
    setSystemTime(new Date(iso));
    const due = midnightTimers.filter((timer) => timer.due <= Date.now());
    midnightTimers = midnightTimers.filter((timer) => timer.due > Date.now());
    for (const timer of due) timer.callback();
  });
}

export const heldTimers = () => midnightTimers;

export function releaseTimers() {
  globalThis.setTimeout = realSetTimeout;
  globalThis.clearTimeout = realClearTimeout;
  if (realTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = realTimeZone;
  midnightTimers = [];
  setSystemTime();
}
