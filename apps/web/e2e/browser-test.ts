import { test } from "bun:test";
import type { Browser, BrowserType } from "playwright";

/**
 * How many tests run at once, each in a browser of its own. Many tests drive four to six pages each,
 * so four of them fill an 11-core Mac. Six or eight finish no sooner, and time-based checks fail.
 */
const LANES = 4;

let free = LANES;
const waiting: ((kept?: Browser) => void)[] = [];

/** Resolves with the browser of the test that had the lane before, when that test passed. */
async function takeLane(): Promise<Browser | undefined> {
  if (free > 0) {
    free -= 1;
    return undefined;
  }
  return await new Promise((resolve) => {
    waiting.push(resolve);
  });
}

async function leaveLane(kept?: Browser): Promise<void> {
  const start = waiting.shift();
  if (start) {
    start(kept);
    return;
  }
  free += 1;
  await kept?.close();
}

async function browserOf(type: BrowserType, kept: Browser | undefined): Promise<Browser> {
  if (kept?.browserType() === type && kept.isConnected()) return kept;
  await kept?.close();
  return await type.launch();
}

type Body<Args extends readonly unknown[]> = (browser: Browser, ...args: Args) => Promise<void>;

type EachRow = {
  <Row extends readonly [unknown, ...unknown[]]>(
    rows: readonly Row[],
  ): (name: string, body: Body<Row>) => void;
  <Value>(values: readonly Value[]): (name: string, body: Body<[Value]>) => void;
};

/**
 * A `test` whose tests run at once, each holding a browser process that no other running test
 * shares. A lane hands its browser to the next test only after a pass, so a crash or a failure
 * reaches no other test. `alone` runs each test with no other test of its file beside it.
 * `limitMs` counts from the moment a test has its browser, not from its wait for a lane. A test
 * past it fails, and its browser closes, which ends whatever the test still waits for.
 */
export function testIn(type: BrowserType, limitMs: number, { alone = false } = {}) {
  const run = async (body: (browser: Browser) => Promise<void>): Promise<void> => {
    const kept = await takeLane();
    let passed: Browser | undefined;
    try {
      const browser = await browserOf(type, kept);
      const late = Promise.withResolvers<never>();
      const limit = setTimeout(() => {
        late.reject(new Error(`The test took longer than ${limitMs} ms`));
      }, limitMs);
      try {
        await Promise.race([body(browser), late.promise]);
        passed = browser;
      } finally {
        clearTimeout(limit);
        if (!passed) await browser.close();
      }
    } finally {
      await leaveLane(passed);
    }
  };
  const start = alone ? test.serial : test.concurrent;
  // Bun counts the wait for a lane too, so its own limit is far above the test's.
  const options = { timeout: 10 * limitMs };
  const each: EachRow =
    (rows: readonly unknown[]) =>
    (name: string, body: Body<never>): void => {
      start.each(rows)(
        name,
        (...args: unknown[]) => run((browser) => body(browser, ...(args as never))),
        options,
      );
    };
  return Object.assign(
    (name: string, body: Body<[]>) => {
      start(name, () => run(body), options);
    },
    { each },
  );
}
