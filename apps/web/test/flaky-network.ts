import { jest, spyOn } from "bun:test";
import { act } from "@testing-library/react";

/** What the network does with one request. */
export type Fate = "lost" | "cut" | "silent" | "stopped" | Response | Late;

/** What happens `starts` seconds after the request, or then, and how long the answer's body takes from there. */
type Late = {
  readonly starts: number | Promise<null>;
  readonly gives: "lost" | Response;
  readonly takes?: number;
};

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

/** Waits for `time`, in seconds or as a promise, unless the request is cancelled first. */
const wait = (time: number | Promise<null>, signal: AbortSignal | null | undefined) =>
  Promise.race([
    time instanceof Promise
      ? time
      : new Promise<null>((resolve) => {
          setTimeout(resolve, time * 1000, null);
        }),
    silence(signal),
  ]);

/** The same answer with a body that arrives later, and never when its request is cancelled before that. */
function slowBody(whole: Response, takes: number, signal: AbortSignal | null | undefined) {
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await wait(takes, signal);
        controller.enqueue(new Uint8Array(await whole.arrayBuffer()));
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  return new Response(body, whole);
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

/** Safari has `Promise.withResolvers` from 17.4 only, and a read must work before that. */
export function forgetPromiseResolvers() {
  const real = Object.getOwnPropertyDescriptor(Promise, "withResolvers");
  Reflect.deleteProperty(Promise, "withResolvers");
  return {
    [Symbol.dispose]: () => {
      if (real) Object.defineProperty(Promise, "withResolvers", real);
    },
  };
}

let fates: Fate[] = [];
let requests: string[] = [];
let signals: (AbortSignal | null | undefined)[] = [];
/** Per URL, the request a browser's cache waits for. */
const unanswered = new Map<string, Promise<null>>();

/** For each request since `nextRequests`, whether the page cancelled it. */
export const cancelled = () => signals.map((signal) => signal?.aborted ?? false);

/** Gives each request the next fate, and every one after the last fate that one again. */
export function nextRequests(...next: readonly [Fate, ...Fate[]]) {
  fates = [...next];
  requests = [];
  signals = [];
  return requests;
}

const realFetch = globalThis.fetch;

/** How long Chromium and Firefox hold a GET back while another one for its URL has no answer yet. */
const CACHE_LOCK_SECONDS = 20;

async function answer(fate: Fate | undefined, signal: AbortSignal | null | undefined) {
  if (fate === undefined || fate === "lost") throw new TypeError("Failed to fetch");
  if (fate === "cut") return cutAnswer();
  if (fate === "silent") return silence(signal);
  if (fate === "stopped") return stoppedAnswer(signal);
  if (fate instanceof Response) return fate.clone();
  await wait(fate.starts, signal);
  if (fate.gives === "lost") throw new TypeError("Failed to fetch");
  return slowBody(fate.gives.clone(), fate.takes ?? 0, signal);
}

/** Better Auth's client keeps the fetch it finds when it is created, so a test imports this module first. */
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(input instanceof Request ? input.url : input);
    const request = `${init?.method} ${pathname}${search}`;
    const holder = init?.cache === "no-store" ? undefined : unanswered.get(request);
    let end: (value: null) => void = () => {};
    const ended = new Promise<null>((resolve) => {
      end = resolve;
    });
    requests.push(request);
    signals.push(init?.signal);
    if (!unanswered.has(request)) unanswered.set(request, ended);
    const fate = fates.length > 1 ? fates.shift() : fates[0];
    try {
      if (holder) await Promise.race([holder, wait(CACHE_LOCK_SECONDS, init?.signal)]);
      return await answer(fate, init?.signal);
    } finally {
      end(null);
      if (unanswered.get(request) === ended) unanswered.delete(request);
    }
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
