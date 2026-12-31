import { expect, test } from "bun:test";
import path from "node:path";
import { suites } from "./test-run";

type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  strategy?: { matrix?: { shard?: number[] } };
  steps?: { run?: string }[];
};
const { jobs }: { jobs: Record<string, Job> } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "../.github/workflows/ci.yml")).text(),
);

function suitesRun(job: Job) {
  return (job.steps ?? [])
    .flatMap(({ run }) => run?.split("\n") ?? [])
    .flatMap((line) => {
      const match = /^bun run test(?: (\S+))?(?: --shard=.+)?$/.exec(line.trim());
      if (!match) return [];
      return match[1] === undefined ? [...suites] : [match[1]];
    });
}
const suiteJobs = Object.keys(jobs).filter((id) => suitesRun(jobs[id] ?? {}).length > 0);

test("CI runs every test suite exactly once, each in a job of its own", () => {
  const run = Object.values(jobs).flatMap(suitesRun);
  expect(run.toSorted()).toEqual([...suites].toSorted());
  expect(suiteJobs).toHaveLength(suites.length);
});

test("the Validate check waits for the static checks and every suite, even one that was skipped", () => {
  const gates = Object.values(jobs).filter((job) => job.name === "Validate");
  expect(gates).toHaveLength(1);
  const [gate] = gates;
  expect([gate?.needs ?? []].flat()).toEqual(
    expect.arrayContaining(["validate", "lint", ...suiteJobs]),
  );
  expect(gate?.if).toBe("always()");
});

test("CI runs every static check, in a job the Validate check waits for", () => {
  const run = [jobs.validate, jobs.lint]
    .flatMap((job) => job?.steps ?? [])
    .flatMap((step) => [...(step.run ?? "").matchAll(/"([^"]+)"/g)].map(([, command]) => command));
  expect(run.toSorted()).toEqual(
    [
      "bun run audit",
      "bun scripts/check-deploy-config.ts",
      "bun scripts/check-rule-table.ts",
      "bun scripts/knip-budget.ts",
      "bun scripts/lint-budget.ts",
      "bunx oxfmt --check .",
      "bunx turbo run check-types",
    ].toSorted(),
  );
});

test("CI runs every shard of a split suite, and nothing else splits one", () => {
  const split = Object.values(jobs).filter(({ steps }) =>
    steps?.some(({ run }) => run?.includes("--shard")),
  );
  expect(split.map((job) => job.steps?.at(-1)?.run)).toEqual([
    `bun run test web --shard=\${{ matrix.shard }}/\${{ strategy.job-total }}`,
  ]);
  for (const { strategy } of split) {
    const shards = strategy?.matrix?.shard ?? [];
    expect(Object.keys(strategy?.matrix ?? {})).toEqual(["shard"]);
    expect(shards).toEqual(shards.map((_, index) => index + 1));
  }
});
