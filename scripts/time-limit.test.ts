import { expect, test } from "bun:test";
import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("bunfig.toml loads test/time-limit.ts, which lets a tooling test take longer than Bun's 5 s", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "time-limit-"));
  const file = path.join(folder, "slow.test.ts");
  try {
    await Bun.write(file, `import { test } from "bun:test"; test("slow", () => Bun.sleep(5100));`);
    const run = await $`${process.execPath} test ${file}`
      .cwd(path.resolve(import.meta.dir, ".."))
      .quiet()
      .nothrow();
    expect(run.stderr.toString()).toContain("1 pass");
    expect(run.exitCode).toBe(0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}, 30_000);
