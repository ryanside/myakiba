import { test } from "bun:test";
import type { Browser, BrowserType } from "playwright";

/**
 * How many tests run at once, each in a browser of its own. Many tests drive four to six pages each,
 * so four of them fill an 11-core Mac. Six or eight finish no sooner, and time-based checks fail.
 */
const LANES = 4;

type Closable = Pick<Browser, "close" | "isConnected">;
type Launcher<Kind extends Closable> = { readonly launch: () => Promise<Kind> };
type Kept<Kind extends Closable> = { readonly type: Launcher<Kind>; readonly browser: Kind };

async function browserOf<Kind extends Closable>(
  type: Launcher<Kind>,
  kept: Kept<Kind> | undefined,
): Promise<Kind> {
  if (kept?.type === type && kept.browser.isConnected()) return kept.browser;
  await kept?.browser.close();
  return await type.launch();
}

/**
 * Runs each body with a browser that no other running body shares, at most `count` at once. A body
 * that passes hands its browser to the next one, and one that fails does not, so a crash or a
 * failure reaches no other test. `limitMs` counts from the moment a body has its browser, not from
 * its wait for a lane. A body past it fails, and its browser closes, which ends whatever the body
 * still waits for.
 */
export function browserLanes<Kind extends Closable>(count: number) {
  let free = count;
  const waiting: ((kept?: Kept<Kind>) => void)[] = [];

  /** Resolves with the browser of the body that had the lane before, when that body passed. */
  const takeLane = async (): Promise<Kept<Kind> | undefined> => {
    if (free > 0) {
      free -= 1;
      return undefined;
    }
    return await new Promise((resolve) => {
      waiting.push(resolve);
    });
  };

  const leaveLane = async (kept?: Kept<Kind>): Promise<void> => {
    const start = waiting.shift();
    if (start) {
      start(kept);
      return;
    }
    free += 1;
    await kept?.browser.close();
  };

  return async (
    type: Launcher<Kind>,
    limitMs: number,
    body: (browser: Kind) => Promise<void>,
  ): Promise<void> => {
    const kept = await takeLane();
    let passed: Kept<Kind> | undefined;
    try {
      const browser = await browserOf(type, kept);
      const late = Promise.withResolvers<never>();
      const limit = setTimeout(() => {
        late.reject(new Error(`The test took longer than ${limitMs} ms`));
      }, limitMs);
      try {
        await Promise.race([body(browser), late.promise]);
        passed = { type, browser };
      } finally {
        clearTimeout(limit);
        if (!passed) await browser.close();
      }
    } finally {
      await leaveLane(passed);
    }
  };
}

const runInLane = browserLanes<Browser>(LANES);

type Body<Args extends readonly unknown[]> = (browser: Browser, ...args: Args) => Promise<void>;

type EachRow = {
  <Row extends readonly [unknown, ...unknown[]]>(
    rows: readonly Row[],
  ): (name: string, body: Body<Row>) => void;
  <Value>(values: readonly Value[]): (name: string, body: Body<[Value]>) => void;
};

/**
 * A `test` whose tests run at once in the lanes above, each with a browser and `limitMs` of its own.
 * `alone` runs each test with no other test of its file beside it.
 */
export function testIn(type: BrowserType, limitMs: number, { alone = false } = {}) {
  const start = alone ? test.serial : test.concurrent;
  // Bun counts the wait for a lane too, so its own limit is far above the test's.
  const options = { timeout: 10 * limitMs };
  const each: EachRow =
    (rows: readonly unknown[]) =>
    (name: string, body: Body<never>): void => {
      start.each(rows)(
        name,
        (...args: unknown[]) =>
          runInLane(type, limitMs, (browser) => body(browser, ...(args as never))),
        options,
      );
    };
  return Object.assign(
    (name: string, body: Body<[]>) => {
      start(name, () => runInLane(type, limitMs, body), options);
    },
    { each },
  );
}
