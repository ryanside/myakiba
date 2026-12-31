import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";
import { serverDifference } from "./perf/same-server";

const FILES = {
  ".gitignore": "node_modules",
  "apps/server/src/index.ts": `import { greet } from "../../../packages/greet";\nimport { shared } from "../../web/src/shared";\nconsole.log(greet(), shared, require("../../../node_modules/old/index.js"));`,
  "apps/server/src/index.test.ts": "export {};",
  "apps/web/src/main.tsx": "export const page = 1;",
  "apps/web/src/shared.ts": "export const shared = 1;",
  "packages/greet.ts": `export const greet = () => "hello";`,
  "packages/contracts/package.json": "{}",
  "node_modules/old/index.js": "module.exports = __dirname;",
  "packages/db/src/scripts/push-schema.ts": `import "../guards";`,
  "packages/db/src/guards.ts": `console.log("guards");`,
  "packages/db/src/schema/order.ts": "export const order = 1;",
  "bun.lock": "{}",
  "package.json": "{}",
  "README.md": "Hello",
  "scripts/perf/measure.ts": "export const rate = 100;",
  "scripts/perf.ts": `import { limit } from "./limit";\nconsole.log(limit);`,
  "scripts/limit.ts": "export const limit = 1;",
};

let root: string;
let base: string;

const commit = (checkout: string) =>
  $`git add -A && git -c user.name=t -c user.email=t@example.invalid -c core.hooksPath=/dev/null commit -qm edit`
    .cwd(checkout)
    .quiet();

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "same-server-test-")));
  base = path.join(root, "base");
  for (const [name, text] of Object.entries(FILES)) await Bun.write(path.join(base, name), text);
  await $`git init -q`.cwd(base).quiet();
  await commit(base);
});

afterAll(async () => {
  await rm(root, { recursive: true });
});

async function editedCopy(name: string, text: string) {
  const head = path.join(await mkdtemp(path.join(root, "head-")), "checkout");
  await cp(base, head, { recursive: true });
  await Bun.write(path.join(head, name), text);
  return head;
}

async function differenceAfter(name: string, text: string) {
  const head = await editedCopy(name, text);
  if (!name.startsWith("node_modules/")) await commit(head);
  return serverDifference(base, head);
}

const CHANGED = `export const greet = () => "changed";\nexport const shared = 2;\nexport const limit = 2;\nconsole.log("changed");`;

describe("the API comparison is skipped only when nothing it runs can differ", () => {
  test.each([
    "apps/web/src/main.tsx",
    "apps/server/src/index.test.ts",
    "README.md",
    "docs/rules/web.md",
    "scripts/other.ts",
    ".github/workflows/deploy-production.yml",
  ])("a change to %s leaves nothing to compare", async (name) => {
    expect(await differenceAfter(name, CHANGED)).toBeUndefined();
  });

  test.each([
    ["apps/server/src/index.ts", "the bundle of apps/server/src/index.ts"],
    ["apps/web/src/shared.ts", "the bundle of apps/server/src/index.ts"],
    ["scripts/limit.ts", "the bundle of scripts/perf.ts"],
    ["packages/greet.ts", "packages/greet.ts"],
    ["packages/db/src/guards.ts", "packages/db/src/guards.ts"],
    ["packages/db/src/schema/added.ts", "packages/db/src/schema/added.ts"],
    ["packages/db/bunfig.toml", "packages/db/bunfig.toml"],
    ["packages/contracts/package.json", "packages/contracts/package.json"],
    ["packages/utils/src/date-only.tsx", "packages/utils/src/date-only.tsx"],
    ["apps/server/.env", "apps/server/.env"],
    ["apps/web/package.json", "apps/web/package.json"],
    [".github/workflows/ci.yml", ".github/workflows/ci.yml"],
    ["bunfig.toml", "bunfig.toml"],
    ["bun.lock", "bun.lock"],
    ["package.json", "package.json"],
    ["patches/old.patch", "patches/old.patch"],
    ["scripts/perf/measure.ts", "scripts/perf/measure.ts"],
  ])("a change to %s is compared", async (name, difference) => {
    expect(await differenceAfter(name, CHANGED)).toBe(difference);
  });

  test.each(["production", "development"])(
    "code the job runs without NODE_ENV is compared, whatever it does in %s",
    async (mode) => {
      const text = `export const limit = process.env.NODE_ENV === "${mode}" ? 1 : 2;`;
      const withLimit = await editedCopy("scripts/limit.ts", text);
      await commit(withLimit);
      const head = path.join(await mkdtemp(path.join(root, "head-")), "checkout");
      await cp(withLimit, head, { recursive: true });
      await Bun.write(path.join(head, "scripts/limit.ts"), text.replace(": 2", ": 3"));
      await commit(head);
      expect(await serverDifference(withLimit, head)).toBe("the bundle of scripts/perf.ts");
    },
  );

  test("the file a package gives code without NODE_ENV is compared, not its development one", async () => {
    const withPackage = await editedCopy(
      "node_modules/both/package.json",
      `{"exports":{"development":"./dev.js","default":"./default.js"}}`,
    );
    await Bun.write(path.join(withPackage, "node_modules/both/dev.js"), "export const limit = 1;");
    await Bun.write(
      path.join(withPackage, "node_modules/both/default.js"),
      "export const limit = 1;",
    );
    await Bun.write(path.join(withPackage, "scripts/limit.ts"), `export { limit } from "both";`);
    await commit(withPackage);
    const head = path.join(await mkdtemp(path.join(root, "head-")), "checkout");
    await cp(withPackage, head, { recursive: true });
    await Bun.write(path.join(head, "node_modules/both/default.js"), "export const limit = 2;");
    expect(await serverDifference(withPackage, head)).toBe("the bundle of scripts/perf.ts");
  });

  test("an installed package that differs is compared", async () => {
    expect(await differenceAfter("node_modules/old/index.js", "module.exports = 2;")).toBe(
      "the bundle of apps/server/src/index.ts",
    );
  });

  test("a change nobody committed is compared", async () => {
    const head = await editedCopy("apps/web/src/main.tsx", CHANGED);
    expect(await serverDifference(base, head)).toBe(`uncommitted changes in ${head}`);
  });

  test("a file whose name starts with another file's name and a tab does not stand in for it", async () => {
    const name = "packages/db/src/schema/order.ts";
    const head = await editedCopy(name, CHANGED);
    await cp(path.join(base, name), path.join(head, `${name}\tz`));
    await commit(head);
    expect(await serverDifference(base, head)).toBe(name);
  });

  test("a deleted file is compared", async () => {
    const head = await editedCopy("packages/db/src/schema/order.ts", "");
    await rm(path.join(head, "packages/db/src/schema/order.ts"));
    await commit(head);
    expect(await serverDifference(base, head)).toBe("packages/db/src/schema/order.ts");
  });

  test("a checkout whose server does not build stops the check", async () => {
    await expect(differenceAfter("apps/web/src/shared.ts", "export const = ;")).rejects.toThrow();
  });
});
