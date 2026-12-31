import { afterAll, expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import budgets from "./job-times.json";

type Step = { name: string; seconds: number };
type Job = { name: string; steps: Step[]; running?: boolean; conclusion?: string | null };

const REPEAT = "Run changed tests ten times in random order";
const workflow: {
  jobs: Record<string, { name: string; steps: { name: string; uses?: string }[] }>;
} = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "../.github/workflows/ci.yml")).text(),
);
const jobNames = Object.values(workflow.jobs).map(({ name }) => name.replace(/ \$\{\{.*$/u, ""));

const bin = await mkdtemp(path.join(tmpdir(), "job-times-"));
afterAll(() => rm(bin, { recursive: true, force: true }));
// Answers like GitHub: the pages of answers.json, one answer per call, and the last one again after that. It answers
// only the exact request for every page of this run's jobs.
const REQUEST = "api --paginate --slurp repos/owner/repo/actions/runs/1/jobs?per_page=100";
await Bun.write(
  path.join(bin, "gh"),
  `#!/usr/bin/env bash
[ "$*" = "${REQUEST}" ] || { echo "unexpected request: $*" >&2; exit 1; }
[ -s "$ANSWERS" ] || exit 0
calls=$(cat "$ANSWERS.calls" 2>/dev/null || echo 0)
echo $((calls + 1)) > "$ANSWERS.calls"
jq --argjson call "$calls" '.[[$call, length - 1] | min]' "$ANSWERS"
`,
);
// The script waits a second between two questions. The tests do not.
await Bun.write(path.join(bin, "sleep"), "#!/usr/bin/env bash\n");
for (const command of ["gh", "sleep"]) await chmod(path.join(bin, command), 0o755);

const at = (seconds: number) => new Date(seconds * 1000).toISOString().replace(".000", "");
function asGitHubListsIt({ name, steps, running, conclusion = "success" }: Job) {
  let now = 0;
  const listed = steps.map((step) => ({
    name: step.name,
    conclusion: "success",
    started_at: at(now),
    completed_at: at((now += step.seconds)),
  }));
  return {
    name,
    conclusion: running ? null : conclusion,
    started_at: at(0),
    completed_at: running ? null : at(now),
    steps: [
      ...listed,
      ...(running
        ? []
        : [
            {
              name: "Complete job",
              conclusion: "success",
              started_at: at(now),
              completed_at: at(now),
            },
          ]),
      { name: "Skipped", conclusion: "skipped", started_at: at(0), completed_at: at(9000) },
    ],
  };
}

// The check itself is still running when it asks.
const everyJob: Job[] = [
  { name: "Validate", steps: [], running: true },
  ...Object.keys(budgets).map((name) => ({
    name: name === "Test web" ? "Test web 1" : name,
    steps: [{ name: "Work", seconds: 5 }],
  })),
];
const withJob = (job: Job) => [...everyJob, job];

let runs = 0;
const check = (...answers: Job[][]) =>
  checkPages(
    answers.map((jobs) => [{ total_count: jobs.length, jobs: jobs.map(asGitHubListsIt) }]),
  );
type Page = { total_count?: number; jobs: ReturnType<typeof asGitHubListsIt>[] };
async function checkPages(answers: Page[][] | "nothing", request = "1") {
  const file = path.join(bin, `answers-${(runs += 1)}.json`);
  await Bun.write(file, answers === "nothing" ? "" : JSON.stringify(answers));
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    ["bash", path.join(import.meta.dir, "job-times.sh")],
    {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        ANSWERS: file,
        GITHUB_REPOSITORY: "owner/repo",
        GITHUB_RUN_ID: request,
      },
    },
  );
  return { exitCode, output: `${stdout}${stderr}` };
}

test("every job of CI except the check itself has a time budget", () => {
  expect(Object.keys(budgets).toSorted()).toEqual(
    jobNames.filter((name) => name !== "Validate").toSorted(),
  );
});

test("every budget is a number of seconds", () => {
  // jq ranks every number below a string, so a budget written as text would never be exceeded.
  expect(
    Object.values(budgets).filter((budget) => !Number.isInteger(budget) || budget <= 0),
  ).toEqual([]);
});

test("a run whose jobs all keep to their budgets passes", async () => {
  const { exitCode, output } = await check(everyJob);
  expect(output).not.toContain("FAILED");
  expect(exitCode).toBe(0);
});

test("a job over its budget fails, and the message names the job, the budget and the slowest steps", async () => {
  const budget = budgets["Test web"];
  const { exitCode, output } = await check(
    withJob({
      name: "Test web 2",
      steps: [
        { name: "Install dependencies", seconds: 3 },
        { name: "Test", seconds: budget - 2 },
      ],
    }),
  );
  expect(output).toContain(
    `Test web 2 took ${budget + 1} s, over its budget of ${budget} s in scripts/job-times.json. Slowest steps: Test ${budget - 2} s, Install dependencies 3 s.`,
  );
  expect(exitCode).toBe(1);
});

test("a job that takes exactly its budget passes", async () => {
  const steps = [{ name: "Test", seconds: budgets["Test web"] }];
  const { exitCode } = await check(withJob({ name: "Test web 2", steps }));
  expect(exitCode).toBe(0);
});

test("only GitHub's own steps and the repeats of a suite do not count, whatever job they are in", async () => {
  const steps = Object.values(workflow.jobs)
    .filter(({ name }) => name !== "Validate")
    .flatMap(({ name, steps: all }) =>
      all.map((step) => ({
        name: step.name,
        free:
          /^(?:actions\/(?:checkout|setup-node)|oven-sh\/setup-bun)@/u.test(step.uses ?? "") ||
          (name.startsWith("Test ") && step === all.at(-1)),
      })),
    );
  const everyStep = [
    ...steps,
    { name: "Set up job", free: true },
    { name: "Complete job", free: true },
    { name: "Post Set up Bun", free: true },
    { name: "Post the results", free: false },
  ];
  const { output } = await check([
    ...everyJob,
    ...everyStep.map(({ name }, i) => ({
      name: `Test web ${i + 2}`,
      steps: [{ name, seconds: 500 }],
    })),
  ]);
  const wrong = everyStep.filter(
    ({ free }, i) => !output.includes(`${free ? "ok    " : "FAILED"} Test web ${i + 2}: `),
  );
  expect(wrong).toEqual([]);
  expect(steps.filter(({ name }) => name === REPEAT).length).toBeGreaterThan(0);
});

test("the time of the steps that do not count is shown", async () => {
  const steps = [
    { name: "Check out repository", seconds: 146 },
    { name: "Test", seconds: 10 },
    { name: REPEAT, seconds: 70 },
  ];
  const { exitCode, output } = await check(withJob({ name: "Test web 2", steps }));
  expect(output).toContain(
    `Test web 2: 10 s of ${budgets["Test web"]} s, plus 146 s of GitHub's own steps and 70 s of repeated tests`,
  );
  expect(exitCode).toBe(0);
});

test("a finished job whose steps GitHub does not list fails", async () => {
  const jobs = everyJob.map(asGitHubListsIt).map((job) => ({ ...job, steps: [] }));
  const { exitCode, output } = await checkPages([[{ total_count: jobs.length, jobs }]]);
  expect(output).toContain("GitHub still lists these jobs as running: Static checks");
  expect(exitCode).toBe(1);
});

test("a finished job with a step that has no end fails", async () => {
  const pages = [{ total_count: everyJob.length, jobs: everyJob.map(asGitHubListsIt) }];
  pages[0]?.jobs.at(-1)?.steps.push({
    name: "Test",
    conclusion: "success",
    started_at: at(0),
    completed_at: null,
  });
  const { exitCode } = await checkPages([pages]);
  expect(exitCode).not.toBe(0);
});

test("a budget whose job is gone fails", async () => {
  const { exitCode, output } = await check(everyJob.filter(({ name }) => name !== "Test db"));
  expect(output).toContain("No job is named Test db.");
  expect(exitCode).toBe(1);
});

test("a job GitHub still lists as running is measured once it has finished, up to 25 seconds later", async () => {
  const slow = { name: "Test db", steps: [{ name: "Test", seconds: 999 }] };
  const others = everyJob.filter(({ name }) => name !== "Test db");
  const { exitCode, output } = await check(
    ...Array.from({ length: 25 }, () => [...others, { ...slow, running: true }]),
    [...others, slow],
  );
  expect(output).toContain("Test db took 999 s");
  expect(exitCode).toBe(1);
});

test("a shard GitHub never lists as finished fails", async () => {
  const { exitCode, output } = await check(
    withJob({ name: "Test web 2", steps: [{ name: "Test", seconds: 5 }], running: true }),
  );
  expect(output).toContain("GitHub still lists these jobs as running: Test web 2");
  expect(exitCode).toBe(1);
});

test("a slow job fails when GitHub lists no result for it", async () => {
  const steps = [{ name: "Test", seconds: 999 }];
  const { exitCode, output } = await check(
    withJob({ name: "Test web 2", steps, conclusion: null }),
  );
  expect(output).toContain("Test web 2 took 999 s");
  expect(exitCode).toBe(1);
});

test("the jobs of every page are measured", async () => {
  const slow = asGitHubListsIt({ name: "Test web 2", steps: [{ name: "Test", seconds: 999 }] });
  const total_count = everyJob.length + 1;
  const { exitCode, output } = await checkPages([
    [
      { total_count, jobs: everyJob.map(asGitHubListsIt) },
      { total_count, jobs: [slow] },
    ],
  ]);
  expect(output).toContain("Test web 2 took 999 s");
  expect(exitCode).toBe(1);
});

test("a list that lacks a shard fails", async () => {
  const jobs = everyJob.map(asGitHubListsIt);
  const { exitCode, output } = await checkPages([[{ total_count: jobs.length + 1, jobs }]]);
  expect(output).toContain(`GitHub listed ${jobs.length} of this run's ${jobs.length + 1} jobs`);
  expect(exitCode).toBe(1);
  const withoutTotal = await checkPages([[{ jobs }]]);
  expect(withoutTotal.exitCode).toBe(1);
});

test("every step counts, not only the slowest", async () => {
  const steps = Array.from({ length: 10 }, (_, i) => ({ name: `Part ${i}`, seconds: 10 }));
  const { exitCode, output } = await check(withJob({ name: "Test web 2", steps }));
  expect(output).toContain("Test web 2 took 100 s");
  expect(exitCode).toBe(1);
});

test("an empty answer and a request that fails both fail", async () => {
  const empty = await checkPages("nothing");
  expect(empty.exitCode).not.toBe(0);
  const { exitCode, output } = await checkPages([[]], "2");
  expect(output).toContain("unexpected request");
  expect(exitCode).not.toBe(0);
});
