import { expect, test } from "bun:test";
import path from "node:path";
import { suites } from "./test-run";

type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  strategy?: { matrix?: { shard?: number[] } };
  steps?: { run?: string; if?: string }[];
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

test("the Validate check waits for the static checks, the API comparison and every suite, even one that was skipped", () => {
  const gates = Object.values(jobs).filter((job) => job.name === "Validate");
  expect(gates).toHaveLength(1);
  const [gate] = gates;
  expect([gate?.needs ?? []].flat()).toEqual(
    expect.arrayContaining([
      "validate",
      "types-and-config",
      "api-round",
      "api-performance",
      ...suiteJobs,
    ]),
  );
  expect(gate?.if).toBe("always()");
});

test("CI runs both budgets as steps of their own, so an edited check script cannot skip them", () => {
  const steps = (jobs.validate?.steps ?? []).filter(({ run }) => run?.includes("-budget"));
  expect(steps.map(({ run, if: condition }) => ({ run: run?.trim(), condition }))).toEqual([
    { run: "bun scripts/lint-budget.ts", condition: undefined },
    // Without a condition, a lint failure would hide a knip failure.
    { run: "bun scripts/knip-budget.ts", condition: `\${{ !cancelled() }}` },
  ]);
});

test("CI runs every other static check at once", () => {
  const run = (jobs["types-and-config"]?.steps ?? []).flatMap((step) =>
    [...(step.run ?? "").matchAll(/"([^"]+)"/g)].map(([, command]) => command),
  );
  expect(run.toSorted()).toEqual([
    "bun run audit",
    "bun scripts/check-deploy-config.ts",
    "bun scripts/check-rule-table.ts",
    "bunx oxfmt --check .",
    "bunx turbo run check-types",
  ]);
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
