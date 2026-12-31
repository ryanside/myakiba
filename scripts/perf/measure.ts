import { clientAddress } from "./paths";
import type { Path } from "./paths";
import { cookies, k6 } from "./stack";
import type { Sample, Scenario, Side } from "./stack";

const WARMUP_SECONDS = 1;
/**
 * All sides get the same requests under the same load, each a second after the one before it. At the same instant,
 * three slow queries would wait for each other. The rest of the gap keeps every request between two others.
 */
const gapSeconds = (rate: number, sides: number) => 1 + 1 / rate / sides;
const RATE = { alone: 50, together: 100 } as const;
const SESSION_COPY_SECONDS = 5 * 60;
const MAX_LOAD_SECONDS = SESSION_COPY_SECONDS - 60;

const WORSE = { allShare: 0.1, endpointShare: 0.25, ms: 2 } as const;

export type Mode = keyof typeof RATE;

type Latency = { readonly p50: number; readonly p95: number; readonly p99: number };

function latency(samples: readonly number[]): Latency {
  const sorted = samples.toSorted((a, b) => a - b);
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

function latencies(samples: readonly Sample[]): Readonly<Record<string, Latency>> {
  const byEndpoint = Map.groupBy(samples, ({ endpoint }) => endpoint);
  return Object.fromEntries(
    [["ALL", samples] as const, ...byEndpoint].map(([name, group]) => [
      name,
      latency(group.map(({ ms }) => ms)),
    ]),
  );
}

function medianOfTurns(
  turns: readonly Readonly<Record<string, Latency>>[],
  endpoint: string,
): Latency {
  const of = (key: keyof Latency) =>
    latency(
      turns.map((turn) => {
        const found = turn[endpoint];
        if (!found) throw new Error(`a turn sent no request to ${endpoint}`);
        return found[key];
      }),
    ).p50;
  return { p50: of("p50"), p95: of("p95"), p99: of("p99") };
}

type Walk = {
  readonly firstPath: number;
  readonly pathCount: number;
  readonly step: number;
  readonly stepsDone: number;
};

export function stepReachingAll(count: number, total: number): number {
  const factor = (a: number, b: number): number => (b === 0 ? a : factor(b, a % b));
  let step = count + 1;
  while (factor(step, total) !== 1) step++;
  return step;
}

const arrival = (rate: number, duration: number, startTime: number, walk: Walk): Scenario => ({
  executor: "constant-arrival-rate",
  rate,
  timeUnit: "1s",
  duration: `${duration + WARMUP_SECONDS}s`,
  startTime: `${startTime}s`,
  preAllocatedVUs: 200,
  maxVUs: 200,
  gracefulStop: "10s",
  env: {
    FROM: String(walk.firstPath),
    COUNT: String(walk.pathCount),
    STEP: String(walk.step),
    SKIP: String(walk.stepsDone),
    WARMUP: String(rate * WARMUP_SECONDS),
  },
});

/** The times of each side, in the order of the sides. */
type Load = (seconds: number, round: number) => Promise<Sample[][] | "late">;

type Loads = { readonly [mode in Mode]: Load };

async function sendOnTime(load: Load, seconds: number, round: number): Promise<Sample[][]> {
  for (let turn = 0; turn < 5; turn++) {
    const samples = await load(seconds, round);
    if (samples !== "late") return samples;
  }
  throw new Error("k6 could not send every request on time in 5 turns");
}

export function loadOf(sides: readonly Side[], paths: readonly Path[]): Loads {
  const endpoints = [...new Set(paths.map(({ endpoint }) => endpoint))];
  const count = paths.length / endpoints.length;
  const send = async (
    scenarios: Readonly<Record<string, Walk & { readonly startTime: number }>>,
    rate: number,
    seconds: number,
  ) => {
    const cookiesOf = await Promise.all(sides.map(cookies));
    const samples = await k6(
      Object.fromEntries(
        sides.flatMap((_, side) =>
          Object.entries(scenarios).map(([name, { startTime, ...walk }]) => [
            `${side}-${name}`,
            arrival(rate, seconds, startTime + side * gapSeconds(rate, sides.length), {
              ...walk,
              firstPath: walk.firstPath + side * paths.length,
            }),
          ]),
        ),
      ),
      sides.flatMap(({ host }, side) =>
        paths.map(({ endpoint, user, path }, at) => ({
          endpoint,
          url: `${host}${path}`,
          headers: { cookie: cookiesOf[side]?.(user, at) ?? "", ...clientAddress(user) },
        })),
      ),
    );
    if (samples === "late") return samples;
    return sides.map((_, side) =>
      samples.filter(({ scenario }) => scenario.startsWith(`${side}-`)),
    );
  };
  return {
    together: (seconds, round) =>
      send(
        {
          together: {
            startTime: 0,
            firstPath: 0,
            pathCount: paths.length,
            step: stepReachingAll(count, paths.length),
            stepsDone: round * RATE.together * seconds,
          },
        },
        RATE.together,
        seconds,
      ),
    alone: async (seconds, round) => {
      const turn = seconds + WARMUP_SECONDS + 0.2;
      const size = Math.max(1, Math.floor(MAX_LOAD_SECONDS / turn));
      const samples: Sample[][] = sides.map(() => []);
      for (let first = 0; first < endpoints.length; first += size) {
        const batch = endpoints.slice(first, first + size).map((endpoint, at) => [
          endpoint.replaceAll(".", "_"),
          {
            startTime: at * turn,
            firstPath: (first + at) * count,
            pathCount: count,
            step: 1,
            stepsDone: round * RATE.alone * seconds,
          },
        ]);
        const found = await send(Object.fromEntries(batch), RATE.alone, seconds);
        if (found === "late") return found;
        for (const [side, times] of found.entries()) samples[side]?.push(...times);
      }
      return samples;
    },
  };
}

type Comparison = {
  readonly endpoint: string;
  readonly base: Latency;
  readonly again: Latency;
  readonly head: Latency;
};

export type Sides = { readonly base: Side; readonly again: Side; readonly head: Side };

/** What one round found. In CI it goes from the job that measured it to the one that judges all three. */
export type Round = Readonly<Record<keyof Sides, Readonly<Record<string, Latency>>>>;

export async function measure(
  { base, again, head }: Sides,
  paths: readonly Path[],
  {
    mode,
    round,
    seconds,
  }: { readonly mode: Mode; readonly round: number; readonly seconds: number },
): Promise<Round> {
  const [ofBase = [], ofAgain = [], ofHead = []] = await sendOnTime(
    loadOf([base, again, head], paths)[mode],
    seconds,
    round,
  );
  return { base: latencies(ofBase), again: latencies(ofAgain), head: latencies(ofHead) };
}

export function compare(rounds: readonly Round[]): Comparison[] {
  const endpoints = new Set(rounds.flatMap(({ base }) => Object.keys(base)));
  const of = (side: keyof Sides, endpoint: string) =>
    medianOfTurns(
      rounds.map((round) => round[side]),
      endpoint,
    );
  return [...endpoints].map((endpoint) => ({
    endpoint,
    base: of("base", endpoint),
    again: of("again", endpoint),
    head: of("head", endpoint),
  }));
}

export function isWorse({ endpoint, base, again, head }: Comparison): boolean {
  const slower = (of: "p95" | "p99", share: number) => {
    const slowest = Math.max(base[of], again[of]);
    const noise = Math.abs(base[of] - again[of]);
    return head[of] > slowest + Math.max(slowest * share, WORSE.ms, noise);
  };
  return endpoint === "ALL"
    ? slower("p99", WORSE.allShare)
    : slower("p99", WORSE.endpointShare) && slower("p95", WORSE.endpointShare);
}

export function report(rows: readonly Comparison[]): string {
  const ms = (value: number) => value.toFixed(1).padStart(7);
  const line = ({ base, again, head }: Comparison, of: keyof Latency) =>
    `${ms(base[of])}${ms(again[of])}${ms(head[of])}`;
  return [
    `${"base, base again, head".padEnd(28)}${["p50", "p95", "p99"].map((of) => of.padStart(21)).join("  ")}`,
    ...rows
      .toSorted((a, b) => b.base.p99 - a.base.p99)
      .map(
        (row) =>
          `${row.endpoint.padEnd(28)}${line(row, "p50")}  ${line(row, "p95")}  ${line(row, "p99")}${isWorse(row) ? "  WORSE" : ""}`,
      ),
  ].join("\n");
}
