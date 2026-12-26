import { $ } from "bun";
import { existsSync, renameSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestReplay } from "./replay-config";
import { parseReplays } from "./replay-config";
import { snapshotWorkingTree } from "./worktree-snapshot";

type TestRun = {
  exitCode: number;
  passed: string[];
  failed: string[];
  skipped: string[];
  errorOutsideTests: boolean;
  output: string;
};

type Worktree = { dir: string; installedManifests: string };

const root = path.resolve(import.meta.dir, "..");
/** Enough for all three runs of one entry, HEAD included, with room left for other work on the machine. */
const MAX_TEST_RUNS = 3;
const ROOT_TEST_COMMAND = "bun test";
const { test: replays } = parseReplays(
  await Bun.file(path.join(import.meta.dir, "replays.json")).json(),
);
if (replays.length === 0) {
  console.error("FAIL  scripts/replays.json lists no replay");
  process.exit(1);
}
const filters = process.argv.slice(2);
const matches = (replay: TestReplay, filter: string) =>
  replay.fix.startsWith(filter) || replay.test.includes(filter);
const unmatched = filters.filter((filter) => !replays.some((replay) => matches(replay, filter)));
if (unmatched.length > 0) {
  console.error(`FAIL  no replay matches ${unmatched.join(" ")}`);
  process.exit(1);
}
const selected = replays.filter(
  (replay) => filters.length === 0 || filters.some((filter) => matches(replay, filter)),
);

// bun test prints passing tests only when AGENT, CLAUDECODE and REPL_ID are unset.
const env = {
  ...process.env,
  AGENT: undefined,
  CLAUDECODE: undefined,
  REPL_ID: undefined,
  HUSKY: "0",
};
$.env(env);

const running = new Set<number>();
/** Runs a command in a process group of its own, so an interrupt can stop all of it. */
async function runCommand(command: string[], cwd: string) {
  const child = Bun.spawn(command, { cwd, env, detached: true, stdout: "pipe", stderr: "pipe" });
  running.add(child.pid);
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  running.delete(child.pid);
  return { exitCode, output: `${stdout}${stderr}` };
}

async function runOrThrow(command: string[], cwd: string) {
  const { exitCode, output } = await runCommand(command, cwd);
  if (exitCode !== 0)
    throw new Error(`${command.join(" ")} failed with exit code ${exitCode} in ${cwd}\n${output}`);
}

const readPackage = (dir: string) => Bun.file(path.join(dir, "package.json")).json();

async function packageDirOf(file: string) {
  let dir = path.dirname(file);
  while (!(await Bun.file(path.join(root, dir, "package.json")).exists())) dir = path.dirname(dir);
  return dir;
}

async function installedVersion(packageDir: string, dependency: string) {
  for (const dir of [path.join(root, packageDir), root]) {
    const manifest = Bun.file(path.join(dir, "node_modules", dependency, "package.json"));
    if (await manifest.exists()) {
      const { version }: { version: string } = await manifest.json();
      return version;
    }
  }
  throw new Error(`${dependency} is not installed in this checkout. Run bun install.`);
}

async function runTest(checkout: string, testFile: string): Promise<TestRun> {
  const packageDir = await packageDirOf(testFile);
  const { scripts } = await readPackage(path.join(root, packageDir));
  const command = packageDir === "." ? ROOT_TEST_COMMAND : scripts.test;
  const { exitCode, output } = await runCommand(
    ["sh", "-c", `${command} "$@"`, "sh", `./${path.relative(packageDir, testFile)}`],
    path.join(checkout, packageDir),
  );
  const results = [...output.matchAll(/^\((pass|fail|skip|todo)\) (.+?)(?: \[[\d.]+m?s\])?$/gm)];
  const named = (result: string) => [
    ...new Set(results.filter((match) => match[1] === result).map((match) => match[2] ?? "")),
  ];
  const failed = named("fail");
  return {
    exitCode,
    passed: named("pass").filter((name) => !failed.includes(name)),
    failed,
    skipped: [...named("skip"), ...named("todo")],
    errorOutsideTests: output.includes("# Unhandled error between tests"),
    output,
  };
}

const tail = (output: string) =>
  output
    .trimEnd()
    .split("\n")
    .slice(-20)
    .map((line) => `      ${line}`)
    .join("\n");

let mismatches = 0;
const report = (pass: boolean, label: string, details: string[] = []) => {
  if (!pass) mismatches++;
  console.log([`${pass ? "PASS" : "FAIL"}  ${label}`, ...details].join("\n"));
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
};
const replayDir = path.join(tmpdir(), "myakiba-replay");
await mkdir(replayDir, { recursive: true });
for (const name of await readdir(replayDir)) {
  const pid = Number(/^(\d+)-/.exec(name)?.[1]);
  if (!pid || isAlive(pid)) continue;
  const stale = path.join(replayDir, name);
  await $`git -C ${root} worktree remove --force ${stale}`.nothrow().quiet();
  await rm(stale, { recursive: true, force: true }).catch((error) =>
    console.warn(`could not remove ${stale}: ${error}`),
  );
}

const worktrees: Worktree[] = [];
const signalRunning = (signal: "SIGTERM" | "SIGKILL") => {
  for (const pid of running) {
    try {
      process.kill(-pid, signal);
    } catch {
      // The group is gone, or on macOS (EPERM) has exited and waits to be reaped.
    }
  }
};
/** Synchronous, so no other replay step runs between the stop and the exit and writes a worktree back. */
const cleanUp = () => {
  if (running.size > 0) {
    signalRunning("SIGTERM");
    Bun.sleepSync(200);
    signalRunning("SIGKILL");
  }
  // Deleting takes seconds, so it starts when this process ends and closes the pipe. A moved
  // worktree is named after the process that deletes it, so a later replay removes it if that dies.
  const deleter = Bun.spawn(["sh", "-c", 'read -r _; exec /bin/rm -rf "$0/$$-"*', replayDir], {
    detached: true,
    stdin: "pipe",
    stdout: "ignore",
    stderr: "ignore",
  });
  deleter.unref();
  for (const { dir } of worktrees) {
    // A stopped git worktree add removes its own directory.
    if (!existsSync(dir)) continue;
    renameSync(dir, path.join(replayDir, `${deleter.pid}-${path.basename(dir)}`));
    Bun.spawnSync(["git", "-C", root, "worktree", "remove", "--force", dir]);
  }
};
for (const [signal, exitCode] of [
  ["SIGHUP", 129],
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const) {
  process.on(signal, () => {
    cleanUp();
    process.exit(exitCode);
  });
}

/**
 * Installs once per set of manifests. The key covers every package.json as well as bun.lock,
 * because a commit can declare a dependency without touching the lockfile, and reusing the
 * last revision's node_modules would then leave that dependency unlinked.
 */
async function install(worktree: Worktree, revision: string) {
  const tree = await $`git ls-tree -r ${revision}`.cwd(worktree.dir).text();
  const manifests = tree
    .split("\n")
    .filter((line) => /\t(?:bun\.lock|(?:.*\/)?package\.json)$/.test(line))
    .join("\n");
  if (manifests !== worktree.installedManifests) {
    await runOrThrow(["bun", "install", "--frozen-lockfile"], worktree.dir);
    worktree.installedManifests = manifests;
  }
}

type Harness = { packageDir: string; files: string[]; at?: string };

async function harnessOf(testFile: string, at?: string): Promise<Harness> {
  const packageDir = await packageDirOf(testFile);
  const paths = [
    testFile,
    `${packageDir}/bunfig.toml`,
    `${packageDir}/test.env`,
    `${packageDir}/test`,
  ];
  const files = at
    ? await $`git ls-tree -r --name-only ${at} -- ${paths}`.cwd(root).text()
    : await $`git ls-files --cached --others --exclude-standard ${paths}`.cwd(root).text();
  return { packageDir, files: files.split("\n").filter(Boolean), at };
}

async function checkOut(worktree: Worktree, revision: string, harness: Harness) {
  await runOrThrow(["git", "checkout", "--quiet", "--detach", "--force", revision], worktree.dir);
  await runOrThrow(["git", "clean", "-fdq"], worktree.dir);
  await install(worktree, revision);

  const { packageDir, files, at } = harness;
  for (const file of files)
    await Bun.write(
      path.join(worktree.dir, file),
      at
        ? await $`git show ${`${at}:${file}`}`.cwd(root).arrayBuffer()
        : Bun.file(path.join(root, file)),
    );

  const head = await readPackage(path.join(root, packageDir));
  const atRevision = await readPackage(path.join(worktree.dir, packageDir));
  const declared = { ...atRevision.dependencies, ...atRevision.devDependencies };
  const missing = Object.keys(head.devDependencies ?? {}).filter((name) => !(name in declared));
  if (missing.length > 0) {
    const specs = await Promise.all(
      missing.map(async (name) => {
        const spec: string = head.devDependencies[name];
        const version = spec.startsWith("workspace:")
          ? spec
          : await installedVersion(packageDir, name);
        return `${name}@${version}`;
      }),
    );
    await runOrThrow(
      ["bun", "add", "--dev", "--no-save", ...specs],
      path.join(worktree.dir, packageDir),
    );
  }
}

type Job = (checkout: Worktree) => Promise<void>;

async function runJobs(jobs: Job[], checkout: Worktree) {
  for (let job = jobs.shift(); job; job = jobs.shift()) await job(checkout);
}

function queueRun(jobs: Job[], start: (checkout: Worktree) => Promise<TestRun>) {
  const { promise, resolve } = Promise.withResolvers<PromiseSettledResult<TestRun>>();
  jobs.push(async (checkout) => {
    const [result] = await Promise.allSettled([start(checkout)]);
    resolve(result);
  });
  return async () => {
    const result = await promise;
    if (result.status === "rejected") throw result.reason;
    return result.value;
  };
}

function judgeHead(testFile: string, run: TestRun) {
  const required = selected.flatMap((replay) => {
    if (replay.head)
      return replay.head.flatMap((head) => (head.test === testFile ? head.fixed : []));
    return replay.test === testFile && replay.testAt !== undefined ? replay.atHead : [];
  });
  const notPassed = [...new Set(required)].filter((name) => !run.passed.includes(name));
  const pass =
    run.exitCode === 0 &&
    run.failed.length === 0 &&
    run.skipped.length === 0 &&
    run.passed.length > 0 &&
    notPassed.length === 0;
  return {
    pass,
    label: `head  ${testFile}`,
    details: pass
      ? []
      : [...notPassed.map((name) => `      not passed at head: ${name}`), tail(run.output)],
  };
}

function judgeReplay(replay: TestReplay, before: TestRun, after: TestRun) {
  const flipped = before.failed.filter((name) => after.passed.includes(name));
  const didNotFlip = replay.fixed.filter((name) => !flipped.includes(name));
  const alsoFlipped = flipped.filter((name) => !replay.fixed.includes(name));
  return {
    pass:
      flipped.length > 0 &&
      !before.errorOutsideTests &&
      !after.errorOutsideTests &&
      didNotFlip.length === 0 &&
      alsoFlipped.length === 0,
    label: `${replay.fix}  ${replay.test}  ${flipped.length} fixed: ${replay.bug}`,
    details: [
      ...didNotFlip.map((name) => `      did not flip: ${name}`),
      ...alsoFlipped.map((name) => `      also flipped: ${name}`),
      ...(before.errorOutsideTests || before.failed.length === 0 ? [tail(before.output)] : []),
      ...(after.errorOutsideTests || didNotFlip.length > 0 ? [tail(after.output)] : []),
    ],
  };
}

try {
  const worktreeCount = Math.max(1, Math.min(MAX_TEST_RUNS, 2 * selected.length));
  // One at a time: git worktree add reads the records of the other worktrees, even half-written ones.
  for (let count = 0; count < worktreeCount; count++) {
    const dir = await mkdtemp(path.join(replayDir, `${process.pid}-`));
    worktrees.push({ dir, installedManifests: "" });
    await runOrThrow(["git", "worktree", "add", "--detach", "--no-checkout", dir], root);
  }
  const [worktree] = worktrees;

  const snapshot = selected.some((replay) => replay.fix === "WORKTREE")
    ? await snapshotWorkingTree(root)
    : undefined;
  const headTests = new Set(
    selected.flatMap((replay) => replay.head?.map((head) => head.test) ?? [replay.test]),
  );
  const headJobs: Job[] = [];
  const headRuns = [...headTests].map((testFile) => ({
    testFile,
    result: queueRun(headJobs, ({ dir }) => runTest(dir, testFile)),
  }));
  const jobs: Job[] = [];
  const testRuns = selected.map((replay) => {
    const at = (revision: string) => {
      const start = async (checkout: Worktree) => {
        await checkOut(checkout, revision, await harnessOf(replay.test, replay.testAt));
        return runTest(checkout.dir, replay.test);
      };
      return { start, result: queueRun(jobs, start) };
    };
    return {
      replay,
      before: at(replay.base),
      after: at(replay.fix === "WORKTREE" && snapshot ? snapshot : replay.fix),
    };
  });
  // The HEAD runs share this checkout, so they go one after another and take one of the test runs.
  const headDone = runJobs(headJobs, { dir: root, installedManifests: "" });
  const lanes = worktrees.map(async (lane, index) => {
    if (index === MAX_TEST_RUNS - 1) await headDone;
    await runJobs(jobs, lane);
  });

  // Runs at the same time slow each other down, which can break a test with a time limit. So a
  // mismatch only counts when it also happens with nothing else running.
  const idle = Promise.all([headDone, ...lanes]);
  for (const { testFile, result } of headRuns) {
    let verdict = judgeHead(testFile, await result());
    if (!verdict.pass) {
      await idle;
      verdict = judgeHead(testFile, await runTest(root, testFile));
    }
    report(verdict.pass, verdict.label, verdict.details);
  }
  for (const { replay, before, after } of testRuns) {
    let verdict = judgeReplay(replay, await before.result(), await after.result());
    if (!verdict.pass) {
      await idle;
      verdict = judgeReplay(replay, await before.start(worktree), await after.start(worktree));
    }
    report(verdict.pass, verdict.label, verdict.details);
  }
  await idle;
} finally {
  cleanUp();
}

console.log(`\n${mismatches === 0 ? "every replay matched" : `${mismatches} mismatched`}`);
process.exitCode = mismatches === 0 ? 0 : 1;
