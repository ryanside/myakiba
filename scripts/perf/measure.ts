import { clientAddress } from "./paths";
import type { Path } from "./paths";
import { cookies, k6 } from "./stack";
import type { Sample, Scenario, Side } from "./stack";

const WARMUP_SECONDS = 1;
const RATE = { alone: 50, together: 100 } as const;
// The session copy in a cookie lapses after five minutes, so no load may run longer on one set.
const COOKIE_SECONDS = 240;

/** `together` mixes every endpoint. `alone` gives each a turn of its own. */
export type Mode = keyof typeof RATE;

type Latency = { readonly p50: number; readonly p95: number; readonly p99: number };

function latency(samples: readonly number[]): Latency {
  const sorted = samples.toSorted((a, b) => a - b);
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

/** Each endpoint's latency in one turn, and `ALL` for every request. */
function latencies(samples: readonly Sample[]): ReadonlyMap<string, Latency> {
  const byEndpoint = Map.groupBy(samples, ({ endpoint }) => endpoint);
  return new Map(
    [["ALL", samples] as const, ...byEndpoint].map(([name, group]) => [
      name,
      latency(group.map(({ ms }) => ms)),
    ]),
  );
}

/**
 * The median of each percentile over the turns. A slow request counts in its own turn, so stalls
 * that hit other requests each time still show, and one turn slowed by other work does not.
 */
function middle(turns: readonly ReadonlyMap<string, Latency>[], endpoint: string): Latency {
  const of = (key: keyof Latency) =>
    latency(
      turns.map((turn) => {
        const found = turn.get(endpoint);
        if (!found) throw new Error(`a turn sent no request to ${endpoint}`);
        return found[key];
      }),
    ).p50;
  return { p50: of("p50"), p95: of("p95"), p99: of("p99") };
}

/** The requests a scenario walks: from the `skip`th on, `step` places at a time through `count`. */
type Slice = {
  readonly from: number;
  readonly count: number;
  readonly step: number;
  readonly skip: number;
};

/** The first step past `count` that shares no factor with `total`, so a walk reaches every request. */
function fullStep(count: number, total: number): number {
  const factor = (a: number, b: number): number => (b === 0 ? a : factor(b, a % b));
  let step = count + 1;
  while (factor(step, total) !== 1) step++;
  return step;
}

const arrival = (rate: number, duration: number, startTime: number, slice: Slice): Scenario => ({
  executor: "constant-arrival-rate",
  rate,
  timeUnit: "1s",
  duration: `${duration + WARMUP_SECONDS}s`,
  startTime: `${startTime}s`,
  preAllocatedVUs: 200,
  maxVUs: 200,
  gracefulStop: "10s",
  env: {
    FROM: String(slice.from),
    COUNT: String(slice.count),
    STEP: String(slice.step),
    SKIP: String(slice.skip),
    WARMUP: String(rate * WARMUP_SECONDS),
  },
});

/** A later `round` of `together` goes on where the one before it stopped. */
type Load = (seconds: number, round: number) => Promise<Sample[] | undefined>;

type Loads = { readonly [mode in Mode]: Load };

/** Repeats a turn in which a busy machine kept k6 from sending on time. Those times mean nothing. */
async function sent(load: Load, seconds: number, round: number): Promise<Sample[]> {
  for (let turn = 0; turn < 5; turn++) {
    const samples = await load(seconds, round);
    if (samples) return samples;
  }
  throw new Error("k6 could not send every request on time in 5 turns");
}

/** Sends requests at a fixed rate, the same ones in the same order for every side given these paths. */
export function loadOf(side: Side, paths: readonly Path[]): Loads {
  const endpoints = [...new Set(paths.map(({ endpoint }) => endpoint))];
  const count = paths.length / endpoints.length;
  const send = async (scenarios: Readonly<Record<string, Scenario>>) => {
    const cookieOf = await cookies(side);
    return k6(
      scenarios,
      paths.map(({ endpoint, user, path }, at) => ({
        endpoint,
        url: `${side.host}${path}`,
        headers: { cookie: cookieOf(user, at), ...clientAddress(user) },
      })),
    );
  };
  return {
    // One step past an endpoint's paths lands in the next endpoint, on another of its paths.
    together: (seconds, round) =>
      send({
        together: arrival(RATE.together, seconds, 0, {
          from: 0,
          count: paths.length,
          step: fullStep(count, paths.length),
          skip: round * RATE.together * (seconds + WARMUP_SECONDS),
        }),
      }),
    alone: async (seconds) => {
      const turn = seconds + WARMUP_SECONDS + 0.2;
      const size = Math.max(1, Math.floor(COOKIE_SECONDS / turn));
      const samples: Sample[] = [];
      for (let first = 0; first < endpoints.length; first += size) {
        const batch = endpoints.slice(first, first + size).map((endpoint, at) => [
          endpoint.replaceAll(".", "_"),
          arrival(RATE.alone, seconds, at * turn, {
            from: (first + at) * count,
            count,
            step: 1,
            skip: 0,
          }),
        ]);
        const found = await send(Object.fromEntries(batch));
        if (!found) return found;
        samples.push(...found);
      }
      return samples;
    },
  };
}

type Comparison = {
  readonly endpoint: string;
  readonly base: Latency;
  /** The same build as `base` on a server of its own. The gap between the two is the noise. */
  readonly again: Latency;
  readonly head: Latency;
};

export async function compare(
  { base, again }: { readonly base: Side; readonly again: Side },
  head: Side,
  paths: readonly Path[],
  {
    mode,
    rounds,
    seconds,
  }: { readonly mode: Mode; readonly rounds: number; readonly seconds: number },
): Promise<Comparison[]> {
  const sides = [base, again, head].map((side) => ({
    side,
    turns: new Array<ReadonlyMap<string, Latency>>(),
  }));
  for (const { side } of sides) {
    await loadOf(side, paths).together(10, 0);
  }
  for (let round = 0; round < rounds; round++) {
    // Turning the order around keeps a side from always running first.
    for (const { side, turns } of round % 2 === 0 ? sides : sides.toReversed()) {
      turns.push(latencies(await sent(loadOf(side, paths)[mode], seconds, round)));
    }
  }
  // The names come from the paths, so an endpoint that no turn measured throws in `middle`.
  const endpoints = new Set(["ALL", ...paths.map(({ endpoint }) => endpoint)]);
  const [ofBase = [], ofAgain = [], ofHead = []] = sides.map(({ turns }) => turns);
  return [...endpoints].map((endpoint) => ({
    endpoint,
    base: middle(ofBase, endpoint),
    again: middle(ofAgain, endpoint),
    head: middle(ofHead, endpoint),
  }));
}

/**
 * Whether the head is slower than both servers of the base, by more than the gap between them. All
 * requests together must stay within a tenth. One endpoint gets about 70 requests a turn, so its p99
 * is its slowest one and jumps by itself. It counts when its p95 got worse by a quarter too.
 */
export function isWorse({ endpoint, base, again, head }: Comparison): boolean {
  const slower = (of: "p95" | "p99", share: number) => {
    const slowest = Math.max(base[of], again[of]);
    const noise = Math.abs(base[of] - again[of]);
    return head[of] > slowest + Math.max(slowest * share, 2, noise);
  };
  return endpoint === "ALL" ? slower("p99", 0.1) : slower("p99", 0.25) && slower("p95", 0.25);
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
