import { expect, test } from "bun:test";
import path from "node:path";
import { shardOf, splitFiles, splitSuites } from "./test-run";

const root = path.resolve(import.meta.dir, "..");

const { jobs }: { jobs: Record<string, { strategy?: { matrix: { shard: number[] } } }> } =
  Bun.YAML.parse(await Bun.file(path.join(root, ".github/workflows/ci.yml")).text());

test.each([
  ["web", ["apps/web", ":!apps/web/e2e"], 200],
  ["server", ["apps/server"], 80],
  ["tooling", ["scripts", "tools/oxlint"], 30],
] as const)(
  "the shards run every %s test file that git tracks, each once",
  async (suite, paths, atLeast) => {
    const count = jobs[`test-${suite}`]?.strategy?.matrix.shard.length ?? 0;
    const shards = await Promise.all(
      Array.from({ length: count }, (_, index) => shardOf(root, suite, index + 1, count)),
    );
    const run = shards.flatMap(({ files }) => [...files]).toSorted();
    const listed = Bun.spawnSync(["git", "ls-files", "--", ...paths], { cwd: root });
    const tracked = listed.stdout
      .toString()
      .split("\n")
      // Bun also runs a file named x.TEST.ts, which the shards would miss.
      .filter((file) => /[._](test|spec)\.([cm]?[jt]s|[jt]sx)$/i.test(file))
      .map((file) => path.join(root, file));
    expect(tracked.length).toBeGreaterThan(atLeast);
    expect(run).toEqual(expect.arrayContaining(tracked));
    expect(new Set(run).size).toBe(run.length);
    for (const { files, otherFiles } of shards)
      expect(files.size + otherFiles.size).toBe(run.length);
  },
);

test("the test:tooling script, which knip reads, tests the same folders as bun run test", async () => {
  const { scripts } = await Bun.file(path.join(root, "package.json")).json();
  const folders = splitSuites.tooling.within.map((folder) => `./${folder}`);
  expect(scripts["test:tooling"]).toBe(`bun test --parallel=4 ${folders.join(" ")}`);
});

test("slow files go to different shards, whatever order the files are found in", () => {
  const timings = { "a.test.ts": 50_000, "b.test.ts": 40_000 };
  const files = ["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts"];
  const shards = splitFiles(files, timings, 2);
  expect(shards).toEqual([["a.test.ts"], ["b.test.ts", "c.test.ts", "d.test.ts"]]);
  expect(splitFiles(files.toReversed(), timings, 2)).toEqual(shards);
});
