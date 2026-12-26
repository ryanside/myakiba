import { describe, expect, spyOn, test } from "bun:test";
import { Result } from "better-result";
import type { PortEvent, PortRequest } from "@myakiba/mfc/bridge";
import { ORIGINS, fakeStorageArea, ok, itemId } from "../test/fake-browser";
import type { FetchRun } from "./fetcher";
import { createPickHolders } from "./pick-holders";
import { createPicks } from "./picks";
import type { Picks } from "./picks";
import { servePort } from "./port-host";
import type { PortSender } from "./port-host";
import type { RunKey, TabContext } from "./queue";
import { PickStorageFailed } from "./errors/pick-storage-failed";

const EXTENSION_ID = "ours";
const REQUEST_ID = "6f1c1f43-1e5b-4c39-9df5-5b0c2a3e8b11";
const WWW = "https://www.myakiba.example";
const OWN_CONTENT_SCRIPT: PortSender = {
  id: EXTENSION_ID,
  frameId: 0,
  origin: ORIGINS.web,
  url: `${ORIGINS.web}/sync`,
  tab: { id: 7, incognito: false },
};

type PortMessage = {
  readonly [key: string]: string | number | readonly number[] | readonly string[];
};

function pickStore(localQuota?: number) {
  const local = fakeStorageArea(localQuota);
  return {
    local,
    picks: createPicks({
      local: local.area,
      session: fakeStorageArea().area,
      clock: { now: () => 1 },
    }),
  };
}

async function ids(picks: Picks, context: TabContext) {
  const read = await ok(picks.read(context));
  return read.map((pick) => pick.mfcItemId);
}

async function captureIds(picks: Picks, context: TabContext, mfcItemIds: readonly number[]) {
  const read = await ok(picks.read(context));
  return read.filter((pick) => mfcItemIds.includes(pick.mfcItemId)).map((pick) => pick.captureId);
}

function connect(
  sender: PortSender,
  picks: Picks = pickStore().picks,
  holders = createPickHolders(),
) {
  const posted: PortEvent[] = [];
  const submitted: FetchRun[] = [];
  const cancelled: RunKey[] = [];
  let onMessage: (message: PortRequest) => void = () => {};
  let onDisconnect = () => {};
  let disconnected = false;
  servePort(
    {
      sender,
      postMessage: (message) => posted.push(message),
      disconnect: () => {
        disconnected = true;
      },
      onMessage: {
        addListener: (listener) => {
          onMessage = listener;
        },
      },
      onDisconnect: {
        addListener: (listener) => {
          onDisconnect = listener;
        },
      },
    },
    {
      submit: (run) => submitted.push(run),
      cancel: (key) => cancelled.push(key),
    },
    picks,
    holders,
    { extensionId: EXTENSION_ID, origins: [ORIGINS.web, WWW] },
  );
  return {
    posted,
    submitted,
    cancelled,
    send: (message: PortMessage) => onMessage(message as PortRequest),
    close: () => onDisconnect(),
    disconnected: () => disconnected,
  };
}

describe("servePort", () => {
  test.each([
    ["a foreign origin", { origin: "https://evil.example", url: "https://evil.example/" }],
    ["the site's address on another scheme", { origin: WWW.replace("https:", "http:") }],
    ["a page whose address only starts like the site's", { origin: `${WWW}.evil.example` }],
    ["a child frame", { frameId: 1 }],
    ["another extension", { id: "theirs" }],
    ["no tab", { tab: undefined }],
    ["a tab of unknown browsing context", { tab: { id: 7 } }],
  ])("refuses %s", (_, change) => {
    const port = connect({ ...OWN_CONTENT_SCRIPT, ...change });
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1] });

    expect(port.disconnected()).toBe(true);
    expect(port.submitted).toEqual([]);
  });

  test("accepts Firefox's sender, which has a URL but no origin", () => {
    const port = connect({ ...OWN_CONTENT_SCRIPT, origin: undefined });
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1] });

    expect(port.submitted).toHaveLength(1);
  });

  test("runs a fetch for the sender's tab and streams its events back", () => {
    const port = connect(OWN_CONTENT_SCRIPT);
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1, 2] });
    const [run] = port.submitted;
    run?.emit({ type: "done", reason: "complete" });

    expect(run?.requester).toEqual({
      tabId: 7,
      context: { incognito: false, cookieStoreId: null },
    });
    expect(run?.mfcItemIds).toEqual([itemId(1), itemId(2)]);
    expect(port.posted).toEqual([
      { requestId: REQUEST_ID, event: { type: "done", reason: "complete" } },
    ]);
  });

  test("posts each kind of event to the port as the wire carries it", () => {
    const port = connect(OWN_CONTENT_SCRIPT);
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1, 2] });
    const [run] = port.submitted;
    const picture = { base64: "/9j/", contentType: "image/jpeg" };
    run?.emit({ type: "status", state: "fetching", mfcItemId: itemId(1), untilMs: null });
    run?.emit({
      type: "item",
      mfcItemId: itemId(1),
      result: Result.ok({ html: "<html>1</html>", picture }),
    });
    run?.emit({ type: "item", mfcItemId: itemId(2), result: Result.err({ code: "timeout" }) });
    run?.emit({ type: "done", reason: "complete" });

    expect(port.posted).toEqual([
      {
        requestId: REQUEST_ID,
        event: { type: "status", state: "fetching", mfcItemId: itemId(1), untilMs: null },
      },
      {
        requestId: REQUEST_ID,
        event: {
          type: "item",
          mfcItemId: itemId(1),
          result: { status: "ok", value: { html: "<html>1</html>", picture } },
        },
      },
      {
        requestId: REQUEST_ID,
        event: {
          type: "item",
          mfcItemId: itemId(2),
          result: { status: "error", error: { code: "timeout" } },
        },
      },
      { requestId: REQUEST_ID, event: { type: "done", reason: "complete" } },
    ]);
  });

  test("runs a fetch in the sender's container", () => {
    const port = connect({
      ...OWN_CONTENT_SCRIPT,
      tab: { id: 7, incognito: true, cookieStoreId: "firefox-private" },
    });
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1] });

    expect(port.submitted[0]?.requester.context).toEqual({
      incognito: true,
      cookieStoreId: "firefox-private",
    });
  });

  test("ignores a URL", () => {
    const port = connect(OWN_CONTENT_SCRIPT);
    port.send({ type: "fetch-url", url: `${ORIGINS.mfc}/item/1` });
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1], url: ORIGINS.mfc });

    expect(port.disconnected()).toBe(false);
    expect(port.submitted).toEqual([]);
  });

  test("a cancel or a closed port cancels the port's runs", () => {
    const port = connect(OWN_CONTENT_SCRIPT);
    port.send({ type: "fetch-items", requestId: REQUEST_ID, mfcItemIds: [1] });
    port.send({ type: "cancel", targetRequestId: REQUEST_ID });
    port.close();

    const key = port.submitted[0]?.key;
    expect<readonly (RunKey | undefined)[]>(port.cancelled).toEqual([key, key]);
  });
});

describe("picks over the port", () => {
  const OTHER_REQUEST_ID = "0b6c1d0e-55aa-4a4e-9a51-0c2b8b1c7e02";
  const NORMAL = { incognito: false, cookieStoreId: null };
  const CONTAINER = { incognito: false, cookieStoreId: "firefox-container-1" };
  const picture = { base64: "/9j/2Q==", contentType: "image/jpeg" };
  const capture = (id: number) => ({
    mfcItemId: itemId(id),
    title: `Item ${id}`,
    html: `<html>${id}</html>`,
    picture: id === 1 ? picture : null,
  });

  async function stocked(localQuota?: number) {
    const store = pickStore(localQuota);
    for (const id of [1, 2, 3]) await ok(store.picks.add(NORMAL, capture(id)));
    await ok(store.picks.add(CONTAINER, capture(4)));
    return store;
  }

  async function answered(port: Pick<ReturnType<typeof connect>, "posted">, count: number) {
    for (let turn = 0; turn < 1000 && port.posted.length < count; turn++) {
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    }
    return port.posted;
  }

  test("take-picks answers one picks event with every pick of the requester's context, and deletes none", async () => {
    const { picks } = await stocked();
    const port = connect(OWN_CONTENT_SCRIPT, picks);
    port.send({ type: "take-picks", requestId: REQUEST_ID });

    const [answer] = await answered(port, 1);
    expect(answer).toEqual({
      requestId: REQUEST_ID,
      event: {
        type: "picks",
        picks: [1, 2, 3].map((id) => ({
          ...capture(id),
          captureId: expect.any(String),
          pickedAt: 1,
        })),
      },
    });
    expect(await ok(picks.read(NORMAL))).toHaveLength(3);
  });

  test("a container's tab gets only that container's picks", async () => {
    const { picks } = await stocked();
    const port = connect(
      {
        ...OWN_CONTENT_SCRIPT,
        tab: { id: 7, incognito: false, cookieStoreId: CONTAINER.cookieStoreId },
      },
      picks,
    );
    port.send({ type: "take-picks", requestId: REQUEST_ID });

    const [answer] = await answered(port, 1);
    expect(
      answer?.event.type === "picks" && answer.event.picks.map((pick) => pick.mfcItemId),
    ).toEqual([itemId(4)]);
  });

  test.each(["picks-saved", "picks-discarded"])(
    "%s deletes those captures of the requester's context only, then answers done",
    async (type) => {
      const { picks } = await stocked();
      const named = [
        ...(await captureIds(picks, NORMAL, [1, 3])),
        ...(await captureIds(picks, CONTAINER, [4])),
      ];
      const port = connect(OWN_CONTENT_SCRIPT, picks);
      port.send({ type, requestId: REQUEST_ID, captureIds: named });

      expect(await answered(port, 1)).toEqual([
        { requestId: REQUEST_ID, event: { type: "done", reason: "complete" } },
      ]);
      expect(await ids(picks, NORMAL)).toEqual([itemId(2)]);
      expect(await ids(picks, CONTAINER)).toEqual([itemId(4)]);
    },
  );

  test.each(["picks-saved", "picks-discarded"])(
    "a late %s deletes only the capture the page took, so a re-pick made since stays",
    async (type) => {
      const { picks } = pickStore();
      await ok(picks.add(NORMAL, capture(1)));
      const port = connect(OWN_CONTENT_SCRIPT, picks);
      port.send({ type: "take-picks", requestId: REQUEST_ID });
      const [taken] = await answered(port, 1);
      const takenIds =
        taken?.event.type === "picks" ? taken.event.picks.map((pick) => pick.captureId) : [];
      await ok(picks.remove(NORMAL, [itemId(1)]));
      await ok(picks.add(NORMAL, { ...capture(1), html: "<html>again</html>" }));

      port.send({ type, requestId: OTHER_REQUEST_ID, captureIds: takenIds });

      const [, done] = await answered(port, 2);
      expect(done).toEqual({
        requestId: OTHER_REQUEST_ID,
        event: { type: "done", reason: "complete" },
      });
      const kept = await ok(picks.read(NORMAL));
      expect(kept.map((pick) => pick.html)).toEqual(["<html>again</html>"]);
    },
  );

  test("picks-saved may name more picks than a fetch may name Items", async () => {
    const { picks } = await stocked();
    const port = connect(OWN_CONTENT_SCRIPT, picks);
    const many = [
      ...(await captureIds(picks, NORMAL, [1, 2, 3])),
      ...Array.from({ length: 1500 }, () => crypto.randomUUID()),
    ];
    port.send({ type: "picks-saved", requestId: REQUEST_ID, captureIds: many });

    expect(await answered(port, 1)).toEqual([
      { requestId: REQUEST_ID, event: { type: "done", reason: "complete" } },
    ]);
    expect(await ids(picks, NORMAL)).toEqual([]);
  });

  test("a delete storage refuses keeps the picks and answers interrupted", async () => {
    const consoleWarn = spyOn(console, "warn").mockImplementation(() => {});
    const store = await stocked();
    const refusing = {
      ...store.picks,
      settle: async () =>
        Result.err(
          new PickStorageFailed({ area: "local", op: "write", cause: new Error("quota") }),
        ),
    };
    const port = connect(OWN_CONTENT_SCRIPT, refusing);
    port.send({
      type: "picks-saved",
      requestId: OTHER_REQUEST_ID,
      captureIds: await captureIds(store.picks, NORMAL, [1]),
    });

    expect(await answered(port, 1)).toEqual([
      { requestId: OTHER_REQUEST_ID, event: { type: "done", reason: "interrupted" } },
    ]);
    expect(await ok(store.picks.read(NORMAL))).toHaveLength(3);
    consoleWarn.mockRestore();
  });

  test("nothing is answered once the port closed", async () => {
    const { picks } = await stocked();
    const port = connect(OWN_CONTENT_SCRIPT, picks);
    port.send({ type: "take-picks", requestId: REQUEST_ID });
    port.close();

    await answered(port, 1);
    expect(port.posted).toEqual([]);
  });

  describe("with a page at each address of the site", () => {
    const atWww = { ...OWN_CONTENT_SCRIPT, origin: WWW, url: `${WWW}/add` };

    async function pages() {
      const { picks } = pickStore();
      await ok(picks.add(NORMAL, capture(1)));
      const holders = createPickHolders();
      const open = (sender: PortSender) => {
        const port = connect(sender, picks, holders);
        const take = async () => {
          const count = port.posted.length;
          port.send({ type: "take-picks", requestId: REQUEST_ID });
          const posted = await answered(port, count + 1);
          const answer = posted.at(-1);
          return answer?.event.type === "picks" ? answer.event.picks : [];
        };
        return { ...port, take };
      };
      return { picks, open };
    }

    /** Reports the pick from a page and answers how the extension took it. */
    async function report(
      { posted, send }: Pick<ReturnType<typeof connect>, "posted" | "send">,
      type: "picks-saved" | "picks-discarded",
      captures: readonly string[],
    ) {
      const count = posted.length;
      send({ type, requestId: OTHER_REQUEST_ID, captureIds: captures });
      await answered({ posted }, count + 1);
      return posted.at(-1)?.event;
    }

    test.each([
      ["www", atWww, OWN_CONTENT_SCRIPT],
      ["the other", OWN_CONTENT_SCRIPT, atWww],
    ])(
      "a pick taken at %s address is handed to no page of the other until its tab closes",
      async (_, one, two) => {
        const { open } = await pages();
        const [first, second] = [open(one), open(two)];

        const taken = await Promise.all([first.take(), second.take()]);
        expect(taken.map((picks) => picks.length)).toEqual([1, 0]);
        expect(await first.take()).toHaveLength(1);
        first.close();
        expect(await second.take()).toHaveLength(1);
      },
    );

    test("two pages of one address both get the pick, and share it by their own locks", async () => {
      const { open } = await pages();

      expect(await open(atWww).take()).toHaveLength(1);
      expect(await open(atWww).take()).toHaveLength(1);
      expect(await open(OWN_CONTENT_SCRIPT).take()).toEqual([]);
    });

    test("a page that closed while its picks were read holds none", async () => {
      const { open } = await pages();
      const leaving = open(atWww);
      leaving.send({ type: "take-picks", requestId: REQUEST_ID });
      leaving.close();

      expect(await open(OWN_CONTENT_SCRIPT).take()).toHaveLength(1);
    });

    test("a discard from a page whose pick the other address took since is refused, and its save is not", async () => {
      const { picks, open } = await pages();
      const captures = await captureIds(picks, NORMAL, [1]);
      // A restarted background knows no holder, so the first address to take has the pick.
      expect(await open(OWN_CONTENT_SCRIPT).take()).toHaveLength(1);
      const stale = open(atWww);

      expect(await report(stale, "picks-discarded", captures)).toEqual({
        type: "done",
        reason: "interrupted",
      });
      expect(await stale.take()).toEqual([]);
      expect(await ids(picks, NORMAL)).toEqual([itemId(1)]);
      expect(await report(stale, "picks-saved", captures)).toEqual({
        type: "done",
        reason: "complete",
      });
      expect(await ids(picks, NORMAL)).toEqual([]);
    });

    test("a pick discarded while the other address's take is read is not handed over", async () => {
      const { picks, open } = await pages();
      const captures = await captureIds(picks, NORMAL, [1]);
      const [other, stale] = [open(OWN_CONTENT_SCRIPT), open(atWww)];

      const [taken, discarded] = await Promise.all([
        other.take(),
        report(stale, "picks-discarded", captures),
      ]);

      expect(taken).toEqual([]);
      expect(discarded).toEqual({ type: "done", reason: "complete" });
    });

    test("a new pick of an Item whose earlier pick the other address holds is free", async () => {
      const { picks, open } = await pages();
      await open(atWww).take();
      await ok(picks.add(NORMAL, capture(1)));

      expect(await open(OWN_CONTENT_SCRIPT).take()).toHaveLength(1);
    });
  });

  test("a refused port deletes nothing", async () => {
    const { picks } = await stocked();
    const port = connect(
      { ...OWN_CONTENT_SCRIPT, origin: ORIGINS.mfc, url: `${ORIGINS.mfc}/item/1` },
      picks,
    );
    port.send({
      type: "picks-discarded",
      requestId: REQUEST_ID,
      captureIds: await captureIds(picks, NORMAL, [1, 2, 3]),
    });

    await answered(port, 1);
    expect(port.disconnected()).toBe(true);
    expect(await ok(picks.read(NORMAL))).toHaveLength(3);
  });
});
