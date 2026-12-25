import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { waitFor } from "@testing-library/react";
import { BRIDGE_CHANNEL, BRIDGE_PROTOCOL } from "@myakiba/mfc/bridge";
import { mfcItemId } from "@myakiba/mfc/page";
import type { MfcItemId } from "@myakiba/mfc/page";
import { PAGE_ORIGIN, captureIdOf, fakeExtension, fakePick } from "../../test/fake-extension";
import { elapse, elapseDuring, stopFakeTime } from "../../test/fake-time";
import { ExtensionStopped } from "./errors/extension-stopped";
import { createExtensionBridge } from "./extension-bridge";
import type { ExtensionBridge, ExtensionFetchEvent } from "./extension-bridge";

const ids = (...values: number[]): MfcItemId[] =>
  values.map((value) => mfcItemId(value)).filter((id) => id !== null);

async function collect(
  bridge: ExtensionBridge,
  mfcItemIds: readonly MfcItemId[],
  signal = new AbortController().signal,
): Promise<ExtensionFetchEvent[]> {
  const events: ExtensionFetchEvent[] = [];
  for await (const event of bridge.fetchItems(mfcItemIds, { signal })) events.push(event);
  return events;
}

const outcomes = (events: readonly ExtensionFetchEvent[]) =>
  events.flatMap((event): [number, string][] => {
    if (event.type !== "item") return [];
    const { result } = event;
    const outcome = result.isOk()
      ? "ok"
      : result.error.match({
          MfcItemFetchFailed: ({ code }) => code,
          ExtensionStopped: () => "extension_stopped",
        });
    return [[event.mfcItemId, outcome]];
  });

/** Longer than a probe waits for an answer. */
const PROBE_MS = 600;
const probe = (bridge: ExtensionBridge) => elapseDuring(PROBE_MS, () => bridge.probe());

describe("probe", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(stopFakeTime);

  test("an extension that answers hello is ready", async () => {
    const extension = fakeExtension();
    const bridge = createExtensionBridge(extension.window);

    expect(bridge.status()).toEqual({ kind: "checking" });
    expect(await probe(bridge)).toEqual({ kind: "ready", extensionVersion: "0.1.0" });
    expect(extension.posted.every((post) => post.targetOrigin === PAGE_ORIGIN)).toBe(true);
  });

  test("an extension that speaks no protocol this page speaks is outdated", async () => {
    const bridge = createExtensionBridge(fakeExtension({ protocols: { min: 0, max: 0 } }).window);

    expect(await probe(bridge)).toEqual({ kind: "outdated", extensionVersion: "0.1.0" });
  });

  test("an extension that speaks only protocol 1 is outdated", async () => {
    const bridge = createExtensionBridge(fakeExtension({ protocols: { min: 1, max: 1 } }).window);

    expect(await probe(bridge)).toEqual({ kind: "outdated", extensionVersion: "0.1.0" });
  });

  test("with no answer within 500 ms the extension is absent", async () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);
    const started = performance.now();

    const { status, tookMs } = await elapseDuring(1000, async () => ({
      status: await bridge.probe(),
      tookMs: performance.now() - started,
    }));
    expect(status).toEqual({ kind: "absent" });
    expect(tookMs).toBeGreaterThanOrEqual(500);
    expect(extension.posted.length).toBeGreaterThan(1);
  });

  test("each probe asks afresh, so removing or adding the extension shows on the next one", async () => {
    const extension = fakeExtension();
    const bridge = createExtensionBridge(extension.window);

    const kinds = [];
    kinds.push(await probe(bridge));
    extension.setInstalled(false);
    kinds.push(await probe(bridge));
    extension.setInstalled(true);
    kinds.push(await probe(bridge));

    expect(kinds.map((status) => status.kind)).toEqual(["ready", "absent", "ready"]);
  });

  test("works in a browser without Promise.withResolvers", async () => {
    const { withResolvers } = Promise;
    Reflect.deleteProperty(Promise, "withResolvers");
    try {
      const bridge = createExtensionBridge(fakeExtension().window);

      expect(await probe(bridge)).toEqual({ kind: "ready", extensionVersion: "0.1.0" });
    } finally {
      Promise.withResolvers = withResolvers;
    }
  });

  test("probes that overlap share one round of hellos", async () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);

    const [first, second] = await elapseDuring(PROBE_MS, () =>
      Promise.all([bridge.probe(), bridge.probe()]),
    );

    expect([first.kind, second.kind]).toEqual(["absent", "absent"]);
    expect(extension.posted.length).toBeLessThanOrEqual(6);
  });

  test("an unprompted announce makes the extension ready without a hello", () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);
    const seen: string[] = [];
    bridge.subscribe(() => seen.push(bridge.status().kind));

    extension.announce(null);

    expect(bridge.status().kind).toBe("ready");
    expect(seen).toEqual(["ready"]);
  });

  test("a late answer to an earlier probe does not answer a fresh one", async () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);
    await probe(bridge);
    const earlierHello = extension.posted[0]?.message.requestId ?? null;

    const fresh = bridge.probe();
    extension.announce(earlierHello);

    await elapse(PROBE_MS);
    expect(await fresh).toEqual({ kind: "absent" });
  });

  test("an unprompted announce updates the status but does not answer a probe", async () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);

    const probing = bridge.probe();
    extension.announce(null);
    expect(bridge.status().kind).toBe("ready");

    await elapse(PROBE_MS);
    expect(await probing).toEqual({ kind: "absent" });
  });

  test("an outdated extension that goes silent after its update stays outdated", async () => {
    const extension = fakeExtension({ protocols: { min: 0, max: 0 } });
    const bridge = createExtensionBridge(extension.window);
    await probe(bridge);

    extension.setInstalled(false);

    expect(await probe(bridge)).toEqual({ kind: "outdated", extensionVersion: "0.1.0" });
  });

  test("an announce from another origin or another window is ignored", async () => {
    const extension = fakeExtension({ installed: false });
    const bridge = createExtensionBridge(extension.window);
    const announce = {
      channel: BRIDGE_CHANNEL,
      requestId: null,
      event: {
        type: "announce",
        extensionVersion: "6.6.6",
        protocols: { min: BRIDGE_PROTOCOL, max: BRIDGE_PROTOCOL },
      },
    };

    extension.deliver(announce, { origin: "https://evil.example" });
    extension.deliver(announce, { source: {} });

    expect(await probe(bridge)).toEqual({ kind: "absent" });
  });
});

describe("fetchItems", () => {
  test("streams one outcome per id and turns picture bytes into a Blob", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const extension = fakeExtension({
      onFetch: (run) => {
        run.status("needs_user", 1);
        run.send({
          type: "item",
          mfcItemId: 1,
          result: {
            status: "ok",
            value: { html: "<p>1</p>", picture: { bytes, contentType: "image/jpeg" } },
          },
        });
        run.fail(2, "mfc_signed_out");
        run.done("complete");
      },
    });
    const bridge = createExtensionBridge(extension.window);

    const events = await collect(bridge, ids(1, 2));

    expect(events[0]).toEqual({ type: "status", state: "needs_user", untilMs: null });
    expect(outcomes(events)).toEqual([
      [1, "ok"],
      [2, "mfc_signed_out"],
    ]);
    const first = events[1];
    if (first?.type !== "item" || !first.result.isOk() || !first.result.value.picture) {
      throw new Error("expected item 1 to arrive with its picture");
    }
    const { html, picture } = first.result.value;
    expect(html).toBe("<p>1</p>");
    expect(picture.type).toBe("image/jpeg");
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    );
  });

  test("an error code from a newer extension reads as unknown", async () => {
    const extension = fakeExtension({
      onFetch: (run) => {
        run.fail(1, "solar_flare");
        run.done("complete");
      },
    });

    expect(outcomes(await collect(createExtensionBridge(extension.window), ids(1)))).toEqual([
      [1, "unknown"],
    ]);
  });

  test("a fetch state, done reason or event type from a newer extension reads as unknown", async () => {
    const extension = fakeExtension({
      onFetch: (run) => {
        run.status("warp_drive", 1);
        run.send({ type: "progress" });
        run.item(1);
        run.done("solar_flare");
      },
    });

    const events = await collect(createExtensionBridge(extension.window), ids(1, 2));

    expect(events[0]).toEqual({ type: "status", state: "unknown", untilMs: null });
    expect(outcomes(events)).toEqual([
      [1, "ok"],
      [2, "extension_stopped"],
    ]);
  });

  test("an item event the page cannot read leaves its id to end as extension_stopped", async () => {
    const extension = fakeExtension({
      onFetch: (run) => {
        run.send({ type: "item", mfcItemId: 1, result: { status: "ok", value: { html: "" } } });
        run.send({ type: "item", mfcItemId: 1, result: { status: "error", error: "timeout" } });
        run.send({ type: "teleport", mfcItemId: 1 });
        run.item(2);
        run.item(2);
        run.done("complete");
      },
    });

    expect(outcomes(await collect(createExtensionBridge(extension.window), ids(1, 2)))).toEqual([
      [2, "ok"],
      [1, "extension_stopped"],
    ]);
  });

  test("a closed port ends every unanswered id as extension_stopped", async () => {
    const extension = fakeExtension({
      onFetch: (run) => {
        run.item(1);
        run.done("interrupted");
      },
    });

    expect(outcomes(await collect(createExtensionBridge(extension.window), ids(1, 2, 3)))).toEqual([
      [1, "ok"],
      [2, "extension_stopped"],
      [3, "extension_stopped"],
    ]);
  });

  test("events for another request are not this run's", async () => {
    const extension = fakeExtension({
      onFetch: (run) => {
        extension.emit(crypto.randomUUID(), {
          type: "item",
          mfcItemId: 1,
          result: { status: "error", error: { code: "timeout" } },
        });
        run.item(1);
        run.done("complete");
      },
    });

    expect(outcomes(await collect(createExtensionBridge(extension.window), ids(1)))).toEqual([
      [1, "ok"],
    ]);
  });

  test("aborting posts cancel for the run and ends it at once", async () => {
    const controller = new AbortController();
    const extension = fakeExtension({
      onFetch: (run) => {
        run.item(1);
        setTimeout(() => controller.abort(), 10);
      },
    });

    const events = await collect(
      createExtensionBridge(extension.window),
      ids(1, 2, 3),
      controller.signal,
    );

    expect(outcomes(events)).toEqual([
      [1, "ok"],
      [2, "extension_stopped"],
      [3, "extension_stopped"],
    ]);
    expect(extension.cancelled).toEqual(extension.runs.map((run) => run.requestId));
  });
});

describe("picks", () => {
  const QUICK = { picksAnswerMs: 50 };

  const requestsOf = (extension: ReturnType<typeof fakeExtension>) =>
    extension.posted.map(({ message }) => message.request);

  test("takePicks reads each pick's page and its transferred picture bytes", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const extension = fakeExtension({
      picks: [
        { ...fakePick(1, "Rem 1/7"), picture: { bytes, contentType: "image/jpeg" } },
        fakePick(2, null),
      ],
    });
    const bridge = createExtensionBridge(extension.window, QUICK);

    const takePicks = await bridge.takePicks();
    const taken = takePicks.unwrap();
    if (taken === null) throw new Error("expected the extension's picks");

    expect(requestsOf(extension)).toEqual([{ type: "take-picks" }]);
    expect(taken.map(({ mfcItemId: pickId, title }) => [Number(pickId), title])).toEqual([
      [1, "Rem 1/7"],
      [2, null],
    ]);
    const [first, second] = taken;
    expect(await first?.page.text()).toBe("<html>1</html>");
    expect(first?.page.type).toBe("text/html");
    expect(first?.picture?.type).toBe("image/jpeg");
    expect(new Uint8Array((await first?.picture?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    );
    expect(second?.picture).toBeNull();
  });

  test("takePicks tells an extension that stays silent from one that holds no picks", async () => {
    const silent = fakeExtension({ picks: [fakePick(1)], answersPicks: false });
    const empty = fakeExtension({ picks: [] });

    const fromSilent = await createExtensionBridge(silent.window, QUICK).takePicks();
    const fromEmpty = await createExtensionBridge(empty.window, QUICK).takePicks();

    expect(fromSilent.unwrap()).toBeNull();
    expect(fromEmpty.unwrap()).toEqual([]);
  });

  test("takePicks reads a picks event it cannot parse as no answer", async () => {
    const extension = fakeExtension({ answersPicks: false });
    const bridge = createExtensionBridge(extension.window, QUICK);

    const taking = bridge.takePicks();
    await waitFor(() => expect(extension.posted).toHaveLength(1));
    extension.emit(extension.posted[0]?.message.requestId ?? null, {
      type: "picks",
      picks: [{ mfcItemId: 0, html: "" }],
    } as never);

    const taken = await taking;
    expect(taken.unwrap()).toBeNull();
  });

  test("takePicks ends as ExtensionStopped when the request ends without picks", async () => {
    const extension = fakeExtension({ answersPicks: false });
    const bridge = createExtensionBridge(extension.window, QUICK);

    const taking = bridge.takePicks();
    await waitFor(() => expect(extension.posted).toHaveLength(1));
    extension.emit(extension.posted[0]?.message.requestId ?? null, {
      type: "done",
      reason: "interrupted",
    });

    const taken = await taking;
    expect(taken.isErr() && ExtensionStopped.is(taken.error)).toBe(true);
  });

  test("picksSaved and picksDiscarded name their captures and resolve once the extension is done", async () => {
    const extension = fakeExtension({ picks: [fakePick(1), fakePick(2), fakePick(3)] });
    const bridge = createExtensionBridge(extension.window, QUICK);

    const saved = await bridge.picksSaved([captureIdOf(1), captureIdOf(2)]);
    const discarded = await bridge.picksDiscarded([captureIdOf(3)]);

    expect([saved.isOk(), discarded.isOk()]).toEqual([true, true]);
    expect(requestsOf(extension)).toEqual([
      { type: "picks-saved", captureIds: [captureIdOf(1), captureIdOf(2)] },
      { type: "picks-discarded", captureIds: [captureIdOf(3)] },
    ]);
    expect(extension.picks()).toEqual([]);
  });

  test("an acknowledgement nobody answers ends as ExtensionStopped", async () => {
    const extension = fakeExtension({ answersPicks: false });
    const bridge = createExtensionBridge(extension.window, QUICK);

    const discarded = await bridge.picksDiscarded([captureIdOf(3)]);

    expect(discarded.isErr() && ExtensionStopped.is(discarded.error)).toBe(true);
  });
});
