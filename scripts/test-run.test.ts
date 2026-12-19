import { expect, test } from "bun:test";
import { $ } from "bun";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import path from "node:path";

type Mode = "partial" | "reuse";
async function fixture(mode: Mode) {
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
    await Bun.write(
      path.join(root, ".gitignore"),
      "node_modules\n.turbo\ntest-results.xml\n.test-results/\n",
    );
    for (const file of ["replay-reports.ts", "run-tests.ts", "test-run.ts"]) {
      const source = Bun.file(path.join(import.meta.dir, file));
      if (await source.exists()) await Bun.write(path.join(root, "scripts", file), source);
    }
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
    const partial = mode === "partial";
    const leftover = path.join(
      root,
      "apps/b/.test-results/11111111-1111-4111-8111-111111111111/test-results.xml",
    );
    if (partial) {
      await mkdir(path.join(root, "apps/b"));
      await Bun.write(
        path.join(root, "apps/b/package.json"),
        JSON.stringify({ name: "b", scripts: { test: "true" } }),
      );
      await Bun.write(
        path.join(root, "apps/b/cases.test.ts"),
        'import {test} from "bun:test"; test("passed case",()=>{});',
      );
      await mkdir(path.dirname(leftover), { recursive: true });
      const seed = Bun.spawn(
        [
          process.execPath,
          "test",
          "./cases.test.ts",
          "--reporter=junit",
          `--reporter-outfile=${path.relative(path.join(root, "apps/b"), leftover)}`,
        ],
        { cwd: path.join(root, "apps/b"), stdout: "pipe", stderr: "pipe" },
      );
      await Promise.all([
        seed.exited,
        new Response(seed.stdout).text(),
        new Response(seed.stderr).text(),
      ]);
    }
    await Bun.write(
      path.join(root, "scripts/replays.json"),
      JSON.stringify({
        test: [
          {
            test: `apps/${partial ? "b" : "a"}/cases.test.ts`,
            fixed: ["passed case"],
            testAt: "b".repeat(40),
          },
        ],
      }),
    );
    await $`bun install --ignore-scripts`.cwd(root).quiet();
    const run = async (args: string[]) => {
      const child = Bun.spawn([process.execPath, ...args], {
        cwd: root,
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      return { code, output: stdout + stderr };
    };
    if (mode === "reuse") {
      await Bun.write(
        path.join(root, "reuse.ts"),
        `
        import path from "node:path";
        import {beginTestRun,consumeTestRun} from "./scripts/test-run";
        const root=process.cwd(); const run=await beginTestRun(root);
        for(const dir of [root,path.join(root,"apps/a")])
          await Bun.write(path.join(dir,run.reportFile),"<testsuites />");
        await consumeTestRun(root,run);
        await consumeTestRun(root,run);
      `,
      );
      return await run(["reuse.ts"]);
    }
    const seeded = await Bun.file(leftover).text();
    const result = await run(["run", "test"]);
    expect(await Bun.file(leftover).text()).toBe(seeded);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

for (const mode of ["partial", "reuse"] as const) {
  test(
    mode === "partial"
      ? "a missing task report cannot borrow another run's report"
      : "a consumed run handle cannot be reused",
    async () => {
      const run = await fixture(mode);
      expect(run.code).not.toBe(0);
      expect(run.output).toContain(
        mode === "reuse" ? "No active full test run" : "Missing current-run Bun JUnit report",
      );
    },
    30_000,
  );
}

test("a namespace whose lstat fails right after it is made is rolled back", async () => {
  const root = await mkdtemp(path.join(import.meta.dir, "../node_modules/test-run-"));
  try {
    await Bun.write(
      path.join(root, "package.json"),
      JSON.stringify({ workspaces: { packages: [] } }),
    );
    await Bun.write(
      path.join(root, "lstat-fault.ts"),
      `
      import * as fs from "node:fs/promises";
      import {mock} from "bun:test";
      const original=fs.lstat;
      let failed=false;
      const replacement={...fs,lstat:async(target,...args)=>{
        if(!failed && typeof target==="string" && /\\/\\.test-results\\/[0-9a-f-]{36}$/u.test(target)){
          failed=true;
          throw new Error("lstat blocked");
        }
        return original(target,...args);
      }};
      mock.module("node:fs/promises",()=>replacement);
    `,
    );
    await Bun.write(
      path.join(root, "begin.ts"),
      `
      import {beginTestRun} from ${JSON.stringify(path.join(import.meta.dir, "test-run.ts"))};
      await beginTestRun(process.cwd(),["tooling"]).catch((error)=>console.error(error.message));
    `,
    );
    const child = Bun.spawn([process.execPath, "--preload", "./lstat-fault.ts", "begin.ts"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(stdout + stderr).toContain("lstat blocked");
    expect(await readdir(path.join(root, ".test-results"))).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
