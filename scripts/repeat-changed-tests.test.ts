import { expect, test } from "bun:test";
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
