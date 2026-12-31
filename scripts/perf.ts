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
 *   bun scripts/perf.ts round BASE_CHECKOUT NUMBER  a third of `ci`, for a machine of its own: one of the
 *                                                   3 rounds of load, and a third of the answers
 *   bun scripts/perf.ts judge                       the verdict on the latency those 3 rounds found, a JSON
 *                                                   array on standard input
 *   bun scripts/perf.ts down                        remove the containers
 */
import { appendFile } from "node:fs/promises";
import path from "node:path";
import { brokenKeys, lockedRequests, takeLock } from "./perf/lock";
import type { Lock } from "./perf/lock";
import { compare, isWorse, loadOf, measure, report } from "./perf/measure";
import type { Mode, Round, Sides } from "./perf/measure";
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
/** One for each server, because a row that one server read is faster for the next one to read. */
const AGAIN_DATABASE = "perf_again";
const HEAD_DATABASE = "perf_head";
const ROUNDS = [0, 1, 2] as const;
const ROUND_SECONDS = 30;
const PATHS_PER_ENDPOINT = 200;
const LOCK = Bun.file(path.join(STATE, "lock.json"));

const paths = async () => readPaths(await databaseUrl(DATABASE), PATHS_PER_ENDPOINT);

async function start(checkout: string): Promise<void> {
  await up();
  await push(checkout, DATABASE);
  await seed(checkout, DATABASE);
  await copyDatabase(DATABASE, AGAIN_DATABASE);
  await copyDatabase(DATABASE, HEAD_DATABASE);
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
  const lock = await takeLock(await serve(label, DATABASE, "asked"), lockedRequests(await paths()));
  await Bun.write(LOCK, JSON.stringify(lock));
  console.log(`${Object.keys(lock).length} answers recorded`);
}

async function check(label: string, underLoad: boolean): Promise<boolean> {
  const side = await serve(label, DATABASE, "asked");
  const all = await paths();
  const load = underLoad ? loadOf([side], all).together(30, 0) : undefined;
  const now = await takeLock(side, lockedRequests(all));
  if ((await load) === "late") {
    throw new Error(
      "k6 fell behind, so the answers were not checked under the full load. Run it again",
    );
  }
  const recorded: Lock = await LOCK.json();
  return reportLock(recorded, now);
}

async function serveSides(base: string, head: string): Promise<Sides> {
  const [ofBase, again, ofHead] = await Promise.all([
    serve(base, DATABASE, "base-1"),
    serve(base, AGAIN_DATABASE, "base-2"),
    serve(head, HEAD_DATABASE, "head-1"),
  ]);
  return { base: ofBase, again, head: ofHead };
}

function judge(rounds: readonly Round[]): boolean {
  const rows = compare(rounds);
  console.log(report(rows));
  return !rows.some(isWorse);
}

async function compareLabels(
  base: string,
  head: string,
  mode: Mode,
  rounds: number,
  seconds: number,
): Promise<boolean> {
  const sides = await serveSides(base, head);
  const all = await paths();
  await measure(sides, all, { mode: "together", round: 0, seconds: 10 });
  const found: Round[] = [];
  for (let round = 0; round < rounds; round++) {
    found.push(await measure(sides, all, { mode, round, seconds }));
  }
  return judge(found);
}

/** A round's number depends on the question alone, so two machines never both leave one out. */
const roundOf = (key: string) => Number(Bun.hash(key) % BigInt(ROUNDS.length));

async function measureRounds(
  baseCheckout: string,
  rounds: readonly number[],
): Promise<readonly Round[] | "same server" | "answers changed"> {
  const difference = await serverDifference(baseCheckout, ROOT);
  if (difference === undefined) {
    console.log("The base and this checkout build the same server and push the same schema.");
    return "same server";
  }
  console.log(`Comparing the answers and the latency, because this differs: ${difference}`);
  await Promise.all([start(baseCheckout), build(baseCheckout, "base"), build(ROOT, "head")]);
  const [all, sides] = await Promise.all([
    paths(),
    push(ROOT, HEAD_DATABASE).then(() => serveSides("base", "head")),
  ]);
  const asked = lockedRequests(all).filter(({ key }) => rounds.includes(roundOf(key)));
  // All three servers have run every statement as often once the load starts, because Postgres plans a statement
  // differently once a connection has run it five times. The answers also warm the servers up.
  const [recorded, again, head] = await Promise.all([
    takeLock(sides.base, asked),
    takeLock(sides.again, asked),
    takeLock(sides.head, asked),
  ]);
  if (!reportLock(recorded, again)) {
    throw new Error("the base answers differently from itself, so the lock cannot judge the head");
  }
  if (!reportLock(recorded, head)) return "answers changed";
  const found: Round[] = [];
  for (const round of rounds) {
    found.push(await measure(sides, all, { mode: "together", round, seconds: ROUND_SECONDS }));
  }
  return found;
}

async function ci(baseCheckout: string): Promise<boolean> {
  const found = await measureRounds(baseCheckout, ROUNDS);
  if (found === "same server") return true;
  return found !== "answers changed" && judge(found);
}

/** Hands the round to the job that judges all three, as an output of this step. */
async function oneRound(baseCheckout: string, number: string): Promise<boolean> {
  const round = ROUNDS[Number(number) - 1];
  if (round === undefined) throw new Error(`the round is 1 to ${ROUNDS.length}`);
  const found = await measureRounds(baseCheckout, [round]);
  if (found === "answers changed") return false;
  const output = JSON.stringify(found === "same server" ? found : found[0]);
  await appendFile(process.env.GITHUB_OUTPUT ?? "/dev/stdout", `round-${number}=${output}\n`);
  return true;
}

async function judgeOutputs(): Promise<boolean> {
  const rounds: readonly (Round | "same server")[] = await Bun.stdin.json();
  if (rounds.length !== ROUNDS.length) throw new Error(`needs ${ROUNDS.length} rounds`);
  const measured = rounds.filter((round) => round !== "same server");
  if (measured.length === 0) return true;
  if (measured.length < rounds.length) throw new Error("only some rounds compared the servers");
  return judge(measured);
}

const APPROVAL = `If the change is meant, have a person approve it and add the Git trailer
"API-Change-Approved-By: <name>" to the pull request's last commit.`;

function approvable(passed: boolean): boolean {
  if (!passed) console.log(APPROVAL);
  return passed;
}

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
    return approvable(await ci(path.resolve(first)).finally(down));
  } else if (command === "round" && first && rest[0]) {
    return approvable(await oneRound(path.resolve(first), rest[0]).finally(down));
  } else if (command === "judge") return approvable(await judgeOutputs());
  else throw new Error("see the top of scripts/perf.ts for the commands");
  return true;
}

process.exit((await run()) ? 0 : 1);
