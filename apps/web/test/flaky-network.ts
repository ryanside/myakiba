import { jest, spyOn } from "bun:test";
import { act } from "@testing-library/react";

/** What the network does with one request. */
export type Fate = "lost" | "cut" | "silent" | "stopped" | Response;

/** An answer whose connection is lost part way through its body, which a browser reports as a TypeError. */
function cutAnswer(): Response {
  const read = async () => {
    throw new TypeError("network error");
  };
  const headers = { "content-type": "application/json" };
  return Object.assign(new Response("[", { headers }), {
    text: read,
    arrayBuffer: read,
    clone: cutAnswer,
  });
}

function silence(signal: AbortSignal | null | undefined) {
  return new Promise<never>((_resolve, reject) => {
    const cancel = () => reject(signal?.reason);
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

/** An answer that starts and then stops coming, until its request is cancelled. */
function stoppedAnswer(signal: AbortSignal | null | undefined): Response {
  const read = () => silence(signal);
  return Object.assign(new Response("["), {
    text: read,
    arrayBuffer: read,
    clone: () => stoppedAnswer(signal),
  });
}

/** WebKit forgets a signal made by `AbortSignal.any` while a request still uses it, so that signal never fires. */
export const forgetCombinedSignals = () =>
  spyOn(AbortSignal, "any").mockImplementation(() => new AbortController().signal);

let fates: Fate[] = [];
let requests: string[] = [];

/** Gives each request the next fate, and every one after the last fate that one again. */
export function nextRequests(...next: readonly [Fate, ...Fate[]]) {
  fates = [...next];
  requests = [];
  return requests;
}

const realFetch = globalThis.fetch;

/** Better Auth's client keeps the fetch it finds when it is created, so a test imports this module first. */
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(input instanceof Request ? input.url : input);
    requests.push(`${init?.method} ${pathname}${search}`);
    const fate = fates.length > 1 ? fates.shift() : fates[0];
    if (fate === undefined || fate === "lost") throw new TypeError("Failed to fetch");
    if (fate === "cut") return cutAnswer();
    if (fate === "silent") return silence(init?.signal);
    if (fate === "stopped") return stoppedAnswer(init?.signal);
    return fate.clone();
  },
  { preconnect: realFetch.preconnect },
);

// The clock stays fake between a file's tests, so what a test leaves running ends on it too.
jest.useFakeTimers();

/** Lets `count` seconds go by on the page's clock, plus a moment to render. A test does not wait for them. */
export const seconds = (count: number) =>
  act(async () => {
    const end = Date.now() + count * 1000 + 100;
    do {
      jest.advanceTimersByTime(20);
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    } while (Date.now() < end);
  });
