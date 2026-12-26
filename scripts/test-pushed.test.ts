import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";

const script = path.join(import.meta.dir, "test-pushed.sh");
const services = { TEST_DATABASE_URL: "postgres://x", TEST_REDIS_URL: "redis://x" };
let root: string;
let worktree: string;

/** The environment of a shell outside any Git hook, with the fake `bun` and `bunx` first. */
function shell(extra: Record<string, string> = {}) {
  const outside = Object.entries(process.env).filter(
    ([name]) => !name.startsWith("GIT_") && !name.startsWith("TEST_"),
  );
  return {
    ...Object.fromEntries(outside),
    PATH: `${root}/bin:${process.env.PATH}`,
    GIT_CONFIG_GLOBAL: "/dev/null",
    ...extra,
  };
}

async function git(cwd: string, ...args: string[]) {
  const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
  const output = await $`git ${identity} ${args}`.cwd(cwd).env(shell()).quiet().text();
  return output.trim();
}

/** Each command the script ran, with the repository a test inside it would write to. */
async function run(extra: Record<string, string> = {}) {
  const { exitCode, stdout } = await $`bash ${script}`
    .cwd(worktree)
    .env(shell(extra))
    .nothrow()
    .quiet();
  const ran = await Bun.file(`${root}/ran`).text();
  await rm(`${root}/ran`);
  return { exitCode, output: stdout.toString(), commands: ran.trim().split("\n") };
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "test-pushed-"));
  worktree = `${root}/worktree`;
  for (const name of ["bun", "bunx"]) {
    await Bun.write(
      `${root}/bin/${name}`,
      `#!/bin/sh\necho "${name} $* GIT_DIR=$GIT_DIR" >> "${root}/ran"\n[ "$FAIL" != "${name}" ]\n`,
    );
    await chmod(`${root}/bin/${name}`, 0o755);
  }
  await $`git init -q --bare ${root}/origin.git && git init -q -b main ${root}/checkout`
    .env(shell())
    .quiet();
  const checkout = `${root}/checkout`;
  await git(checkout, "commit", "-q", "--allow-empty", "-m", "main");
  await git(checkout, "remote", "add", "origin", `${root}/origin.git`);
  await git(checkout, "push", "-q", "origin", "main");
  await git(checkout, "worktree", "add", "-q", worktree, "-b", "work");
  await git(worktree, "commit", "-q", "--allow-empty", "-m", "first");
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

test("compares a new branch with where it left main, and a pushed one with what origin has", async () => {
  const main = await git(worktree, "rev-parse", "main");
  const unpushed = await run(services);
  expect(unpushed.commands[0]).toContain(`--filter=...[${main}] `);

  await git(worktree, "push", "-q", "origin", "work");
  const pushed = await git(worktree, "rev-parse", "HEAD");
  await git(worktree, "commit", "-q", "--allow-empty", "-m", "second");
  const again = await run(services);
  expect(again.commands[0]).toContain(`--filter=...[${pushed}] `);
});

test("leaves out the tests that need a database only when none is named, and says so", async () => {
  const without = await run();
  expect(without.commands[0]).toContain("--filter=!server --filter=!@myakiba/db");
  expect(without.output).toContain("CI alone runs the server, db and redis tests");

  const withServices = await run(services);
  expect(withServices.commands[0]).not.toContain("!server");
  expect(withServices.output).toBe("");
});

test("hides the pushing repository from the tests, so a scratch commit cannot land in it", async () => {
  const gitDir = await git(worktree, "rev-parse", "--absolute-git-dir");
  const { commands } = await run({ GIT_DIR: gitDir });
  expect(commands).toHaveLength(2);
  for (const command of commands) expect(command).toEndWith(" GIT_DIR=");
});

test("stops the push when the package tests or the tooling tests fail", async () => {
  const passed = await run();
  const failedPackages = await run({ FAIL: "bunx" });
  const failedTooling = await run({ FAIL: "bun" });
  expect(passed.exitCode).toBe(0);
  expect(failedPackages.exitCode).not.toBe(0);
  expect(failedTooling.exitCode).not.toBe(0);
});
