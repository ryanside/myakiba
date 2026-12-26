import { describe, expect, test } from "bun:test";
import { itemId } from "../test/fake-browser";
import { EMPTY_QUEUE, reduceQueue } from "./queue";
import type { Job, QueueAction, QueueStep, Requester, RunKey } from "./queue";

const START = 1_000_000;
const REQUESTER: Requester = { tabId: 1, context: { incognito: false, cookieStoreId: null } };

const job = (id: number): Job => ({ mfcItemId: itemId(id), context: REQUESTER.context });

function submitted(run: string, ids: readonly number[], at: number): QueueAction {
  return {
    type: "submitted",
    run: run as RunKey,
    requester: REQUESTER,
    mfcItemIds: ids.map(itemId),
    at,
  };
}

function limited(id: number, pausedUntil: number): QueueAction {
  return { type: "answered", job: job(id), outcome: { kind: "backing_off", until: pausedUntil } };
}

function answered(id: number): QueueAction {
  const page = { html: `<html>${id}</html>`, picture: null };
  return { type: "answered", job: job(id), outcome: { kind: "page", page } };
}

function play(actions: readonly QueueAction[]) {
  let state = EMPTY_QUEUE;
  const emitted: QueueStep["emit"][number][] = [];
  for (const action of actions) {
    const step = reduceQueue(state, action);
    state = step.state;
    emitted.push(...step.emit);
  }
  return {
    eventsOf: (run: string) =>
      emitted
        .filter((emission) => emission.run === run)
        .map(({ event }): object =>
          event.type === "item"
            ? {
                ...event,
                result: event.result.isOk()
                  ? { ok: true, ...event.result.value }
                  : { ok: false, error: event.result.error.code },
              }
            : event,
        ),
  };
}

const STARTED: QueueAction = { type: "started" };

describe("rate limits in the queue", () => {
  test("a rate limit backs off and keeps the item for its retry", () => {
    const { eventsOf } = play([
      submitted("a", [1], START),
      STARTED,
      limited(1, START + 10_000),
      STARTED,
      answered(1),
    ]);

    expect(eventsOf("a")).toEqual([
      { type: "status", state: "queued", mfcItemId: null, untilMs: null },
      { type: "status", state: "fetching", mfcItemId: itemId(1), untilMs: null },
      { type: "status", state: "backing_off", mfcItemId: itemId(1), untilMs: START + 10_000 },
      {
        type: "item",
        mfcItemId: itemId(1),
        result: { ok: true, html: "<html>1</html>", picture: null },
      },
      { type: "done", reason: "complete" },
    ]);
  });
});
