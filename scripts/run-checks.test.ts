import { expect, test } from "bun:test";
import path from "node:path";

async function runChecks(...commands: string[]) {
  const child = Bun.spawn(
    [process.execPath, path.join(import.meta.dir, "run-checks.ts"), ...commands],
    {
      env: { ...process.env, FORCE_COLOR: undefined, NO_COLOR: "1" },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [out, err, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);
  return { out, err, code };
}

test("all checks passing exits 0 and names each one", async () => {
  const { out, code } = await runChecks("echo fine", "true");
  expect(code).toBe(0);
  expect(out).toMatch(/^ok .* echo fine$/m);
  expect(out).toMatch(/^ok .* true$/m);
});

test("every failure is printed with its output and its command, whatever finishes first", async () => {
  const { out, err, code } = await runChecks(
    "sleep 0.2; echo late >&2; exit 3",
    "echo passed",
    "echo early; exit 1",
  );
  expect(code).toBe(1);
  expect(out).toMatch(/^ok .* echo passed$/m);
  expect(err).toContain("exited with 3:\nlate");
  expect(err).toContain("exited with 1:\nearly");
  expect(err).toMatch(
    /Repeat the failures from the repo root:\n {2}sleep 0\.2.*\n {2}echo early; exit 1\n/,
  );
});

test.each(["no-such-command-here", "kill -9 $$", "false; ", "false | true"])(
  "%p counts as a failure",
  async (command) => {
    const { code } = await runChecks("true", command);
    expect(code).toBe(1);
  },
);

test("the checks run at the same time", async () => {
  const started = performance.now();
  const { code } = await runChecks(...Array.from({ length: 6 }, () => "sleep 0.5"));
  expect(code).toBe(0);
  expect(performance.now() - started).toBeLessThan(2500);
});

test("no command at all fails", async () => {
  const { code } = await runChecks();
  expect(code).not.toBe(0);
});
