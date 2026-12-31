/**
 * Runs every test file that changed since a commit many times, each time in another order.
 * CI runs it after each suite, so a flaky new test fails on the PR that adds it:
 *   bun scripts/repeat-changed-tests.ts <suite> <commit> [--shard=1/2]
 */
import path from "node:path";
import { $ } from "bun";
import type { SplitSuite } from "./test-run";
import { shardOf, splitSuites, suiteOf, suites } from "./test-run";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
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

async function passes(root: string, file: string, seed: number): Promise<boolean> {
  const { directory, command } = await commandFor(root, file);
  const seeded = [...command, `--seed=${seed}`];
  const run = await $`${seeded}`.cwd(path.join(root, directory)).quiet().nothrow();
  if (run.exitCode === 0) return true;
  console.error(`${run.stdout.toString()}${run.stderr.toString()}`);
  console.error(`Run it again: (cd ./${directory} && ${seeded.join(" ")})`);
  return false;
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

  const queue: (() => Promise<void>)[] = [];
  const failures = new Map(files.map((file) => [file, 0]));
  for (const file of files) {
    const run = async (seed: number) => {
      if (!(await passes(root, file, seed))) failures.set(file, (failures.get(file) ?? 0) + 1);
    };
    const source = await Bun.file(path.join(root, file)).text();
    // Every copy of such a file empties the same bucket, so its runs go one after another.
    if (source.includes("TEST_S3_URL"))
      queue.push(async () => {
        for (const seed of SEEDS) await run(seed);
      });
    else queue.push(...SEEDS.map((seed) => () => run(seed)));
  }
  await Promise.all(
    Array.from({ length: LANES }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await job();
    }),
  );
  for (const [file, failed] of failures)
    console.log(`${file}: ${SEEDS.length - failed} of ${SEEDS.length} runs passed`);
  if ([...failures.values()].every((failed) => failed === 0)) return;
  console.error("A test must pass every time and in any order. Fix the cause, do not retry it.");
  process.exitCode = 1;
}

if (import.meta.main) await main(process.argv.slice(2));
