import { test } from "bun:test";
import type { Browser, BrowserType } from "playwright";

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

export function browserLanes<Kind extends Closable>(count: number) {
  let free = count;
  const waiting: ((kept?: Kept<Kind>) => void)[] = [];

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

const runInFourLanes = browserLanes<Browser>(LANES);

type Body<Args extends readonly unknown[]> = (browser: Browser, ...args: Args) => Promise<void>;

type EachRow = {
  <Row extends readonly [unknown, ...unknown[]]>(
    rows: readonly Row[],
  ): (name: string, body: Body<Row>) => void;
  <Value>(values: readonly Value[]): (name: string, body: Body<[Value]>) => void;
};

export function testIn(
  type: BrowserType,
  limitMs: number,
  { alone = false, lanes = LANES }: { readonly alone?: boolean; readonly lanes?: number } = {},
) {
  const start = alone ? test.serial : test.concurrent;
  const runInLane = lanes === LANES ? runInFourLanes : browserLanes<Browser>(lanes);
  const bunLimitWithLaneWait = 10 * limitMs;
  const options = { timeout: bunLimitWithLaneWait };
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
