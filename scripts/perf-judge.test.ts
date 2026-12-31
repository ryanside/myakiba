import { expect, test } from "bun:test";
import path from "node:path";

const at = (p99: number | null) => ({ ALL: { p50: 2, p95: 8, p99 } });
const round = (head: number | null) => ({ base: at(17), again: at(17), head: at(head) });
const empty = { base: {}, again: {}, head: {} };
const extra = { ...round(17), head: { ...at(17), "orders.new": { p50: 2, p95: 8, p99: 900 } } };
const same = "same server";
const numbered = (rounds: readonly unknown[]) =>
  JSON.stringify(rounds.map((found, index) => ({ number: index + 1, found })));

async function judged(rounds: string) {
  const judge = Bun.spawn([process.execPath, path.join(import.meta.dir, "perf.ts"), "judge"], {
    stdin: new Response(rounds),
    stdout: "pipe",
    stderr: "ignore",
  });
  const [printed, exitCode] = await Promise.all([new Response(judge.stdout).text(), judge.exited]);
  return { passed: exitCode === 0, worse: printed.includes("WORSE") };
}

test.concurrent.each([
  ["three rounds as fast as the base", [round(17), round(18), round(17)], true, false],
  ["one slow round of three", [round(17), round(40), round(17)], true, false],
  ["two slow rounds of three", [round(20), round(17), round(20)], false, true],
  ["the same server in all three", [same, same, same], true, false],
  ["a round that never came", [round(17), round(17)], false, false],
  ["a round that compared nothing", [round(17), same, round(17)], false, false],
  ["a fourth round", [round(17), round(17), round(17), round(17)], false, false],
  ["rounds without any numbers", [empty, empty, empty], false, false],
  ["a round whose p99 is not a number", [round(17), round(17), round(null)], false, false],
  ["an endpoint that only the head has", [extra, extra, extra], false, false],
])("the API latency check on %s", async (_, rounds, passed, worse) => {
  expect(await judged(numbered(rounds))).toEqual({ passed, worse });
});

test("the API latency check fails when a job hands over an empty round", async () => {
  const rounds = numbered([round(17), round(17), round(17)]).replace(
    /\{"number":2.*?\}\}\}\}/u,
    "",
  );
  expect(rounds).toContain(",,");
  expect(await judged(rounds)).toEqual({ passed: false, worse: false });
});

test("the API latency check fails when one round is counted twice", async () => {
  const twice = [1, 2, 2].map((number) => ({ number, found: round(17) }));
  expect(await judged(JSON.stringify(twice))).toEqual({ passed: false, worse: false });
});
