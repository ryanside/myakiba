import path from "node:path";
import { chromium } from "playwright";

// The homepage's first screen draws its product photos no wider than this, on a sharp screen too. Run it
// again when a photo in public/ changes: `bun scripts/small-items.ts` in apps/web.
const WIDTH = 160;

const PUBLIC = path.join(import.meta.dir, "../public");
const photos = [...new Bun.Glob("example-item+([0-9]).webp").scanSync(PUBLIC)];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const photo of photos) {
  const file = Bun.file(path.join(PUBLIC, photo));
  const source = `data:image/webp;base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
  const small = await page.evaluate(
    async ([src, width]) => {
      const answer = await fetch(src);
      const image = await createImageBitmap(await answer.blob(), {
        resizeWidth: width,
        resizeQuality: "high",
      });
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.72);
    },
    [source, WIDTH] as const,
  );
  await Bun.write(
    path.join(PUBLIC, photo.replace(".webp", "-small.webp")),
    Buffer.from(small.split(",")[1] ?? "", "base64"),
  );
}
await browser.close();
