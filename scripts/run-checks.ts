/**
 * Runs commands at once and prints every failure, each with the line that repeats it on your machine.
 *
 *   bun scripts/run-checks.ts "bun run audit" "bunx oxfmt --check ."
 */
const commands = process.argv.slice(2);
if (commands.length === 0) throw new Error("run-checks takes the commands to run, each quoted");

type Outcome = { readonly command: string; readonly code: number; readonly output: string };

async function run(command: string): Promise<Outcome> {
  const started = performance.now();
  const child = Bun.spawn(["bash", "-e", "-o", "pipefail", "-c", `{ ${command}\n} 2>&1`], {
    env: { ...process.env, NO_COLOR: "1" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const [output, code] = await Promise.all([child.stdout.text(), child.exited]);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`${code === 0 ? "ok    " : "FAILED"} ${seconds.padStart(5)} s  ${command}`);
  return { command, code, output };
}

const outcomes = await Promise.all(commands.map(run));
const failed = outcomes.filter(({ code }) => code !== 0);
for (const { command, code, output } of failed)
  console.error(`\n${command} exited with ${code}:\n${output.trimEnd()}`);
if (failed.length > 0) {
  console.error("\nRepeat the failures from the repo root:");
  for (const { command } of failed) console.error(`  ${command}`);
  process.exit(1);
}
