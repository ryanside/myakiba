import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import path from "node:path";
import { parseJson } from "@myakiba/utils/parse-json";
import { chromium } from "playwright";
import { z } from "zod";
import { buildForTest } from "../test/test-build";
import { launchFirefox, releaseFirefox } from "./firefox";
import { LIVE_SITE_ORIGINS, SITE, WWW, startLiveSite } from "./live-site";
import { GATED_ID, PICTURE_SHA256, PUBLIC_ID, startMocks } from "./mock-mfc";

const OUT_DIR = path.join(import.meta.dir, "../.output/live-site");
const SCENARIO_TIMEOUT_MS = 60_000;
const SETUP_TIMEOUT_MS = 600_000;

/** `apps/web/e2e/extension-bridge/add-tab.ts` puts this on the page. */
type AddTab = {
  readonly probe: () => Promise<string>;
  readonly set: (next: { readonly reports?: boolean; readonly accepts?: boolean }) => boolean;
  readonly holdTake: () => boolean;
  readonly takeWaits: () => boolean;
  readonly releaseTake: () => boolean;
  readonly discard: (id: number) => Promise<boolean>;
  readonly pull: () => Promise<string[]>;
  readonly picks: () => Promise<number | null>;
  readonly refresh: (id: number) => Promise<string | null>;
};
declare const addTab: AddTab;

type Json = string | number | boolean | null | { readonly [key: string]: Json };

type Tab = {
  readonly evaluate: <T, Args extends Json[]>(
    schema: z.ZodType<T>,
    fn: (...args: Args) => T | Promise<T>,
    ...args: Args
  ) => Promise<T>;
  readonly click: (x: number, y: number) => Promise<void>;
  readonly close: () => Promise<void>;
};
type Driver = {
  readonly open: (url: string) => Promise<Tab>;
  /** Ends the extension's background as an idle browser does. The next message starts it again. */
  readonly stopBackground?: () => Promise<void>;
  readonly close: () => Promise<void>;
};

const mocks = startMocks();
const site = await startLiveSite();
afterAll(() => Promise.all([mocks.stop(), site.stop()]));

async function chrome(): Promise<Driver> {
  await buildForTest("chrome", LIVE_SITE_ORIGINS, OUT_DIR);
  const extension = path.join(OUT_DIR, "chrome-mv3-e2e");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    ignoreHTTPSErrors: true,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      `--proxy-server=127.0.0.1:${site.proxyPort}`,
    ],
  });
  if (context.serviceWorkers().length === 0) await context.waitForEvent("serviceworker");
  return {
    open: async (url) => {
      const page = await context.newPage();
      await page.goto(url);
      return {
        evaluate: async (schema, fn, ...args) => {
          const answer = await page.evaluate<string>(
            `(async () => JSON.stringify(await (${fn.toString()})(...${JSON.stringify(args)})))()`,
          );
          return parseJson(schema, answer).unwrap();
        },
        click: (x, y) => page.mouse.click(x, y),
        close: () => page.close(),
      };
    },
    stopBackground: async () => {
      const session = await context.browser()?.newBrowserCDPSession();
      const targets = await session?.send("Target.getTargets");
      const worker = targets?.targetInfos.find(({ type }) => type === "service_worker");
      if (!session || !worker) throw new Error("the extension has no service worker to stop");
      await session.send("Target.closeTarget", { targetId: worker.targetId });
      await session.detach();
    },
    close: () => context.close(),
  };
}

async function firefox(): Promise<Driver> {
  const [release] = await Promise.all([
    releaseFirefox(),
    buildForTest("firefox", LIVE_SITE_ORIGINS, OUT_DIR),
  ]);
  const browser = await launchFirefox(release, { httpsProxyPort: site.proxyPort });
  await browser.installExtension(path.join(OUT_DIR, "firefox-mv3-e2e"));
  return {
    open: async (url) => {
      const tab = await browser.newTab(url);
      return {
        evaluate: (schema, fn, ...args) => browser.evaluate(tab, schema, fn, ...args),
        click: (x, y) => browser.click(tab, x, y),
        close: () => browser.closeTab(tab),
      };
    },
    close: () => browser.close(),
  };
}

const boxSchema = z.object({ x: z.number(), y: z.number(), height: z.number() }).nullable();
const rowsSchema = z.array(z.string());

describe.each([
  ["Chrome", chrome],
  ["Firefox", firefox],
] as const)("both addresses of the live site in %s", (name, launch) => {
  let browser: Driver;
  const tabs = new Set<Tab>();

  beforeAll(async () => {
    browser = await launch();
  }, SETUP_TIMEOUT_MS);
  afterEach(async () => {
    await Promise.all([...tabs].map(close));
    // Settles what a test left, so no pick reaches the next one.
    await pull(await openAdd(SITE));
    await Promise.all([...tabs].map(close));
    site.saves.length = 0;
  });
  afterAll(() => browser?.close());

  async function open(url: string): Promise<Tab> {
    const tab = await browser.open(url);
    tabs.add(tab);
    return tab;
  }
  async function close(tab: Tab): Promise<void> {
    tabs.delete(tab);
    await tab.close();
  }
  const openAdd = (origin: string) => open(`${origin}/add`);
  const pull = (tab: Tab) => tab.evaluate(rowsSchema, () => addTab.pull());
  const picksLeft = (tab: Tab) => tab.evaluate(z.number().nullable(), () => addTab.picks());
  const set = (tab: Tab, next: { readonly reports?: boolean; readonly accepts?: boolean }) =>
    tab.evaluate(z.boolean(), (changed) => addTab.set(changed), next);

  /** Picks the Item on its MFC page with a real click. */
  async function pickOnMfc(): Promise<void> {
    const mfc = await open(`${LIVE_SITE_ORIGINS.WXT_MFC_ORIGIN}/item/${PUBLIC_ID}`);
    let box: z.output<typeof boxSchema> = null;
    for (const deadline = Date.now() + 10_000; box === null && Date.now() < deadline;) {
      box = await mfc.evaluate(boxSchema, () => {
        const rect = document
          .querySelector('[data-myakiba-pick="toggle"]')
          ?.getBoundingClientRect();
        return rect ? { x: rect.x, y: rect.y, height: rect.height } : null;
      });
    }
    if (box === null) throw new Error("the Pick toggle never showed");
    // The button sits at the start of its host, and its closed shadow root hides it from selectors.
    await mfc.click(box.x + 24, box.y + box.height / 2);
    const reader = await openAdd(SITE);
    for (const deadline = Date.now() + 10_000; Date.now() < deadline;) {
      if ((await picksLeft(reader)) === 1) break;
      await Bun.sleep(50);
    }
    expect(await picksLeft(reader)).toBe(1);
    await Promise.all([close(mfc), close(reader)]);
  }

  test.each([SITE, WWW])(
    "%s finds the extension, takes a Pick it forgets once saved, and refreshes an Item",
    async (origin) => {
      await pickOnMfc();
      const add = await openAdd(origin);

      expect(await add.evaluate(z.string(), () => addTab.probe())).toBe("ready");
      expect(await pull(add)).toEqual([]);
      expect(site.saves).toEqual([{ origin, mfcItemId: PUBLIC_ID }]);
      expect(await picksLeft(add)).toBe(0);
      expect(await add.evaluate(z.string().nullable(), (id) => addTab.refresh(id), GATED_ID)).toBe(
        PICTURE_SHA256.gated,
      );
    },
    SCENARIO_TIMEOUT_MS,
  );

  describe.each([
    [WWW, SITE],
    [SITE, WWW],
    [SITE, SITE],
  ])("an Add tab at %s, then one at %s", (firstOrigin, secondOrigin) => {
    test(
      "save a pick both ask for at once a single time",
      async () => {
        await pickOnMfc();
        const [first, second] = [await openAdd(firstOrigin), await openAdd(secondOrigin)];
        await Promise.all([pull(first), pull(second)]);
        await Promise.all([pull(second), pull(first)]);

        expect(site.saves.map((save) => save.mfcItemId)).toEqual([PUBLIC_ID]);
        expect(await picksLeft(second)).toBe(0);
      },
      SCENARIO_TIMEOUT_MS,
    );

    test(
      "leave a pick that failed in the first to it until it closes",
      async () => {
        await pickOnMfc();
        const first = await openAdd(firstOrigin);
        await set(first, { accepts: false });
        expect(await pull(first)).toEqual(["failed"]);
        const second = await openAdd(secondOrigin);
        await pull(second);
        expect(site.saves).toEqual([]);

        await close(first);
        for (const deadline = Date.now() + 5000; site.saves.length === 0 && Date.now() < deadline;)
          await pull(second);
        expect(site.saves).toEqual([{ origin: secondOrigin, mfcItemId: PUBLIC_ID }]);
      },
      SCENARIO_TIMEOUT_MS,
    );

    test(
      "never save a pick the first shows as failed and then discards",
      async () => {
        await pickOnMfc();
        const first = await openAdd(firstOrigin);
        await set(first, { accepts: false });
        expect(await pull(first)).toEqual(["failed"]);
        const second = await openAdd(secondOrigin);
        await pull(second);
        expect(await first.evaluate(z.boolean(), (id) => addTab.discard(id), PUBLIC_ID)).toBe(true);
        await close(first);
        await pull(second);

        expect(site.saves).toEqual([]);
        expect(await picksLeft(second)).toBe(0);
      },
      SCENARIO_TIMEOUT_MS,
    );

    // Only the Chrome driver here can end the background.
    test.skipIf(name === "Firefox" || firstOrigin === secondOrigin)(
      "refuse a discard in the first of a pick the second took once the background restarted",
      async () => {
        await pickOnMfc();
        const first = await openAdd(firstOrigin);
        await set(first, { accepts: false });
        expect(await pull(first)).toEqual(["failed"]);
        await browser.stopBackground?.();
        const second = await openAdd(secondOrigin);
        await second.evaluate(z.boolean(), () => addTab.holdTake());
        const uploading = pull(second);
        for (const deadline = Date.now() + 5000; Date.now() < deadline;)
          if (await second.evaluate(z.boolean(), () => addTab.takeWaits())) break;

        const discarded = await first.evaluate(z.boolean(), (id) => addTab.discard(id), PUBLIC_ID);
        await second.evaluate(z.boolean(), () => addTab.releaseTake());
        await uploading;

        expect(discarded).toBe(false);
        expect(await pull(first)).toEqual([]);
        expect(site.saves).toEqual([{ origin: secondOrigin, mfcItemId: PUBLIC_ID }]);
        expect(await picksLeft(second)).toBe(0);
      },
      SCENARIO_TIMEOUT_MS,
    );

    test(
      "leave no pick behind when the first saved it and closed before the extension heard",
      async () => {
        await pickOnMfc();
        const first = await openAdd(firstOrigin);
        await set(first, { reports: false });
        await pull(first);
        expect(await picksLeft(first)).toBe(1);
        await close(first);
        const second = await openAdd(secondOrigin);
        for (const deadline = Date.now() + 5000; Date.now() < deadline;) {
          await pull(second);
          if ((await picksLeft(second)) === 0) break;
        }

        // Only a tab at the same address knows of the save. The other address saves again, which refreshes the same
        // Item, because the server keeps one Item per MFC id for a user.
        const saves = firstOrigin === secondOrigin ? [PUBLIC_ID] : [PUBLIC_ID, PUBLIC_ID];
        expect(site.saves.map((save) => save.mfcItemId)).toEqual(saves);
        expect(await picksLeft(second)).toBe(0);
      },
      SCENARIO_TIMEOUT_MS,
    );
  });
});
