import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { EMAIL_VERIFICATION_REQUIRED } from "@myakiba/contracts/shared/messages";
import {
  delegatingBridge,
  fakeExtension,
  captureIdOf,
  fakePick,
} from "../../../test/fake-extension";
import type { FakePick } from "../../../test/fake-extension";
import { fakeLocks } from "../../../test/fake-locks";
import type { AddChoices } from "./add";

type Answer =
  | { readonly data: unknown; readonly error: null }
  | {
      readonly data: null;
      readonly error: { readonly status: number; readonly value: unknown };
      readonly response?: Response;
    };

const ok = <Data,>(data: Data): Answer => ({ data, error: null });
const existing = (picture: string) => async (mfcItemId: number) =>
  ok({
    saved: "existing",
    itemId: `item-${mfcItemId}`,
    mfcItemId,
    picture,
    selections: { moved: 0, cleared: 0 },
  });
const refused = (status: number, value: string): Answer => ({
  data: null,
  error: { status, value },
  response: new Response(String(value), { status }),
});
const unreachable: Answer = { data: null, error: { status: 503, value: new TypeError("offline") } };

const COMMITTED = { committed: [], orderId: null, wishlistAdded: 1, listIds: [] };

const server = {
  itemQueries: [] as unknown[],
  commits: [] as { readonly commitId: string }[],
  commitAnswer: (): Answer | Promise<Answer> => ok(COMMITTED),
  uploads: [] as { readonly mfcItemId: number; readonly page: File; readonly picture?: File }[],
  uploadAnswer: async (mfcItemId: number): Promise<Answer> =>
    ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId }),
};

await mock.module("@/lib/treaty-client", () => ({
  app: {
    api: {
      add: {
        items: {
          get: async ({ query }: { readonly query: unknown }) => {
            server.itemQueries.push(query);
            return ok({ items: [] });
          },
        },
        commit: {
          post: async (body: { readonly commitId: string }) => {
            server.commits.push(body);
            return server.commitAnswer();
          },
        },
      },
      "mfc-items": {
        post: async (body: (typeof server.uploads)[number]) => {
          server.uploads.push(body);
          return server.uploadAnswer(body.mfcItemId);
        },
      },
    },
  },
}));

let extension = fakeExtension();
const { createExtensionBridge } = await import("@/lib/extension-bridge");
let bridge = createExtensionBridge(extension.window, { picksAnswerMs: 50 });
await mock.module("@/lib/extension-bridge", () => ({
  createExtensionBridge,
  extensionBridge: delegatingBridge(() => bridge),
}));

const { Toaster, toast } = await import("@/components/ui/toast");
const { forgetAccountStorage } = await import("@/lib/account-storage");
const { inFamilies } = await import("../catalog");
const { tabUploadSlots } = await import("../upload-slots");
const { pickFailureCopy } = await import("@/lib/pick-failure");
const { add, useCommitAdd, usePickIntake } = await import("./add");
const { useClearServerData, useResetServerData } = await import("./session");

const toastAdd = spyOn(toast, "add");

const realVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
});

afterEach(() => {
  sessionStorage.clear();
  if (realVisibility) Object.defineProperty(document, "visibilityState", realVisibility);
  else Reflect.deleteProperty(document, "visibilityState");
  server.itemQueries = [];
  server.commits = [];
  server.commitAnswer = () => ok(COMMITTED);
  server.uploads = [];
  server.uploadAnswer = async (mfcItemId) =>
    ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
  toastAdd.mockClear();
});

function withClient(queryClient = new QueryClient()) {
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe("add.items", () => {
  test("is keyed in the itemDatabase family and asks for the draft's ids", async () => {
    const { queryClient } = withClient();

    await queryClient.fetchQuery(add.items.options(["item-1", "item-2"]));

    expect(inFamilies(add.items.key(["item-1"]), ["itemDatabase"])).toBe(true);
    expect(add.items.key(["item-1", "item-2"])).toEqual([
      "item-database-items",
      "add",
      ["item-1", "item-2"],
    ]);
    expect(server.itemQueries).toEqual([{ ids: ["item-1", "item-2"] }]);
  });

  test("answers an empty draft without a request", async () => {
    const { queryClient } = withClient();

    expect(await queryClient.fetchQuery(add.items.options([]))).toEqual({ items: [] });
    expect(server.itemQueries).toEqual([]);
  });
});

const CHOICES: AddChoices = {
  rows: [{ itemId: "item-1", price: null }],
  ownership: { kind: "none" },
  wishlist: true,
  listIds: [],
};

const SHARED = {
  shop: "AmiAmi",
  collectionDate: null,
  shippingMethod: "n/a",
  condition: "New",
  count: 1,
} as const;

function renderCommit(queryClient?: QueryClient, userId = "collector") {
  const { wrapper } = withClient(queryClient);
  return renderHook(() => useCommitAdd(userId), { wrapper }).result;
}

describe("an Add commit", () => {
  test("refetches the Collection, Order, Wishlist, List and Item Database reads, and no others", async () => {
    const queryClient = new QueryClient();
    const keys = {
      collection: ["collection", { page: 1 }],
      orders: ["orders", {}],
      wishlist: ["wishlist", "items", { releaseStatus: "all" }],
      lists: ["lists"],
      itemDatabase: ["item-database-items", "add", ["item-1"]],
      dashboard: ["dashboard"],
      releases: ["itemReleases", "item-1"],
      version: ["version"],
    } as const;
    for (const key of Object.values(keys)) queryClient.setQueryData(key, {});
    const commit = renderCommit(queryClient);

    const committed = await act(() => commit.current.run(CHOICES));

    expect(committed.isOk()).toBe(true);
    expect(
      Object.fromEntries(
        Object.entries(keys).map(([name, key]) => [
          name,
          queryClient.getQueryState(key)?.isInvalidated,
        ]),
      ),
    ).toEqual({
      collection: true,
      orders: true,
      wishlist: true,
      lists: true,
      itemDatabase: true,
      dashboard: true,
      releases: false,
      version: false,
    });
  });

  test("that fails refetches nothing", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["collection"], {});
    server.commitAnswer = () => unreachable;
    const commit = renderCommit(queryClient);

    await act(() => commit.current.run(CHOICES));

    expect(queryClient.getQueryState(["collection"])?.isInvalidated).toBe(false);
  });

  test("sends the same commitId when the same click is retried, and a new one for a new click", async () => {
    const commit = renderCommit();

    server.commitAnswer = () => unreachable;
    await act(() => commit.current.run(CHOICES));
    server.commitAnswer = () => ok(COMMITTED);
    await act(() => commit.current.run(CHOICES));
    await act(() => commit.current.run(CHOICES));

    const [failed, retried, next] = server.commits.map((sent) => sent.commitId);
    expect(failed).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u);
    expect(retried).toBe(failed);
    expect(next).not.toBe(failed);
  });

  test("a retry nine minutes after the first send starts a new commit", async () => {
    const commit = renderCommit();
    const now = spyOn(Date, "now");
    try {
      server.commitAnswer = () => unreachable;
      for (const minute of [0, 8.99, 9]) {
        now.mockReturnValue(Date.UTC(2026, 10, 8, 12) + minute * 60_000);
        await act(() => commit.current.run(CHOICES));
      }
    } finally {
      now.mockRestore();
    }

    const [first, retried, late] = server.commits.map((sent) => sent.commitId);
    expect(retried).toBe(first);
    expect(late).not.toBe(first);
  });

  test("another account in the tab never sends the last account's commitId", async () => {
    const accounts = ["collector", "other-collector", "collector"].map((userId) =>
      renderCommit(undefined, userId),
    );
    server.commitAnswer = () => unreachable;
    for (const commit of accounts) await act(() => commit.current.run(CHOICES));

    const [first, other, back] = server.commits.map((sent) => sent.commitId);
    expect(other).not.toBe(first);
    expect(back).not.toBe(first);
  });

  test("an Add answered after another account signs in leaves that account's commitId for its retry", async () => {
    const queryClient = new QueryClient();
    const { wrapper } = withClient(queryClient);
    const lastAnswer = Promise.withResolvers<Answer>();
    server.commitAnswer = () => lastAnswer.promise;
    const last = renderCommit(queryClient);
    const lastAdd = last.current.run(CHOICES);
    await waitFor(() => expect(server.commits).toHaveLength(1));
    const reset = renderHook(useResetServerData, { wrapper }).result;
    await act(async () => {
      forgetAccountStorage();
      await reset.current();
    });
    server.commitAnswer = () => unreachable;
    const next = renderCommit(queryClient, "other-collector");
    await act(() => next.current.run(CHOICES));

    await act(async () => {
      lastAnswer.resolve(ok(COMMITTED));
      await lastAdd;
    });
    await act(() => next.current.run(CHOICES));

    const [, first, retried] = server.commits.map((sent) => sent.commitId);
    expect(retried).toBe(first);
  });

  test("keeps the commitId when a retry rebuilds the same choices in another property order", async () => {
    const commit = renderCommit();

    server.commitAnswer = () => unreachable;
    await act(() =>
      commit.current.run({
        rows: [{ itemId: "item-1", price: 1200 }],
        ownership: { kind: "collection", shared: SHARED },
        wishlist: false,
        listIds: ["list-1"],
      }),
    );
    server.commitAnswer = () => ok(COMMITTED);
    await act(() =>
      commit.current.run({
        listIds: ["list-1"],
        wishlist: false,
        ownership: {
          shared: Object.fromEntries(Object.entries(SHARED).toReversed()) as typeof SHARED,
          kind: "collection",
        },
        rows: [{ price: 1200, itemId: "item-1" }],
      }),
    );

    const [failed, retried] = server.commits.map((sent) => sent.commitId);
    expect(retried).toBe(failed);
  });

  test("starts a new commit when a nested choice changes after a failure", async () => {
    const commit = renderCommit();

    server.commitAnswer = () => unreachable;
    await act(() =>
      commit.current.run({ ...CHOICES, ownership: { kind: "collection", shared: SHARED } }),
    );
    await act(() =>
      commit.current.run({
        ...CHOICES,
        ownership: { kind: "collection", shared: { ...SHARED, condition: "Pre-Owned" } },
      }),
    );

    const [first, second] = server.commits.map((sent) => sent.commitId);
    expect(second).not.toBe(first);
  });

  test("starts a new commit when the choices change after a failure", async () => {
    const commit = renderCommit();

    server.commitAnswer = () => refused(404, "Some items are no longer in the item database");
    await act(() => commit.current.run(CHOICES));
    await act(() => commit.current.run({ ...CHOICES, rows: [{ itemId: "item-2", price: null }] }));

    const [first, second] = server.commits.map((sent) => sent.commitId);
    expect(second).not.toBe(first);
  });

  test.each([
    [
      "an Item gone",
      refused(404, "Some items are no longer in the item database"),
      "Some items are no longer in the item database",
    ],
    [
      "a reused commitId",
      refused(409, "This was already saved with different choices"),
      "This was already saved with different choices",
    ],
    ["an unverified email", refused(403, EMAIL_VERIFICATION_REQUIRED), EMAIL_VERIFICATION_REQUIRED],
    [
      "the hourly limit",
      refused(429, "Rate limit exceeded, try again in 60 seconds"),
      "Too many added this hour. Try again soon.",
    ],
  ])("refused for %s says why", async (_cause, answer, description) => {
    server.commitAnswer = () => answer;
    const commit = renderCommit();

    const committed = await act(() => commit.current.run(CHOICES));

    expect(committed.isErr()).toBe(true);
    expect(toastAdd).toHaveBeenCalledWith({
      type: "error",
      title: "Couldn't add items",
      description,
    });
  });

  test("refused by a server error says only what failed", async () => {
    server.commitAnswer = () => refused(500, "boom");
    const commit = renderCommit();

    const committed = await act(() => commit.current.run(CHOICES));

    expect(committed.isErr()).toBe(true);
    expect(toastAdd).toHaveBeenCalledWith({ type: "error", title: "Couldn't add items" });
  });
});

function loadExtension(picks: readonly FakePick[]) {
  extension = fakeExtension({ picks });
  bridge = createExtensionBridge(extension.window, { picksAnswerMs: 50 });
}

function renderIntake({
  emailVerified = true,
  queryClient,
}: { readonly emailVerified?: boolean; readonly queryClient?: QueryClient } = {}) {
  const draft: string[] = [];
  const { wrapper } = withClient(queryClient);
  const { result, unmount } = renderHook(
    () => usePickIntake({ emailVerified, onSaved: (itemIds) => draft.push(...itemIds) }),
    { wrapper },
  );
  return { result, draft, unmount };
}

describe("pick intake", () => {
  test("pulls on load and whenever the tab shows again, never while it is hidden", async () => {
    loadExtension([]);
    renderIntake();
    await waitFor(() => expect(extension.takes()).toBe(1));

    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(extension.takes()).toBe(2));
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await Bun.sleep(100);
    const whileHidden = extension.takes();
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));

    expect(whileHidden).toBe(2);
    await waitFor(() => expect(extension.takes()).toBe(3));
  });

  test("uploads each pick's page and picture, adds its Item and reports it saved", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    loadExtension([{ ...fakePick(98_777), picture: { bytes, contentType: "image/jpeg" } }]);
    const queryClient = new QueryClient();
    queryClient.setQueryData(["item-database-items", { search: "rem" }], {});

    const { draft } = renderIntake({ queryClient });

    await waitFor(() => expect(extension.acknowledged).toHaveLength(1));
    const [upload] = server.uploads;
    expect(upload?.mfcItemId).toBe(98_777);
    expect(await upload?.page.text()).toBe("<html>98777</html>");
    expect(upload?.picture?.type).toBe("image/jpeg");
    expect(draft).toEqual(["item-98777"]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [captureIdOf(98_777)] },
    ]);
    expect(
      queryClient.getQueryState(["item-database-items", { search: "rem" }])?.isInvalidated,
    ).toBe(true);
  });

  test("uploads nothing for an unverified email and keeps the picks", async () => {
    loadExtension([fakePick(1)]);

    const { result } = renderIntake({ emailVerified: false });

    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(result.current.rows[0]).toMatchObject({
      state: "failed",
      reason: { kind: "unverified" },
    });
    expect(server.uploads).toEqual([]);
    expect(extension.picks()).toHaveLength(1);
  });

  test("shares the tab's two upload slots with Item Refresh", async () => {
    loadExtension([fakePick(1), fakePick(2)]);
    const held: (() => void)[] = [];
    server.uploadAnswer = async (mfcItemId) => {
      await new Promise<void>((resolve) => {
        held.push(resolve);
      });
      return ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
    };
    await tabUploadSlots.take();
    await tabUploadSlots.take();

    const { result } = renderIntake();
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    await Bun.sleep(50);
    const whileRefreshing = server.uploads.length;
    tabUploadSlots.give();
    await waitFor(() => expect(server.uploads).toHaveLength(1));
    await Bun.sleep(50);
    const withOneSlot = server.uploads.length;
    tabUploadSlots.give();
    await waitFor(() => expect(server.uploads).toHaveLength(2));
    for (const release of held) release();

    expect([whileRefreshing, withOneSlot]).toEqual([0, 1]);
    await waitFor(() => expect(result.current.rows).toEqual([]));
  });

  test.each([
    [
      "an NSFW page under SFW mode",
      refused(400, "Turn off SFW mode in your MyFigureCollection menu to save this NSFW item"),
      {
        kind: "rejected",
        message: "Turn off SFW mode in your MyFigureCollection menu to save this NSFW item",
      },
    ],
    ["an unverified email", refused(403, EMAIL_VERIFICATION_REQUIRED), { kind: "unverified" }],
    [
      "the hourly limit",
      refused(429, "Rate limit exceeded, try again in 60 seconds"),
      { kind: "busy" },
    ],
    ["a server error", refused(500, "boom"), { kind: "unsaved" }],
  ])("keeps a pick refused for %s and shows why", async (_cause, answer, reason) => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = async () => answer;

    const { result } = renderIntake();

    await waitFor(() => expect(result.current.rows[0]?.state).toBe("failed"));
    expect(result.current.rows[0]).toMatchObject({ state: "failed", reason });
    expect(extension.acknowledged).toEqual([]);
    expect(toastAdd).not.toHaveBeenCalled();
  });

  test("says the extension stopped when a take ends without picks, and clears it on the next answer", async () => {
    loadExtension([]);
    const { result } = renderIntake();
    await waitFor(() => expect(extension.takes()).toBe(1));
    expect(result.current.stopped).toBe(false);

    extension.stopTakes(true);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(result.current.stopped).toBe(true));

    extension.stopTakes(false);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(result.current.stopped).toBe(false));
  });

  test("a failed pick stays the tab's when the user leaves the Add page and comes back, and Retry saves it", async () => {
    Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks().tab() });
    try {
      loadExtension([fakePick(1)]);
      server.uploadAnswer = async () => refused(500, "boom");
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(left.result.current.rows[0]?.state).toBe("failed"));
      left.unmount();

      server.uploadAnswer = async (mfcItemId) =>
        ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
      const { result, draft } = renderIntake({ queryClient });
      await waitFor(() => expect(extension.takes()).toBe(2));
      await waitFor(() => expect(result.current.rows[0]?.state).toBe("failed"));
      const [failed] = result.current.rows;
      if (!failed) throw new Error("expected the failed pick");
      const retried = await act(() => result.current.retry(failed.mfcItemId));

      expect(retried.isOk()).toBe(true);
      expect(draft).toEqual(["item-1"]);
      expect(result.current.rows).toEqual([]);
      expect(server.uploads.map((upload) => upload.mfcItemId)).toEqual([1, 1]);
      expect(extension.picks()).toEqual([]);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });

  describe("a save that lands after the user left the Add page", () => {
    let held = Promise.withResolvers<true>();
    beforeEach(() => {
      held = Promise.withResolvers<true>();
      Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks().tab() });
    });
    afterEach(() => {
      held.resolve(true);
      Reflect.deleteProperty(navigator, "locks");
    });

    const holdUploads = () => {
      server.uploadAnswer = async (mfcItemId) => {
        await held.promise;
        return ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
      };
      return () => act(async () => held.resolve(true));
    };

    const failedPick = async (queryClient: QueryClient) => {
      server.uploadAnswer = async () => refused(500, "boom");
      const page = renderIntake({ queryClient });
      await waitFor(() => expect(page.result.current.rows[0]?.state).toBe("failed"));
      const [failed] = page.result.current.rows;
      if (!failed) throw new Error("expected the failed pick");
      return { ...page, failed: failed.mfcItemId };
    };

    test("a Retry still saving when the user comes back adds its Item to the page now showing", async () => {
      loadExtension([fakePick(1)]);
      const queryClient = new QueryClient();
      const left = await failedPick(queryClient);
      const finish = holdUploads();
      const retrying = left.result.current.retry(left.failed);
      await waitFor(() => expect(server.uploads).toHaveLength(2));
      left.unmount();

      const { result, draft } = renderIntake({ queryClient });
      await waitFor(() => expect(result.current.rows[0]?.state).toBe("saving"));
      await finish();
      await retrying;

      await waitFor(() => expect(extension.picks()).toEqual([]));
      expect(draft).toEqual(["item-1"]);
      expect(left.draft).toEqual([]);
      expect(result.current.rows).toEqual([]);
    });

    test("a pull still saving when the user comes back adds its Item to the page now showing", async () => {
      loadExtension([fakePick(1)]);
      const finish = holdUploads();
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(server.uploads).toHaveLength(1));
      left.unmount();

      const { result, draft } = renderIntake({ queryClient });
      await finish();

      await waitFor(() => expect(extension.picks()).toEqual([]));
      expect(draft).toEqual(["item-1"]);
      expect(left.draft).toEqual([]);
      expect(result.current.rows).toEqual([]);
    });

    test("a Retry that saves while the user is on another page adds its Item when the Add page shows again", async () => {
      loadExtension([fakePick(1)]);
      const queryClient = new QueryClient();
      const left = await failedPick(queryClient);
      const finish = holdUploads();
      const retrying = left.result.current.retry(left.failed);
      await waitFor(() => expect(server.uploads).toHaveLength(2));
      left.unmount();
      await finish();
      await retrying;
      await waitFor(() => expect(extension.picks()).toEqual([]));

      const { result, draft } = renderIntake({ queryClient });
      await waitFor(() => expect(extension.takes()).toBe(2));

      expect(draft).toEqual(["item-1"]);
      expect(left.draft).toEqual([]);
      expect(result.current.rows).toEqual([]);
      expect(server.uploads).toHaveLength(2);
    });
  });

  test("Retry and Discard act on a failed pick", async () => {
    loadExtension([fakePick(1), fakePick(2)]);
    server.uploadAnswer = async () => refused(500, "boom");
    const { result, draft } = renderIntake();
    await waitFor(() =>
      expect(result.current.rows.map((row) => row.state)).toEqual(["failed", "failed"]),
    );

    server.uploadAnswer = existing("absent");
    const [first, second] = result.current.rows;
    if (!first || !second) throw new Error("expected two failed picks");
    const retried = await act(() => result.current.retry(first.mfcItemId));
    const discarded = await act(() => result.current.discard(second.mfcItemId));

    expect([retried.isOk(), discarded.isOk()]).toEqual([true, true]);
    expect(draft).toEqual(["item-1"]);
    expect(result.current.rows).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [captureIdOf(1)] },
      { type: "picks-discarded", captureIds: [captureIdOf(2)] },
    ]);
  });
});

describe("the Add page after an account change", () => {
  const created = async (mfcItemId: number) =>
    ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });

  let held = Promise.withResolvers<Answer>();
  beforeEach(() => {
    held = Promise.withResolvers<Answer>();
    Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks().tab() });
  });
  afterEach(() => {
    held.resolve(unreachable);
    Reflect.deleteProperty(navigator, "locks");
  });

  type Page = ReturnType<typeof renderIntake>;

  async function openAdd() {
    const queryClient = new QueryClient();
    const last = renderIntake({ queryClient });
    const { wrapper } = withClient(queryClient);
    const forgetAccount = async (forget: () => () => void | Promise<void>) => {
      const { result, unmount } = renderHook(forget, { wrapper });
      await act(async () => result.current());
      unmount();
    };
    const change = async (forget: Parameters<typeof forgetAccount>[0] = useResetServerData) => {
      await forgetAccount(forget);
      const shown = last.result.current.rows;
      last.unmount();
      return { shown, next: renderIntake({ queryClient }) };
    };
    return { last, change, forgetAccount };
  }

  const failedRow = async ({ result }: Page) => {
    await waitFor(() => expect(result.current.rows[0]?.state).toBe("failed"));
    const [failed] = result.current.rows;
    if (!failed) throw new Error("expected the failed pick");
    return failed.mfcItemId;
  };

  function holdUpload() {
    server.uploadAnswer = () => held.promise;
    return async (sent: Answer) => {
      server.uploadAnswer = created;
      await act(async () => held.resolve(sent));
    };
  }

  test.each([
    ["another account signs in", useResetServerData],
    ["the account signs out", useClearServerData],
  ])("shows no failed pick once %s, and the next page uploads it again", async (_what, forget) => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = async () => refused(500, "boom");
    const { last, change } = await openAdd();
    await failedRow(last);

    server.uploadAnswer = created;
    const { shown, next } = await change(forget);

    expect(shown).toEqual([]);
    await waitFor(() => expect(next.draft).toEqual(["item-1"]));
    await waitFor(() => expect(extension.picks()).toEqual([]));
    expect(next.result.current.rows).toEqual([]);
    expect(last.draft).toEqual([]);
  });

  async function expectLateSaveIgnored(
    { last, change }: Awaited<ReturnType<typeof openAdd>>,
    finish: ReturnType<typeof holdUpload>,
  ) {
    const sent = server.uploads.length;
    const { next } = await change();
    await Bun.sleep(50);
    expect(next.result.current.rows).toEqual([]);
    expect(extension.acknowledged).toEqual([]);

    await finish(await created(1));
    await waitFor(() => expect(extension.picks()).toEqual([]));
    expect({ draft: next.draft, rows: next.result.current.rows }).toEqual({ draft: [], rows: [] });
    expect(server.uploads).toHaveLength(sent);

    extension.setPicks([{ ...fakePick(1), captureId: crypto.randomUUID() }]);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(next.draft).toEqual(["item-1"]));
    expect(last.draft).toEqual([]);
  }

  test("a pull the server saves after the change is reported saved and adds nothing to the next page", async () => {
    loadExtension([fakePick(1)]);
    const finish = holdUpload();
    const opened = await openAdd();
    await waitFor(() => expect(server.uploads).toHaveLength(1));

    await expectLateSaveIgnored(opened, finish);
  });

  test("a Retry the server saves after the change is reported saved and adds nothing to the next page", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = async () => refused(500, "boom");
    const opened = await openAdd();
    const failed = await failedRow(opened.last);
    const finish = holdUpload();
    void opened.last.result.current.retry(failed);
    await waitFor(() => expect(server.uploads).toHaveLength(2));

    await expectLateSaveIgnored(opened, finish);
  });

  test("a save that fails after the change shows no row and leaves the pick to the next page", async () => {
    loadExtension([fakePick(1)]);
    const finish = holdUpload();
    const { change } = await openAdd();
    await waitFor(() => expect(server.uploads).toHaveLength(1));

    const { next } = await change();
    await finish(refused(500, "boom"));

    await waitFor(() => expect(next.draft).toEqual(["item-1"]));
    expect(next.result.current.rows).toEqual([]);
    expect(server.uploads).toHaveLength(2);
  });

  test("an Item saved while the user was on another page is not added to the next account's page", async () => {
    loadExtension([fakePick(1)]);
    const finish = holdUpload();
    const { last, change } = await openAdd();
    await waitFor(() => expect(server.uploads).toHaveLength(1));
    last.unmount();
    await finish(await created(1));
    await waitFor(() => expect(extension.picks()).toEqual([]));

    const { next } = await change();
    await waitFor(() => expect(extension.takes()).toBe(2));
    await Bun.sleep(50);

    expect(next.draft).toEqual([]);
  });

  test("a take still on its way at the change uploads nothing, and the next page sends the pick", async () => {
    loadExtension([fakePick(1)]);
    onlineManager.setOnline(false);
    try {
      const { last, change } = await openAdd();
      expect(extension.takes()).toBe(0);

      const { next } = await change();
      await waitFor(() => expect(next.result.current.rows).toHaveLength(1));
      await act(async () => onlineManager.setOnline(true));

      await waitFor(() => expect(next.draft).toEqual(["item-1"]));
      expect(last.draft).toEqual([]);
      expect(server.uploads).toHaveLength(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  test("a save that lands before the last account's page closes adds nothing to it", async () => {
    loadExtension([fakePick(1)]);
    const finish = holdUpload();
    const { last, forgetAccount } = await openAdd();
    await waitFor(() => expect(server.uploads).toHaveLength(1));

    await forgetAccount(useResetServerData);
    await finish(await created(1));

    await waitFor(() => expect(extension.picks()).toEqual([]));
    expect(last.draft).toEqual([]);
    expect(toastAdd).not.toHaveBeenCalled();
  });

  test("a pick still waiting for an upload slot is left to the next page, which sends it once", async () => {
    loadExtension([fakePick(1)]);
    await tabUploadSlots.take();
    await tabUploadSlots.take();
    const { last, change } = await openAdd();
    await waitFor(() => expect(last.result.current.rows).toHaveLength(1));

    const { next } = await change();
    tabUploadSlots.give();
    tabUploadSlots.give();

    await waitFor(() => expect(next.draft).toEqual(["item-1"]));
    expect(server.uploads).toHaveLength(1);
  });

  test("a pick still waiting for the network is left to the next page", async () => {
    loadExtension([fakePick(1)]);
    onlineManager.setOnline(false);
    try {
      const { last, change } = await openAdd();
      await waitFor(() => expect(last.result.current.rows).toHaveLength(1));

      const { next } = await change();
      await act(async () => onlineManager.setOnline(true));

      await waitFor(() => expect(next.draft).toEqual(["item-1"]));
      expect(server.uploads).toHaveLength(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  test("a saved pick the extension never heard of is not sent again where the browser denies storage", async () => {
    loadExtension([fakePick(1)]);
    const answerUpload = holdUpload();
    const { change } = await openAdd();
    await waitFor(() => expect(server.uploads).toHaveLength(1));
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });
    try {
      extension.setInstalled(false);
      await answerUpload(await created(1));
      await navigator.locks.request("myakiba-picks", async () => {});
      extension.setInstalled(true);

      const { next } = await change();

      await waitFor(() => expect(extension.picks()).toHaveLength(0));
      expect(server.uploads).toHaveLength(1);
      expect(next.draft).toEqual([]);
    } finally {
      if (storage) Object.defineProperty(globalThis, "localStorage", storage);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("a Discard the extension never answers leaves the pick to the next page", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = async () => refused(500, "boom");
    const { last, change } = await openAdd();
    const failed = await failedRow(last);
    extension.setInstalled(false);
    const discarding = last.result.current.discard(failed);

    server.uploadAnswer = created;
    const { next } = await change();
    await discarding;
    extension.setInstalled(true);

    await waitFor(() => {
      window.dispatchEvent(new Event("focus"));
      expect(next.draft).toEqual(["item-1"]);
    });
    expect(next.result.current.rows).toEqual([]);
  });
});

describe("an account's limits", () => {
  test("picks saved over the picture quota join the draft without their pictures and leave one toast", async () => {
    loadExtension([fakePick(1), fakePick(2), fakePick(3)]);
    server.uploadAnswer = async (mfcItemId) =>
      ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId, picture: "over_quota" });
    const draft: string[] = [];
    const queryClient = new QueryClient();
    renderHook(
      () => usePickIntake({ emailVerified: true, onSaved: (itemIds) => draft.push(...itemIds) }),
      {
        wrapper: ({ children }: { readonly children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            <Toaster>{children}</Toaster>
          </QueryClientProvider>
        ),
      },
    );

    await waitFor(() => expect(draft.toSorted()).toEqual(["item-1", "item-2", "item-3"]));
    expect(screen.getAllByText("Saved without pictures")).toHaveLength(1);
    expect(screen.getByText("2 GB picture limit reached")).toBeTruthy();
  });

  test("a full Item Database keeps the pick and says why on its row and in a toast", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = async () =>
      refused(409, "Your Item Database is full. One account can hold 20,000 Items.");

    const { result, draft } = renderIntake();

    await waitFor(() => expect(result.current.rows[0]?.state).toBe("failed"));
    expect(result.current.rows[0]).toMatchObject({ reason: { kind: "full" } });
    expect(draft).toEqual([]);
    expect(extension.picks()).toHaveLength(1);
    expect(toastAdd).toHaveBeenCalledWith({
      type: "error",
      title: "Item Database is full",
      description: "Max 20,000 Items. Picks stay in the extension.",
    });
  });
});

describe("a pick of an Item already saved", () => {
  const refreshed = (picture: string, cleared: number) => async (mfcItemId: number) =>
    ok({
      saved: "refreshed",
      itemId: `item-${mfcItemId}`,
      mfcItemId,
      picture,
      selections: { moved: 0, cleared },
    });

  const cached = {
    itemDatabase: ["item-database-items", "add", ["item-1"]],
    releases: ["itemReleases", "item-1"],
    item: ["item", 1],
    orders: ["orders", {}],
    version: ["version"],
  } as const;

  async function refetchedAfterPick() {
    loadExtension([fakePick(1)]);
    const queryClient = new QueryClient();
    for (const key of Object.values(cached)) queryClient.setQueryData(key, {});
    const { draft } = renderIntake({ queryClient });
    await waitFor(() => expect(draft).toEqual(["item-1"]));
    return Object.fromEntries(
      Object.entries(cached).map(([name, key]) => [
        name,
        queryClient.getQueryState(key)?.isInvalidated,
      ]),
    );
  }

  test("that refreshed it refetches what an Item Refresh refetches, and shows no toast", async () => {
    server.uploadAnswer = refreshed("stored", 0);

    expect(await refetchedAfterPick()).toEqual({
      itemDatabase: true,
      releases: true,
      item: true,
      orders: true,
      version: false,
    });
    expect(toastAdd.mock.calls).toEqual([]);
  });

  test("that changed nothing refetches only the Item Database", async () => {
    server.uploadAnswer = existing("absent");

    expect(await refetchedAfterPick()).toEqual({
      itemDatabase: true,
      releases: false,
      item: false,
      orders: false,
      version: false,
    });
  });

  test("a refresh that cleared a release choice says so and opens that Item", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = refreshed("absent", 1);

    const { draft } = renderIntake();

    await waitFor(() => expect(draft).toEqual(["item-1"]));
    expect(toastAdd.mock.calls).toEqual([
      [
        {
          type: "warning",
          title: "Item details refreshed",
          description: "1 release date cleared. Edit to choose one.",
          data: {
            link: expect.objectContaining({
              props: {
                destination: { to: "/item/$externalId", params: { externalId: 1 } },
                label: "View",
              },
            }),
          },
        },
      ],
    ]);
  });

  test("a refresh over the picture quota says the new picture was left out", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = refreshed("over_quota", 0);

    const { draft } = renderIntake();

    await waitFor(() => expect(draft).toEqual(["item-1"]));
    expect(toastAdd.mock.calls).toEqual([
      [
        {
          type: "warning",
          title: "New picture not saved",
          description: "2 GB picture limit reached",
        },
      ],
    ]);
  });

  test("a new picture over the quota says it was left out when nothing else changed", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = existing("over_quota");

    const { draft } = renderIntake();

    await waitFor(() => expect(draft).toEqual(["item-1"]));
    expect(toastAdd.mock.calls).toMatchObject([
      [{ type: "warning", title: "New picture not saved" }],
    ]);
  });
});

describe("pick failure copy", () => {
  test("offers Retry and the Item's MFC page when the server rejects with: Turn off SFW mode in your MyFigureCollection menu to save this NSFW item", () => {
    const message = "Turn off SFW mode in your MyFigureCollection menu to save this NSFW item";
    expect(pickFailureCopy({ kind: "rejected", message }, 98_777)).toEqual({
      text: message,
      actions: [
        { kind: "retry" },
        { kind: "open", label: "Open on MFC", href: "https://myfigurecollection.net/item/98777" },
      ],
    });
  });

  test.each([
    ["unverified", "Verify your email to add these.", []],
    ["busy", "Too many added this hour. Try again soon.", [{ kind: "retry" }]],
    ["unsaved", "Couldn't save this item", [{ kind: "retry" }]],
    ["full", "Item Database is full", []],
    ["stopped", "Extension stopped. Reload to see your picks.", []],
  ] as const)("words %s", (kind, text, actions) => {
    expect(pickFailureCopy({ kind }, 1)).toEqual({ text, actions });
  });
});
