import { expect, test } from "bun:test";
import path from "node:path";

const at = (p99: number) => ({ ALL: { p50: 2, p95: 8, p99 } });
const round = (head: number) => ({ base: at(17), again: at(17), head: at(head) });
const same = "same server";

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
])("the API latency check on %s", async (_, rounds, passed, worse) => {
  expect(await judged(JSON.stringify(rounds))).toEqual({ passed, worse });
});

test("the API latency check fails when a job hands over an empty round", async () => {
  expect(await judged(`[${JSON.stringify(round(17))}, , ${JSON.stringify(round(17))}]`)).toEqual({
    passed: false,
    worse: false,
  });
});
