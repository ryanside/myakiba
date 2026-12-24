import path from "node:path";
import { chromium } from "playwright";
import type { Page } from "playwright";

// Run it again when the shelf's items change: `bun run shelf-pictures <url of the homepage>`.
// It keeps the shelf as it stands before its first item gets its colour, for the time before the 3D code is there,
// and each chapter's item in full colour, which phones show beside the chapter's heading in place of the turntable.
// heading-item.tsx names each of those pictures' heights, so change them there too.

const OUT = path.join(import.meta.dir, "../src/assets/homepage");
const SHELVES = [
  { name: "shelf", width: 390, canvas: ".home-shelf canvas" },
  { name: "strip", width: 1023, canvas: ".home-strip canvas" },
] as const;

const CHAPTERS = [
  "how-it-works",
  "collection",
  "orders",
  "expenses",
  "releases",
  "analytics",
  "more",
] as const;

const [url = "http://localhost:3001/"] = process.argv.slice(2);
const browser = await chromium.launch();

/** Cuts the empty edges off and writes it as WebP, no taller than asked. */
async function save(page: Page, png: Buffer, name: string, quality: number, tallest?: number) {
  const webp = await page.evaluate(
    async ([source, most, tall]) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const sheet = document.createElement("canvas");
      sheet.width = image.width;
      sheet.height = image.height;
      const pen = sheet.getContext("2d");
      if (!pen) throw new Error("No 2D canvas");
      pen.drawImage(image, 0, 0);
      if (tall === undefined) return sheet.toDataURL("image/webp", most);
      const { data } = pen.getImageData(0, 0, sheet.width, sheet.height);
      let [left, top, right, bottom] = [sheet.width, sheet.height, 0, 0];
      for (let y = 0; y < sheet.height; y += 1) {
        for (let x = 0; x < sheet.width; x += 1) {
          if ((data[(y * sheet.width + x) * 4 + 3] ?? 0) < 8) continue;
          left = Math.min(left, x);
          right = Math.max(right, x + 1);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y + 1);
        }
      }
      const scale = Math.min(1, tall / sheet.height);
      const cut = document.createElement("canvas");
      cut.width = Math.round((right - left) * scale);
      cut.height = Math.round((bottom - top) * scale);
      const cutPen = cut.getContext("2d");
      if (!cutPen) throw new Error("No 2D canvas");
      cutPen.imageSmoothingQuality = "high";
      cutPen.drawImage(sheet, left, top, right - left, bottom - top, 0, 0, cut.width, cut.height);
      return cut.toDataURL("image/webp", most);
    },
    [`data:image/png;base64,${png.toString("base64")}`, quality, tallest] as const,
  );
  const file = path.join(OUT, `${name}.webp`);
  await Bun.write(file, Buffer.from(webp.slice(webp.indexOf(",") + 1), "base64"));
  process.stdout.write(`${file} ${Bun.file(file).size}\n`);
}

async function keepItems(theme: "dark" | "light") {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    reducedMotion: "reduce",
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 4, 12));
  await page.goto(url);
  const rail = page.locator(".home-rail canvas");
  for (const id of CHAPTERS) {
    // Deep enough into the chapter that its item stands in full colour.
    await page.evaluate((chapter) => {
      const box = document.querySelector(`#${chapter}`)?.getBoundingClientRect();
      if (box) window.scrollBy(0, box.top + box.height * 0.6 - window.innerHeight * 0.42);
    }, id);
    await page.locator(".home-rail canvas[data-drawn]").waitFor();
    await page.waitForTimeout(700);
    const style = await page.addStyleTag({
      content:
        "html,body,body *{background:none!important}body *{visibility:hidden}.home-rail canvas{visibility:visible!important}",
    });
    const png = await rail.screenshot({ omitBackground: true });
    await style.evaluate((tag) => (tag as HTMLStyleElement).remove());
    await save(page, png, `item-${id}-${theme}`, 0.82, 400);
  }
  await context.close();
}

async function keep({ name, width, canvas }: (typeof SHELVES)[number], theme: "dark" | "light") {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  // Time stands still, and the calendar has no date on it.
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => ask(() => draw(1000));
    performance.now = () => 1000;
    const write = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function fillText(text, ...at) {
      if (!/^(?:\d{1,2}|[A-Z][a-z]{2})$/u.test(text)) write.call(this, text, ...at);
    };
  });
  await page.goto(url);
  const shelf = page.locator(`${canvas}[data-drawn]`);
  await shelf.waitFor();
  await page.addStyleTag({
    content: `html,body,body *{background:none!important;border-color:transparent!important;box-shadow:none!important}
      .home-strip{overflow:visible!important}body *{visibility:hidden}${canvas}{visibility:visible!important}`,
  });
  const png = await shelf.screenshot({ omitBackground: true });
  await save(page, png, `${name}-${theme}`, 0.7);
  await context.close();
}

await Promise.all([
  ...SHELVES.flatMap((shelf) => [keep(shelf, "dark"), keep(shelf, "light")]),
  keepItems("dark"),
  keepItems("light"),
]);
await browser.close();
