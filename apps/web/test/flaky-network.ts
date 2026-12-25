import { jest } from "bun:test";
import { act } from "@testing-library/react";

/** What the network does with one request. */
export type Fate = "lost" | "cut" | "silent" | "stopped" | Response | Late;

/** An answer that starts `starts` seconds after the request. */
type Late = { readonly starts: number; readonly gives: Response };

/** An answer with a body that `read` ends. */
function answerWith(read: () => Promise<never>): Response {
  const headers = { "content-type": "application/json" };
  return Object.assign(new Response("[", { headers }), {
    text: read,
    arrayBuffer: read,
    clone: () => answerWith(read),
  });
}

/** Ends only when the request is cancelled. */
function silence(signal: AbortSignal | null | undefined) {
  return new Promise<never>((_resolve, reject) => {
    const cancel = () => reject(signal?.reason);
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

const wait = (count: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, count * 1000);
  });

/** Takes away what a read must not need: Safari has both only from 17.4, and WebKit's `any` forgets its signal. */
export function inOlderSafari() {
  const newer = [
    [Promise, "withResolvers"],
    [AbortSignal, "any"],
  ] as const;
  const real = newer.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));
  for (const [owner, name] of newer) Reflect.deleteProperty(owner, name);
  return {
    [Symbol.dispose]: () => {
      for (const [index, [owner, name]] of newer.entries())
        Object.defineProperty(owner, name, real[index] ?? {});
    },
  };
}

let fates: Fate[] = [];
let requests: string[] = [];

/** Gives each request the next fate, and every one after the last fate that one again. */
export function nextRequests(...next: readonly [Fate, ...Fate[]]) {
  fates = [...next];
  requests = [];
  return requests;
}

async function answer(fate: Fate | undefined, signal: AbortSignal | null | undefined) {
  if (signal?.aborted) throw signal.reason;
  if (fate === undefined || fate === "lost") throw new TypeError("Failed to fetch");
  // A browser reports a connection lost part way through a body as a TypeError.
  if (fate === "cut")
    return answerWith(async () => {
      throw new TypeError("network error");
    });
  if (fate === "silent") return silence(signal);
  if (fate === "stopped") return answerWith(() => silence(signal));
  if (fate instanceof Response) return fate.clone();
  await Promise.race([wait(fate.starts), silence(signal)]);
  return fate.gives.clone();
}

const realFetch = globalThis.fetch;

/** Better Auth's client keeps the fetch it finds when it is created, so a test imports this module first. */
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!navigator.onLine) throw new TypeError("Failed to fetch");
    const { pathname, search } = new URL(input instanceof Request ? input.url : input);
    requests.push(`${init?.method} ${pathname}${search}`);
    return answer(fates.length > 1 ? fates.shift() : fates[0], init?.signal);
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
