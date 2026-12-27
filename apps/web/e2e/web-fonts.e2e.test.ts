// The cut fonts in real browsers: which files a text fetches, and whether its letters stand where they
// do when one file sets them all. A DOM without fonts shows neither.
import { afterAll, beforeAll, describe, expect } from "bun:test";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

const LIMIT_MS = 60_000;

let server: Awaited<ReturnType<typeof serveHarness>>;
let slow: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  server = await serveHarness("web-fonts");
  slow = Bun.serve({
    port: 0,
    async fetch() {
      await Bun.sleep(4000);
      return new Response(null, { status: 404, headers: { "access-control-allow-origin": "*" } });
    },
  });
});

afterAll(() => Promise.all([server.stop(), slow.stop(true)]));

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

/** The query keeps the page from taking this fetch for one of its own, which would set its text in the file. */
async function widthInOneFile(page: Page, url: string): Promise<number> {
  await page.evaluate(async (file) => {
    const face = new FontFace("One File", `url(${file}?compared)`, { weight: "400 600" });
    document.fonts.add(await face.load());
  }, url);
  return await widthIn(page, '"One File"');
}

const FILES: readonly (readonly [string, readonly string[]])[] = [
  ["Orders (12) “Paid” – ¥1,200…", []],
  ["Pokémon Évoli Façade Über Señor Ærø ×2", []],
  ["Tōkyō Shōjo Yūki Ōtsuka", []],
  ["Łódź", ["allo-extended"]],
  ["₩12,000 ₱5 Nendoroid™", ["allo-extended"]],
  ["฿9", ["allo-extended"]],
  ["(˶˃ ˂˶)", ["inter-marks"]],
  ["Цири", ["allo-rest"]],
  ["Ω Ruby α, π", ["inter-greek"]],
];

/** Letters that a range in fonts.css must name, or a system font draws them. */
const DRAWN: readonly (readonly [string, string])[] = [
  ["PokémonÉvoliFaçadeÜberSeñorÆrøTōkyōŪÅ", "allo-core"],
  ["ΑθήναΩΣΔΦΨαβγπμέ", "inter-greek"],
];

const WORDS: readonly (readonly [string, string])[] = [
  ["Tőke Tšad Vőlgy", "allo-extended"],
  ["Tuyết Tạ Tōkyō", "allo-rest"],
];

const SPLIT_PX = 1;
const SAME_PX = 0.1;

describe.each([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
] satisfies [string, BrowserType][])("%s", (_name, type) => {
  const test = testIn(type, LIMIT_MS);

  test.each(FILES)(
    "%s fetches, beside the core, only the files with its letters",
    async (browser, text, names) => {
      const { page, files } = await open(browser, text);
      const fetched = [...files.keys()].filter((name) => name !== "allo-core");
      expect(fetched).toEqual([...names]);
      await page.close();
    },
  );

  test.each(DRAWN)("%s is drawn by %s", async (browser, text, name) => {
    const { page, files } = await open(browser, text);
    const url = files.get(name);
    if (!url) throw new Error(`The page fetched no ${name}`);
    expect(Math.abs((await width(page)) - (await widthInOneFile(page, url)))).toBeLessThan(SAME_PX);
    await page.close();
  });

  test.each(["no other download", "a slow download"])(
    "cached fonts whose stylesheet arrives late keep one file's spacing beside %s",
    async (browser, beside) => {
      const { page, files } = await open(browser, "Tőke Tšad Vőlgy");
      const url = files.get("allo-extended");
      if (!url) throw new Error("The page fetched no allo-extended");
      await page.goto(`${server.href}?late&text=${encodeURIComponent("Tőke Tšad Vőlgy")}`);
      await page.getByTestId("text").waitFor();
      expect(await page.evaluate(() => document.fonts.size)).toBe(0);
      if (beside === "a slow download") {
        await page.evaluate((href) => {
          const other = new FontFace("Other", `url(${href})`);
          document.fonts.add(other);
          other.load().catch(() => null);
        }, slow.url.href);
      }
      await page.getByTestId("text").click();
      await page.waitForTimeout(1500);
      const whole = await widthInOneFile(page, url);
      expect(Math.abs((await width(page)) - whole)).toBeLessThan(SAME_PX);
      await page.close();
    },
  );

  test("fonts keep one file's spacing after another stylesheet with a font goes", async (browser) => {
    const { page } = await open(browser, "Orders");
    const asked = page.waitForRequest("**/allo-extended-*");
    await page.getByTestId("text").evaluate(async (text) => {
      const style = document.createElement("style");
      style.textContent = '@font-face { font-family: "Other"; src: url("/other.woff2"); }';
      document.head.append(style);
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      style.remove();
      text.getBoundingClientRect();
      text.textContent = "Tőke Tšad Vőlgy";
    });
    const extended = await asked;
    await page.waitForTimeout(500);
    const whole = await widthInOneFile(page, extended.url());
    expect(Math.abs((await width(page)) - whole)).toBeLessThan(SAME_PX);
    await page.close();
  });

  test.each(WORDS)(
    "%s keeps one file's spacing, and after a resize",
    async (browser, text, name) => {
      const { page, files } = await open(browser, text);
      const url = files.get(name);
      if (!url) throw new Error(`The page fetched no ${name}`);
      const whole = await widthInOneFile(page, url);
      const fromWhole = async () => Math.abs((await width(page)) - whole);
      expect(Math.abs((await widthIn(page, "Allo")) - whole)).toBeGreaterThan(SPLIT_PX);

      expect(await fromWhole()).toBeLessThan(SAME_PX);
      const measured = await page.getByTestId("text").getAttribute("data-measured");
      expect(Math.abs(Number(measured) - whole)).toBeLessThan(SAME_PX);
      await page.setViewportSize({ width: 700, height: 1200 });
      await page.screenshot({ fullPage: true });
      expect(await fromWhole()).toBeLessThan(SAME_PX);
      await page.close();
    },
  );

  test.each(WORDS)(
    "%s keeps it when the fonts come from the cache",
    async (browser, text, name) => {
      const { page, files } = await open(browser, text);
      const url = files.get(name);
      if (!url) throw new Error(`The page fetched no ${name}`);
      const whole = await widthInOneFile(page, url);
      for (const visit of [() => page.reload(), () => page.goto(page.url())]) {
        await visit();
        await page.waitForTimeout(500);
        expect(Math.abs((await width(page)) - whole)).toBeLessThan(SAME_PX);
      }
      await page.close();
    },
  );

  test("a letter with a grave accent of its own keeps the distance of the accented letter", async (browser) => {
    const { page, files } = await open(browser, "Tè Wì Tò".normalize("NFD"));
    expect([...files.keys()]).toEqual(["allo-core"]);
    const decomposed = await width(page);
    await page.getByTestId("text").evaluate((text) => {
      text.textContent = "Tè Wì Tò".normalize("NFC");
    });
    expect(Math.abs((await width(page)) - decomposed)).toBeLessThan(SAME_PX);
    await page.close();
  });

  test("a failed larger file leaves the next one to set the text", async (browser) => {
    const page = await browser.newPage();
    let failures = 0;
    await page.route("**/allo-rest-*", async (route) => {
      failures += 1;
      await route.abort();
    });
    await page.goto(`${server.href}?text=${encodeURIComponent("Цири")}`);
    await page.getByTestId("text").waitFor();
    await page.waitForTimeout(500);
    expect(failures).toBeGreaterThan(0);
    expect(failures).toBeLessThan(5);
    const asked = page.waitForRequest("**/allo-extended-*");
    await page.getByTestId("text").evaluate((text) => {
      text.textContent = "Tőke Tšad Vőlgy";
    });
    const extended = await asked;
    const href = extended.url();
    await page.waitForTimeout(500);
    const whole = await widthInOneFile(page, href);
    expect(Math.abs((await width(page)) - whole)).toBeLessThan(SAME_PX);
    await page.close();
  });
});
