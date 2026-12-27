import { Glob } from "bun";
import { expect, test } from "bun:test";
import path from "node:path";

const SRC = path.join(import.meta.dir, "..");
const RUN = "Widen the cut in scripts/cut-fonts.py and run it.";

const files = await Promise.all(
  [...new Glob("**/*.{ts,tsx,css,mdx}").scanSync(SRC)]
    .filter((file) => !/\.test\.tsx?$|^fonts\//u.test(file))
    .map(async (file) => ({ file, text: await Bun.file(path.join(SRC, file)).text() })),
);

const found = (pattern: RegExp, but: readonly string[] = []) =>
  files.flatMap(({ file, text }) =>
    but.some((name) => file.endsWith(name))
      ? []
      : [...text.matchAll(pattern)].map((match) => `${file}: ${match[0]} ${RUN}`),
  );

// The demo of a shop's page is set in Arial, and home.css declares the shelf's own bold font.
const OTHER_FONTS = ["pick-to-add.css", "homepage/home.css"];

test("no style asks for a weight outside the 400 to 600 of the cut fonts", () => {
  expect(
    found(
      /font-weight:(?!\s*(?:400|500|600|inherit|normal)\b)[^;]+|\bfontWeight[=:](?!\s*[{"']*(?:400|500|600)\b)\s*[{"']*\d+|\bfontWeight\b[^,;\n]*\b(?:[1237-9]00|bold)\b|\bfont:[^;]*\b(?:[1237-9]00|bold)\b|\bfont-\[|\bfont-(?:thin|extralight|light|bold|extrabold|black)\b/gu,
      OTHER_FONTS,
    ),
  ).toEqual([]);
});

test("no style turns on a feature that the cut fonts dropped", () => {
  expect(
    found(
      /\bfont-(?:feature|variation)-settings\b|\bfont(?:Feature|Variation)Settings\b|\b(?:slashed-zero|ordinal|lining-nums|oldstyle-nums|proportional-nums|diagonal-fractions|stacked-fractions|small-caps)\b/gu,
    ),
  ).toEqual([]);
});

test("every face of a family declares the same weights, or no browser combines them", async () => {
  const fonts = await Bun.file(path.join(import.meta.dir, "fonts.css")).text();
  const home = await Bun.file(path.join(SRC, "components/homepage/home.css")).text();
  const weights = new Map<string, Set<string>>();
  for (const face of `${fonts}${home}`.split("@font-face")) {
    const family = /font-family: "([^"]+)"/u.exec(face)?.[1];
    const weight = /font-weight: ([^;]+)/u.exec(face)?.[1];
    if (family && weight) weights.set(family, (weights.get(family) ?? new Set()).add(weight));
  }
  expect([...weights].map(([family, all]) => [family, [...all]])).toEqual([
    ["Allo", ["400 600"]],
    ["Orbitron Variable", ["400 900"]],
    ["Allo Shelf", ["600 800"]],
  ]);
});
