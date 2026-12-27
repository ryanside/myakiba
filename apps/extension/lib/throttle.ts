import { Result } from "better-result";
import * as z from "zod";
import type { Clock } from "./clock";
import { stoppedBy, timeoutSignal, unlessAborted } from "./clock";
import { PAGE_TIMEOUT_MS } from "./collect";
import { MfcLoadTimedOut } from "./errors/mfc-load-timed-out";
import { MfcQueueHalted } from "./errors/mfc-queue-halted";
import type { SessionStorageUnavailable } from "./errors/session-storage-unavailable";
import type { TurnAbandoned } from "./errors/turn-abandoned";
import { remembered } from "./session-value";
import type { Remembered, SessionValue } from "./session-value";

export const THROTTLE = {
  minGapMs: 2500,
  jitterMs: 1000,
  defaultPauseMs: 15_000,
  maxPauseMs: 5 * 60_000,
  graceMs: 5000,
  heldLoadMs: 2 * 60_000,
  inRowMs: 10 * 60_000,
} as const;

export const throttleStateSchema = z.strictObject({
  nextPageAt: z.number(),
  pausedUntil: z.number(),
  haltedUntil: z.number(),
  limitedAt: z.number().nullable(),
});
export type ThrottleState = z.output<typeof throttleStateSchema>;

export const OPEN_THROTTLE: ThrottleState = {
  nextPageAt: 0,
  pausedUntil: 0,
  haltedUntil: 0,
  limitedAt: null,
};

type Books = Remembered<ThrottleState>;

export type HoldTurn = (at: number) => Promise<void>;

export type TurnFailure = MfcLoadTimedOut | TurnAbandoned | MfcQueueHalted;

function pausedOrHalted(current: ThrottleState, until: number, now: number): ThrottleState {
  const haltedUntil = until - now > THROTTLE.maxPauseMs ? until : 0;
  return {
    ...current,
    pausedUntil: Math.max(current.pausedUntil, until),
    haltedUntil: Math.max(current.haltedUntil, haltedUntil),
  };
}

export function createThrottle(deps: {
  readonly clock: Clock;
  readonly random: () => number;
  readonly state: SessionValue<ThrottleState>;
}) {
  const { clock, random } = deps;
  const stored = remembered(deps.state, OPEN_THROTTLE);
  let lastLoad: Promise<unknown> = Promise.resolve();

  const gapAfter = (at: number) =>
    at + THROTTLE.minGapMs + Math.floor(random() * THROTTLE.jitterMs);

  async function book<R>(
    change: (current: ThrottleState, now: number) => readonly [ThrottleState, R],
  ): Promise<Result<R, SessionStorageUnavailable>> {
    const books = await stored.ready();
    const [next, result] = change(books.get(), clock.now());
    const saved = await books.set(next);
    return saved.map(() => result);
  }

  const write = (change: (current: ThrottleState, now: number) => ThrottleState) =>
    book((current, now) => [change(current, now), undefined] as const);

  async function bookTurn(
    books: Books,
    change: (current: ThrottleState, now: number) => ThrottleState,
    what: string,
  ): Promise<void> {
    const written = await books.set(change(books.get(), clock.now()));
    written.tapError((failure) => {
      console.error(`could not book ${what}`, failure);
    });
  }

  async function reserve(
    signal: AbortSignal,
    timeoutMs: number,
  ): Promise<Result<Books, TurnFailure>> {
    const books = await stored.ready();
    for (;;) {
      if (signal.aborted) return Result.err(stoppedBy(signal));
      const current = books.get();
      const now = clock.now();
      if (now < current.haltedUntil) {
        return Result.err(new MfcQueueHalted({ until: current.haltedUntil }));
      }
      const untilFree = Math.max(current.nextPageAt, current.pausedUntil) - now;
      if (untilFree <= 0) {
        await bookTurn(
          books,
          (latest, at) => {
            const latestPossibleEnd = at + timeoutMs + THROTTLE.heldLoadMs;
            return { ...latest, nextPageAt: gapAfter(latestPossibleEnd) };
          },
          "the start of an MFC page load",
        );
        return Result.ok(books);
      }
      await clock.sleep(untilFree, signal);
    }
  }

  async function settle(
    books: Books,
    running: Promise<unknown>,
    finished: AbortController,
    endsBy: () => number,
  ): Promise<void> {
    const stopped = (async () => {
      await Promise.allSettled([running]);
      return "stopped" as const;
    })();
    for (let left = endsBy() - clock.now(); left > 0; left = endsBy() - clock.now()) {
      const wake = new AbortController();
      const first = await Promise.race([stopped, clock.sleep(left, wake.signal)]);
      wake.abort();
      if (first === "stopped") break;
    }
    finished.abort();
    await bookTurn(
      books,
      (current, now) => ({ ...current, nextPageAt: gapAfter(now) }),
      "the end of an MFC page load",
    );
  }

  async function answerOnceStopped<T, E>(
    running: Promise<Result<T, E>>,
    settled: Promise<void>,
    timeout: AbortSignal,
    timeoutMs: number,
  ): Promise<Result<T, E | MfcLoadTimedOut>> {
    const timedOut = new MfcLoadTimedOut({ timeoutMs });
    const answer = await Promise.race([running, settled.then(() => Result.err(timedOut))]);
    return answer.isErr() && timeout.aborted ? Result.err(timedOut) : answer;
  }

  return {
    async load<T, E>(
      signal: AbortSignal,
      work: (timeout: AbortSignal, holdUntil: HoldTurn) => Promise<Result<T, E>>,
      timeoutMs = PAGE_TIMEOUT_MS,
    ): Promise<Result<T, E | TurnFailure>> {
      const previous = lastLoad;
      const ended = Promise.withResolvers<unknown>();
      lastLoad = Promise.all([previous, ended.promise]);
      let reserved: Result<Books, TurnFailure>;
      try {
        await unlessAborted(signal, previous);
        reserved = await reserve(signal, timeoutMs);
      } catch (error) {
        ended.resolve(null);
        throw error;
      }
      if (reserved.isErr()) {
        ended.resolve(null);
        return Result.err(reserved.error);
      }
      const books = reserved.value;
      const finished = new AbortController();
      const timeout = timeoutSignal(clock, timeoutMs, finished.signal);
      let endsBy = clock.now() + timeoutMs + THROTTLE.graceMs;
      const holdUntil: HoldTurn = (at) => {
        endsBy = Math.max(endsBy, at);
        return bookTurn(
          books,
          (current) => ({ ...current, nextPageAt: Math.max(current.nextPageAt, gapAfter(at)) }),
          "a load the extension can no longer stop",
        );
      };
      const running: Promise<Result<T, E | MfcLoadTimedOut | TurnAbandoned>> = signal.aborted
        ? Promise.resolve(Result.err(stoppedBy(signal)))
        : Promise.try(() => work(timeout, holdUntil));
      const settled = (async () => {
        try {
          await settle(books, running, finished, () => endsBy);
        } catch (error) {
          console.error("a defect stopped the end of an MFC page load", error);
        }
      })();
      ended.resolve(settled);
      const answer = await unlessAborted(
        signal,
        answerOnceStopped(running, settled, timeout, timeoutMs),
      );
      return answer ?? Result.err(stoppedBy(signal));
    },

    pauseOrHalt(until: number): Promise<Result<void, SessionStorageUnavailable>> {
      return write((current, now) => pausedOrHalted(current, until, now));
    },

    rateLimited(
      pausedUntil: number,
    ): Promise<Result<{ readonly haltedUntil: number | null }, SessionStorageUnavailable>> {
      return book((current, now) => {
        const pauseMs = pausedUntil - now;
        const inRow = current.limitedAt !== null && now - current.limitedAt <= THROTTLE.inRowMs;
        let haltedUntil: number | null = null;
        if (pauseMs > THROTTLE.maxPauseMs) haltedUntil = pausedUntil;
        else if (inRow) haltedUntil = now + Math.max(THROTTLE.maxPauseMs, 2 * pauseMs);
        const haltEndsRow = haltedUntil !== null;
        const next = {
          ...pausedOrHalted(current, pausedUntil, now),
          haltedUntil: Math.max(current.haltedUntil, haltedUntil ?? 0),
          limitedAt: haltEndsRow ? null : now,
        };
        return [next, { haltedUntil }] as const;
      });
    },

    async answered(what: string): Promise<void> {
      const books = await stored.ready();
      await bookTurn(books, (current) => ({ ...current, limitedAt: null }), what);
    },

    noteLoad(): Promise<Result<void, SessionStorageUnavailable>> {
      return write((current, now) => ({
        ...current,
        nextPageAt: Math.max(current.nextPageAt, gapAfter(now)),
      }));
    },
  };
}

export type Throttle = ReturnType<typeof createThrottle>;

/** The latest time a Date can hold. A longer Retry-After halts until then, since the throttle can book no later time. */
const LATEST_TIME = 8.64e15;

export function parseRetryAfter(header: string | null, now: number): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  if (header.trim() !== "" && Number.isFinite(seconds)) {
    return Math.max(0, Math.min(seconds * 1000, LATEST_TIME - now));
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}
