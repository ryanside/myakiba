import path from "node:path";
import type { Suite, TestRun } from "./test-run";
import {
  BROWSER_DIR,
  BROWSER_FILES,
  beginTestRun,
  cleanupTestRun,
  defaultSuites,
  packageSuites,
  SLOW_FILE_TIMINGS,
  suites,
  webShard,
} from "./test-run";
import { checkReplayCoverage } from "./replay-reports";

const [suite, ...options] = process.argv.slice(2);
const shardOption = /^--shard=(\d+)\/(\d+)$/.exec(suite === "web" ? (options[0] ?? "") : "");
const extra = shardOption ? options.slice(1) : options;
function isSuite(name: string): name is Suite {
  return suites.some((known) => known === name);
}
if (extra.length > 0 || (suite !== undefined && !isSuite(suite)))
  throw new Error(
    `bun run test takes no argument or one suite name: ${suites.join(", ")}. Only web takes --shard=1/4.`,
  );
const root = path.resolve(import.meta.dir, "..");
let child: ReturnType<typeof Bun.spawn> | undefined;
let interrupted: "SIGINT" | "SIGTERM" | undefined;
function interrupt(signal: "SIGINT" | "SIGTERM") {
  interrupted ??= signal;
  if (child) {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error;
    }
  }
}
process.on("SIGINT", () => interrupt("SIGINT"));
process.on("SIGTERM", () => interrupt("SIGTERM"));
let run: TestRun | undefined;
let code = 0;
try {
  run = await beginTestRun(root, suite === undefined ? defaultSuites : [suite]);
  const reporter = ["--reporter=junit", `--reporter-outfile=${run.reportFile}`];
  const workers = process.env.TEST_WORKERS;
  const parallel = workers ? [`--parallel=${workers}`] : [];
  const packageTests = (...filters: string[]) => ({
    cwd: root,
    name: "Turbo package tests",
    command: [
      path.join(root, "node_modules/.bin/turbo"),
      "run",
      "test",
      ...filters,
      "--",
      ...parallel,
      ...reporter,
    ],
  });
  const tooling = {
    cwd: root,
    name: "Tooling tests",
    command: [process.execPath, "run", "test:tooling", ...reporter],
  };
  const bySuite = {
    web: packageTests(`--filter=${packageSuites.web}`),
    server: packageTests(`--filter=${packageSuites.server}`),
    db: packageTests(`--filter=${packageSuites.db}`),
    packages: packageTests(...Object.values(packageSuites).map((name) => `--filter=!${name}`)),
    tooling,
    browser: {
      // In `apps/web` itself Bun would load the web suite's stand-in for a browser.
      cwd: path.join(root, BROWSER_DIR),
      name: "Browser tests",
      command: [process.execPath, "test", ...BROWSER_FILES.map((file) => `./${file}`)],
    },
  };
  const steps = suite === undefined ? [packageTests(), tooling] : [bySuite[suite]];
  const shard =
    shardOption && (await webShard(root, Number(shardOption[1]), Number(shardOption[2])));
  if (shard) steps[0]?.command.push(`--timings=${SLOW_FILE_TIMINGS}`, ...shard.arguments);
  for (const step of steps) {
    if (interrupted) break;
    child = Bun.spawn(step.command, {
      cwd: step.cwd,
      detached: true,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    code = await child.exited;
    child = undefined;
    if (code !== 0) {
      console.error(`${step.name} failed with exit code ${code}.`);
      break;
    }
  }
  if (!interrupted && code === 0 && suite !== "browser")
    await checkReplayCoverage(root, run, shard ?? undefined);
} finally {
  try {
    if (run) await cleanupTestRun(run);
  } catch (error) {
    console.error("Failed to remove the test reports:", error);
  }
}
if (interrupted) process.exitCode = interrupted === "SIGINT" ? 130 : 143;
else process.exitCode = code;
