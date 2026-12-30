import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

/** What `bun run test` runs. */
export const defaultSuites = ["web", "server", "db", "packages", "tooling"] as const;
/** The browser suite needs Playwright's Chromium, so it runs only when it is named. */
export const suites = [...defaultSuites, "browser"] as const;
export type Suite = (typeof suites)[number];
export interface TestRun {
  readonly reportFile: string;
  readonly suites: readonly Suite[];
  readonly reports: ReadonlyMap<string, string>;
}

/** The browser checks CI has time for. `bun run e2e` in `apps/web` runs them all. */
export const BROWSER_DIR = "apps/web/e2e";
export const BROWSER_FILES = ["page-audit.e2e.test.ts"] as const;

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
  selected: readonly Suite[] = defaultSuites,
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

export const SLOW_FILE_TIMINGS = "test/slow-files.json";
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
    path.join(web, SLOW_FILE_TIMINGS),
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
