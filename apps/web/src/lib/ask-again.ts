import { pause } from "./pause";

export const REQUEST_LIMIT_MS = 30_000;

/**
 * How long a read waits for its answer to start before it is sent once more, a little later than this. Chromium
 * checks a silent connection only when a request goes out after 10 seconds without a byte, and then opens a new
 * one. A read asked again sooner waits on the dead connection until its time runs out.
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

/**
 * A signal that fires with the first of `signals`. `AbortSignal.any` does not do here: WebKit forgets its signal
 * while a request still uses it, and then no time limit ends that request. Once it fires it listens to none.
 */
function firstOf(...signals: readonly (AbortSignal | null | undefined)[]): AbortSignal {
  const first = new AbortController();
  for (const signal of signals) {
    if (signal?.aborted) first.abort(signal.reason);
    signal?.addEventListener("abort", () => first.abort(signal.reason), { signal: first.signal });
  }
  return first.signal;
}

type Ask = { readonly answer: Promise<Response>; readonly cancel: () => void };

/** Sends a GET that ends with the read's own signal, or alone with `cancel`. */
function ask(input: string | URL | Request, init: RequestInit, send: typeof fetch): Ask {
  const own = new AbortController();
  return {
    answer: send(input, { ...init, signal: firstOf(init.signal, own.signal) }),
    cancel: () => own.abort(),
  };
}

/** The answer our server gave to `asked`, with the other ask. */
async function answerOf(asked: Ask, other: Ask): Promise<readonly [Response, Ask]> {
  const answer = await asked.answer;
  if (isGatewayStatus(answer.status)) throw new DOMException("No answer", "NetworkError");
  return [answer, other];
}

/**
 * Sends one GET. If its answer does not start in time, the GET is sent once more beside it, and the first answer
 * from our server counts, so a slow server is never asked to start over. When neither ask gets one, the read has
 * timed out and is not asked again.
 */
export async function fetchRead(
  input: string | URL | Request,
  init: RequestInit,
  send: typeof fetch = fetch,
) {
  const first = ask(input, init, send);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Not Promise.withResolvers, which Safari has only from 17.4.
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, ANSWER_STARTS_MS + askAgainDelay(0), null);
  });
  try {
    const answer = await Promise.race([first.answer, late]);
    if (answer) return answer;
  } catch (error) {
    first.cancel();
    throw error;
  } finally {
    clearTimeout(timer);
  }
  // Without "no-store", Chromium and Firefox hold this ask back for 20 seconds, to share the first one's answer.
  const second = ask(input, { ...init, cache: "no-store" }, send);
  try {
    const [answer, loser] = await Promise.any([answerOf(first, second), answerOf(second, first)]);
    loser.cancel();
    return answer;
  } catch {
    first.cancel();
    second.cancel();
    throw new DOMException("The read timed out", "TimeoutError");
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
  const signal = firstOf(init.signal, AbortSignal.timeout(REQUEST_LIMIT_MS));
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
