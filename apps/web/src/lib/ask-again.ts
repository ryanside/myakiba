import { pause } from "./pause";

export const EXTRA_ASKS = 2;

/** Up to 1 second after the first failure and up to 2 after the second. Random, so tabs do not return together. */
export const askAgainDelay = (failures: number): number =>
  1000 * 2 ** failures * (0.5 + Math.random() / 2);

/**
 * Whether `cause`, which a `fetch` or its body threw, is a lost connection. A request that was cancelled or ran
 * out of time throws something other than a TypeError.
 */
export const isLostConnection = (cause: unknown): boolean => cause instanceof TypeError;

/** Whether a proxy answered because it got no answer from our server, as Cloudflare does during a restart. */
export const isGatewayStatus = (status: number): boolean =>
  (status >= 502 && status <= 504) || (status >= 520 && status <= 524);

/**
 * A signal that fires with the first of `signals`. `AbortSignal.any` does not do here: WebKit forgets its signal
 * while a request still uses it, and then no time limit ends that request.
 */
function firstOf(...signals: readonly (AbortSignal | null | undefined)[]): AbortSignal {
  const first = new AbortController();
  for (const signal of signals) {
    if (signal?.aborted) first.abort(signal.reason);
    signal?.addEventListener("abort", () => first.abort(signal.reason), { signal: first.signal });
  }
  return first.signal;
}

const heard = (target: EventTarget, type: string) =>
  new Promise((resolve) => {
    target.addEventListener(type, resolve, { once: true });
  });

/**
 * Sends a GET that react-query does not ask again, by the rule `asksAgain` gives a read, until `limit` ends it.
 * It reads the whole body, so an answer cut part way is asked again too.
 */
export async function fetchUntilAnswered(
  input: string | URL | Request,
  init: RequestInit,
  limit: AbortSignal,
  send: typeof fetch,
) {
  const signal = firstOf(init.signal, limit);
  for (let failures = 0; ; failures += 1) {
    const isLastAsk = failures === EXTRA_ASKS;
    try {
      const answer = await send(input, { ...init, signal });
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
