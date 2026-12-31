import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";

/**
 * Every program the comparison runs, with the NODE_ENV it runs under, because Bun leaves out code for any other.
 * A bundle holds all the program imports, wherever the file is.
 */
const PROGRAMS = [
  { entry: "apps/server/src/index.ts", nodeEnv: "production" },
  { entry: "packages/db/src/scripts/push-schema.ts", nodeEnv: undefined },
  { entry: "scripts/perf.ts", nodeEnv: undefined },
];
/**
 * Files that reach the comparison only through a bundle. Any other file that differs counts as a difference:
 * ci.yml defines the job, and a package.json under apps/ can name a script that `bun install` runs.
 */
const ONLY_THROUGH_A_BUNDLE =
  /^(?:apps\/(?!.*\/(?:\.env|package\.json$))|docs\/|tools\/|scripts\/(?!perf)|readme-assets\/|store-assets\/|\.github\/(?!workflows\/ci\.yml$)|\.(?:agents|claude|husky)\/|[^/]+\.md$)/;

/**
 * The bundler's own NODE_ENV is always production. Without it, Bun takes a package's development export, which no
 * program here runs with.
 */
async function bundle(
  checkout: string,
  { entry, nodeEnv }: (typeof PROGRAMS)[number],
): Promise<ReadonlyMap<string, string>> {
  const out = await mkdtemp(path.join(tmpdir(), "same-server-"));
  try {
    await $`bun build --minify --target=bun --define process.env.NODE_ENV=${JSON.stringify(nodeEnv) ?? "undefined"} ${`./${entry}`} --outdir ${out}`
      .cwd(checkout)
      .env({ ...process.env, NODE_ENV: "production" })
      .quiet();
    const files = await readdir(out, { recursive: true, withFileTypes: true });
    const bytes = files
      .filter((file) => file.isFile())
      .map(async (file) => {
        const name = path.join(file.parentPath, file.name);
        const content = Buffer.from(await Bun.file(name).arrayBuffer()).toString("latin1");
        // Bun writes a CommonJS module's __dirname into the bundle, which names the checkout it was built in.
        return [
          path.relative(out, name),
          content.replaceAll(`${checkout}/`, "<checkout>/"),
        ] as const;
      });
    const contents = new Map(await Promise.all(bytes));
    if (contents.size === 0) throw new Error(`${entry} in ${checkout} bundled to no file`);
    return contents;
  } finally {
    await rm(out, { recursive: true });
  }
}

/** Each committed file with its mode and the hash of its contents. */
async function committedFiles(checkout: string): Promise<ReadonlyMap<string, string>> {
  const listed = await $`git ls-tree -r -z HEAD`.cwd(checkout).quiet().text();
  const files = listed.split("\0").filter(Boolean);
  if (files.length === 0) throw new Error(`${checkout} has no committed file`);
  return new Map(
    files.map((line) => {
      const tab = line.indexOf("\t");
      return [line.slice(tab + 1), line.slice(0, tab)];
    }),
  );
}

/** The first thing that could make the two checkouts answer differently, or undefined when nothing can. */
export async function serverDifference(base: string, head: string): Promise<string | undefined> {
  for (const checkout of [base, head]) {
    const uncommitted = await $`git status --porcelain`.cwd(checkout).quiet().text();
    if (uncommitted) return `uncommitted changes in ${checkout}`;
  }
  const [ofBase, ofHead] = await Promise.all([committedFiles(base), committedFiles(head)]);
  for (const name of new Set([...ofBase.keys(), ...ofHead.keys()]))
    if (ofBase.get(name) !== ofHead.get(name) && !ONLY_THROUGH_A_BUNDLE.test(name)) return name;
  for (const program of PROGRAMS) {
    const [inBase, inHead] = await Promise.all([bundle(base, program), bundle(head, program)]);
    if (!Bun.deepEquals(inBase, inHead)) return `the bundle of ${program.entry}`;
  }
  return undefined;
}
