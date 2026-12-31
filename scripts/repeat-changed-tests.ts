/**
 * Runs every test file that changed since a commit many times, each time in another order.
 * CI runs it after each suite, so a flaky new test fails on the PR that adds it:
 *   bun scripts/repeat-changed-tests.ts <suite> <commit> [--shard=1/2]
 */
import path from "node:path";
import { $ } from "bun";
import type { SplitSuite } from "./test-run";
import { shardOf, splitSuites, suiteOf, suites } from "./test-run";

const RUNS = 10;
const LANES = 4;
const TEST_FILE = /[._](?:test|spec)\.(?:[cm]?[jt]s|[jt]sx)$/i;

interface TestCommand {
  readonly directory: string;
  readonly command: readonly string[];
}

/** Where a test file runs and the command for it, with the env file its package's own script reads. */
export async function commandFor(root: string, file: string): Promise<TestCommand> {
  const [, directory = ""] = /^((?:apps|packages)\/[^/]+)\//.exec(file) ?? [];
  const { scripts }: { scripts?: { test?: string } } = await Bun.file(
    path.join(root, directory, "package.json"),
  ).json();
  const envFile = directory && /--env-file=\S+/.exec(scripts?.test ?? "")?.[0];
  return {
    directory,
    command: [
      "bun",
      "test",
      ...(envFile ? [envFile] : []),
      "--randomize",
      `./${path.relative(directory, file)}`,
    ],
  };
}

/** One run after another, because two copies of a file could share a bucket or a Redis key. */
async function repeat(root: string, file: string): Promise<boolean> {
  const { directory, command } = await commandFor(root, file);
  const failed: string[] = [];
  for (let seed = 1; seed <= RUNS; seed++) {
    const seeded = [...command, `--seed=${seed}`];
    const run = await $`${seeded}`.cwd(path.join(root, directory)).quiet().nothrow();
    if (run.exitCode === 0) continue;
    if (failed.length === 0) console.error(`${run.stdout.toString()}${run.stderr.toString()}`);
    failed.push(`(cd ./${directory} && ${seeded.join(" ")})`);
  }
  console.log(`${file}: ${RUNS - failed.length} of ${RUNS} runs passed`);
  if (failed[0]) console.error(`Run it again: ${failed[0]}`);
  return failed.length === 0;
}

async function main([suite, since, shardOption]: readonly string[]) {
  const root = path.resolve(import.meta.dir, "..");
  if (!since || !suites.some((known) => known === suite))
    throw new Error("Usage: bun scripts/repeat-changed-tests.ts <suite> <commit> [--shard=1/2]");
  const splitSuite = Object.keys(splitSuites).find((name): name is SplitSuite => name === suite);
  const [, index = "1", count = "1"] = /^--shard=(\d+)\/(\d+)$/.exec(shardOption ?? "") ?? [];
  const shard = splitSuite && (await shardOf(root, splitSuite, Number(index), Number(count)));

  const changed = await $`git diff --name-only -z --diff-filter=d ${since} HEAD`
    .cwd(root)
    .quiet()
    .text();
  const files: string[] = [];
  for (const file of changed.split("\0").filter((name) => TEST_FILE.test(name))) {
    const { directory } = await commandFor(root, file);
    const isMine = shard
      ? shard.files.has(path.join(root, file))
      : (await suiteOf(root, path.join(root, directory))) === suite && !file.includes("/e2e/");
    if (isMine) files.push(file);
  }
  if (files.length === 0) return console.log("No changed test files in this part.");

  let passed = true;
  await Promise.all(
    Array.from({ length: LANES }, async () => {
      for (let file = files.shift(); file; file = files.shift())
        if (!(await repeat(root, file))) passed = false;
    }),
  );
  if (passed) return;
  console.error("A test must pass every time and in any order. Fix the cause, do not retry it.");
  process.exitCode = 1;
}

if (import.meta.main) await main(process.argv.slice(2));
