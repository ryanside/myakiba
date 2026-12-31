/**
 * Runs every test file that gained a test since a commit many times, each time in another order.
 * CI runs it after each suite, so a flaky new test fails on the PR that adds it:
 *   bun scripts/repeat-new-tests.ts <suite> <commit> [--shard=1/2]
 */
import path from "node:path";
import { $ } from "bun";
import type { SplitSuite } from "./test-run";
import { shardOf, splitSuites, suiteOf, suites } from "./test-run";

const RUNS = 10;
const LANES = 4;
const TEST_FILE = /[._](?:test|spec)\.(?:[cm]?[jt]s|[jt]sx)$/i;
const NEW_TEST = /^\+\s*(?:test|it)\s*[.(]/;

/** The files in a `git diff` that add a line that starts a test. */
export function filesWithNewTests(diff: string): string[] {
  const found = new Set<string>();
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line.slice("+++ b/".length);
    else if (NEW_TEST.test(line) && TEST_FILE.test(file)) found.add(file);
  }
  return [...found];
}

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

async function main([suite, since, shardOption]: readonly string[]) {
  const root = path.resolve(import.meta.dir, "..");
  if (!since || !suites.some((known) => known === suite))
    throw new Error("Usage: bun scripts/repeat-new-tests.ts <suite> <commit> [--shard=1/2]");
  const splitSuite = Object.keys(splitSuites).find((name): name is SplitSuite => name === suite);
  const [, index = "1", count = "1"] = /^--shard=(\d+)\/(\d+)$/.exec(shardOption ?? "") ?? [];
  const shard = splitSuite && (await shardOf(root, splitSuite, Number(index), Number(count)));

  const diff =
    await $`git diff --no-ext-diff --unified=0 4b825dc642cb6eb9a060e54bf8d69288fbee4904 HEAD`
      .cwd(root)
      .quiet()
      .text();
  const files: string[] = [];
  for (const file of filesWithNewTests(diff)) {
    const { directory } = await commandFor(root, file);
    const isMine = shard
      ? shard.files.has(path.join(root, file))
      : (await suiteOf(root, path.join(root, directory))) === suite && !file.includes("/e2e/");
    if (isMine) files.push(file);
  }
  if (files.length === 0) return console.log("No new tests in this part.");

  console.log(`${since}: ${files.length} files`);
  const runs = Array.from({ length: RUNS }, (_, run) =>
    files.map((file) => ({ file, seed: run + 1 })),
  ).flat();
  const failed = new Map<string, number>();
  await Promise.all(
    Array.from({ length: LANES }, async () => {
      for (let next = runs.shift(); next; next = runs.shift()) {
        const { directory, command } = await commandFor(root, next.file);
        const seeded = [...command, `--seed=${next.seed}`];
        const child = Bun.spawn([process.execPath, ...seeded.slice(1)], {
          cwd: path.join(root, directory),
          stdout: "pipe",
          stderr: "pipe",
        });
        const [stdout, stderr, code] = await Promise.all([
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
          child.exited,
        ]);
        if (code === 0) continue;
        const before = failed.get(next.file) ?? 0;
        failed.set(next.file, before + 1);
        if (before === 0)
          console.error(
            `${stdout}${stderr}\nRun it again: (cd ./${directory} && ${seeded.join(" ")})\n`,
          );
      }
    }),
  );
  for (const file of files)
    console.log(`${file}: ${RUNS - (failed.get(file) ?? 0)} of ${RUNS} runs passed`);
  if (failed.size === 0) return;
  console.error(
    "A new test must pass every time and in any order. Fix the cause, do not retry it.",
  );
  process.exitCode = 1;
}

if (import.meta.main) await main(process.argv.slice(2));
