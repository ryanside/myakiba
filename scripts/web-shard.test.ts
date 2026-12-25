import { expect, test } from "bun:test";
import path from "node:path";
import { splitFiles, webShard } from "./test-run";

const root = path.resolve(import.meta.dir, "..");

test("the shards run every web test file that git tracks, each once", async () => {
  const shards = await Promise.all([1, 2, 3, 4].map((index) => webShard(root, index, 4)));
  const run = shards.flatMap(({ files }) => [...files]).toSorted();
  const listed = Bun.spawnSync(["git", "ls-files", "--", "apps/web"], { cwd: root });
  const tracked = listed.stdout
    .toString()
    .split("\n")
    .filter(
      (file) =>
        /[._](test|spec)\.([cm]?[jt]s|[jt]sx)$/.test(file) && !file.startsWith("apps/web/e2e/"),
    )
    .map((file) => path.join(root, file));
  expect(tracked.length).toBeGreaterThan(200);
  expect(run).toEqual(expect.arrayContaining(tracked));
  expect(new Set(run).size).toBe(run.length);
  for (const { files, otherFiles } of shards) expect(files.size + otherFiles.size).toBe(run.length);
});

test("slow files go to different shards, whatever order the files are found in", () => {
  const timings = { "a.test.ts": 50_000, "b.test.ts": 40_000 };
  const files = ["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts"];
  const shards = splitFiles(files, timings, 2);
  expect(shards).toEqual([["a.test.ts"], ["b.test.ts", "c.test.ts", "d.test.ts"]]);
  expect(splitFiles(files.toReversed(), timings, 2)).toEqual(shards);
});
