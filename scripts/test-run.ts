import { constants } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { lstat, mkdir, open, rm, rmdir } from "node:fs/promises";
import path from "node:path";

const identity = Symbol("full test run");
/** A suite is one named part of the full test run. */
export const suites = ["web", "server", "db", "packages", "tooling"] as const;
export type Suite = (typeof suites)[number];
export interface TestRun {
  readonly reportFile: string;
  readonly suites: readonly Suite[];
  readonly [identity]: true;
}
type Namespace = { directory: string; dev: number; ino: number };
type State = {
  root: string;
  reports: Map<string, string>;
  created: Namespace[];
  consumed: boolean;
};
const active = new WeakMap<TestRun, State>();
const runFirst =
  "No active full test run. Run bun run test to generate and verify current reports.";

/** Workspace packages whose tests are a suite of their own. */
export const packageSuites = { web: "web", server: "server", db: "@myakiba/db" } as const;

/** The root runs the tooling tests, and a package without a suite of its own runs in packages. */
export async function suiteOf(root: string, directory: string): Promise<Suite> {
  if (directory === root) return "tooling";
  const { name }: { name?: string } = await Bun.file(path.join(directory, "package.json")).json();
  for (const suite of ["web", "server", "db"] as const)
    if (packageSuites[suite] === name) return suite;
  return "packages";
}

async function realDirectory(directory: string) {
  const details = await lstat(directory);
  if (!details.isDirectory())
    throw new Error(
      `Test report parent must be a real directory, not a symlink or file: ${directory}`,
    );
}
async function ownedDirectory(namespace: Namespace) {
  await realDirectory(path.dirname(namespace.directory));
  const details = await lstat(namespace.directory);
  if (!details.isDirectory() || details.dev !== namespace.dev || details.ino !== namespace.ino)
    throw new Error(
      `Test report namespace was replaced; refusing to remove or read it: ${namespace.directory}`,
    );
}
async function removeCreated(created: Namespace[]) {
  const results = await Promise.allSettled(
    created.map(async (namespace) => {
      await ownedDirectory(namespace);
      await rm(namespace.directory, { recursive: true });
    }),
  );
  const errors = results
    .filter((result) => result.status === "rejected")
    .map((result) => result.reason);
  if (errors.length) throw new AggregateError(errors, "Could not remove test report namespaces");
}

/** A run trusts only reports inside directories it freshly created, through its private handle. */
export async function beginTestRun(
  root: string,
  selected: readonly Suite[] = suites,
): Promise<TestRun> {
  const { workspaces }: { workspaces: { packages: string[] } } = await Bun.file(
    path.join(root, "package.json"),
  ).json();
  const directories = new Set([root]);
  for (const pattern of workspaces.packages) {
    for await (const manifest of new Bun.Glob(`${pattern}/package.json`).scan({ cwd: root })) {
      const { scripts }: { scripts?: { test?: string } } = await Bun.file(
        path.join(root, manifest),
      ).json();
      if (scripts?.test) directories.add(path.resolve(root, path.dirname(manifest)));
    }
  }
  const reportFile = path.join(".test-results", crypto.randomUUID(), "test-results.xml");
  const reports = new Map<string, string>();
  const created: Namespace[] = [];
  try {
    for (const directory of directories) {
      if (!selected.includes(await suiteOf(root, directory))) continue;
      await rm(path.join(directory, "test-results.xml"), { force: true });
      const parent = path.join(directory, ".test-results");
      try {
        await mkdir(parent);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      }
      await realDirectory(parent);
      const report = path.join(directory, reportFile);
      const namespace = path.dirname(report);
      await mkdir(namespace);
      try {
        const { dev, ino } = await lstat(namespace);
        created.push({ directory: namespace, dev, ino });
      } catch (error) {
        // Until lstat names it, the namespace is not in created, so roll it back here while it is empty.
        try {
          await rmdir(namespace);
        } catch (cleanupError) {
          console.error("Failed to roll back test report namespaces:", cleanupError);
        }
        throw error;
      }
      reports.set(directory, report);
    }
  } catch (error) {
    try {
      await removeCreated(created);
    } catch (cleanupError) {
      console.error("Failed to roll back test report namespaces:", cleanupError);
    }
    throw error;
  }
  const run: TestRun = Object.freeze({
    reportFile,
    suites: Object.freeze([...selected]),
    [identity]: true as const,
  });
  active.set(run, { root, reports, created, consumed: false });
  return run;
}

async function readReport(report: string) {
  const invalid = `Bun JUnit report must be a regular file; symlinks are not allowed: ${report}`;
  let file: FileHandle;
  try {
    file = await open(report, constants.O_RDONLY + constants.O_NOFOLLOW + constants.O_NONBLOCK);
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      if (error.code === "ELOOP") throw new Error(invalid, { cause: error });
      if (error.code === "ENOENT")
        throw new Error(`Missing current-run Bun JUnit report: ${report}. Run bun run test.`, {
          cause: error,
        });
    }
    throw error;
  }
  try {
    const details = await file.stat();
    if (!details.isFile()) throw new Error(invalid);
    return await file.readFile("utf-8");
  } finally {
    await file.close();
  }
}

/** Consume each regular report through its checked handle, returning contents rather than paths. */
export async function consumeTestRun(root: string, run?: TestRun) {
  if (!run) throw new Error(runFirst);
  const state = active.get(run);
  if (!state || state.root !== root || state.consumed) throw new Error(runFirst);
  state.consumed = true;
  for (const namespace of state.created) await ownedDirectory(namespace);
  const contents = new Map<string, string>();
  for (const [directory, report] of state.reports)
    contents.set(directory, await readReport(report));
  return contents;
}

/** Readers finish before the runner removes only its own directories. */
export async function cleanupTestRun(run: TestRun) {
  const state = active.get(run);
  if (!state) throw new Error(runFirst);
  active.delete(run);
  await removeCreated(state.created);
}

/** Bun's timings for the slowest web test files, in ms on a GitHub runner. Every other file takes about a second. */
export const SLOW_FILES = "test/slow-files.json";
const OTHER_FILE_MS = 1000;

/** The web test files one runner runs, by absolute path, and the ones it leaves to the other shards. */
export interface Shard {
  readonly files: ReadonlySet<string>;
  readonly otherFiles: ReadonlySet<string>;
  readonly arguments: readonly string[];
}

/** Puts each file, slowest first, in the shard with the least work, so every shard computes the same split. */
export function splitFiles(
  files: readonly string[],
  timings: Readonly<Record<string, number>>,
  count: number,
): string[][] {
  const cost = (file: string) => timings[file] ?? OTHER_FILE_MS;
  const shards = Array.from({ length: count }, () => ({ total: 0, files: [] as string[] }));
  for (const file of files.toSorted((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) {
    const least = shards.reduce((best, shard) => (shard.total < best.total ? shard : best));
    least.total += cost(file);
    least.files.push(file);
  }
  return shards.map((shard) => shard.files);
}

export async function webShard(root: string, index: number, count: number): Promise<Shard> {
  const web = path.join(root, "apps/web");
  const { test } = Bun.TOML.parse(await Bun.file(path.join(web, "bunfig.toml")).text()) as {
    test: { pathIgnorePatterns: string[] };
  };
  const ignored = ["**/node_modules/**", ...test.pathIgnorePatterns].map(
    (pattern) => new Bun.Glob(pattern),
  );
  const files = [
    ...new Bun.Glob("**/*{.test,_test,.spec,_spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}").scanSync({
      cwd: web,
    }),
  ].filter((file) => !ignored.some((glob) => glob.match(file)));
  const { files: timings }: { files: Record<string, number> } = await Bun.file(
    path.join(web, SLOW_FILES),
  ).json();
  const mine = splitFiles(files, timings, count)[index - 1];
  if (!mine?.length) throw new Error(`Shard ${index}/${count} of the web tests has no files.`);
  const taken = new Set(mine);
  return {
    files: new Set(mine.map((file) => path.join(web, file))),
    otherFiles: new Set(
      files.filter((file) => !taken.has(file)).map((file) => path.join(web, file)),
    ),
    arguments: mine.map((file) => `./${file}`),
  };
}
