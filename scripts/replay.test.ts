import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";

const root = path.resolve(import.meta.dir, "..");
const fixtures: string[] = [];
const testFile = "src/value.test.ts";
const testName = "the value is fixed in the expected era";
const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.invalid",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.invalid",
};

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

type Entry = {
  fix: string;
  base?: string;
  bug?: string;
  test?: string;
  fixed?: string[];
  testAt?: string;
  atHead?: string[];
};

async function fixture() {
  const cache = path.join(root, "node_modules/.cache");
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(path.join(cache, "replay-test-"));
  fixtures.push(dir);
  const write = (file: string, value: string | Blob) => Bun.write(path.join(dir, file), value);
  const git = (...args: string[]) => $`git ${args}`.cwd(dir).env(gitEnv).quiet();
  const commit = async (message: string) => {
    await git("add", ".");
    await git("commit", "--no-verify", "-qm", message);
    const revision = await git("rev-parse", "HEAD");
    return revision.text().trim();
  };
  const source = (era: string, fixed: boolean) =>
    write("src/value.ts", `export const value = ${JSON.stringify({ era, fixed })};\n`);
  const assertions = (era: string, name = testName, body = "") =>
    write(
      testFile,
      `import { expect, test } from "bun:test";
import { value } from "./value";
test(${JSON.stringify(name)}, async () => {
  ${body}
  expect(value).toEqual(${JSON.stringify({ era, fixed: true })});
});
`,
    );

  for (const script of ["replay.ts", "replay-config.ts", "worktree-snapshot.ts"])
    await write(`scripts/${script}`, Bun.file(path.join(import.meta.dir, script)));
  await write(
    "package.json",
    '{"name":"fixture","scripts":{"test":"bun test"},"dependencies":{"fixture-dep":"file:./dependency"}}\n',
  );
  await write("dependency/package.json", '{"name":"fixture-dep","version":"1.0.0"}\n');
  await write(".gitignore", "node_modules\n");
  await $`bun install`.cwd(dir).quiet();
  await git("init", "-q", "-b", "main");
  await source("old", false);
  await assertions("old");
  const base = await commit("broken");
  await source("old", true);
  const fix = await commit("fixed");
  await source("current", true);
  await assertions("current");
  await commit("new era");

  const list = (...entries: Entry[]) =>
    write(
      "scripts/replays.json",
      JSON.stringify({
        test: entries.map((entry) => ({
          bug: "fixture bug",
          test: testFile,
          fixed: [testName],
          ...entry,
        })),
      }),
    );
  const run = async (...entries: Entry[]) => {
    await list(...entries);
    const result = await $`bun ${path.join(dir, "scripts/replay.ts")}`
      .cwd(dir)
      .env(gitEnv)
      .nothrow()
      .quiet();
    return { exitCode: result.exitCode, output: `${result.stdout}${result.stderr}` };
  };
  return { dir, base, fix, source, assertions, list, run, write, git, commit };
}

test("testAt uses the pinned test at both the parent and fix while HEAD uses current assertions", async () => {
  const repo = await fixture();
  const { exitCode, output } = await repo.run({ fix: repo.fix, testAt: repo.fix });
  expect(exitCode, output).toBe(0);
  expect(output).toContain("every replay matched");
}, 30_000);

test("an unpinned replay uses the working copy of the test", async () => {
  const repo = await fixture();
  await repo.source("old", true);
  await repo.assertions("old");
  const { exitCode, output } = await repo.run({ fix: repo.fix });
  expect(exitCode, output).toBe(0);
  expect(output).toContain("every replay matched");
}, 30_000);

test("a WORKTREE replay with no behavior change does not flip", async () => {
  const repo = await fixture();
  const { exitCode, output } = await repo.run({ fix: "WORKTREE", base: "HEAD" });
  expect(exitCode, output).toBe(1);
  expect(output).toContain(`did not flip: ${testName}`);
}, 30_000);

test("a WORKTREE replay detects a real behavior change", async () => {
  const repo = await fixture();
  await repo.source("old", true);
  await repo.assertions("old");
  const { exitCode, output } = await repo.run({ fix: "WORKTREE", base: repo.base });
  expect(exitCode, output).toBe(0);
  expect(output).toContain("every replay matched");
}, 30_000);

test("a pinned WORKTREE replay uses the same assertions on both sides and preserves the working test", async () => {
  const repo = await fixture();
  await repo.source("old", true);
  await repo.assertions("old", "current assertions");
  const original = await Bun.file(path.join(repo.dir, testFile)).text();
  const { exitCode, output } = await repo.run({
    fix: "WORKTREE",
    base: repo.base,
    testAt: repo.fix,
    atHead: ["current assertions"],
  });
  expect(exitCode, output).toBe(0);
  expect(output).toContain("every replay matched");
  expect(await Bun.file(path.join(repo.dir, testFile)).text()).toBe(original);
  const files = await readdir(path.join(repo.dir, "src"));
  expect(files.toSorted()).toEqual(["value.test.ts", "value.ts"]);
}, 30_000);

test("a pinned WORKTREE replay never writes into the working checkout", async () => {
  const repo = await fixture();
  await repo.assertions(
    "old",
    testName,
    `expect(import.meta.dir.startsWith(${JSON.stringify(`${repo.dir}${path.sep}`)})).toBe(false);`,
  );
  const testAt = await repo.commit("guard working checkout");
  await repo.source("old", false);
  await repo.git("add", "src/value.ts");
  const index = await repo.git("write-tree");
  await repo.write("src/value.ts", 'export { value } from "./untracked-value";\n');
  await repo.write("src/untracked-value.ts", 'export const value = { era: "old", fixed: true };\n');
  await repo.assertions("old");
  const { exitCode, output } = await repo.run({ fix: "WORKTREE", base: repo.base, testAt });
  expect(exitCode, output).toBe(0);
  expect(output).toContain(`PASS  WORKTREE  ${testFile}  1 fixed`);
  const after = await repo.git("write-tree");
  expect(after.text()).toBe(index.text());
}, 30_000);

test("a pinned replay fails when its guarding test no longer passes at HEAD", async () => {
  const repo = await fixture();
  await repo.assertions("current", "replacement test");
  const { exitCode, output } = await repo.run({ fix: repo.fix, testAt: repo.fix });
  expect(exitCode, output).toBe(1);
  expect(output).toContain(`not passed at head: ${testName}`);
}, 30_000);

test("a pinned replay accepts an explicit renamed guarding test at HEAD", async () => {
  const repo = await fixture();
  await repo.assertions("current", "renamed guarding test");
  const { exitCode, output } = await repo.run({
    fix: repo.fix,
    testAt: repo.fix,
    atHead: ["renamed guarding test"],
  });
  expect(exitCode, output).toBe(0);
  expect(output).toContain("every replay matched");
}, 30_000);

test("a pinned replay fails when an explicit HEAD alias is missing", async () => {
  const repo = await fixture();
  const { exitCode, output } = await repo.run({
    fix: repo.fix,
    testAt: repo.fix,
    atHead: [testName, "missing guarding test"],
  });
  expect(exitCode, output).toBe(1);
  expect(output).toContain("not passed at head: missing guarding test");
}, 30_000);

/** A test body that writes a file named after its process, then waits for `count` such files. */
const meet = (dir: string, count: number) => `
  const { mkdir, readdir } = await import("node:fs/promises");
  await mkdir(${JSON.stringify(dir)}, { recursive: true });
  await Bun.write(${JSON.stringify(dir)} + "/" + process.pid, import.meta.dir);
  while ((await readdir(${JSON.stringify(dir)})).length < ${count}) await Bun.sleep(10);
`;

test("HEAD, the parent and the fix run at the same time, each in its own checkout", async () => {
  const repo = await fixture();
  const meeting = path.join(repo.dir, "node_modules/meeting");
  await repo.source("old", true);
  await repo.assertions("old", testName, meet(meeting, 3));
  const { exitCode, output } = await repo.run({ fix: repo.fix });
  expect(exitCode, output).toBe(0);
  const pids = await readdir(meeting);
  const checkouts = await Promise.all(pids.map((pid) => Bun.file(path.join(meeting, pid)).text()));
  expect(new Set(checkouts).size).toBe(3);
}, 30_000);

test("replays report in the order they are listed, whichever finishes first", async () => {
  const repo = await fixture();
  const done = path.join(repo.dir, "node_modules/second-done");
  const secondFile = "src/second.test.ts";
  await repo.source("old", true);
  await repo.assertions(
    "old",
    testName,
    `if (import.meta.dir !== ${JSON.stringify(path.join(repo.dir, "src"))})
    while (!(await Bun.file(${JSON.stringify(done)}).exists())) await Bun.sleep(10);`,
  );
  await repo.write(
    secondFile,
    `import { afterAll, expect, test } from "bun:test";
import { value } from "./value";
afterAll(async () => {
  if (value.fixed && import.meta.dir !== ${JSON.stringify(path.join(repo.dir, "src"))})
    await Bun.write(${JSON.stringify(done)}, "");
});
test("second", () => expect(value.fixed).toBe(true));
`,
  );
  const { exitCode, output } = await repo.run(
    { fix: repo.fix, bug: "first bug" },
    { fix: repo.fix, bug: "second bug", test: secondFile, fixed: ["second", "missing"] },
    { fix: repo.fix, bug: "third bug", test: secondFile, fixed: ["second"] },
  );
  expect(exitCode, output).toBe(1);
  const lines = output.split("\n").filter((line) => /^\S|did not flip/.test(line));
  expect(lines).toEqual([
    `PASS  head  ${testFile}`,
    `PASS  head  ${secondFile}`,
    `PASS  ${repo.fix}  ${testFile}  1 fixed: first bug`,
    `FAIL  ${repo.fix}  ${secondFile}  1 fixed: second bug`,
    "      did not flip: missing",
    `PASS  ${repo.fix}  ${secondFile}  1 fixed: third bug`,
    "1 mismatched",
  ]);
}, 30_000);

test("a test that fails only beside other runs is judged by a run of its own", async () => {
  const repo = await fixture();
  const active = path.join(repo.dir, "node_modules/active");
  await repo.source("old", true);
  await repo.assertions(
    "old",
    testName,
    `const { mkdir, readdir, rm } = await import("node:fs/promises");
  await mkdir(${JSON.stringify(active)}, { recursive: true });
  await Bun.write(${JSON.stringify(active)} + "/" + process.pid, "");
  await Bun.sleep(400);
  const runs = await readdir(${JSON.stringify(active)});
  await Bun.sleep(400);
  await rm(${JSON.stringify(active)} + "/" + process.pid);
  expect(runs).toHaveLength(1);`,
  );
  const { exitCode, output } = await repo.run({ fix: repo.fix });
  expect(exitCode, output).toBe(0);
  expect(output.match(/^(PASS|FAIL)/gm)).toEqual(["PASS", "PASS"]);
}, 30_000);

test("a replay that cannot run still reports the entries before it and leaves no worktree", async () => {
  const repo = await fixture();
  await repo.source("old", true);
  await repo.assertions("old");
  const { exitCode, output } = await repo.run({ fix: repo.fix }, { fix: "no-such-revision" });
  expect(exitCode, output).toBe(1);
  expect(output).toContain(`PASS  ${repo.fix}  ${testFile}  1 fixed: fixture bug`);
  expect(output).toContain("no-such-revision");
  const worktrees = await repo.git("worktree", "list", "--porcelain");
  expect(worktrees.text().match(/^worktree /gm)).toHaveLength(1);
}, 30_000);

test.each([
  ["SIGHUP", 129],
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const)(
  "%s stops every test run and leaves no worktree",
  async (signal, exitCode) => {
    const repo = await fixture();
    const meeting = path.join(repo.dir, "node_modules/meeting");
    await repo.source("old", true);
    await repo.assertions("old", testName, meet(meeting, Number.POSITIVE_INFINITY));
    await repo.list({ fix: repo.fix });
    await mkdir(meeting, { recursive: true });
    const replay = Bun.spawn(["bun", path.join(repo.dir, "scripts/replay.ts")], {
      cwd: repo.dir,
      env: gitEnv,
      stdout: "ignore",
      stderr: "ignore",
    });
    let testPids: string[] = [];
    while (testPids.length < 3) {
      await Bun.sleep(10);
      testPids = await readdir(meeting);
    }
    replay.kill(signal);
    expect(await replay.exited).toBe(exitCode);

    const worktrees = await repo.git("worktree", "list", "--porcelain");
    expect(worktrees.text().match(/^worktree /gm)).toHaveLength(1);
    const leftover = async () => {
      const directories = await readdir(path.join(tmpdir(), "myakiba-replay"));
      return directories.some((name) => name.includes(`${replay.pid}-`));
    };
    while (await leftover()) await Bun.sleep(10);
    for (const pid of testPids) expect(() => process.kill(Number(pid), 0)).toThrow("ESRCH");
  },
  30_000,
);
