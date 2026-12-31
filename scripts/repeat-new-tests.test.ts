import { expect, test } from "bun:test";
import path from "node:path";
import { commandFor, filesWithNewTests } from "./repeat-new-tests";

const root = path.resolve(import.meta.dir, "..");

test("a file counts only when the diff adds a test to it", () => {
  const diff = [
    "+++ b/apps/web/src/new.test.tsx",
    '+  test.each([1])("each", () => {});',
    "+++ b/apps/web/src/edited.test.tsx",
    "+  expect(1).toBe(1);",
    "+++ b/scripts/helper.ts",
    '+test("not in a test file", () => {});',
    "+++ /dev/null",
    '-test("deleted", () => {});',
    "+++ b/packages/db/src/more.test.ts",
    '+it("works", () => {});',
  ].join("\n");
  expect(filesWithNewTests(diff)).toEqual([
    "apps/web/src/new.test.tsx",
    "packages/db/src/more.test.ts",
  ]);
});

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
