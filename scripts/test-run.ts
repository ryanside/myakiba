import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

export const suites = ["web", "server", "db", "packages", "tooling"] as const;
export type Suite = (typeof suites)[number];
export interface TestRun {
  readonly reportFile: string;
  readonly suites: readonly Suite[];
  readonly reports: ReadonlyMap<string, string>;
}

export const packageSuites = { web: "web", server: "server", db: "@myakiba/db" } as const;

export async function suiteOf(root: string, directory: string): Promise<Suite> {
  if (directory === root) return "tooling";
  const { name }: { name?: string } = await Bun.file(path.join(directory, "package.json")).json();
  for (const suite of ["web", "server", "db"] as const)
    if (packageSuites[suite] === name) return suite;
  return "packages";
}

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
  for (const directory of directories) {
    if (!selected.includes(await suiteOf(root, directory))) continue;
    const report = path.join(directory, reportFile);
    await mkdir(path.dirname(report), { recursive: true });
    reports.set(directory, report);
  }
  return { reportFile, suites: selected, reports };
}

export async function readReport(report: string) {
  const file = Bun.file(report);
  if (!(await file.exists()))
    throw new Error(`Missing current-run Bun JUnit report: ${report}. Run bun run test.`);
  return await file.text();
}

export async function cleanupTestRun({ reports }: TestRun) {
  await Promise.all(
    [...reports.values()].map((report) =>
      rm(path.dirname(report), { recursive: true, force: true }),
    ),
  );
}

interface SplitTests {
  readonly directory: string;
  readonly within: readonly string[];
  readonly timings: string;
}
/** The suites that CI can run in parts: where Bun runs, where it looks for tests, and how long the slow files take. */
export const splitSuites = {
  web: { directory: "apps/web", within: [""], timings: "test/slow-files.json" },
  server: { directory: "apps/server", within: ["src/"], timings: "test/slow-files.json" },
  tooling: {
    directory: "",
    within: ["scripts/", "tools/oxlint/"],
    timings: "scripts/slow-files.json",
  },
} as const satisfies Partial<Record<Suite, SplitTests>>;
export type SplitSuite = keyof typeof splitSuites;
const OTHER_FILE_MS = 1000;

export interface Shard {
  readonly files: ReadonlySet<string>;
  readonly otherFiles: ReadonlySet<string>;
  readonly arguments: readonly string[];
}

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

async function ignoredTests(directory: string): Promise<readonly string[]> {
  const config = Bun.file(path.join(directory, "bunfig.toml"));
  if (!(await config.exists())) return [];
  const { test } = Bun.TOML.parse(await config.text()) as {
    test?: { pathIgnorePatterns?: string[] };
  };
  return test?.pathIgnorePatterns ?? [];
}

export async function shardOf(
  root: string,
  suite: SplitSuite,
  index: number,
  count: number,
): Promise<Shard> {
  const { within, timings: timingsFile, ...split } = splitSuites[suite];
  const directory = path.join(root, split.directory);
  const ignored = ["**/node_modules/**", ...(await ignoredTests(directory))].map(
    (pattern) => new Bun.Glob(pattern),
  );
  const files = within
    .flatMap((parent) => [
      ...new Bun.Glob(
        `${parent}**/*{.test,_test,.spec,_spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`,
      ).scanSync({ cwd: directory }),
    ])
    .filter((file) => !ignored.some((glob) => glob.match(file)));
  const { files: timings }: { files: Record<string, number> } = await Bun.file(
    path.join(directory, timingsFile),
  ).json();
  const mine = splitFiles(files, timings, count)[index - 1];
  if (!mine?.length) throw new Error(`Shard ${index}/${count} of the ${suite} tests has no files.`);
  const taken = new Set(mine);
  return {
    files: new Set(mine.map((file) => path.join(directory, file))),
    otherFiles: new Set(
      files.filter((file) => !taken.has(file)).map((file) => path.join(directory, file)),
    ),
    arguments: [`--timings=${timingsFile}`, ...mine.map((file) => `./${file}`)],
  };
}
