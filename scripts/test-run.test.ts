import { expect, test } from "bun:test";
import { $ } from "bun";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";

test("a missing task report cannot borrow another run's report", async () => {
  const root = await mkdtemp(path.join(import.meta.dir, "../node_modules/test-run-"));
  try {
    await mkdir(path.join(root, "scripts"));
    await mkdir(path.join(root, "apps/a"), { recursive: true });
    const {
      scripts,
      devDependencies,
    }: { scripts: { test: string; "test:tooling"?: string }; devDependencies: { turbo: string } } =
      await Bun.file(path.join(import.meta.dir, "../package.json")).json();
    await Bun.write(
      path.join(root, "package.json"),
      JSON.stringify({
        name: "run-fixture",
        private: true,
        packageManager: "bun@1.4.4",
        workspaces: { packages: ["apps/*"] },
        scripts,
        devDependencies: { turbo: devDependencies.turbo },
      }),
    );
    await Bun.write(
      path.join(root, "turbo.json"),
      JSON.stringify({ tasks: { test: { cache: false } } }),
    );
    await Bun.write(path.join(root, ".gitignore"), "node_modules\n.turbo\n.test-results/\n");
    for (const file of ["replay-reports.ts", "replay-config.ts", "run-tests.ts", "test-run.ts"])
      await Bun.write(path.join(root, "scripts", file), Bun.file(path.join(import.meta.dir, file)));
    await Bun.write(
      path.join(root, "scripts/tooling.test.ts"),
      'import {test} from "bun:test"; test("tooling passed",()=>{});',
    );
    await Bun.write(
      path.join(root, "apps/a/package.json"),
      JSON.stringify({ name: "a", scripts: { test: "bun test" } }),
    );
    await Bun.write(
      path.join(root, "apps/a/cases.test.ts"),
      'import {test} from "bun:test"; test("passed case",()=>{});',
    );
    const leftover = path.join(
      root,
      "apps/b/.test-results/11111111-1111-4111-8111-111111111111/test-results.xml",
    );
    await mkdir(path.dirname(leftover), { recursive: true });
    await Bun.write(
      path.join(root, "apps/b/package.json"),
      JSON.stringify({ name: "b", scripts: { test: "true" } }),
    );
    await Bun.write(
      path.join(root, "apps/b/cases.test.ts"),
      'import {test} from "bun:test"; test("passed case",()=>{});',
    );
    await $`${process.execPath} test ./cases.test.ts --reporter=junit --reporter-outfile=${path.relative(path.join(root, "apps/b"), leftover)}`
      .cwd(path.join(root, "apps/b"))
      .quiet();
    await Bun.write(
      path.join(root, "scripts/replays.json"),
      JSON.stringify({
        test: [
          {
            test: "apps/b/cases.test.ts",
            fixed: ["passed case"],
            testAt: "b".repeat(40),
          },
        ],
      }),
    );
    await $`bun install --ignore-scripts`.cwd(root).quiet();
    const seeded = await Bun.file(leftover).text();
    const { exitCode, stdout, stderr } = await $`${process.execPath} run test`
      .cwd(root)
      .nothrow()
      .quiet();
    expect(await Bun.file(leftover).text()).toBe(seeded);
    expect(exitCode).not.toBe(0);
    expect(`${stdout}${stderr}`).toContain("Missing current-run Bun JUnit report");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
