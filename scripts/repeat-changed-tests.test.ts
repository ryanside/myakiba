import { expect, test } from "bun:test";
import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { commandFor } from "./repeat-changed-tests";

const root = path.resolve(import.meta.dir, "..");

test.each([
  ["apps/server/src/a.test.ts", "apps/server", "--env-file=test.env", "./src/a.test.ts"],
  [
    "packages/auth/src/a.test.ts",
    "packages/auth",
    "--env-file=../../apps/server/test.env",
    "./src/a.test.ts",
  ],
  ["packages/mfc/src/a.test.ts", "packages/mfc", undefined, "./src/a.test.ts"],
  ["scripts/a.test.ts", "", undefined, "./scripts/a.test.ts"],
])("%s runs where its package runs it", async (file, directory, envFile, argument) => {
  expect(await commandFor(root, file)).toEqual({
    directory,
    command: ["bun", "test", ...(envFile ? [envFile] : []), "--randomize", argument],
  });
});

/** Fails when another copy of it runs at the same time, as one that empties the shared bucket would. */
const ALONE = `
  import { test } from "bun:test";
  import { mkdir, rmdir } from "node:fs/promises";
  test("has the bucket of TEST_S3_URL to itself", async () => {
    await mkdir("in-use");
    await Bun.sleep(20);
    await rmdir("in-use");
  });
`;

test("a changed test that depends on another one fails the check, and an unchanged one is left alone", async () => {
  const copy = await mkdtemp(path.join(tmpdir(), "repeat-changed-tests-"));
  const write = (file: string, text: string) => Bun.write(path.join(copy, file), text);
  const commit = () =>
    $`git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm change`
      .cwd(copy)
      .quiet();
  const check = () =>
    $`${process.execPath} scripts/repeat-changed-tests.ts tooling HEAD^1`
      .cwd(copy)
      .quiet()
      .nothrow();
  const dependent = `
    import { expect, test } from "bun:test";
    let ready = false;
    test("first", () => { ready = true; });
    test("second", () => { expect(ready).toBe(true); });
  `;
  try {
    for (const file of ["repeat-changed-tests.ts", "test-run.ts", "slow-files.json"])
      await write(`scripts/${file}`, await Bun.file(path.join(import.meta.dir, file)).text());
    await write("package.json", "{}");
    await write("scripts/old.test.ts", dependent);
    await $`git init -q`.cwd(copy).quiet();
    await commit();
    await write("scripts/new.test.ts", dependent);
    await commit();

    const failed = await check();
    expect(failed.exitCode).toBe(1);
    expect(failed.stdout.toString()).toMatch(/^scripts\/new\.test\.ts: [1-9] of 10 runs passed\n$/);
    expect(failed.stderr.toString()).toContain("--randomize ./scripts/new.test.ts --seed=");

    await write("scripts/new.test.ts", dependent.replace("= false", "= true"));
    await write("scripts/bucket.test.ts", ALONE);
    await commit();
    const passed = await check();
    expect([passed.exitCode, passed.stdout.toString()]).toEqual([
      0,
      "scripts/bucket.test.ts: 10 of 10 runs passed\nscripts/new.test.ts: 10 of 10 runs passed\n",
    ]);
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}, 30_000);
