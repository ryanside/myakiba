// The cut fonts in real browsers: which files a text fetches, and whether its letters stand where they
// do when one file sets them all. A DOM without fonts shows neither.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Page } from "playwright";
import { serveHarness } from "./serve";

setDefaultTimeout(60_000);

let server: Awaited<ReturnType<typeof serveHarness>>;

beforeAll(async () => {
  server = await serveHarness("web-fonts");
});

afterAll(() => server.stop());

const nameOf = (url: string) => /\/([a-z-]+)-[\w-]{8}\.woff2$/u.exec(url)?.[1];

async function open(browser: Browser, text: string) {
  const page = await browser.newPage();
  const files = new Map<string, string>();
  page.on("request", (request) => {
    const name = nameOf(request.url());
    if (name) files.set(name, request.url());
  });
  await page.goto(`${server.href}?text=${encodeURIComponent(text)}`);
  await page.getByTestId("text").waitFor();
  await page.waitForLoadState("networkidle");
  return { page, files };
}

const width = (page: Page) =>
  page.getByTestId("text").evaluate((text) => text.getBoundingClientRect().width);

/** The text's width when the fonts named by `family` set it. */
const widthIn = (page: Page, family: string) =>
  page.getByTestId("text").evaluate((text, name) => {
    const copy = text.cloneNode(true);
    if (!(copy instanceof HTMLElement)) throw new Error("The text is no element");
    copy.style.fontFamily = name;
    text.after(copy);
    const found = copy.getBoundingClientRect().width;
    copy.remove();
    return found;
  }, family);

async function widthInOneFile(page: Page, url: string): Promise<number> {
  await page.evaluate(async (file) => {
    const face = new FontFace("One File", `url(${file})`, { weight: "400 600" });
    document.fonts.add(await face.load());
  }, url);
  return await widthIn(page, '"One File"');
}

const FILES = [
  ["Orders (12) “Paid” – ¥1,200…", []],
  ["Tōkyō", ["allo-extended"]],
  ["(˶˃ ˂˶)", ["inter-marks"]],
  ["Цири", ["allo-rest"]],
] as const;

const WORDS = [
  ["Tōkyō Tété Vérité", "allo-extended"],
  ["Tuyết Tạ Tōkyō", "allo-rest"],
] as const;

describe.each([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
] satisfies [string, BrowserType][])("%s", (_name, type) => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await type.launch();
  });

  afterAll(() => browser.close());

  test.each(FILES)(
    "%s fetches, beside the core, only the files with its letters",
    async (text, names) => {
      const { page, files } = await open(browser, text);
      const fetched = [...files.keys()].filter((name) => name !== "allo-core");
      expect(fetched).toEqual([...names]);
      await page.close();
    },
  );

  test.each(WORDS)("%s keeps one file's spacing, and after a resize", async (text, name) => {
    const { page, files } = await open(browser, text);
    const url = files.get(name);
    if (!url) throw new Error(`The page fetched no ${name}`);
    const whole = await widthInOneFile(page, url);
    expect(Math.abs((await widthIn(page, "Allo")) - whole)).toBeGreaterThan(1);

    expect(Math.abs((await width(page)) - whole)).toBeLessThan(0.1);
    await page.setViewportSize({ width: 700, height: 1200 });
    await page.screenshot({ fullPage: true });
    expect(Math.abs((await width(page)) - whole)).toBeLessThan(0.1);
    await page.close();
  });
});
