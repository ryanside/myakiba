/**
 * Puts bugs this repo once fixed back into today's code, one at a time, and reports which checks
 * go red. A bug is `<id>.patch`, which brings it back, beside `<id>.json`, which describes it.
 *
 *   bun scripts/replay-bugs.ts score [options] [id...]     run all that CI runs until one goes red,
 *                                                          but the image smoke and the API answers,
 *                                                          if all of that passes without a bug
 *   bun scripts/replay-bugs.ts recorded [options] [id...]  run only the check each bug's `caughtBy` names,
 *                                                          if that check passes without the bug
 *
 *   --bugs=DIR   the bugs, `bugs` by default
 *   --out=FILE   write each verdict here as one JSON line, and skip bugs already in it
 *   --lanes=N    bugs replayed at once
 *   --counts     print only counts, for a set of bugs nobody may see
 *
 * A check counts as red only when it is red again on a second run, a test's file on its own.
 */
import { $ } from "bun";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { appendFile, mkdtemp, readdir } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { BROWSER_DIR, webShard } from "./test-run";

const STATIC = {
  deploy: ["bun", "scripts/check-deploy-config.ts"],
  rules: ["bun", "scripts/check-rule-table.ts"],
  lint: ["bun", "scripts/lint-budget.ts"],
  knip: ["bun", "scripts/knip-budget.ts"],
  audit: ["bun", "run", "audit"],
  types: ["bunx", "turbo", "run", "check-types"],
  image: ["bash", "scripts/image-smoke.sh", "server"],
} as const;
const SUITES = ["tooling", "packages", "db", "server", "browser", "web"] as const;
const FORMAT = ["bunx", "oxfmt", "--check", "."];

type StaticCheck = keyof typeof STATIC;
type Suite = (typeof SUITES)[number];
/** They share the machine with nothing else: a page waits for a frame, and the web suite is slow. */
const RUN_ALONE = new Set<Suite>(["browser", "web"]);
type CaughtBy = { check: StaticCheck } | { check: Suite; files: string[] };
type Bug = {
  fix: string;
  status: string;
  caughtBy?: CaughtBy | null;
};
type Verdict = {
  id: string;
  verdict: "caught" | "missed" | "stale" | "unformatted" | "unproven";
  caughtBy?: CaughtBy;
  tests?: string[];
  output?: string;
  byLeftoversOnly?: true;
};
type Replay = { id: string; patch: string; bug: Bug };

const root = path.resolve(import.meta.dir, "..");
const [mode, ...rest] = process.argv.slice(2);
if (mode !== "score" && mode !== "recorded") throw new Error("see the top of this file");
const option = (name: string) =>
  rest.find((argument) => argument.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = rest.filter((argument) => !argument.startsWith("--"));
const bugsDir = path.resolve(option("bugs") ?? path.join(root, "bugs"));
const out = option("out");
const lanes = Number(option("lanes") ?? Math.max(1, Math.floor(availableParallelism() / 4)));
if (!Number.isInteger(lanes) || lanes < 1) throw new Error("--lanes takes a number above 0");
const countsOnly = rest.includes("--counts");

// bun test prints passing tests only when AGENT, CLAUDECODE and REPL_ID are unset.
const env = {
  ...process.env,
  AGENT: undefined,
  CLAUDECODE: undefined,
  REPL_ID: undefined,
  CI: "true",
  HUSKY: "0",
  TEST_WORKERS: "3",
};

// Five times what the slowest suite takes, so only a bug that hangs a test gets this far.
const HANGS_AFTER_MS = 240_000;

const running = new Set<number>();
for (const signal of ["SIGHUP", "SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    for (const pid of running) {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        // It exited between the signal and this line.
      }
    }
    removeCheckouts();
    process.exit(1);
  });
}

async function run(command: readonly string[], cwd: string) {
  const child = Bun.spawn([...command], {
    cwd,
    env,
    detached: true,
    stdout: "pipe",
    stderr: "pipe",
  });
  running.add(child.pid);
  let hung = false;
  const limit = setTimeout(() => {
    hung = true;
    process.kill(-child.pid, "SIGKILL");
  }, HANGS_AFTER_MS);
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  running.delete(child.pid);
  clearTimeout(limit);
  const output = `${stdout}${stderr}${hung ? `\nstopped after ${HANGS_AFTER_MS} ms` : ""}`;
  return { green: code === 0, output };
}

const lastLines = (output: string) => output.trimEnd().split("\n").slice(-25).join("\n");

/** Bun prints a file's path, then its results; Turbo puts the package and task before each line. */
function failures(output: string) {
  const files = new Map<string, string[]>();
  let file = "";
  for (const raw of output.split("\n")) {
    const line = raw.replace(/^\S+:test: /, "");
    file = /^(\S+\.test\.[cm]?[jt]sx?):$/.exec(line)?.[1] ?? file;
    const name = /^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/.exec(line)?.[1];
    if (name) {
      const owner = /^(\S+):test: /.exec(raw)?.[1] ?? "";
      const key = `${owner}\t${file}`;
      files.set(key, [...(files.get(key) ?? []), name]);
    }
  }
  return files;
}

const packageDirs = new Map<string, string>();
const manifests = await $`git ls-files package.json apps/*/package.json packages/*/package.json`
  .cwd(root)
  .text();
for (const manifest of manifests.trim().split("\n")) {
  const { name }: { name: string } = await Bun.file(path.join(root, manifest)).json();
  packageDirs.set(name, path.dirname(manifest));
}

async function runTests(checkout: string, dir: string, args: readonly string[]) {
  const { scripts }: { scripts: { test?: string } } = await Bun.file(
    path.join(checkout, dir, "package.json"),
  ).json();
  // apps/extension names its folder in the command, so its own path has to come instead.
  const command = dir === "." ? "bun test" : (scripts.test ?? "bun test").replace(/ lib\/$/, "");
  return run(["sh", "-c", `${command} "$@"`, "sh", ...args], path.join(checkout, dir));
}

function runTestFile(checkout: string, file: string) {
  if (file.startsWith(`${BROWSER_DIR}/`))
    return run(["bun", "test", `./${path.basename(file)}`], path.join(checkout, BROWSER_DIR));
  const [dir = "."] = [...packageDirs.values()]
    .filter((candidate) => candidate !== "." && file.startsWith(`${candidate}/`))
    .toSorted((a, b) => b.length - a.length);
  return runTests(checkout, dir, [`./${path.relative(dir, file)}`]);
}

type Failed = { file: string; tests: string[] };

async function confirm(checkout: string, suite: Suite, failed: readonly Failed[]) {
  const confirmed: Failed[] = [];
  let output = "";
  for (const entry of failed) {
    const again = await runTestFile(checkout, entry.file);
    if (again.green) continue;
    confirmed.push(entry);
    output ||= lastLines(again.output);
  }
  if (confirmed.length === 0) return;
  return {
    id: "",
    verdict: "caught",
    caughtBy: { check: suite, files: confirmed.map(({ file }) => file) },
    tests: confirmed.flatMap(({ tests }) => tests),
    output,
  } satisfies Verdict;
}

/** Runs tests, and runs what is red again on its own. `dir` is the package the tests are in. */
async function redTests(
  checkout: string,
  suite: Suite,
  runThem: () => ReturnType<typeof run>,
  dir?: string,
): Promise<{ verdict?: Verdict; green: string[] }> {
  const first = await runThem();
  if (first.green) {
    const files = [...first.output.matchAll(/^(\S+\.test\.[cm]?[jt]sx?):$/gm)].map(
      ([, file]) => file ?? "",
    );
    return { green: files };
  }
  const located = (output: string) =>
    [...failures(output)].map(([key, tests]) => {
      const [owner = "", file = ""] = key.split("\t");
      return { file: path.join(dir ?? packageDirs.get(owner) ?? ".", file), tests };
    });
  const failed = located(first.output);
  if (failed.length > 0) return { verdict: await confirm(checkout, suite, failed), green: [] };
  // Tests can also go red with none failed: a hang, or an error outside the tests.
  const again = await runThem();
  if (again.green || failures(again.output).size > 0) return { green: [] };
  const output = lastLines(again.output);
  const caughtBy = { check: suite, files: [] };
  return { verdict: { id: "", verdict: "caught", caughtBy, output }, green: [] };
}

async function redInSuite(checkout: string, suite: Suite) {
  const { verdict } = await redTests(
    checkout,
    suite,
    () => run(["bun", "run", "test", suite], checkout),
    suite === "browser" ? BROWSER_DIR : undefined,
  );
  return verdict;
}

const SUITE_OF_DIR = new Map<string, Suite>([
  ["apps/web", "web"],
  ["apps/server", "server"],
  ["packages/db", "db"],
]);

/** A patch can trip these by how it is written, whatever the bug does. */
const LEFTOVERS = ["lint", "knip", "rules"] as const;

/** The tests likeliest to go red first: those that name a changed file, then all it can reach. */
async function redNearby(checkout: string): Promise<{ verdict?: Verdict; green: string[] }> {
  const green: string[] = [];
  const diff = await $`git diff --name-only HEAD`.cwd(checkout).text();
  const changed = diff.trim().split("\n");
  for (const dir of packageDirs.values()) {
    const own = changed.filter((file) => dir !== "." && file.startsWith(`${dir}/`));
    if (own.length === 0) continue;
    const names = own.map((file) => path.basename(file).replace(/\.\w+$/, ""));
    const patterns = names.flatMap((name) => ["-e", `/${name}"`]);
    const naming =
      await $`git grep -lF ${patterns} -- ${`${dir}/**/*.test.ts`} ${`${dir}/**/*.test.tsx`}`
        .cwd(checkout)
        .nothrow()
        .text();
    const files = naming.split("\n").filter((file) => file && !file.includes("/e2e/"));
    const near = files.map((file) => `./${path.relative(dir, file)}`);
    for (const args of [near, ["--changed"]]) {
      if (args.length === 0) continue;
      const found = await redTests(
        checkout,
        SUITE_OF_DIR.get(dir) ?? "packages",
        () => runTests(checkout, dir, ["--bail=1", ...args]),
        dir,
      );
      if (found.verdict) return found;
      if (dir === "apps/web") green.push(...found.green);
    }
  }
  return { green };
}

/** The web suite without the files that have already passed on this bug, since it is the slowest. */
async function redInRestOfWeb(checkout: string, passed: readonly string[]) {
  const { files } = await webShard(checkout, 1, 1);
  const dir = path.join(checkout, "apps/web");
  const others = [...files]
    .map((file) => path.relative(dir, file))
    .filter((file) => !passed.includes(file))
    .map((file) => `./${file}`);
  if (others.length === 0) return;
  const { verdict } = await redTests(
    checkout,
    "web",
    () => runTests(checkout, "apps/web", others),
    "apps/web",
  );
  return verdict;
}

/** Runs a check that is red once more, since one that was killed or cut off shows no bug. */
async function runTwiceIfRed(runIt: () => ReturnType<typeof run>) {
  const first = await runIt();
  return first.green ? first : await runIt();
}

async function redStatic(
  checkout: string,
  checks: readonly StaticCheck[],
): Promise<Verdict | undefined> {
  const results = await Promise.all(
    checks.map((check) => runTwiceIfRed(() => run(STATIC[check], checkout))),
  );
  const at = results.findIndex(({ green }) => !green);
  const check = checks[at];
  if (!check) return undefined;
  return {
    id: "",
    verdict: "caught",
    caughtBy: { check },
    output: lastLines(results[at]?.output ?? ""),
  };
}

/** The checks in the order likeliest to go red soonest. A miss has run all of them. */
async function score(checkout: string, installs: boolean): Promise<Verdict> {
  const format = await run(FORMAT, checkout);
  if (!format.green) return { id: "", verdict: "unformatted", output: lastLines(format.output) };
  // The audit asks a registry, and its answer depends on nothing but the installed packages.
  const surest = await redStatic(checkout, [
    "deploy",
    "types",
    ...(installs ? ["audit" as const] : []),
  ]);
  if (surest) return surest;
  const nearby = await redNearby(checkout);
  if (nearby.verdict) return nearby.verdict;
  const [leftover, ...light] = await Promise.all([
    redStatic(checkout, LEFTOVERS),
    ...SUITES.filter((suite) => !RUN_ALONE.has(suite)).map((suite) => redInSuite(checkout, suite)),
  ]);
  const tested =
    light.find(Boolean) ??
    (await redInSuite(checkout, "browser")) ??
    (await redInRestOfWeb(checkout, nearby.green));
  if (tested) return tested;
  // No test saw what the bug does, so a person has to read why this check went red.
  return leftover ? { ...leftover, byLeftoversOnly: true } : { id: "", verdict: "missed" };
}

/** What a bug's `caughtBy` names: one static check, or each of its test files. */
const recordedChecks = (caughtBy: CaughtBy): readonly string[] =>
  "files" in caughtBy ? caughtBy.files : [caughtBy.check];

const isStatic = (check: string): check is StaticCheck => Object.hasOwn(STATIC, check);

const runRecorded = (checkout: string, check: string) =>
  isStatic(check) ? run(STATIC[check], checkout) : runTestFile(checkout, check);

async function checkRecorded(checkout: string, { caughtBy }: Bug): Promise<Verdict> {
  if (!caughtBy) throw new Error("a bug with no caughtBy has no check to run");
  const checks = recordedChecks(caughtBy);
  if (checks.some((check) => redWithoutBug.has(check)))
    return { id: "", verdict: "unproven", caughtBy };
  for (const check of checks) {
    if (!isStatic(check) && !existsSync(path.join(checkout, check))) continue;
    const { green } = await runTwiceIfRed(() => runRecorded(checkout, check));
    if (!green) return { id: "", verdict: "caught", caughtBy };
  }
  return { id: "", verdict: "missed", caughtBy };
}

const done = new Set<string>();
if (out && existsSync(out)) {
  const written = await Bun.file(out).text();
  for (const [, id] of written.matchAll(/^\{"id":"([^"]+)"/gm)) if (id) done.add(id);
}
const queue: Replay[] = [];
const described = await readdir(bugsDir);
for (const file of described.filter((name) => name.endsWith(".json")).toSorted()) {
  const id = file.slice(0, -5);
  if (done.has(id) || (only.length > 0 && !only.includes(id))) continue;
  const bug: Bug = await Bun.file(path.join(bugsDir, file)).json();
  if (bug.status !== "replayable" || (mode === "recorded" && !bug.caughtBy)) continue;
  queue.push({ id, bug, patch: path.join(bugsDir, `${id}.patch`) });
}
const total = queue.length;
if (total === 0) throw new Error(`no bug to replay in ${bugsDir}`);

/** A check that is red with no bug in the code would count every one of its bugs as caught. */
const recorded = queue.flatMap(({ bug }) => (bug.caughtBy ? recordedChecks(bug.caughtBy) : []));
const unproven = mode === "recorded" ? [...new Set(recorded)] : [];
const redWithoutBug = new Map<string, string>();

const verdicts: Verdict[] = [];
const labDir = await mkdtemp(path.join(tmpdir(), "myakiba-bugs-"));
const head = await $`git rev-parse HEAD`.cwd(root).text();
const revision = head.trim();

function removeCheckouts() {
  for (const name of readdirSync(labDir))
    Bun.spawnSync(["git", "worktree", "remove", "--force", path.join(labDir, name)], { cwd: root });
  rmSync(labDir, { recursive: true, force: true });
}

const checkoutOf = (index: number) => path.join(labDir, String(index));

async function proveChecks(index: number) {
  const checkout = checkoutOf(index);
  await $`bun install --frozen-lockfile`.cwd(checkout).env(env).quiet();
  for (let check = unproven.pop(); check; check = unproven.pop()) {
    const { green, output } = await runRecorded(checkout, check);
    if (!green) redWithoutBug.set(check, lastLines(output));
  }
}

/** What `score` runs has to pass without a bug, or each bug would count as caught by it. */
async function proveScore(checkout: string) {
  const checks = ["deploy", "types", "audit", ...LEFTOVERS] as const;
  const inOrder = [
    () => redStatic(checkout, checks),
    ...SUITES.map((suite) => () => redInSuite(checkout, suite)),
  ];
  for (const redIn of inOrder) {
    const red = await redIn();
    if (red)
      throw new Error(
        `${red.caughtBy?.check} is red with no bug in the code, so no bug can be scored:\n${red.output}`,
      );
  }
}

async function replayBugs(index: number) {
  const checkout = checkoutOf(index);
  for (let replay = queue.shift(); replay; replay = queue.shift()) {
    await $`git reset --quiet --hard ${revision} && git clean -fdq`.cwd(checkout).quiet();
    const applied = await run(["git", "apply", "--3way", replay.patch], checkout);
    const patched = await Bun.file(replay.patch).text();
    const installs = /^\+\+\+ b\/(?:bun\.lock|(?:.*\/)?package\.json)$/m.test(patched);
    if (installs) await run(["bun", "install"], checkout);
    const result: Verdict = applied.green
      ? await (mode === "score" ? score(checkout, installs) : checkRecorded(checkout, replay.bug))
      : { id: "", verdict: "stale", output: lastLines(applied.output) };
    const verdict = { ...result, id: replay.id };
    verdicts.push(verdict);
    if (out) await appendFile(out, `${JSON.stringify(verdict)}\n`);
    if (installs) {
      await $`git reset --quiet --hard ${revision}`.cwd(checkout).quiet();
      await run(["bun", "install", "--frozen-lockfile"], checkout);
    }
    if (countsOnly) continue;
    const by = verdict.caughtBy
      ? `${verdict.caughtBy.check} ${"files" in verdict.caughtBy ? verdict.caughtBy.files.join(" ") : ""}`
      : "";
    const doubt = verdict.byLeftoversOnly ? "(read why)" : "";
    console.log(
      `${verdicts.length}/${total}  ${verdict.verdict.padEnd(11)} ${verdict.id}  ${by} ${doubt}`,
    );
  }
}

try {
  const all = Array.from({ length: Math.min(lanes, total) }, (_, index) => index);
  // Git writes one worktree list, so the checkouts are added one after another.
  for (const index of all)
    await $`git worktree add --quiet --detach ${checkoutOf(index)} ${revision}`.cwd(root).quiet();
  await Promise.all(all.map(proveChecks));
  if (mode === "score") await proveScore(checkoutOf(0));
  for (const [check, output] of redWithoutBug)
    console.error(`${check} is red with no bug in the code, so it cannot catch one:\n${output}\n`);
  await Promise.all(all.map(replayBugs));
} finally {
  removeCheckouts();
}

const counts = Map.groupBy(verdicts, ({ verdict }) => verdict);
const summary = [...counts].map(([verdict, bugs]) => `${bugs.length} ${verdict}`).join(", ");
console.log(`${summary} of ${total} replayed at ${revision.slice(0, 12)}`);
if (mode === "recorded" && verdicts.some(({ verdict }) => verdict !== "caught")) {
  console.error(
    "A bug above is no longer caught, its patch no longer applies, or its check is red without it. Repair the check, or port the patch to today's code.",
  );
  process.exitCode = 1;
}
