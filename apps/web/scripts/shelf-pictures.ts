import path from "node:path";
import { chromium } from "playwright";

// Run it again when the shelf's items change: `bun run shelf-pictures <url of the homepage>`.
// It keeps the shelf as it stands before its first item gets its colour, for the time before the 3D code is there.

const OUT = path.join(import.meta.dir, "../src/assets/homepage");
const SHELVES = [
  { name: "shelf", width: 390, canvas: ".home-shelf canvas" },
  { name: "strip", width: 1023, canvas: ".home-strip canvas" },
] as const;

const [url = "http://localhost:3001/"] = process.argv.slice(2);
const browser = await chromium.launch();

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
  const webp = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const sheet = document.createElement("canvas");
      sheet.width = image.width;
      sheet.height = image.height;
      sheet.getContext("2d")?.drawImage(image, 0, 0);
      return sheet.toDataURL("image/webp", 0.7);
    },
    `data:image/png;base64,${png.toString("base64")}`,
  );
  const file = path.join(OUT, `${name}-${theme}.webp`);
  await Bun.write(file, Buffer.from(webp.slice(webp.indexOf(",") + 1), "base64"));
  process.stdout.write(`${file} ${Bun.file(file).size}\n`);
  await context.close();
}

await Promise.all(SHELVES.flatMap((shelf) => [keep(shelf, "dark"), keep(shelf, "light")]));
await browser.close();
