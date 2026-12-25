import { pause } from "./pause";

export const REQUEST_LIMIT_MS = 30_000;

/**
 * How long a read waits for its answer to start before it counts as lost. Chromium checks a silent connection
 * only when a request goes out after 10 seconds without a byte, and then opens a new one. A read asked again
 * sooner waits on the dead connection until its time runs out.
 */
const ANSWER_STARTS_MS = 10_000;

export const ASKS_AGAIN = 2;

/**
 * Differs per tab, so tabs that lost the server together do not all return together. One tab's reads share it,
 * so rows that failed as one batch are asked again as one batch.
 */
const PACE = 0.5 + Math.random() / 2;

/** Up to 1 second after the first failure, and up to 2 after the second. */
export const askAgainDelay = (failures: number): number => 1000 * 2 ** failures * PACE;

/**
 * Whether `cause`, which a `fetch` threw, is a lost connection. A request that was cancelled or ran out of time
 * throws something other than a TypeError.
 */
export const isLostConnection = (cause: unknown): boolean => cause instanceof TypeError;

/** Whether a proxy answered because it got no answer from our server, as Cloudflare does during a restart. */
export const isGatewayStatus = (status: number): boolean =>
  (status >= 502 && status <= 504) || (status >= 520 && status <= 524);

/** Reads whose answer did not start in time. The next ask of one gets the rest of the time limit. */
const late = new Set<string>();

/** Sends one GET. If its answer does not start in time, it fails like a lost connection. */
export async function fetchRead(
  input: string | URL | Request,
  init?: RequestInit,
  send: typeof fetch = fetch,
) {
  const url = input instanceof Request ? input.url : String(input);
  const wasLate = late.delete(url);
  const start = new AbortController();
  const giveUp = () => {
    if (!wasLate) late.add(url);
    start.abort(
      wasLate
        ? new DOMException("The read timed out", "TimeoutError")
        : new TypeError("The answer did not start in time"),
    );
  };
  const timer = setTimeout(
    giveUp,
    wasLate ? REQUEST_LIMIT_MS - ANSWER_STARTS_MS : ANSWER_STARTS_MS,
  );
  try {
    const signals = init?.signal ? [init.signal, start.signal] : [start.signal];
    return await send(input, { ...init, signal: AbortSignal.any(signals) });
  } finally {
    clearTimeout(timer);
  }
}

const heard = (target: EventTarget, type: string) =>
  new Promise((resolve) => {
    target.addEventListener(type, resolve, { once: true });
  });

/**
 * Sends a GET that react-query does not ask again by itself, and asks again by the same rules. It reads the
 * whole body, so an answer cut part way is asked again too.
 */
export async function fetchReadUntilAnswered(
  input: string | URL | Request,
  init: RequestInit,
  send: typeof fetch,
) {
  const limit = AbortSignal.timeout(REQUEST_LIMIT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, limit]) : limit;
  for (let failures = 0; ; failures += 1) {
    const isLastAsk = failures === ASKS_AGAIN;
    try {
      const answer = await fetchRead(input, { ...init, signal }, send);
      await answer.clone().arrayBuffer();
      if (isLastAsk || !isGatewayStatus(answer.status)) return answer;
    } catch (error) {
      if (isLastAsk || !isLostConnection(error)) throw error;
    }
    await pause(askAgainDelay(failures));
    if (!navigator.onLine && !signal.aborted)
      await Promise.race([heard(window, "online"), heard(signal, "abort")]);
  }
}
