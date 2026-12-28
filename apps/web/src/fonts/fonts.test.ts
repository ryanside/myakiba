import { expect, test } from "bun:test";
import path from "node:path";
import inter from "@fontsource-variable/inter/package.json";
import orbitron from "@fontsource-variable/orbitron/package.json";
import { Glob } from "bun";

const SRC = path.join(import.meta.dir, "..");

test("the fonts are cut from the installed packages, or scripts/fonts.py needs a run", async () => {
  const css = await Bun.file(path.join(import.meta.dir, "fonts.css")).text();
  for (const { name, version } of [inter, orbitron]) expect(css).toContain(`${name} ${version}`);
});

test("no style asks for a weight under 400, which the fonts no longer have", async () => {
  const light = /\bfont-(?:thin|extralight|light)\b|font-?weight["']?:\s*["'`]?[1-3]\d\d\b/giu;
  const found: string[] = [];
  for await (const file of new Glob("**/*.{css,ts,tsx,mdx}").scan(SRC)) {
    if (file.endsWith("fonts.test.ts")) continue;
    const text = await Bun.file(path.join(SRC, file)).text();
    for (const [match] of text.matchAll(light)) found.push(`${file}: ${match}`);
  }
  expect(found).toEqual([]);
});

test("every Inter face in the stylesheets has one weight range, or Chrome uses some and drops the rest", async () => {
  const ranges = new Set<string | undefined>();
  for await (const file of new Glob("**/*.css").scan(SRC)) {
    const css = await Bun.file(path.join(SRC, file)).text();
    for (const [face] of css.matchAll(/@font-face \{[^}]*"Inter Variable"[^}]*\}/gu))
      ranges.add(/font-weight: ([^;]+)/u.exec(face)?.[1]);
  }
  expect([...ranges]).toEqual(["400 900"]);
});
