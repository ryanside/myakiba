import path from "node:path";
import { chromium } from "playwright";

// The homepage's first screen fills no larger a place than this with a product photo, on a sharp screen too.
// Run it again when a photo in public/ changes: `bun run small-items` in apps/web.
const PLACE = { width: 160, height: 206 };

const PUBLIC = path.join(import.meta.dir, "../public");
const photos = [...new Bun.Glob("example-item+([0-9]).webp").scanSync(PUBLIC)];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const photo of photos) {
  const file = Bun.file(path.join(PUBLIC, photo));
  const source = `data:image/webp;base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
  const small = await page.evaluate(
    async ([src, place]) => {
      const answer = await fetch(src);
      const blob = await answer.blob();
      const full = await createImageBitmap(blob);
      const scale = Math.min(1, Math.max(place.width / full.width, place.height / full.height));
      const image = await createImageBitmap(blob, {
        resizeWidth: Math.round(full.width * scale),
        resizeQuality: "high",
      });
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.72);
    },
    [source, PLACE] as const,
  );
  await Bun.write(
    path.join(PUBLIC, photo.replace(".webp", "-small.webp")),
    Buffer.from(small.split(",")[1] ?? "", "base64"),
  );
}
await browser.close();
