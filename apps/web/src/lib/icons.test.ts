import { expect, test } from "bun:test";
import path from "node:path";

const src = path.resolve(import.meta.dir, "..");
const iconFiles = path.join(src, "components/icons");
const byMeaning = "lib/icons.ts";
const importedModule = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g;
const directionName =
  /^(?:arrows?|carets?|chevrons?)-(?:big-|corner-|u-turn-)?(?:up|down|left|right|first|last|horizontal|vertical|diagonal)\b/;

type IconImport = { readonly from: string; readonly icon: string | null };

function iconImportsOf(file: string, source: string): IconImport[] {
  return [...source.matchAll(importedModule)].flatMap(([, from = ""]) => {
    if (from.startsWith("@hugeicons/")) return [{ from, icon: null }];
    if (!/^(?:@\/|\.)/.test(from)) return [];
    const target = from.startsWith("@/")
      ? path.join(src, from.slice(2))
      : path.resolve(src, path.dirname(file), from);
    const icon = path.relative(iconFiles, target).replace(/\.tsx?$/, "");
    if (icon.startsWith("..")) return [];
    return [{ from, icon: icon === "" || icon === "index" ? null : icon }];
  });
}

async function wrongImportsOf(file: string, source: string): Promise<string[]> {
  const wrong: string[] = [];
  for (const { from, icon } of iconImportsOf(file, source))
    if (icon === null || !(await Bun.file(path.join(iconFiles, `${icon}.tsx`)).exists()))
      wrong.push(from);
  return wrong;
}

const byMeaningSource = await Bun.file(path.join(src, byMeaning)).text();
const mapped = new Set(iconImportsOf(byMeaning, byMeaningSource).map(({ icon }) => icon));

function bypassesOf(file: string, source: string): string[] {
  return iconImportsOf(file, source)
    .filter(({ icon }) => icon !== null && (directionName.test(icon) || mapped.has(icon)))
    .map(({ from }) => from);
}

async function* sources(): AsyncGenerator<{ readonly file: string; readonly source: string }> {
  for await (const file of new Bun.Glob("**/*.{ts,tsx}").scan(src))
    if (file !== "lib/icons.test.ts")
      yield { file, source: await Bun.file(path.join(src, file)).text() };
}

test("imports each icon from its own file, and only from files that exist", async () => {
  const wrong: string[] = [];
  for await (const { file, source } of sources()) {
    const found = await wrongImportsOf(file, source);
    wrong.push(...found.map((from) => `${file} imports ${from}`));
  }
  expect(
    wrong,
    "Import each icon from its own file, such as @/components/icons/package-icon. An index puts every icon in the homepage's code. See docs/rules/web.md#icons.",
  ).toEqual([]);
});

test("picks every direction icon by meaning from lib/icons", async () => {
  const bypasses: string[] = [];
  for await (const { file, source } of sources())
    if (file !== byMeaning)
      bypasses.push(...bypassesOf(file, source).map((from) => `${file} imports ${from}`));
  expect(
    bypasses,
    "Import these from @/lib/icons by what they mean there, such as DisclosureIcon, or add a new meaning to that file.",
  ).toEqual([]);
});

const importing = (modules: readonly string[]) =>
  modules.map((module) => `import { Icon } from "${module}";`).join("\n");

test("finds an icon imported from a barrel, a missing file or Hugeicons", async () => {
  const wrong = [
    "@/components/icons",
    "@/components/icons/index",
    "../icons",
    "@/components/icons/no-such-icon",
    "@hugeicons/react",
    "@hugeicons/core-free-icons/StarIcon",
  ];
  const right = ["@/components/icons/star-icon", "../icons/star-icon", "@/lib/icons"];
  expect(await wrongImportsOf("components/ui/x.tsx", importing([...wrong, ...right]))).toEqual(
    wrong,
  );
});

test("finds a direction icon imported straight from its file", () => {
  const bypasses = [
    "@/components/icons/chevron-right-icon",
    "../icons/arrow-up-down-icon",
    "@/components/icons/external-link-icon",
    "@/components/icons/arrow-up-right-circle-icon",
    "@/components/icons/arrow-down-from-line-icon",
    "@/components/icons/arrow-big-left-line-icon",
    "@/components/icons/arrow-corner-down-right-icon",
    "@/components/icons/arrow-u-turn-left-icon",
    "@/components/icons/arrows-vertical-icon",
    "@/components/icons/arrows-diagonal-2-icon",
    "@/components/icons/caret-down-icon",
    "@/components/icons/chevron-first-icon",
    "@/components/icons/chevrons-up-icon",
  ];
  const others = [
    "@/components/icons/package-icon",
    "@/components/icons/arrow-move-icon",
    "@/components/icons/undo-icon",
    "@/components/icons/bow-arrow-icon",
    "@/components/icons/pin-off-icon",
    "@/components/icons/grip-vertical-icon",
    "@/components/icons/arrows-expand-vertical-icon",
  ];
  expect(bypassesOf("components/ui/x.tsx", importing([...bypasses, ...others]))).toEqual(bypasses);
});
