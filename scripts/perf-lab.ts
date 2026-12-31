/** Experiment only. Never merged. */
import { appendFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { $ } from "bun";
import { takeLock } from "./perf/lock";
import { loadOf, stepReachingAll } from "./perf/measure";
import { readPaths } from "./perf/paths";
import type { Path } from "./perf/paths";
import { clientAddress } from "./perf/paths";
import * as stack from "./perf/stack";
import type { Side } from "./perf/stack";

const OUT = path.join(stack.STATE, "lab");
await mkdir(OUT, { recursive: true });

export function cpu() {
  const [, user = 0, nice = 0, system = 0, idle = 0, iowait = 0, irq = 0, soft = 0, steal = 0] =
    readFileSync("/proc/stat", "utf8").split("\n")[0]!.split(/\s+/u).map(Number);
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
  sides: readonly { side: Side; cookieOf: Cookies }[],
  paths: readonly Path[],
  {
    rate,
    seconds,
    warmup,
    skip,
    stagger,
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
      sides.map((_, at) => [
        `side${at}`,
        {
          executor: "constant-arrival-rate" as const,
          rate,
          timeUnit: "1s" as const,
          duration: `${seconds + warmup}s`,
          startTime: `${stagger ? ((1000 / rate / sides.length) * at).toFixed(3) : 0}ms`,
          preAllocatedVUs: 200,
          maxVUs: 200,
          gracefulStop: "10s",
          env: {
            FROM: String(at * paths.length),
            COUNT: String(paths.length),
            STEP: String(step),
            SKIP: String(skip + (apart ? Math.round((at * paths.length) / sides.length) : 0)),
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

if (import.meta.main && process.argv[2] === "timing") {
  for (const image of [
    "postgres:18.6",
    "redis:8.8.0",
    "grafana/k6:2.4.0",
    "gcr.io/distroless/base-debian12:nonroot",
  ])
    await timed(`pull ${image}`, () => $`docker pull -q ${image}`.quiet());
  await timed("up", () => stack.up());
  await timed("db:push on an empty database", () => stack.push(stack.ROOT, "perf"));
  await timed("seed", () => stack.seed(stack.ROOT, "perf"));
  console.log(
    await stack.psql(
      "perf",
      "SELECT pg_size_pretty(pg_database_size('perf')), current_setting('shared_buffers')",
    ),
  );
  console.log(
    await stack.psql(
      "perf",
      "SELECT relname, pg_size_pretty(pg_total_relation_size(oid)) FROM pg_class WHERE relkind='r' ORDER BY pg_total_relation_size(oid) DESC LIMIT 8",
    ),
  );
  await timed("copy, WAL_LOG", async () => {
    await stack.psql("postgres", "CREATE DATABASE perf_head TEMPLATE perf");
  });
  await timed("copy, FILE_COPY", async () => {
    await stack.psql("postgres", "CREATE DATABASE perf_copy TEMPLATE perf STRATEGY FILE_COPY");
  });
  await timed("vacuum analyze the copy", () => stack.psql("perf_head", "VACUUM ANALYZE"));
  await timed("db:push on the copy", () => stack.push(stack.ROOT, "perf_head"));
  await timed("one build", () => stack.build(stack.ROOT, "base"));
  await timed("two builds at once", () =>
    Promise.all([stack.build(stack.ROOT, "base"), stack.build(stack.ROOT, "head")]),
  );
  const all = await timed("read paths", async () =>
    readPaths(await stack.databaseUrl("perf"), 200),
  );
  const base = await timed("serve base", () => stack.serve("base", "perf", "base-1"));
  const again = await stack.serve("base", "perf", "base-2");
  const head = await stack.serve("head", "perf_head", "head-1");
  await timed("lock base", () => takeLock(base, all));
  await timed("lock again and head at once", () =>
    Promise.all([takeLock(again, all), takeLock(head, all)]),
  );
  await timed("lock all three at once", () =>
    Promise.all([base, again, head].map((s) => takeLock(s, all))),
  );
  const sides = await timed("cookies, three sides at once", () =>
    Promise.all(
      [base, again, head].map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
    ),
  );
  await timed("turn of one side, 10 s", async () =>
    console.log(brief(await inTurn(base, all, 10, 0))),
  );
  for (const rate of [100, 150, 200, 250, 300])
    await timed(`three sides at once, ${rate}/s each, 20 s`, async () => {
      const turns = await atOnce(sides, all, {
        rate,
        seconds: 20,
        warmup: 1,
        skip: 0,
        stagger: true,
      });
      console.log(turns === "late" ? "LATE" : turns.map(brief).join(" | "));
    });
  await stack.down();
}

if (import.meta.main && process.argv[2] === "seed") {
  await stack.up();
  await stack.push(stack.ROOT, "perf");
  for (const jit of ["on", "off"]) {
    await stack.psql("postgres", "CREATE DATABASE try TEMPLATE perf");
    const sql = await Bun.file("scripts/perf/seed.sql").text();
    await timed(`seed, jit ${jit}`, async () => {
      const out =
        await $`docker exec -i ${stack.NAME}-postgres psql -U perf -d try -v ON_ERROR_STOP=1 < ${new Response(`\\timing on\nSET jit=${jit};\n${sql}`)}`
          .quiet()
          .text();
      console.log(out);
    });
    await stack.psql("postgres", "DROP DATABASE try");
  }
  await stack.down();
}

if (import.meta.main && process.argv[2] === "bias") {
  await stack.up();
  await stack.push(stack.ROOT, "perf");
  await stack.seed(stack.ROOT, "perf");
  await Promise.all([stack.build(stack.ROOT, "base"), stack.build(stack.ROOT, "head")]);
  for (const name of ["perf_again", "perf_head"]) await stack.copyDatabase("perf", name);
  const all = await readPaths(await stack.databaseUrl("perf"), 200);
  const own = process.argv[3] === "own";
  const servers = [
    await stack.serve("base", "perf", "base-1"),
    await stack.serve("base", own ? "perf_again" : "perf", "base-2"),
    await stack.serve("head", "perf_head", "head-1"),
  ];
  const names = servers.map(({ host }) => new URL(host).hostname);
  const usage = async () => {
    const pids = await $`docker inspect -f {{.Id}} ${[...names, `${stack.NAME}-postgres`]}`.text();
    return pids
      .trim()
      .split("\n")
      .map(
        (id) =>
          Number(
            /usage_usec (\d+)/u.exec(
              readFileSync(`/sys/fs/cgroup/system.slice/docker-${id}.scope/cpu.stat`, "utf8"),
            )?.[1],
          ) / 1e6,
      );
  };
  const self = () => {
    const { user, system } = process.cpuUsage();
    return (user + system) / 1e6;
  };
  const [before, mine] = [await usage(), self()];
  await timed("lock all three", () => Promise.all(servers.map((s) => takeLock(s, all))));
  console.log(
    "TIME cpu seconds of base, again, head, postgres, this process",
    (await usage()).map((v, at) => (v - before[at]!).toFixed(1)).join(" "),
    (self() - mine).toFixed(1),
  );
  console.log(
    `TIME ${(await $`ps -eo comm,time --sort=-time | head -14`.text()).replaceAll("\n", "; ")}`,
  );
  const direct = await Promise.all(
    names.map(async (name, at) => ({
      ...servers[at]!,
      url: `http://${(await $`docker inspect -f ${"{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"} ${name}`.text()).trim()}:3000`,
    })),
  );
  await timed("lock all three, past the port proxy", () =>
    Promise.all(direct.map((s) => takeLock(s, all))),
  );
  const sides = await Promise.all(
    servers.map(async (side) => ({ side, cookieOf: await stack.cookies(side) })),
  );
  for (const round of [0, 1, 2])
    for (const apart of [false, true]) {
      const turns = await atOnce(sides, all, {
        rate: 100,
        seconds: 30,
        warmup: 1,
        skip: round * 3000,
        stagger: true,
        apart,
      });
      console.log(
        `TIME apart ${apart} ${turns === "late" ? "LATE" : turns.map(brief).join(" | ")}`,
      );
      await save({ design: `own ${own} apart ${apart}`, round, turns });
    }
  await stack.down();
}
