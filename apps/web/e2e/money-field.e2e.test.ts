// A money field typed, pasted, edited and composed into in real browsers. A DOM without a layout
// places no caret and pastes nothing by itself, and each browser brings its own Intl data.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CURRENCIES } from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Page } from "playwright";
import { getCurrencyLocale } from "../src/lib/locale";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "money-field-"));
let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  const build = Bun.spawnSync(
    [
      "bun",
      "run",
      "e2e:build:money-field",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "error",
    ],
    {
      cwd: WEB,
      env: {
        ...process.env,
        VITE_SERVER_URL: "http://127.0.0.1:9",
        VITE_TURNSTILE_SITE_KEY: "e2e",
      },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error("The money field harness did not build");
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const file = Bun.file(path.join(out, pathname === "/" ? "index.html" : pathname));
      return (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
    },
  });
});

afterAll(async () => {
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

const TYPED = [
  ["USD", "1234 Backspace", 12_300],
  ["EUR", "1234 Backspace", 12_300],
  ["USD", "12345 Backspace Backspace", 12_300],
  ["USD", "12.999", 1299],
  ["USD", "12.507", 1250],
  ["USD", "1234.56", 123_456],
  ["USD", "1,234", 123_400],
  ["USD", "12,50", 1250],
  ["USD", ".50", 50],
  ["GBP", "12345", 1_234_500],
  ["EUR", "12345", 1_234_500],
  ["EUR", "123456", 12_345_600],
  ["EUR", "12.5", 1250],
  ["EUR", "1.234", 123_400],
  ["EUR", "1234,56", 123_456],
  ["EUR", "12,50", 1250],
  ["EUR", "1,234.50", 123_450],
  ["BRL", "12345", 1_234_500],
  ["RON", "12345", 1_234_500],
  ["TRY", "12345", 1_234_500],
  ["DKK", "12,50", 1250],
  ["DKK", "1234,56", 123_456],
  ["SEK", "99.99", 9999],
  ["PLN", "12.50", 1250],
  ["CHF", "1234.56", 123_456],
  ["JPY", "12345", 1_234_500],
  ["JPY", "5.000", 500_000],
  ["KRW", "50.000", 5_000_000],
  ["VND", "50,000", 5_000_000],
  ["VND", "1,250,000", 125_000_000],
  ["VND", "1.250.000", 125_000_000],
  ["CLP", "12,000", 1_200_000],
  ["COP", "12,000", 1_200_000],
  ["HUF", "12,000", 1_200_000],
  ["IDR", "50,000", 5_000_000],
] as const satisfies readonly (readonly [Currency, string, number])[];

const PASTED = [
  ["USD", "75.25", 7525],
  ["USD", "$1,234.50", 123_450],
  ["EUR", "1.234,50 €", 123_450],
  ["DKK", "kr.12,50", 1250],
  ["SEK", "10 000", 1_000_000],
  ["JPY", "￥12,345", 1_234_500],
  ["JPY", "5.000", 500_000],
  ["VND", "50,000", 5_000_000],
  ["CLP", "12,000", 1_200_000],
  ["IDR", "50,000", 5_000_000],
  ["USD", "1.234", 123_400],
  ["EUR", "1,234", 123_400],
] as const satisfies readonly (readonly [Currency, string, number])[];

function savesWhatIsEntered(name: string, type: BrowserType) {
  describe(name, () => {
    let browser: Browser;
    let page: Page;

    beforeAll(async () => {
      browser = await type.launch();
      page = await browser.newPage();
      page.setDefaultTimeout(10_000);
    });

    afterAll(async () => {
      await browser.close();
    });

    const field = () => page.getByRole("textbox", { name: "Price" });

    async function open(currency: Currency, value = 5000) {
      await page.goto(`${server.url.href}?currency=${currency}&value=${value}`);
      await page.getByRole("button", { name: /edit Price/ }).click();
    }

    async function press(keys: string) {
      for (const part of keys.split(" ")) {
        if (/^[A-Z]/.test(part)) await page.keyboard.press(part);
        else await page.keyboard.type(part);
      }
    }

    async function retype(keys: string) {
      await field().selectText();
      await press(keys);
    }

    async function saves(amount: number) {
      await page.keyboard.press("Enter");
      await field().waitFor({ state: "detached" });
      expect(await page.getByTestId("saved").textContent()).toBe(String(amount));
    }

    const placeCaret = (after: string) =>
      field().evaluate((input, text) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("Price is not an input");
        const at = input.value.indexOf(text) + text.length;
        input.setSelectionRange(at, at);
      }, after);

    /** Opens the cell with `text` on the clipboard. */
    async function openAfterCopying(text: string, currency: Currency, value = 5000) {
      await page.goto(`${server.url.href}?currency=${currency}&value=${value}`);
      await page.getByLabel("Copy from").fill(text);
      await page.getByLabel("Copy from").selectText();
      await page.keyboard.press("ControlOrMeta+C");
      await page.getByRole("button", { name: /edit Price/ }).click();
    }

    for (const [currency, keys, amount] of TYPED) {
      test(`${currency} typed ${keys} saves ${amount}`, async () => {
        await open(currency);
        await retype(keys);
        await saves(amount);
      });
    }

    for (const [currency, text, amount] of PASTED) {
      test(`${text} pasted over a ${currency} amount saves ${amount}`, async () => {
        await openAfterCopying(text, currency);
        await field().selectText();
        await press("ControlOrMeta+V");
        await saves(amount);
      });
    }

    test("digits pasted inside an amount are saved, and typing goes on behind them", async () => {
      await openAfterCopying("99", "EUR", 123_450);
      await placeCaret("1");
      await press("ControlOrMeta+V");
      await press("8");
      await saves(199_823_450);
    });

    for (const [currency, key] of [
      ["USD", "Backspace"],
      ["USD", "Delete"],
      ["DKK", "Backspace"],
      ["JPY", "Backspace"],
    ] as const) {
      test(`a digit typed after ${key} takes off the first one of a ${currency} amount replaces it`, async () => {
        await open(currency, 123_400);
        await placeCaret("1");
        if (key === "Delete") await press("ArrowLeft");
        await press(`${key} 5`);
        await saves(523_400);
      });
    }

    test("composed digits are kept", async () => {
      await open("JPY");
      await field().selectText();
      if (type === chromium) {
        const session = await page.context().newCDPSession(page);
        for (const text of ["１", "１２", "１２３４"]) {
          await session.send("Input.imeSetComposition", {
            text,
            selectionStart: text.length,
            selectionEnd: text.length,
          });
        }
        expect(await field().inputValue()).toBe("１２３４");
        await session.send("Input.insertText", { text: "１２３４" });
      } else {
        // Playwright drives a real input method only in Chromium.
        await field().evaluate(async (input) => {
          if (!(input instanceof HTMLInputElement)) throw new Error("Price is not an input");
          const send = async (event: Event) => {
            input.dispatchEvent(event);
            await new Promise((resolve) => {
              setTimeout(resolve, 0);
            });
          };
          await send(new CompositionEvent("compositionstart", { bubbles: true }));
          for (const text of ["１", "１２", "１２３４"]) {
            input.setRangeText(text, 0, input.value.length, "end");
            await send(new InputEvent("input", { bubbles: true, isComposing: true }));
          }
          await send(new CompositionEvent("compositionend", { bubbles: true }));
          // Firefox sends one more input event once composing has ended.
          await send(new InputEvent("input", { bubbles: true }));
        });
      }
      await saves(123_400);
    });

    test("every currency saves an amount typed in its own style, and a Backspaced one", async () => {
      for (const currency of CURRENCIES) {
        await open(currency);
        const decimal = await page.evaluate(
          ([locale, code]) =>
            new Intl.NumberFormat(locale, {
              style: "currency",
              currency: code,
              minimumFractionDigits: 1,
            })
              .formatToParts(1.5)
              .find((part) => part.type === "decimal")?.value,
          [getCurrencyLocale(currency), currency] as const,
        );
        await retype(`12345${decimal}67`);
        await saves(1_234_567);
        await page.getByRole("button", { name: /edit Price/ }).click();
        await retype(`12345${decimal}67 Backspace Backspace Backspace Backspace`);
        await saves(123_400);
      }
    });
  });
}

savesWhatIsEntered("Chromium", chromium);
savesWhatIsEntered("Firefox", firefox);
savesWhatIsEntered("WebKit", webkit);
