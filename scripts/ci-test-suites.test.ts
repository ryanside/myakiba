import { expect, test } from "bun:test";
import path from "node:path";
import { splitSuites, suites } from "./test-run";

type Step = {
  name?: string;
  uses?: string;
  id?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, string | number | boolean>;
};
type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  strategy?: { matrix?: { shard?: number[]; round?: number[] } };
  outputs?: Record<string, string>;
  steps?: Step[];
};
const workflow: { jobs: Record<string, Job> } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "../.github/workflows/ci.yml")).text(),
);
const { jobs } = workflow;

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

test("no job or step may fail and still pass, or run in another shell that hides a failure", () => {
  const parts = [workflow, ...Object.values(jobs).flatMap((job) => [job, ...(job.steps ?? [])])];
  for (const setting of ["continue-on-error", "defaults", "shell"])
    expect(parts.filter((part) => setting in part)).toEqual([]);
});

test("a suite's step runs that suite and nothing else, and is never skipped", () => {
  for (const id of suiteJobs) {
    expect(jobs[id]?.if).toBeUndefined();
    const step = jobs[id]?.steps?.find((each) => suitesRun({ steps: [each] }).length > 0) ?? {};
    expect(Object.keys(step).filter((key) => key !== "env")).toEqual(["name", "run"]);
    expect(step.run?.trim()).not.toContain("\n");
  }
});

test("every suite's job then repeats the test files that the PR changes, compared with its base", () => {
  for (const id of suiteJobs) {
    const steps = jobs[id]?.steps ?? [];
    const { run, if: condition } = steps.at(-1) ?? {};
    const [suite = ""] = suitesRun(jobs[id] ?? {});
    const shard = jobs[id]?.strategy?.matrix?.shard
      ? ` --shard=\${{ matrix.shard }}/\${{ strategy.job-total }}`
      : "";
    // Its time does not count in the job's budget, so it does nothing else.
    expect(run).toBe(`bun scripts/repeat-changed-tests.ts ${suite} HEAD^1${shard}`);
    expect(condition).toBeUndefined();
    // The base is the merge commit's first parent, which a depth of 1 leaves out.
    expect(steps[0]?.with?.["fetch-depth"]).toBe(2);
  }
});

test("the Validate check waits for every other job, even one that was skipped, and checks how long each took", () => {
  const gates = Object.values(jobs).filter((job) => job.name === "Validate");
  expect(gates).toHaveLength(1);
  const [gate] = gates;
  const others = Object.keys(jobs).filter((id) => jobs[id] !== gate);
  expect(others).toEqual(
    expect.arrayContaining([
      "validate",
      "types-and-config",
      "api-round",
      "api-performance",
      ...suiteJobs,
    ]),
  );
  expect([gate?.needs ?? []].flat().toSorted()).toEqual(others.toSorted());
  expect(gate?.if).toBe("always()");
  expect(gate?.permissions).toEqual({ contents: "read", actions: "read" });
  expect(gate?.steps?.[1]?.uses).toStartWith("actions/checkout@");
  expect(gate?.steps?.map(({ uses: _uses, ...step }) => step)).toEqual([
    {
      name: "Require every check to pass",
      env: { NEEDS: `\${{ toJSON(needs) }}` },
      run: `jq -r 'to_entries[] | "\\(.key): \\(.value.result)"' <<< "$NEEDS"
jq -e 'all(.[]; .result == "success")' <<< "$NEEDS" > /dev/null
`,
    },
    { name: "Check out the time budgets", with: { "sparse-checkout": "scripts" } },
    {
      name: "Compare each job's time with its budget",
      env: { GH_TOKEN: `\${{ github.token }}` },
      run: "bash scripts/job-times.sh",
    },
  ]);
});

test("the API comparison measures three rounds, and its judge gets each of them once", () => {
  const { "api-round": measure, "api-performance": judge } = jobs;
  expect(measure?.strategy?.matrix).toEqual({ round: [1, 2, 3] });
  expect(measure?.outputs).toEqual({
    approved: `\${{ steps.approval.outputs.approved }}`,
    "round-1": `\${{ steps.compare.outputs.round-1 }}`,
    "round-2": `\${{ steps.compare.outputs.round-2 }}`,
    "round-3": `\${{ steps.compare.outputs.round-3 }}`,
  });
  expect(measure?.steps?.at(-1)).toEqual({
    name: "Compare the answers and measure the latency",
    id: "compare",
    if: "steps.approval.outputs.approved != 'true'",
    run: `bun scripts/perf.ts round .perf/base-checkout \${{ matrix.round }}`,
  });
  expect(judge?.needs).toBe("api-round");
  expect([measure?.if, judge?.if]).toEqual([undefined, undefined]);
  expect(judge?.steps?.at(-1)).toEqual({
    name: "Judge the latency of the three rounds",
    if: "needs.api-round.outputs.approved != 'true'",
    run: 'bun scripts/perf.ts judge <<< "[$ROUND_1, $ROUND_2, $ROUND_3]"',
    env: {
      ROUND_1: `\${{ needs.api-round.outputs.round-1 }}`,
      ROUND_2: `\${{ needs.api-round.outputs.round-2 }}`,
      ROUND_3: `\${{ needs.api-round.outputs.round-3 }}`,
    },
  });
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
  const steps = jobs["types-and-config"]?.steps ?? [];
  expect(steps.filter((step) => "if" in step)).toEqual([]);
  const run = steps.flatMap((step) =>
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
      `bun scripts/repeat-changed-tests.ts ${suite} HEAD^1 ${shard}`,
    ]),
  );
  for (const { strategy } of split) {
    const shards = strategy?.matrix?.shard ?? [];
    expect(Object.keys(strategy?.matrix ?? {})).toEqual(["shard"]);
    expect(shards).toEqual(shards.map((_, index) => index + 1));
  }
});
