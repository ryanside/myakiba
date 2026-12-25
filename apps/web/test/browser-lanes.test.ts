import { describe, expect, test } from "bun:test";
import { browserLanes } from "../e2e/browser-test";

type FakeBrowser = { readonly isConnected: () => boolean; readonly close: () => Promise<void> };

/** A browser type whose browsers only record that they were launched and closed. */
function fakeType() {
  const launched: FakeBrowser[] = [];
  const launch = async (): Promise<FakeBrowser> => {
    let isOpen = true;
    const browser = {
      isConnected: () => isOpen,
      close: async () => {
        isOpen = false;
      },
    };
    launched.push(browser);
    return browser;
  };
  return { type: { launch }, launched, open: () => launched.filter((one) => one.isConnected()) };
}

/** Bun's `rejects` blocks the test's own time limit, so a lane that never frees would hang the run. */
async function errorOf(run: Promise<void>): Promise<string> {
  try {
    await run;
    return "no error";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe("the lanes browser checks run in", () => {
  test("run at most as many bodies at once as there are lanes, each with its own browser", async () => {
    const { type, launched, open } = fakeType();
    const run = browserLanes(2);
    const inUse = new Set<FakeBrowser>();
    let most = 0;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        run(type, 1000, async (browser) => {
          expect(inUse.has(browser)).toBe(false);
          inUse.add(browser);
          most = Math.max(most, inUse.size);
          await Bun.sleep(1);
          inUse.delete(browser);
        }),
      ),
    );
    expect(most).toBe(2);
    expect(launched).toHaveLength(2);
    expect(open()).toHaveLength(0);
  });

  test("a body that rejects fails, and the next body gets the lane and a new browser", async () => {
    const { type, launched, open } = fakeType();
    const run = browserLanes(1);
    const used: FakeBrowser[] = [];
    const failed = run(type, 1000, async (browser) => {
      used.push(browser);
      throw new Error("missed");
    });
    const next = run(type, 1000, async (browser) => {
      expect(used[0]?.isConnected()).toBe(false);
      used.push(browser);
    });
    expect(await errorOf(failed)).toBe("missed");
    await next;
    expect(used).toEqual(launched);
    expect(launched).toHaveLength(2);
    expect(open()).toHaveLength(0);
  });

  test("a body past its limit fails, and the next one's limit starts when it gets the lane", async () => {
    const { type, launched, open } = fakeType();
    const run = browserLanes(1);
    const late = run(type, 250, () => new Promise(() => {}));
    const next = run(type, 250, () => Bun.sleep(5));
    expect(await errorOf(late)).toBe("The test took longer than 250 ms");
    await next;
    expect(launched).toHaveLength(2);
    expect(open()).toHaveLength(0);
  });

  test("a browser that closed, or of another type, is not handed on", async () => {
    const one = fakeType();
    const other = fakeType();
    const run = browserLanes(1);
    await Promise.all([
      run(one.type, 1000, (browser) => browser.close()),
      run(one.type, 1000, async (browser) => {
        expect(browser.isConnected()).toBe(true);
      }),
      run(other.type, 1000, async (browser) => {
        expect(other.launched).toEqual([browser]);
        expect(one.open()).toHaveLength(0);
      }),
    ]);
    expect(one.launched).toHaveLength(2);
    expect(other.launched).toHaveLength(1);
    expect(other.open()).toHaveLength(0);
  });

  test("a browser that does not launch fails its body and frees the lane", async () => {
    const { type } = fakeType();
    const broken = {
      launch: async (): Promise<FakeBrowser> => {
        throw new Error("no browser");
      },
    };
    const run = browserLanes(1);
    const failed = run(broken, 1000, async () => {});
    const next = run(type, 1000, async () => {});
    expect(await errorOf(failed)).toBe("no browser");
    await next;
  });
});
