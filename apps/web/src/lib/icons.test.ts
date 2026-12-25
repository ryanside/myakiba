import { expect, test } from "bun:test";
import path from "node:path";
import * as hugeicons from "@hugeicons/core-free-icons";
import * as icons from "./icons";

const src = path.resolve(import.meta.dir, "..");
const scraperCode = ["components/sync/", "components/settings/data-transfer/"];
const mapped = new Set<unknown>(Object.values(icons));
const glyphs = new Map<string, unknown>(Object.entries(hugeicons));
const iconFile = /from\s*"@hugeicons\/core-free-icons\/(\w+)"/g;
const iconFiles = path.dirname(Bun.resolveSync("@hugeicons/core-free-icons", import.meta.dir));
const wholePackage = /"@hugeicons\/core-free-icons"/;
const directionName =
  /^(Circle|Square)?(Fading)?(Arrows?|Chevrons?|Move)(Big|Move|Out)?(Up|Down|Left|Right|Top|Bottom)|^(Circle|Square)?(Arrows?|Chevrons?)(Diagonal|Horizontal|Vertical|First|Last|AllDirection)|^Curvy(Left|Right|Up|Down)/;
// Hugeicons exports one glyph under several names, so an alias such as NewTab is caught by its glyph.
const directionGlyphs = new Set(
  [...glyphs].filter(([name]) => directionName.test(name)).map(([, glyph]) => glyph),
);

function bypassesOf(source: string): string[] {
  return [...source.matchAll(iconFile)]
    .map(([, name = ""]) => name)
    .filter((name) => directionGlyphs.has(glyphs.get(name)) || mapped.has(glyphs.get(name)));
}

// The package's index loads 5,000 icons, which cost every test file that reached it up to a second of CPU.
// Its icon files have no types of their own, so a misspelled one fails here and not in the type check.
test("imports each icon from its own file, and only from files the package has", async () => {
  const wrong: string[] = [];
  for await (const file of new Bun.Glob("**/*.{ts,tsx}").scan(src)) {
    if (file === "lib/icons.test.ts") continue;
    const source = await Bun.file(path.join(src, file)).text();
    if (wholePackage.test(source)) wrong.push(`${file} imports the whole package`);
    for (const [, name = ""] of source.matchAll(iconFile))
      if (!(await Bun.file(path.join(iconFiles, `${name}.js`)).exists()))
        wrong.push(`${file} imports ${name}`);
  }
  expect(wrong).toEqual([]);
});

test("picks every direction icon by meaning from lib/icons", async () => {
  const bypasses: string[] = [];
  for await (const file of new Bun.Glob("**/*.{ts,tsx}").scan(src)) {
    if (file.startsWith("lib/icons.") || scraperCode.some((dir) => file.startsWith(dir))) continue;
    const names = bypassesOf(await Bun.file(path.join(src, file)).text());
    bypasses.push(...names.map((name) => `${file} imports ${name}`));
  }
  expect(bypasses).toEqual([]);
});

test("finds a direction icon imported straight from hugeicons", () => {
  const names = [
    "PackageIcon",
    "ArrowRight01Icon",
    "ArrowUpRight01Icon",
    "MoveLeftIcon",
    "ArrowTurnBackwardIcon",
    "ArrowDiagonalIcon",
    "ChevronFirstIcon",
    "ChevronLastIcon",
    "SquareArrowVerticalIcon",
    "MoveTopIcon",
    "CircleFadingArrowUpIcon",
    "ArrowAllDirectionIcon",
    "CurvyLeftRightDirectionIcon",
    "BowArrowIcon",
    "PinOffIcon",
    "DragDropVerticalIcon",
    "ArrowExpandIcon",
    "DirectionLeft01Icon",
  ];
  const source = names
    .map((name) => `import ${name} from "@hugeicons/core-free-icons/${name}";`)
    .join("\n");
  expect(bypassesOf(source)).toEqual([
    "ArrowRight01Icon",
    "ArrowUpRight01Icon",
    "MoveLeftIcon",
    "ArrowDiagonalIcon",
    "ChevronFirstIcon",
    "ChevronLastIcon",
    "SquareArrowVerticalIcon",
    "MoveTopIcon",
    "CircleFadingArrowUpIcon",
    "ArrowAllDirectionIcon",
    "CurvyLeftRightDirectionIcon",
  ]);
});
