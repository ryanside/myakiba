import { expect, test } from "bun:test";
import path from "node:path";
import { Glob } from "bun";

// While a stylesheet loads, WebKit gives an element that joins the page no box. The sidebar loads
// every page's code after the first page shows, so a page's own stylesheet would leave the rows that
// load then without height, and the window would jump.
const SRC = import.meta.dir;
const transpilers = {
  ts: new Bun.Transpiler({ loader: "ts" }),
  tsx: new Bun.Transpiler({ loader: "tsx" }),
};

/** The file an import names, when it is one of the web app's own. */
async function fileOf(specifier: string, importer: string): Promise<string | undefined> {
  const isOwn = specifier.startsWith("@/") || specifier.startsWith(".");
  if (!isOwn) return undefined;
  const base = specifier.startsWith("@/")
    ? path.join(SRC, specifier.slice(2))
    : path.join(path.dirname(importer), specifier);
  for (const end of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (await Bun.file(base + end).exists()) return base + end;
  }
  throw new Error(`${importer} imports ${specifier}, which is not there`);
}

test("no page of the signed-in app brings a stylesheet of its own", async () => {
  const pages = await Array.fromAsync(new Glob("routes/(app)/*.tsx").scan({ cwd: SRC }));
  expect(pages.length).toBeGreaterThan(10);
  const files = pages.map((page) => path.join(SRC, page));
  const seen = new Set(files);
  const stylesheets: string[] = [];
  for (const file of files) {
    const transpiler = file.endsWith(".tsx") ? transpilers.tsx : transpilers.ts;
    for (const { path: specifier } of transpiler.scanImports(await Bun.file(file).text())) {
      const imported = await fileOf(specifier, file);
      if (imported === undefined || seen.has(imported)) continue;
      seen.add(imported);
      if (imported.endsWith(".css")) {
        stylesheets.push(`${path.relative(SRC, file)} imports ${specifier}`);
      } else if (/\.tsx?$/u.test(imported)) files.push(imported);
    }
  }
  expect(stylesheets).toEqual([]);
});
