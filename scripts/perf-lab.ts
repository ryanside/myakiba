/** Experiment only. Never merged. */
import { appendFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { $ } from "bun";
import { lockedRequests, takeLock } from "./perf/lock";
import { loadOf, stepReachingAll } from "./perf/measure";
import { readPaths, clientAddress } from "./perf/paths";
import type { Path } from "./perf/paths";
import * as stack from "./perf/stack";
import type { Side } from "./perf/stack";

const OUT = path.join(stack.STATE, "lab");
await mkdir(OUT, { recursive: true });

export function cpu() {
  const [, user = 0, nice = 0, system = 0, idle = 0, iowait = 0, irq = 0, soft = 0, steal = 0] =
    readFileSync("/proc/stat", "utf-8").split("\n")[0]!.split(/\s+/u).map(Number);
  return {
    busy: user + nice + system + irq + soft,
    steal,
    all: user + nice + system + idle + iowait + irq + soft + steal,
  };
}

export async function timed<T>(name: string, work: () => Promise<T>): Promise<T> {
  const from = performance.now();
  const before = cpu();
  const result = await work();
  const after = cpu();
  const share = (of: "busy" | "steal") =>
    `${((100 * (after[of] - before[of])) / Math.max(1, after.all - before.all)).toFixed(1)}%`;
  console.log(
    `TIME ${name.padEnd(44)} ${((performance.now() - from) / 1000).toFixed(2).padStart(7)} s  cpu ${share("busy")} steal ${share("steal")}`,
  );
  return result;
}

export type Turn = Record<string, number[]>;
const group = (samples: readonly { endpoint: string; ms: number }[]): Turn => {
  const turn: Turn = {};
  for (const { endpoint, ms } of samples)
    (turn[endpoint] ??= []).push(Math.round(ms * 1000) / 1000);
  return turn;
};

export type Cookies = Awaited<ReturnType<typeof stack.cookies>>;

/** All sides at the same moment, from one k6. */
export async function atOnce(
  sides: readonly { side: Side; cookieOf: Cookies; skip?: number }[],
  paths: readonly Path[],
  {
    rate,
    seconds,
    warmup,
    skip,
    stagger,
    apart,
  }: {
    rate: number;
    seconds: number;
    warmup: number;
    skip: number;
    stagger: boolean;
    apart?: boolean;
  },
): Promise<Turn[] | "late"> {
  const endpoints = new Set(paths.map(({ endpoint }) => endpoint));
  const step = stepReachingAll(paths.length / endpoints.size, paths.length);
  const samples = await stack.k6(
    Object.fromEntries(
      sides.map(({ skip: own = 0 }, at) => [
        `side${at}`,
        {
          executor: "constant-arrival-rate" as const,
          rate,
          timeUnit: "1s" as const,
          duration: `${seconds + warmup}s`,
          startTime: `${(at * ((stagger ? 1000 : 0) + 1000 / rate / sides.length)).toFixed(3)}ms`,
          preAllocatedVUs: 200,
          maxVUs: 200,
          gracefulStop: "10s",
          env: {
            FROM: String(at * paths.length),
            COUNT: String(paths.length),
            STEP: String(step),
            SKIP: String(skip + own + (apart ? Math.round((at * paths.length) / sides.length) : 0)),
            WARMUP: String(rate * warmup),
          },
        },
      ]),
    ),
    sides.flatMap(({ side, cookieOf }, n) =>
      paths.map(({ endpoint, user, path: to }, at) => ({
        endpoint: `${n}|${endpoint}`,
        url: `${side.host}${to}`,
        headers: { cookie: cookieOf(user, at), ...clientAddress(user) },
      })),
    ),
  );
  if (samples === "late") return samples;
  return sides.map((_, n) =>
    group(
      samples
        .filter(({ endpoint }) => endpoint.startsWith(`${n}|`))
        .map(({ endpoint, ms }) => ({ endpoint: endpoint.slice(2), ms })),
    ),
  );
}

export async function inTurn(side: Side, paths: readonly Path[], seconds: number, round: number) {
  const samples = await loadOf(side, paths).together(seconds, round);
  return samples === "late" ? samples : group(samples);
}

export const save = (row: unknown) =>
  appendFile(path.join(OUT, "turns.jsonl"), `${JSON.stringify(row)}\n`);

const p = (values: number[], share: number) =>
  values.toSorted((a, b) => a - b)[Math.max(0, Math.ceil(share * values.length) - 1)]!.toFixed(1);
export const brief = (turn: Turn | "late") => {
  if (turn === "late") return "LATE";
  const all = Object.values(turn).flat();
  return `n ${all.length} p50 ${p(all, 0.5)} p95 ${p(all, 0.95)} p99 ${p(all, 0.99)}`;
};

const one = (match: string, rest: object) => ({ match: `^/api/${match}$`, ...rest });
const PLANTS: Record<string, readonly object[]> = {
  null: [],
  multi: [
    one("orders/ids", { ms: 3 }),
    one("lists", { ms: 3 }),
    one("orders/(?!ids$|rows$)[^/]+", { ms: 3 }),
    one("item/[^/]+", { ms: 3 }),
    one("collection/rows", { ms: 3 }),
    one("vocabulary", { ms: 3, busy: true }),
    one("analytics", { factor: 0.25 }),
    one("search/items", { factor: 0.25 }),
    one("calendar", { factor: 0.25 }),
    one("expenses/collection", { factor: 0.4 }),
    one("dashboard", { factor: 0.4 }),
    one("search/entries/suggested", { factor: 0.4 }),
    one("lists/[^/]+", { ms: 60, chance: 0.02 }),
    one("wishlist", { ms: 60, chance: 0.05 }),
    one("trash", { ms: 60, chance: 0.1 }),
  ],
  all3ms: [{ match: "^/api/", ms: 3 }],
  all25: [{ match: "^/api/", factor: 0.25 }],
};

/** A Postgres and a server of its own for each side, both on one core that nothing else uses. */
async function pinned(plan: string): Promise<Side[]> {
  return Promise.all(
    ["base", "base", "head"].map(async (name, core) => {
      const side = await stack.serve(name, "perf", `pinned-${core}`, {
        DATABASE_URL: `postgres://perf:perf@${stack.NAME}-pg-${core}:5432/perf`,
        PLANTS: JSON.stringify(core === 2 ? PLANTS[plan] : []),
      });
      await $`docker update --cpuset-cpus ${core} ${new URL(side.host).hostname}`.quiet();
      return side;
    }),
  );
}
async function pinnedDatabases() {
  await $`docker stop ${stack.NAME}-postgres`.quiet();
  await Promise.all(
    [0, 1, 2].map(async (core) => {
      const pg = `${stack.NAME}-pg-${core}`;
      await $`docker run --rm --volumes-from ${stack.NAME}-postgres -v ${pg}:/copy --entrypoint cp postgres:18.6 -a /var/lib/postgresql/. /copy/`.quiet();
      await $`docker run -d --label ${stack.NAME}.run=1 --name ${pg} --network ${stack.NAME} --cpuset-cpus ${core} -v ${pg}:/var/lib/postgresql -e POSTGRES_PASSWORD=perf postgres:18.6`.quiet();
      while (
        (await $`docker exec ${pg} pg_isready -h 127.0.0.1 -U perf`.quiet().nothrow()).exitCode !==
        0
      )
        await Bun.sleep(100);
    }),
  );
  await $`docker update --cpuset-cpus 3 ${stack.NAME}-redis`.quiet();
  process.env.K6_CPUS = "3";
}

async function database(copies = true) {
  await timed("up", () => stack.up());
  await timed("push", () => stack.push(stack.ROOT, "perf"));
  await timed("seed", () => stack.seed(stack.ROOT, "perf"));
  await timed("builds", () =>
    Promise.all([stack.build(stack.ROOT, "base"), stack.build(stack.ROOT, "head")]),
  );
  for (const name of copies ? ["perf_again", "perf_head"] : [])
    await timed("copy", () =>
      stack.psql("postgres", `CREATE DATABASE ${name} TEMPLATE perf STRATEGY FILE_COPY`),
    );
}
const label = process.argv[4] ?? "";
const until = Date.now() + Number(process.argv[3]) * 60_000;
const cycle = (process.argv[5] ?? "null").split(",");
const servers = (plan: string, own: boolean) =>
  Promise.all([
    stack.serve("base", "perf", "base-1"),
    stack.serve("base", own ? "perf_again" : "perf", "base-2"),
    stack.serve("head", "perf_head", "head-1", { PLANTS: JSON.stringify(PLANTS[plan]) }),
  ]);

if (import.meta.main && process.argv[2] === "seedcheck") {
  await stack.up();
  await stack.push(stack.ROOT, "perf");
  await stack.psql("postgres", "CREATE DATABASE old TEMPLATE perf");
  await timed("new seed", () => stack.seed(stack.ROOT, "perf"));
  await timed("old seed", async () => {
    await stack.psql("old", await Bun.file("scripts/perf/seed-old.sql").text());
  });
  const tables = (
    await stack.psql(
      "perf",
      "SELECT relname FROM pg_class WHERE relkind='r' AND relnamespace='public'::regnamespace ORDER BY 1",
    )
  )
    .trim()
    .split("\n");
  for (const table of tables) {
    const sum = (db: string) =>
      stack.psql(db, `SELECT count(*), sum(hashtextextended(t::text, 0)) FROM "${table}" t`);
    const [now, then] = await Promise.all([sum("perf"), sum("old")]);
    console.log(
      `TIME seed rows ${table} ${now.trim()} ${now === then ? "same" : `DIFFERENT ${then.trim()}`}`,
    );
  }
}

if (import.meta.main && process.argv[2] === "new") {
  await database();
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  const rates = (process.argv[6] ?? "100").split(",").map(Number);
  for (let n = 0; Date.now() < until; n++) {
    const plan = cycle[n % cycle.length] ?? "null";
    const rate = rates[Math.floor(n / cycle.length) % rates.length] ?? 100;
    const round = Math.floor(n / cycle.length / rates.length) % 3;
    const three = await servers(plan, true);
    await Promise.all(
      three.map((side) =>
        takeLock(
          side,
          lockedRequests(all).filter(({ key }) => Number(Bun.hash(key) % 3n) === round),
        ),
      ),
    );
    const sides = await Promise.all(
      three.map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
    );
    const before = cpu();
    const turns = await atOnce(sides, all, {
      rate,
      seconds: 3000 / rate,
      warmup: 1,
      skip: round * 3000,
      stagger: true,
    });
    const after = cpu();
    console.log(
      `TIME ${n} ${plan} ${rate}/s round ${round} cpu ${((100 * (after.busy - before.busy)) / (after.all - before.all)).toFixed(0)}% ${turns === "late" ? "LATE" : turns.map(brief).join(" | ")}`,
    );
    await save({ design: "new", label, plan, rate, round, turns });
  }
}

if (import.meta.main && process.argv[2] === "old") {
  await database();
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  for (let n = 0; n === 0 || Date.now() < until; n++) {
    const plan = cycle[n % cycle.length] ?? "null";
    const three = await servers(plan, false);
    await Promise.all(three.map((side) => takeLock(side, lockedRequests(all))));
    for (const side of three) await inTurn(side, all, 10, 0);
    for (const round of [0, 1, 2]) {
      const turns: (Turn | "late")[] = ["late", "late", "late"];
      for (const at of round % 2 === 0 ? [0, 1, 2] : [2, 1, 0])
        while (turns[at] === "late") turns[at] = await inTurn(three[at]!, all, 30, round);
      console.log(`TIME ${n} old ${plan} round ${round} ${turns.map(brief).join(" | ")}`);
      await save({ design: "old", label, plan, n, round, turns });
    }
  }
}
if (import.meta.main && (process.argv[2] === "pinned" || process.argv[2] === "turns")) {
  const alone = process.argv[2] === "turns";
  const RATES = (process.argv[6] ?? "100").split(",").map(Number);
  await database(alone);
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  if (!alone) await timed("three databases", pinnedDatabases);
  for (let n = 0; Date.now() < until; n++) {
    const plan = cycle[n % cycle.length] ?? "null";
    const round = Math.floor(n / cycle.length) % 3;
    const three = alone ? await servers(plan, true) : await pinned(plan);
    await timed("a third of the answers", () =>
      Promise.all(
        three.map((side) =>
          takeLock(
            side,
            lockedRequests(all).filter(({ key }) => Number(Bun.hash(key) % 3n) === round),
          ),
        ),
      ),
    );
    const sides = await Promise.all(
      three.map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
    );
    for (const rate of alone ? RATES : [100]) {
      const load = { rate, seconds: 3000 / rate, warmup: 1, skip: round * 3000, stagger: true };
      let turns: Turn[] | "late" = [];
      const from = performance.now();
      if (alone) {
        for (const at of n % 4 < 2 ? [0, 1, 2] : [2, 1, 0]) {
          const turn: Turn[] | "late" = await atOnce([sides[at]!], all, load);
          if (turn === "late") {
            turns = "late";
            break;
          }
          turns[at] = turn[0]!;
        }
      } else turns = await atOnce(sides, all, load);
      console.log(
        `TIME ${n} ${plan} ${rate}/s round ${round} ${((performance.now() - from) / 1000).toFixed(0)} s ${turns === "late" ? "LATE" : turns.map(brief).join(" | ")}`,
      );
      await save({ design: alone ? `turns${rate}` : "pinned", label, plan, rate, round, turns });
    }
  }
}
/** Two sides at once, each on a pair of cores with a Postgres of its own. Three slots of 15 s give each side 30 s. */
if (import.meta.main && process.argv[2] === "halves") {
  await database(false);
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  await pinnedDatabases();
  delete process.env.K6_CPUS;
  const HALVES = ["0,1", "2,3"];
  const pin = async (at: number, cpus: string) => {
    await $`docker update --cpuset-cpus ${cpus} ${stack.NAME}-pg-${at} ${stack.NAME}-server-pinned-${at}`.quiet();
  };
  for (let n = 0; Date.now() < until; n++) {
    const plan = cycle[n % cycle.length] ?? "null";
    const round = Math.floor(n / cycle.length) % 3;
    const three = await pinned(plan);
    for (const at of [0, 1, 2]) await pin(at, "0-3");
    await Promise.all(
      three.map((side) =>
        takeLock(
          side,
          lockedRequests(all).filter(({ key }) => Number(Bun.hash(key) % 3n) === round),
        ),
      ),
    );
    const sides = await Promise.all(
      three.map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
    );
    const turns: Turn[] = [{}, {}, {}];
    let late = false;
    const from = performance.now();
    const sent = [0, 0, 0];
    for (const pair of [
      [0, 1],
      [2, 0],
      [1, 2],
    ]) {
      await Promise.all(pair.map((at, half) => pin(at, HALVES[half]!)));
      const found = await atOnce(
        pair.map((at) => ({ ...sides[at]!, skip: sent[at]! * 1500 })),
        all,
        { rate: 100, seconds: 15, warmup: 1, skip: round * 3000, stagger: false },
      );
      if (found === "late") {
        late = true;
        break;
      }
      for (const [nth, at] of pair.entries()) {
        sent[at]!++;
        for (const [endpoint, times] of Object.entries(found[nth]!))
          (turns[at]![endpoint] ??= []).push(...times);
      }
    }
    console.log(
      `TIME ${n} halves ${plan} round ${round} ${((performance.now() - from) / 1000).toFixed(0)} s ${late ? "LATE" : turns.map(brief).join(" | ")}`,
    );
    await save({ design: "halves", label, plan, rate: 100, round, turns: late ? "late" : turns });
  }
}
/** Which warm-up makes a round as quiet as today's? */
if (import.meta.main && process.argv[2] === "warm") {
  await database();
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  for (let n = 0; Date.now() < until; n++) {
    const [warm = "", plan = ""] = (cycle[n % cycle.length] ?? "").split("+");
    const round = (Math.floor(n / cycle.length) + n + Number(process.argv[6])) % 3;
    const three = await servers(plan, true);
    const asked = lockedRequests(all).filter(
      ({ key }) => warm === "full" || Number(Bun.hash(key) % 3n) === round,
    );
    await timed(`answers ${warm}`, () => Promise.all(three.map((side) => takeLock(side, asked))));
    const sides = await Promise.all(
      three.map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
    );
    const load = { rate: 100, seconds: 30, warmup: 1, skip: round * 3000, stagger: true };
    if (warm === "load") await atOnce(sides, all, { ...load, seconds: 10, skip: 0 });
    const turns: (Turn | "late")[] = [];
    for (const at of n % 2 === 0 ? [0, 1, 2] : [2, 1, 0]) {
      const turn: Turn[] | "late" = await atOnce([sides[at]!], all, load);
      turns[at] = turn === "late" ? turn : turn[0]!;
    }
    console.log(`TIME ${n} warm ${warm} ${plan} round ${round} ${turns.map(brief).join(" | ")}`);
    await save({ design: `warm-${warm}`, label, plan, rate: 100, round, turns });
  }
}
await stack.down();
