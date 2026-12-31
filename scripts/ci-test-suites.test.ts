import { expect, test } from "bun:test";
import path from "node:path";
import { splitSuites, suites } from "./test-run";

type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  strategy?: { matrix?: { shard?: number[] } };
  "continue-on-error"?: boolean | string;
  steps?: {
    run?: string;
    if?: string;
    with?: Record<string, string | number | boolean>;
    "continue-on-error"?: boolean | string;
  }[];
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

test("no failed check passes for a green one, and no test step is skipped", () => {
  for (const [id, job] of Object.entries(jobs)) {
    const parts = [job, ...(job.steps ?? [])];
    expect([id, ...parts.filter((part) => "continue-on-error" in part)]).toEqual([id]);
  }
  for (const id of suiteJobs) {
    const testSteps = (jobs[id]?.steps ?? []).filter((step) => suitesRun({ steps: [step] }).length);
    expect([id, jobs[id]?.if, ...testSteps.map((step) => step.if)]).toEqual([
      id,
      undefined,
      undefined,
    ]);
  }
});

test("every suite's job then repeats the tests that the PR adds, compared with its base", () => {
  for (const id of suiteJobs) {
    const steps = jobs[id]?.steps ?? [];
    const { run, if: condition } = steps.at(-1) ?? {};
    const [suite = ""] = suitesRun(jobs[id] ?? {});
    expect(run).toStartWith(`bun scripts/repeat-new-tests.ts ${suite} HEAD^1`);
    expect(condition).toBeUndefined();
    // The base is the merge commit's first parent, which a depth of 1 leaves out.
    expect(steps[0]?.with?.["fetch-depth"]).toBe(2);
  }
});

test("the Validate check waits for the static checks and every suite, even one that was skipped", () => {
  const gates = Object.values(jobs).filter((job) => job.name === "Validate");
  expect(gates).toHaveLength(1);
  const [gate] = gates;
  expect([gate?.needs ?? []].flat()).toEqual(
    expect.arrayContaining(["validate", "types-and-config", ...suiteJobs]),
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
  const shard = `--shard=\${{ matrix.shard }}/\${{ strategy.job-total }}`;
  expect(split.map((job) => job.steps?.slice(-2).map(({ run }) => run))).toEqual(
    Object.keys(splitSuites).map((suite) => [
      `bun run test ${suite} ${shard}`,
      `bun scripts/repeat-new-tests.ts ${suite} HEAD^1 ${shard}`,
    ]),
  );
  for (const { strategy } of split) {
    const shards = strategy?.matrix?.shard ?? [];
    expect(Object.keys(strategy?.matrix ?? {})).toEqual(["shard"]);
    expect(shards).toEqual(shards.map((_, index) => index + 1));
  }
});
