import path from "node:path";
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";

export const WEB = path.join(import.meta.dir, "../..");
export const DIST = path.join(WEB, process.argv[2] ?? "../server/dist");
export const MANIFEST = path.join(DIST, ".vite");

const manifest = parseJson(
  z.record(
    z.string(),
    z.object({
      file: z.string(),
      imports: z.array(z.string()).default([]),
      dynamicImports: z.array(z.string()).default([]),
      css: z.array(z.string()).default([]),
      assets: z.array(z.string()).default([]),
    }),
  ),
  await Bun.file(path.join(MANIFEST, "manifest.json")).text(),
).unwrap();

// main.tsx awaits the pages, so a chunk of theirs that imports it would wait for itself and stay blank.
for (const [name, { imports }] of Object.entries(manifest))
  if (imports.includes("index.html")) throw new Error(`prerender: ${name} imports the entry`);

export type Files = {
  readonly scripts: ReadonlySet<string>;
  readonly styles: ReadonlySet<string>;
  /** What these scripts load later, by its name in the manifest. */
  readonly later: ReadonlySet<string>;
};

/** Chunks with everything they import. */
export function filesOf(...keys: readonly string[]): Files {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  const later = new Set<string>();
  const add = (key: string) => {
    const chunk = manifest[key];
    if (!chunk) throw new Error(`prerender: ${key} is not in the build`);
    if (scripts.has(chunk.file)) return;
    scripts.add(chunk.file);
    for (const style of chunk.css) styles.add(style);
    for (const name of chunk.dynamicImports) later.add(name);
    for (const inner of chunk.imports) add(inner);
  };
  for (const key of keys) add(key);
  return { scripts, styles, later };
}

/** The same with everything they load later too, except what `known` loads: the entry names every route. */
export function allFilesOf(key: string, known: Files): Files {
  const keys = new Set([key]);
  for (;;) {
    const files = filesOf(...keys);
    const more = [...files.later].filter((name) => !known.later.has(name) && !keys.has(name));
    if (more.length === 0) return files;
    for (const name of more) keys.add(name);
  }
}

export const chunkOf = (part: string) => {
  const key = Object.keys(manifest).find((name) => name.includes(part));
  if (key === undefined) throw new Error(`prerender: no chunk for ${part}`);
  return key;
};

const assets = [
  ...new Set(Object.values(manifest).flatMap(({ assets: named, file }) => [...named, file])),
];

/** The built files a pattern names. */
export function assetsLike(pattern: RegExp): readonly string[] {
  const found = assets.filter((file) => pattern.test(file));
  if (found.length === 0) throw new Error(`prerender: no file like ${pattern}`);
  return found;
}

export const textOf = async (files: Iterable<string>) => {
  const texts = await Promise.all([...files].map((file) => Bun.file(path.join(DIST, file)).text()));
  return texts.join("\n");
};

/** Adds a file to the build under a name of its content, so a browser can keep it. */
export async function addAsset(name: string, content: string | ArrayBuffer): Promise<string> {
  const { name: stem, ext } = path.parse(name);
  const file = `assets/${stem}-${Bun.hash(content).toString(36)}${ext}`;
  await Bun.write(path.join(DIST, file), content);
  return file;
}
