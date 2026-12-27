import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { $ } from "bun";
import { AUTH_SECRET, clientAddress, sessionCookie, signInCommands, userId } from "./paths";

export const ROOT = path.resolve(import.meta.dir, "../..");
export const STATE = path.join(ROOT, ".perf");
const NAME = "myakiba-perf";
const LABEL = `${NAME}.run=1`;
const USERS = Array.from({ length: 413 }, (_, n) => userId(n + 1));
const K6_IMAGE = "grafana/k6:2.4.0";

export type Side = {
  readonly label: string;
  readonly database: string;
  readonly url: string;
  readonly host: string;
};

async function publishedAt(container: string, port: number): Promise<string> {
  const address = await $`docker port ${container} ${port}/tcp`.text();
  return address.trim();
}

export const databaseUrl = async (database: string) =>
  `postgres://perf:perf@${await publishedAt(`${NAME}-postgres`, 5432)}/${database}`;

async function until(what: string, ready: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (!(await ready().catch(() => false))) {
    if (Date.now() > deadline) throw new Error(`${what} did not answer within 60 s`);
    await Bun.sleep(200);
  }
}

const psql = (database: string, sql: string) =>
  $`docker exec -i ${NAME}-postgres psql -U perf -d ${database} -v ON_ERROR_STOP=1 -qtA < ${new Response(sql)}`.text();

export async function down(): Promise<void> {
  const running = await $`docker ps -aq --filter label=${LABEL}`.text();
  const ids = running.split("\n").filter(Boolean);
  if (ids.length > 0) await $`docker rm -fv ${ids}`.quiet();
  await $`docker network rm ${NAME}`.quiet().nothrow();
}

/** Starts Postgres with production's settings, and Redis with every collector signed in. */
export async function up(): Promise<void> {
  await down();
  await mkdir(STATE, { recursive: true });
  await $`docker network create ${NAME}`.quiet();
  await $`docker run -d --label ${LABEL} --name ${NAME}-postgres --network ${NAME} --cpus 4 -p 127.0.0.1::5432 -e POSTGRES_USER=perf -e POSTGRES_PASSWORD=perf -e POSTGRES_DB=perf postgres:18.6`.quiet();
  await $`docker run -d --label ${LABEL} --name ${NAME}-redis --network ${NAME} redis:8.8.0`.quiet();
  await until("Postgres", async () => {
    const asked = await $`docker exec ${NAME}-postgres pg_isready -h 127.0.0.1 -U perf`.quiet();
    return asked.exitCode === 0;
  });
  await until("Redis", async () => {
    const reply = await $`docker exec ${NAME}-redis redis-cli ping`.text();
    return reply.includes("PONG");
  });
  await $`docker exec -i ${NAME}-redis redis-cli < ${new Response(signInCommands(USERS))}`.quiet();
}

/** Pushes `checkout`'s schema, as a deploy does. */
export async function push(checkout: string, database: string): Promise<void> {
  await $`bun run db:push`
    .cwd(path.join(checkout, "packages/db"))
    .env({ ...process.env, DATABASE_URL: await databaseUrl(database) })
    .quiet();
}

/** Seeds with `checkout`'s own script when it has one, since the script fits that schema. */
export async function seed(checkout: string, database: string): Promise<void> {
  const own = Bun.file(path.join(checkout, "scripts/perf/seed.sql"));
  const script = (await own.exists()) ? own : Bun.file(path.join(import.meta.dir, "seed.sql"));
  await psql(database, await script.text());
}

export async function copyDatabase(from: string, to: string): Promise<void> {
  await psql("postgres", `DROP DATABASE IF EXISTS ${to}; CREATE DATABASE ${to} TEMPLATE ${from};`);
  await psql(to, "VACUUM ANALYZE;");
}

/** Compiles `checkout`'s server with the flags of apps/server/Dockerfile. */
export async function build(checkout: string, label: string): Promise<void> {
  const out = path.join(STATE, label);
  await mkdir(path.join(out, "dist/assets"), { recursive: true });
  await Bun.write(path.join(out, "dist/index.html"), "<!doctype html><title>perf</title>");
  await Bun.write(path.join(out, "dist/assets/empty.js"), "");
  const target = `bun-linux-${process.arch === "arm64" ? "arm64" : "x64"}`;
  await $`bun build --compile --minify --sourcemap --target=${target} ./apps/server/src/index.ts --outfile ${path.join(out, "server")}`
    .cwd(checkout)
    .env({ ...process.env, NODE_ENV: "production" })
    .quiet();
}

/** Runs a built server the way the production image does, and waits until it is healthy. */
export async function serve(label: string, database: string, name: string): Promise<Side> {
  const container = `${NAME}-server-${name}`;
  // Only a container this script made, whatever else has the name.
  const old = await $`docker ps -aq --filter label=${LABEL} --filter name=^${container}$`.text();
  if (old.trim()) await $`docker rm -f ${old.trim()}`.quiet();
  const env = {
    NODE_ENV: "production",
    BUILD_ID: "perf",
    DATABASE_URL: `postgres://perf:perf@${NAME}-postgres:5432/${database}`,
    REDIS_HOST: `${NAME}-redis`,
    REDIS_PORT: "6379",
    CORS_ORIGIN: "http://localhost:3000",
    BETTER_AUTH_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: AUTH_SECRET,
    TURNSTILE_SECRET_KEY: "perf",
    RESEND_API_KEY: "re_perf",
    RESEND_FROM_EMAIL: "perf@example.invalid",
    GOOGLE_CLIENT_ID: "perf",
    GOOGLE_CLIENT_SECRET: "perf",
    AWS_BUCKET_REGION: "us-east-1",
    AWS_BUCKET_NAME: "perf",
    AWS_ACCESS_KEY_ID: "perf",
    AWS_SECRET_ACCESS_KEY: "perf",
  };
  const flags = Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  await $`docker run -d --label ${LABEL} --name ${container} --network ${NAME} --cpus 2 -p 127.0.0.1::3000 -v ${path.join(STATE, label)}:/app:ro -w /app ${flags} --entrypoint ./server gcr.io/distroless/base-debian12:nonroot`.quiet();
  const url = `http://${await publishedAt(container, 3000)}`;
  await until(`The ${label} server`, async () => {
    const response = await fetch(`${url}/health`);
    return response.ok;
  });
  return { label, database, url, host: `http://${container}:3000` };
}

/** Cookies as a browser holds them, half with the five-minute session copy and half after it lapsed. */
export async function cookies(side: Side): Promise<(user: string, at: number) => string> {
  const cached = new Map<string, string>();
  // One at a time: Docker's port proxy resets some of 413 connections opened at once.
  for (const user of USERS) {
    const response = await fetch(`${side.url}/api/auth/get-session`, {
      headers: { cookie: sessionCookie(user), ...clientAddress(user) },
    });
    const body = (await response.json()) as { user?: { id: string } } | null;
    if (body?.user?.id !== user) throw new Error(`${user} is not signed in to ${side.label}`);
    const copy = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
    cached.set(user, [sessionCookie(user), ...copy].join("; "));
  }
  return (user, at) => (at % 2 === 0 ? (cached.get(user) ?? "") : sessionCookie(user));
}

export type Sample = { readonly endpoint: string; readonly ms: number };

export type Request = {
  readonly endpoint: string;
  readonly url: string;
  readonly headers: { readonly cookie: string; readonly "cf-connecting-ip": string };
};

export type Scenario = {
  readonly executor: "constant-arrival-rate";
  readonly rate: number;
  readonly timeUnit: "1s";
  readonly duration: string;
  readonly startTime: string;
  readonly preAllocatedVUs: number;
  readonly maxVUs: number;
  readonly gracefulStop: string;
  readonly env: Readonly<Record<"FROM" | "COUNT" | "STEP" | "SKIP" | "WARMUP", string>>;
};

/**
 * Runs load.k6 and answers every request's time, or nothing when k6 could not send them all on
 * time. It throws when a request failed.
 */
export async function k6(
  scenarios: Readonly<Record<string, Scenario>>,
  requests: readonly Request[],
): Promise<Sample[] | undefined> {
  const work = await mkdtemp(path.join(STATE, "k6-"));
  await Bun.write(path.join(work, "config.json"), JSON.stringify({ scenarios }));
  await Bun.write(
    path.join(work, "requests.tsv"),
    requests
      .map(({ endpoint, url, headers }) =>
        [endpoint, url, headers.cookie, headers["cf-connecting-ip"]].join("\t"),
      )
      .join("\n"),
  );
  await Bun.write(path.join(work, "load.js"), Bun.file(path.join(import.meta.dir, "load.k6")));
  const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
  const run =
    await $`docker run --rm --label ${LABEL} --network ${NAME} --cpus 3 --user ${user} -v ${work}:/work -w /work ${K6_IMAGE} run --quiet --no-usage-report --config config.json --out csv=samples.csv load.js`
      .quiet()
      .nothrow();
  if (run.exitCode !== 0) throw new Error(`k6 failed:\n${run.stderr.toString().slice(-3000)}`);
  const csv = await Bun.file(path.join(work, "samples.csv")).text();
  await rm(work, { recursive: true });
  const [header = "", ...lines] = csv.trim().split("\n");
  const columns = header.split(",");
  const [metric, value, name, status] = ["metric_name", "metric_value", "name", "status"].map(
    (column) => {
      if (!columns.includes(column)) throw new Error(`k6 reported no ${column} column`);
      return columns.indexOf(column);
    },
  );
  const times = lines
    .map((line) => line.split(","))
    .filter((cells) => cells[metric ?? -1] === "http_req_duration");
  const dropped = lines
    .map((line) => line.split(","))
    .filter((cells) => cells[metric ?? -1] === "dropped_iterations")
    .reduce((total, cells) => total + Number(cells[value ?? -1]), 0);
  const failed = times.filter((cells) => cells[status ?? -1] !== "200").length;
  const planned = Object.values(scenarios).reduce(
    (total, { rate, duration }) => total + rate * Number.parseInt(duration, 10),
    0,
  );
  const measured = times.filter((cells) =>
    Number.isFinite(Number.parseFloat(cells[value ?? -1] ?? "")),
  );
  if (measured.length + dropped < planned * 0.99) {
    throw new Error(`k6 reported ${measured.length} times for ${planned} requests`);
  }
  if (failed > 0) throw new Error(`${failed} requests failed`);
  if (dropped > 0) return undefined;
  return times
    .filter((cells) => cells[name ?? -1] !== "warmup")
    .map((cells) => ({
      endpoint: cells[name ?? -1] ?? "",
      ms: Number(cells[value ?? -1]),
    }));
}
