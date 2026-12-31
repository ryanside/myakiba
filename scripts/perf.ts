/**
 * The API's load test and contract lock, against throwaway containers with made-up collectors.
 *
 *   bun scripts/perf.ts up                          start Postgres and Redis, and seed them
 *   bun scripts/perf.ts build LABEL [CHECKOUT]      compile a checkout's server
 *   bun scripts/perf.ts record LABEL                record every answer, once
 *   bun scripts/perf.ts check LABEL [load]          compare every answer with the recorded ones
 *   bun scripts/perf.ts compare BASE HEAD [together|alone] [ROUNDS] [SECONDS]
 *   bun scripts/perf.ts ci BASE_CHECKOUT            all of it: this checkout against another, unless
 *                                                   both build the same server
 *   bun scripts/perf.ts down                        remove the containers
 */
import path from "node:path";
import { brokenKeys, takeLock } from "./perf/lock";
import type { Lock } from "./perf/lock";
import { compare, isWorse, loadOf, report } from "./perf/measure";
import type { Mode } from "./perf/measure";
import { readPaths } from "./perf/paths";
import { serverDifference } from "./perf/same-server";
import {
  build,
  copyDatabase,
  databaseUrl,
  down,
  push,
  ROOT,
  seed,
  serve,
  STATE,
  up,
} from "./perf/stack";

const DATABASE = "perf";
const HEAD_DATABASE = "perf_head";
const PATHS_PER_ENDPOINT = 200;
const LOCK = Bun.file(path.join(STATE, "lock.json"));

const paths = async () => readPaths(await databaseUrl(DATABASE), PATHS_PER_ENDPOINT);

async function start(checkout: string): Promise<void> {
  await up();
  await push(checkout, DATABASE);
  await seed(checkout, DATABASE);
}

function reportLock(recorded: Lock, now: Lock): boolean {
  const broken = brokenKeys(recorded, now);
  console.log(`${Object.keys(recorded).length} answers, ${broken.length} changed`);
  for (const key of broken.slice(0, 20)) console.log(`  ${key.slice(0, 200)}`);
  return broken.length === 0;
}

async function record(label: string): Promise<void> {
  if (await LOCK.exists()) {
    throw new Error(`${LOCK.name} exists. The lock is recorded once, before the first change`);
  }
  const lock = await takeLock(await serve(label, DATABASE, "asked"), await paths());
  await Bun.write(LOCK, JSON.stringify(lock));
  console.log(`${Object.keys(lock).length} answers recorded`);
}

async function check(label: string, underLoad: boolean): Promise<boolean> {
  const side = await serve(label, DATABASE, "asked");
  const all = await paths();
  const load = underLoad ? loadOf(side, all).together(30, 0) : undefined;
  const now = await takeLock(side, all);
  if ((await load) === "late") {
    throw new Error(
      "k6 fell behind, so the answers were not checked under the full load. Run it again",
    );
  }
  const recorded: Lock = await LOCK.json();
  return reportLock(recorded, now);
}

async function compareLabels(
  base: string,
  head: string,
  mode: Mode,
  rounds: number,
  seconds: number,
): Promise<boolean> {
  const rows = await compare(
    { base: await serve(base, DATABASE, "base-1"), again: await serve(base, DATABASE, "base-2") },
    await serve(head, DATABASE, "head-1"),
    await paths(),
    { mode, rounds, seconds },
  );
  console.log(report(rows));
  return !rows.some(isWorse);
}

async function ci(baseCheckout: string): Promise<boolean> {
  const difference = await serverDifference(baseCheckout, ROOT);
  if (difference === undefined) {
    console.log("The base and this checkout build the same server and push the same schema.");
    return true;
  }
  console.log(`Comparing the answers and the latency, because this differs: ${difference}`);
  await Promise.all([start(baseCheckout), build(baseCheckout, "base"), build(ROOT, "head")]);
  await copyDatabase(DATABASE, HEAD_DATABASE);
  await push(ROOT, HEAD_DATABASE);
  const all = await paths();
  const base = await serve("base", DATABASE, "base-1");
  const again = await serve("base", DATABASE, "base-2");
  const head = await serve("head", HEAD_DATABASE, "head-1");
  // The second base server answers them too, so that all three have run every statement as often.
  // Postgres plans a statement differently once a connection has run it five times.
  const recorded = await takeLock(base, all);
  if (!reportLock(recorded, await takeLock(again, all))) {
    throw new Error("the base answers differently from itself, so the lock cannot judge the head");
  }
  if (!reportLock(recorded, await takeLock(head, all))) return false;
  const rows = await compare({ base, again }, head, all, {
    mode: "together",
    rounds: 3,
    seconds: 30,
  });
  console.log(report(rows));
  return !rows.some(isWorse);
}

const APPROVAL = `If the change is meant, have a person approve it and add the Git trailer
"API-Change-Approved-By: <name>" to the pull request's last commit.`;

const [command, first, ...rest] = process.argv.slice(2);

async function run(): Promise<boolean> {
  if (command === "up") await start(ROOT);
  else if (command === "down") await down();
  else if (command === "build" && first) await build(rest[0] ?? ROOT, first);
  else if (command === "record" && first) await record(first);
  else if (command === "check" && first) return check(first, rest[0] === "load");
  else if (command === "compare" && first && rest[0]) {
    const [head, mode = "together", rounds = "3", seconds = "15"] = rest;
    if (mode !== "together" && mode !== "alone") throw new Error("the mode is together or alone");
    return compareLabels(first, head, mode, Number(rounds), Number(seconds));
  } else if (command === "ci" && first) {
    const passed = await ci(path.resolve(first)).finally(down);
    if (!passed) console.log(APPROVAL);
    return passed;
  } else throw new Error("see the top of scripts/perf.ts for the commands");
  return true;
}

process.exit((await run()) ? 0 : 1);
