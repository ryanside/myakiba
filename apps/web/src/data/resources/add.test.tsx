import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Panic } from "better-result";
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
const { inFamilies } = await import("../catalog");
const { tabUploadSlots } = await import("../upload-slots");
const { pickFailureCopy } = await import("@/lib/pick-failure");
const { add, useCommitAdd, usePickIntake } = await import("./add");
const { useClearServerData, useResetServerData } = await import("./session");
const { setSignedInAccount, ShownAccountProvider } = await import("@/lib/signed-in-account");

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

function withClient(queryClient = new QueryClient(), account: string | null = null) {
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ShownAccountProvider value={account}>{children}</ShownAccountProvider>
    </QueryClientProvider>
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

  test("a click answered after another account signed in leaves that account's own click to retry", async () => {
    const queryClient = new QueryClient();
    const answer = Promise.withResolvers<Answer>();
    server.commitAnswer = () => answer.promise;
    const last = renderCommit(queryClient).current.run(CHOICES);
    await waitFor(() => expect(server.commits).toHaveLength(1));
    const reset = renderHook(useResetServerData, withClient(queryClient));
    await act(() => reset.result.current());

    const commit = renderCommit(queryClient, "other-collector");
    server.commitAnswer = () => unreachable;
    await act(() => commit.current.run(CHOICES));
    answer.resolve(ok(COMMITTED));
    await act(() => last);
    await act(() => commit.current.run(CHOICES));

    const [, unanswered, retried] = server.commits.map((sent) => sent.commitId);
    expect(retried).toBe(unanswered);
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
      refused(409, "These items were already added with different choices"),
      "These items were already added with different choices",
    ],
    ["an unverified email", refused(403, EMAIL_VERIFICATION_REQUIRED), EMAIL_VERIFICATION_REQUIRED],
    [
      "the hourly limit",
      refused(429, "Rate limit exceeded, try again in 60 seconds"),
      "You've added a lot of items this hour. Try again in a few minutes.",
    ],
    ["a server error", refused(500, "boom"), "myakiba could not add these items. Try again."],
  ])("refused for %s says why", async (_cause, answer, description) => {
    server.commitAnswer = () => answer;
    const commit = renderCommit();

    const committed = await act(() => commit.current.run(CHOICES));

    expect(committed.isErr()).toBe(true);
    expect(toastAdd).toHaveBeenCalledWith({
      type: "error",
      title: "Failed to add the items",
      description,
    });
  });
});

function loadExtension(picks: readonly FakePick[]) {
  extension = fakeExtension({ picks });
  bridge = createExtensionBridge(extension.window, { picksAnswerMs: 50 });
}

function renderIntake({
  emailVerified = true,
  queryClient,
  account,
}: {
  readonly emailVerified?: boolean;
  readonly queryClient?: QueryClient;
  /** Whose Add page this is. */
  readonly account?: string;
} = {}) {
  const draft: string[] = [];
  const { wrapper } = withClient(queryClient, account);
  const { result, rerender, unmount } = renderHook(
    () => usePickIntake({ emailVerified, onSaved: (itemIds) => draft.push(...itemIds) }),
    { wrapper },
  );
  return { result, draft, rerender, unmount };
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

    /** Holds every later upload until the returned `finish` runs, then answers it saved. */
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

  describe("another account signs in", () => {
    beforeEach(() => {
      Object.defineProperty(navigator, "locks", { configurable: true, value: fakeLocks().tab() });
    });
    afterEach(() => {
      onlineManager.setOnline(true);
      setSignedInAccount(null);
      Reflect.deleteProperty(navigator, "locks");
    });

    /** Changes the tab's account, as SessionWatch does, and leaves the last account's Add page. */
    const changeAccount = async (queryClient: QueryClient, left: { unmount: () => void }) => {
      const reset = renderHook(useResetServerData, withClient(queryClient));
      await act(() => reset.result.current());
      left.unmount();
    };
    const uploaded = () => server.uploads.map((upload) => upload.mfcItemId);

    test("a pick waiting for its turn to upload is left for the new account's Add page", async () => {
      loadExtension([fakePick(1)]);
      const queryClient = new QueryClient();
      await tabUploadSlots.take();
      await tabUploadSlots.take();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(left.result.current.rows[0]?.state).toBe("saving"));

      await changeAccount(queryClient, left);
      tabUploadSlots.give();
      tabUploadSlots.give();
      await Bun.sleep(50);
      const byTheOldPull = uploaded();
      const { draft } = renderIntake({ queryClient });

      await waitFor(() => expect(draft).toEqual(["item-1"]));
      expect(byTheOldPull).toEqual([]);
      expect(uploaded()).toEqual([1]);
      expect(left.draft).toEqual([]);
    });

    test("a pull still waiting for the extension's picks uploads none of them", async () => {
      loadExtension([fakePick(1)]);
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      expect(extension.takes()).toBe(0);

      await changeAccount(queryClient, left);
      await waitFor(() => expect(extension.takes()).toBe(1));
      await Bun.sleep(50);

      expect(uploaded()).toEqual([]);
      expect(extension.picks()).toHaveLength(1);
    });

    test("an Add page still up after its sign-out leaves the picks for whoever signs in next", async () => {
      loadExtension([]);
      const queryClient = new QueryClient();
      setSignedInAccount("alice");
      const left = renderIntake({ queryClient, account: "alice" });
      await waitFor(() => expect(left.result.current.answered).toBe(true));

      extension.setPicks([fakePick(1)]);
      const cleared = renderHook(useClearServerData, withClient(queryClient));
      act(() => {
        setSignedInAccount(null);
        cleared.result.current();
      });
      left.rerender();
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        await Bun.sleep(50);
      });
      left.unmount();
      act(() => setSignedInAccount("bob"));
      const { result, draft } = renderIntake({ queryClient, account: "bob" });

      await waitFor(() => expect(draft).toEqual(["item-1"]));
      expect(result.current.rows).toEqual([]);
      expect(left.draft).toEqual([]);
    });

    test("a pick that failed under the last account is the new account's to save", async () => {
      loadExtension([fakePick(1)]);
      server.uploadAnswer = async () => refused(409, "full");
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(left.result.current.rows[0]?.state).toBe("failed"));

      await changeAccount(queryClient, left);
      server.uploadAnswer = async (mfcItemId) =>
        ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
      const { result, draft } = renderIntake({ queryClient });

      await waitFor(() => expect(draft).toEqual(["item-1"]));
      expect(result.current.rows).toEqual([]);
      expect(extension.picks()).toEqual([]);
    });

    test("an upload answered late adds nothing to a draft, and the extension forgets the pick", async () => {
      loadExtension([fakePick(1)]);
      const answer = Promise.withResolvers<Answer>();
      server.uploadAnswer = () => answer.promise;
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(uploaded()).toEqual([1]));

      await changeAccount(queryClient, left);
      const { result, draft } = renderIntake({ queryClient });
      const rowsMeanwhile = result.current.rows;
      await act(async () =>
        answer.resolve(ok({ saved: "created", itemId: "item-1", mfcItemId: 1 })),
      );
      await waitFor(() => expect(extension.picks()).toEqual([]));
      await Bun.sleep(50);

      expect(uploaded()).toEqual([1]);
      expect([left.draft, draft]).toEqual([[], []]);
      expect([rowsMeanwhile, result.current.rows]).toEqual([[], []]);
      expect(extension.acknowledged).toEqual([
        { type: "picks-saved", captureIds: [captureIdOf(1)] },
      ]);
    });

    test("an upload refused because another account signed in is never that account's failed row", async () => {
      loadExtension([fakePick(1)]);
      const answer = Promise.withResolvers<Answer>();
      server.uploadAnswer = () => answer.promise;
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(uploaded()).toEqual([1]));

      await changeAccount(queryClient, left);
      const states: string[] = [];
      const { result, draft } = renderIntake({ queryClient });
      server.uploadAnswer = async (mfcItemId) => {
        states.push(...result.current.rows.map((row) => row.state));
        return ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId });
      };
      expect(result.current.rows).toEqual([]);
      await act(async () => answer.resolve(refused(412, "Another account is signed in")));

      await waitFor(() => expect(draft).toEqual(["item-1"]));
      expect(states).toEqual(["saving"]);
      expect(result.current.rows).toEqual([]);
      expect(left.draft).toEqual([]);
    });

    test("a pick waiting for the network is left for the new account's Add page", async () => {
      loadExtension([fakePick(1)]);
      onlineManager.setOnline(false);
      const queryClient = new QueryClient();
      const left = renderIntake({ queryClient });
      await waitFor(() => expect(left.result.current.rows[0]?.state).toBe("saving"));

      await changeAccount(queryClient, left);
      onlineManager.setOnline(true);
      await Bun.sleep(50);
      const byTheOldPull = uploaded();
      const { draft } = renderIntake({ queryClient });

      await waitFor(() => expect(draft).toEqual(["item-1"]));
      expect(byTheOldPull).toEqual([]);
      expect(uploaded()).toEqual([1]);
    });
  });

  test("a pick whose upload hits a defect fails as any other, and the pull still reports the picks it saved", async () => {
    loadExtension([fakePick(1), fakePick(2)]);
    const consoleError = spyOn(console, "error").mockImplementation(() => {});
    const defect = new Panic({ message: "The upload broke." });
    server.uploadAnswer = async (mfcItemId) => {
      if (mfcItemId === 1) throw defect;
      return ok({ saved: "created", itemId: "item-2", mfcItemId });
    };
    const { result, draft } = renderIntake();

    await waitFor(() => expect(extension.picks()).toHaveLength(1));
    expect(result.current.rows).toMatchObject([{ state: "failed", reason: { kind: "unsaved" } }]);
    expect(draft).toEqual(["item-2"]);
    expect(consoleError.mock.calls.map(([, cause]) => cause)).toEqual([defect]);
    consoleError.mockRestore();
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
    expect(
      screen.getByText(
        "Your pictures already take the 2 GB one account can store, so new items are saved without them.",
      ),
    ).toBeTruthy();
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
      title: "Your Item Database is full",
      description: "One account can hold 20,000 Items. Your picks stay in the extension.",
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

  test("a refresh that cleared a release choice says so as the Item page's Refresh does", async () => {
    loadExtension([fakePick(1)]);
    server.uploadAnswer = refreshed("absent", 1);

    const { draft } = renderIntake();

    await waitFor(() => expect(draft).toEqual(["item-1"]));
    expect(toastAdd.mock.calls).toEqual([
      [
        {
          type: "warning",
          title: "Item details refreshed",
          description:
            "Release date cleared on 1 item in your collection. Edit it to select a release.",
          data: { link: expect.objectContaining({ props: { externalId: 1 } }) },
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
          title: "Item details refreshed without the new picture",
          description: "Your pictures already take the 2 GB one account can store.",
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
      [{ type: "warning", title: "Item details are up to date, without the new picture" }],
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
    [
      "busy",
      "You've added a lot of items this hour. Try again in a few minutes.",
      [{ kind: "retry" }],
    ],
    ["unsaved", "myakiba could not save this item.", [{ kind: "retry" }]],
    ["full", "Your Item Database is full.", []],
    ["stopped", "The extension stopped. Reload the page to see your picks.", []],
  ] as const)("words %s", (kind, text, actions) => {
    expect(pickFailureCopy({ kind }, 1)).toEqual({ text, actions });
  });
});
