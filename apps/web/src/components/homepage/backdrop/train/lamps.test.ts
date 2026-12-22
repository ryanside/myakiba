import { describe, expect, test } from "bun:test";
import { runAt } from "./lamps";
import { ARRIVE, CYCLE, DWELL } from "./timetable";

const FRAME = 1 / 60;
const LEAVES = ARRIVE + DWELL;

describe("the station's running notice", () => {
  test("stands still as a train leaves and again before the next one stands", () => {
    expect(runAt(LEAVES + 1)).toBe(0);
    expect(runAt(ARRIVE - 1)).toBe(0);
  });

  test("runs to the left a lamp at a time, over the turn of the loop too", () => {
    const steps: number[] = [];
    let before = runAt(LEAVES);
    for (let since = 0; since < CYCLE - DWELL; since += FRAME) {
      const now = runAt((LEAVES + since) % CYCLE);
      if (now !== 0) steps.push(now - before);
      before = now;
    }
    expect(Math.min(...steps)).toBe(0);
    expect(Math.max(...steps)).toBe(1);
  });
});
