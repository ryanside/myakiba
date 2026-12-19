import {
  afterEach,
  describe,
  expect,
  mock,
  setDefaultTimeout,
  setSystemTime,
  test,
} from "bun:test";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { Result } from "better-result";
import { useEffect, useRef } from "react";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

type WishlistQuery = { limit: number; offset: number; releaseStatus: string; today: string };
type ServerItem = { id: string; title: string; releaseDate: string };

const MIKU_BEFORE_REFRESH = {
  id: "w1",
  title: "Miku (title before refresh)",
  releaseDate: "2026-10-17",
};

const server = {
  items: [MIKU_BEFORE_REFRESH] as ServerItem[],
  wishlistRequests: [] as WishlistQuery[],
  orderPatches: [] as PositionOrderInput[],
  holdWishlist: false,
  heldWishlist: [] as (() => void)[],
  holdOrderPatch: false,
  heldOrderPatch: [] as ((outcome?: "failed") => void)[],
  finishRefresh: () => {},
};

function applyMove({ movedIds, anchorId, placement }: PositionOrderInput) {
  const moved = server.items.filter((item) => movedIds.includes(item.id));
  const remaining = server.items.filter((item) => !movedIds.includes(item.id));
  const insertionIndex =
    remaining.findIndex((item) => item.id === anchorId) + (placement === "after" ? 1 : 0);
  server.items = [
    ...remaining.slice(0, insertionIndex),
    ...moved,
    ...remaining.slice(insertionIndex),
  ];
}

function isInReleaseStatus(item: ServerItem, { releaseStatus, today }: WishlistQuery): boolean {
  if (releaseStatus === "upcoming") return item.releaseDate > today;
  if (releaseStatus === "released") return item.releaseDate <= today;
  return true;
}

function wishlistPage(query: WishlistQuery) {
  const items = server.items
    .filter((item) => isInReleaseStatus(item, query))
    .map((item) => ({ ...item, latestRelease: { date: item.releaseDate } }));
  return {
    items: items.slice(query.offset, query.offset + query.limit),
    totalCount: items.length,
    limit: query.limit,
    offset: query.offset,
  };
}

const fakeApp = {
  api: {
    wishlist: {
      get: async ({ query }: { query: WishlistQuery }) => {
        server.wishlistRequests.push(query);
        if (server.holdWishlist) {
          await new Promise<void>((resolve) => {
            server.heldWishlist.push(resolve);
          });
        }
        return { data: wishlistPage(query), error: null };
      },
      order: {
        patch: async (intent: PositionOrderInput) => {
          server.orderPatches.push(intent);
          if (server.holdOrderPatch) {
            const outcome = await new Promise<"saved" | "failed">((resolve) => {
              server.heldOrderPatch.push((failed) => resolve(failed ?? "saved"));
            });
            if (outcome === "failed") return { data: null, error: { status: 500, value: "boom" } };
          }
          applyMove(intent);
          return { data: null, error: null };
        },
      },
    },
  },
};

const getErrorMessage = (_error: { readonly status: number }, fallback: string) => fallback;
await mock.module("@/lib/treaty-client", () => ({
  app: fakeApp,
  getErrorMessage,
  getUserErrorMessage: getErrorMessage,
}));
const realRefresh = await import("@/data/item-refresh");
await mock.module("@/data/item-refresh", () => ({
  ...realRefresh,
  refreshItemWithExtension: () =>
    new Promise((resolve) => {
      server.finishRefresh = () =>
        resolve(
          Result.ok({
            saved: "refreshed",
            picture: "absent",
            selections: { moved: 0, cleared: 0 },
          }),
        );
    }),
}));
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useNavigate: () => async () => {},
}));

const { useMoveWishlistItemsMutation, useWishlistItemsQuery } = await import("./use-wishlist");
const { refreshItemCommand } = await import("@/data/resources/item");
const { useResourceMutation } = await import("@/data/client");
const { useClearServerData, useResetServerData } = await import("@/data/resources/session");

afterEach(() => {
  cleanup();
  setSystemTime();
  server.items = [MIKU_BEFORE_REFRESH];
  server.wishlistRequests.length = 0;
  server.orderPatches.length = 0;
  server.holdWishlist = false;
  server.heldWishlist.length = 0;
  server.holdOrderPatch = false;
  server.heldOrderPatch.length = 0;
});

function WishlistTab({ tab }: { tab: "all" | "upcoming" | "released" }) {
  const { data, isPending } = useWishlistItemsQuery(tab);
  if (isPending) return <p>Loading wishlist</p>;
  const titles = data?.pages.flatMap((page) => page.items.map((item) => item.title)) ?? [];
  return (
    <ul aria-label={`wishlist ${tab}`}>
      {titles.map((title) => (
        <li key={title}>{title}</li>
      ))}
    </ul>
  );
}

function LoadMore() {
  const { fetchNextPage } = useWishlistItemsQuery("all");
  return (
    <button type="button" onClick={() => fetchNextPage()}>
      Load more
    </button>
  );
}

function CollectionRow() {
  const { data } = useQuery({
    queryKey: ["collection", {}],
    queryFn: async () => server.items[0]?.title ?? "",
  });
  return <p aria-label="collection row">{data}</p>;
}

/** An Item Refresh in flight from the moment this mounts, until the test finishes it. */
function ItemRefresh() {
  const { run } = useResourceMutation(refreshItemCommand);
  const start = useRef(run);
  useEffect(() => {
    void start.current(98_777);
  }, []);
  return null;
}

const shownIn = (label: string) =>
  [...(screen.queryByRole("list", { name: label })?.querySelectorAll("li") ?? [])].map(
    (li) => li.textContent,
  );

let renderedClient = new QueryClient();

function renderWithClient(ui: React.ReactNode, queryClient = new QueryClient()) {
  renderedClient = queryClient;
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const fetchesSettled = () => waitFor(() => expect(renderedClient.isFetching()).toBe(0));

describe("wishlist after an Item Refresh rewrites item metadata", () => {
  test("an open wishlist page shows the refreshed title once the refresh finishes", async () => {
    renderWithClient(
      <>
        <ItemRefresh />
        <CollectionRow />
        <WishlistTab tab="all" />
      </>,
    );
    await waitFor(() => expect(shownIn("wishlist all")).toEqual(["Miku (title before refresh)"]));

    server.items = [{ ...MIKU_BEFORE_REFRESH, title: "Nendoroid Hatsune Miku" }];
    await act(async () => server.finishRefresh());
    await waitFor(() =>
      expect(screen.getByLabelText("collection row").textContent).toBe("Nendoroid Hatsune Miku"),
    );
    await fetchesSettled();

    expect({
      collection: screen.getByLabelText("collection row").textContent,
      wishlist: shownIn("wishlist all"),
    }).toEqual({
      collection: "Nendoroid Hatsune Miku",
      wishlist: ["Nendoroid Hatsune Miku"],
    });
  });
});

describe("wishlist release filters across midnight", () => {
  test("returning to Upcoming after the release date does not show the released item while refetching", async () => {
    const queryClient = new QueryClient();
    setSystemTime(new Date(2026, 9, 16, 23, 0));
    const first = renderWithClient(<WishlistTab tab="upcoming" />, queryClient);
    await waitFor(() =>
      expect(shownIn("wishlist upcoming")).toEqual(["Miku (title before refresh)"]),
    );
    first.unmount();

    setSystemTime(new Date(2026, 9, 18, 9, 0));
    server.holdWishlist = true;
    renderWithClient(<WishlistTab tab="upcoming" />, queryClient);
    await waitFor(() => expect(server.heldWishlist).toHaveLength(1));
    const whileRefetching = screen.queryByText("Loading wishlist")
      ? "loading"
      : shownIn("wishlist upcoming");
    await act(async () => server.heldWishlist[0]?.());
    await waitFor(() => expect(shownIn("wishlist upcoming")).toEqual([]));

    expect({
      todaySent: server.wishlistRequests.map((request) => request.today),
      whileRefetching,
    }).toEqual({
      todaySent: ["2026-10-16", "2026-10-18"],
      whileRefetching: "loading",
    });
  });

  test("an Upcoming page left open drops the item at local midnight on its release date", async () => {
    setSystemTime(new Date(2026, 9, 16, 23, 59, 59, 900));
    renderWithClient(<WishlistTab tab="upcoming" />);
    await waitFor(() =>
      expect(shownIn("wishlist upcoming")).toEqual(["Miku (title before refresh)"]),
    );

    setSystemTime(new Date(2026, 9, 17, 0, 0, 1));
    await waitFor(() => expect(shownIn("wishlist upcoming")).toEqual([]));

    expect(server.wishlistRequests.map((request) => request.today)).toEqual([
      "2026-10-16",
      "2026-10-17",
    ]);
  });

  test("an Upcoming page left open for days shows the new split when the tab becomes visible", async () => {
    setSystemTime(new Date(2026, 9, 16, 9, 0));
    renderWithClient(<WishlistTab tab="upcoming" />);
    await waitFor(() =>
      expect(shownIn("wishlist upcoming")).toEqual(["Miku (title before refresh)"]),
    );

    setSystemTime(new Date(2026, 9, 18, 9, 0));
    act(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => expect(shownIn("wishlist upcoming")).toEqual([]));
  });
});

describe("wishlist reorder", () => {
  const KAGAMINE_RIN = { id: "w2", title: "Kagamine Rin", releaseDate: "2026-11-01" };
  const KAGAMINE_LEN = { id: "w3", title: "Kagamine Len", releaseDate: "2026-12-01" };
  const lenFirst: PositionOrderInput = { movedIds: ["w3"], anchorId: "w1", placement: "before" };

  function renderReorderableAll(extra?: React.ReactNode) {
    let move: (intent: PositionOrderInput) => Promise<void> = async () => {};
    function ReorderableAll() {
      const mutation = useMoveWishlistItemsMutation();
      const moveOrder = mutation.move;
      useEffect(() => {
        move = async (intent) => {
          await moveOrder(intent);
        };
      }, [moveOrder]);
      return (
        <>
          <p role="status">{mutation.isPending ? "saving" : "idle"}</p>
          <WishlistTab tab="all" />
        </>
      );
    }
    renderWithClient(
      <>
        {extra}
        <ReorderableAll />
      </>,
    );
    return (intent: PositionOrderInput) => move(intent);
  }

  test("moving an item in the All view shows the new order and saves it", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll();
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    await act(() => move(lenFirst));

    await waitFor(() =>
      expect(shownIn("wishlist all")).toEqual([
        "Kagamine Len",
        "Miku (title before refresh)",
        "Kagamine Rin",
      ]),
    );
    expect(server.orderPatches).toEqual([lenFirst]);
  });

  test("a second move made while the first is saving stays in place when the first save finishes", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll();
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    const mikuLast: PositionOrderInput = { movedIds: ["w1"], anchorId: "w2", placement: "after" };
    let savingBoth: Promise<unknown> = Promise.resolve();
    act(() => {
      savingBoth = Promise.all([move(lenFirst), move(mikuLast)]);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(2));
    await act(async () => server.heldOrderPatch[0]?.());
    await fetchesSettled();
    const afterFirstSave = shownIn("wishlist all");
    await act(async () => {
      server.heldOrderPatch[1]?.();
      await savingBoth;
    });

    expect({ afterFirstSave, afterBothSaves: shownIn("wishlist all") }).toEqual({
      afterFirstSave: ["Kagamine Len", "Kagamine Rin", "Miku (title before refresh)"],
      afterBothSaves: ["Kagamine Len", "Kagamine Rin", "Miku (title before refresh)"],
    });
  });

  test("a second move still saving stays in place when the list refetches on focus after the first save", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll();
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    const mikuLast: PositionOrderInput = { movedIds: ["w1"], anchorId: "w2", placement: "after" };
    let savingBoth: Promise<unknown> = Promise.resolve();
    act(() => {
      savingBoth = Promise.all([move(lenFirst), move(mikuLast)]);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(2));
    await act(async () => server.heldOrderPatch[0]?.());
    await fetchesSettled();
    const requestsBeforeFocus = server.wishlistRequests.length;
    act(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() =>
      expect(server.wishlistRequests.length).toBeGreaterThan(requestsBeforeFocus),
    );
    await fetchesSettled();
    const afterFocusRefetch = shownIn("wishlist all");
    await act(async () => {
      server.heldOrderPatch[1]?.();
      await savingBoth;
    });

    expect(afterFocusRefetch).toEqual([
      "Kagamine Len",
      "Kagamine Rin",
      "Miku (title before refresh)",
    ]);
  });

  test("a second move still saving stays in place when the first save fails", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll();
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    const mikuLast: PositionOrderInput = { movedIds: ["w1"], anchorId: "w2", placement: "after" };
    let savingBoth: Promise<unknown> = Promise.resolve();
    act(() => {
      savingBoth = Promise.all([move(lenFirst), move(mikuLast)]);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(2));
    await act(async () => server.heldOrderPatch[0]?.("failed"));
    await fetchesSettled();
    const afterFirstFails = shownIn("wishlist all");
    await act(async () => {
      server.heldOrderPatch[1]?.();
      await savingBoth;
    });
    await fetchesSettled();

    expect({ afterFirstFails, afterSecondSaves: shownIn("wishlist all") }).toEqual({
      afterFirstFails: ["Kagamine Rin", "Miku (title before refresh)", "Kagamine Len"],
      afterSecondSaves: ["Kagamine Rin", "Miku (title before refresh)", "Kagamine Len"],
    });
  });

  test("a move that saves across local midnight keeps its order", async () => {
    setSystemTime(new Date(2026, 9, 16, 23, 59, 59, 800));
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll(<WishlistTab tab="upcoming" />);
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = move(lenFirst);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
    const allRequests = () =>
      server.wishlistRequests.filter((request) => request.releaseStatus === "all").length;
    const requestsBeforeMidnight = allRequests();
    setSystemTime(new Date(2026, 9, 17, 0, 0, 1));
    await waitFor(() =>
      expect(server.wishlistRequests.map((request) => request.today)).toContain("2026-10-17"),
    );
    await fetchesSettled();
    const afterMidnight = {
      shown: shownIn("wishlist all"),
      requests: allRequests() - requestsBeforeMidnight,
    };
    await act(async () => {
      server.heldOrderPatch[0]?.();
      await saving;
    });

    expect(afterMidnight).toEqual({
      shown: ["Kagamine Len", "Miku (title before refresh)", "Kagamine Rin"],
      requests: 0,
    });
    await waitFor(() =>
      expect(shownIn("wishlist all")).toEqual([
        "Kagamine Len",
        "Miku (title before refresh)",
        "Kagamine Rin",
      ]),
    );
  });

  test("a move stops saving when its save finishes, before the refetch returns", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll();
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = move(lenFirst);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
    server.holdWishlist = true;
    await act(async () => server.heldOrderPatch[0]?.());
    await waitFor(() => expect(server.heldWishlist).toHaveLength(1));
    const whileRefetching = screen.getByRole("status").textContent;
    await act(async () => {
      server.heldWishlist[0]?.();
      await saving;
    });

    expect(whileRefetching).toBe("idle");
  });

  test("two saves that finish together after an Item Refresh show the saved order", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll(<ItemRefresh />);
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    const mikuLast: PositionOrderInput = { movedIds: ["w1"], anchorId: "w2", placement: "after" };
    let savingBoth: Promise<unknown> = Promise.resolve();
    act(() => {
      savingBoth = Promise.all([move(lenFirst), move(mikuLast)]);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(2));
    const requestsBeforeRefresh = server.wishlistRequests.length;
    await act(async () => server.finishRefresh());
    await waitFor(() =>
      expect(server.wishlistRequests.length).toBeGreaterThan(requestsBeforeRefresh),
    );
    const requestsBeforeSaves = server.wishlistRequests.length;
    await act(async () => {
      server.heldOrderPatch[0]?.();
      server.heldOrderPatch[1]?.();
      await savingBoth;
    });

    await waitFor(() =>
      expect(shownIn("wishlist all")).toEqual([
        "Kagamine Len",
        "Kagamine Rin",
        "Miku (title before refresh)",
      ]),
    );
    expect(server.wishlistRequests.length - requestsBeforeSaves).toBe(1);
  });

  test("an Item Refresh that finishes while a move is saving shows the saved order once the move saves", async () => {
    server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
    const move = renderReorderableAll(<ItemRefresh />);
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

    server.holdOrderPatch = true;
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = move(lenFirst);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
    const requestsBeforeRefresh = server.wishlistRequests.length;
    await act(async () => server.finishRefresh());
    await waitFor(() =>
      expect(server.wishlistRequests.length).toBeGreaterThan(requestsBeforeRefresh),
    );
    await act(async () => {
      server.heldOrderPatch[0]?.();
      await saving;
    });

    await waitFor(() =>
      expect(shownIn("wishlist all")).toEqual([
        "Kagamine Len",
        "Miku (title before refresh)",
        "Kagamine Rin",
      ]),
    );
  });

  test("a move that fails after another page loaded leaves the screen before the list refetches", async () => {
    const figures = Array.from({ length: 26 }, (_, index) => ({
      id: `f${index + 1}`,
      title: `Figure ${index + 1}`,
      releaseDate: "2026-11-01",
    }));
    server.items = figures;
    const move = renderReorderableAll(<LoadMore />);
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(25));

    server.holdOrderPatch = true;
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = move({ movedIds: ["f3"], anchorId: "f1", placement: "before" });
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(26));
    server.holdWishlist = true;
    await act(async () => server.heldOrderPatch[0]?.("failed"));
    await waitFor(() => expect(server.heldWishlist).toHaveLength(1));
    const whileRefetching = shownIn("wishlist all");
    server.holdWishlist = false;
    await act(async () => {
      server.heldWishlist[0]?.();
      await saving;
    });
    await fetchesSettled();

    expect(whileRefetching).toEqual(figures.map((figure) => figure.title));
  });
});

describe("wishlist reorder across accounts", () => {
  const KAGAMINE_RIN = { id: "w2", title: "Kagamine Rin", releaseDate: "2026-11-01" };
  const KAGAMINE_LEN = { id: "w3", title: "Kagamine Len", releaseDate: "2026-12-01" };
  const NEXT_ACCOUNTS_ITEM = { id: "n1", title: "Next account's Saber", releaseDate: "2026-11-01" };
  const lenFirst: PositionOrderInput = { movedIds: ["w3"], anchorId: "w1", placement: "before" };

  let move: (intent: PositionOrderInput) => Promise<void> = async () => {};

  function ReorderableAll() {
    const moveOrder = useMoveWishlistItemsMutation().move;
    useEffect(() => {
      move = async (intent) => {
        await moveOrder(intent);
      };
    }, [moveOrder]);
    return <WishlistTab tab="all" />;
  }

  /** What `AuthRouterProvider` does to the cache when the account signs out. */
  function SignedOut() {
    const clearServerData = useClearServerData();
    useEffect(() => {
      clearServerData();
    }, [clearServerData]);
    return null;
  }

  /** What `AuthRouterProvider` does to the cache when another account replaces this one. */
  function NextAccountSignsIn() {
    const resetServerData = useResetServerData();
    useEffect(() => {
      void resetServerData();
    }, [resetServerData]);
    return null;
  }

  const shownWhileLoading = () =>
    screen.queryByText("Loading wishlist") ? "loading" : shownIn("wishlist all");

  test.each(["saved", "failed"] as const)(
    "a move %s after sign-out shows the next account to sign in nothing of the last account's list",
    async (outcome) => {
      const queryClient = new QueryClient();
      server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
      renderWithClient(<ReorderableAll />, queryClient);
      await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

      server.holdOrderPatch = true;
      let saving: Promise<void> = Promise.resolve();
      act(() => {
        saving = move(lenFirst);
      });
      await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
      cleanup();
      renderWithClient(<SignedOut />, queryClient);
      await act(async () => {
        server.heldOrderPatch[0]?.(outcome === "failed" ? "failed" : undefined);
        await saving;
      });
      cleanup();

      server.items = [NEXT_ACCOUNTS_ITEM];
      server.holdWishlist = true;
      renderWithClient(<WishlistTab tab="all" />, queryClient);
      await waitFor(() => expect(server.heldWishlist).toHaveLength(1));
      const whileLoading = shownWhileLoading();
      server.holdWishlist = false;
      await act(async () => server.heldWishlist[0]?.());
      await waitFor(() => expect(shownIn("wishlist all")).toEqual(["Next account's Saber"]));

      expect(whileLoading).toBe("loading");
    },
  );

  test.each(["saved", "failed"] as const)(
    "a move %s after another account signs in shows that account nothing of the last account's list",
    async (outcome) => {
      const queryClient = new QueryClient();
      server.items = [MIKU_BEFORE_REFRESH, KAGAMINE_RIN, KAGAMINE_LEN];
      renderWithClient(<ReorderableAll />, queryClient);
      await waitFor(() => expect(shownIn("wishlist all")).toHaveLength(3));

      server.holdOrderPatch = true;
      let saving: Promise<void> = Promise.resolve();
      act(() => {
        saving = move(lenFirst);
      });
      await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
      server.items = [NEXT_ACCOUNTS_ITEM];
      server.holdWishlist = true;
      render(
        <QueryClientProvider client={queryClient}>
          <NextAccountSignsIn />
        </QueryClientProvider>,
      );
      await waitFor(() => expect(server.heldWishlist).toHaveLength(1));
      await act(async () => {
        server.heldOrderPatch[0]?.(outcome === "failed" ? "failed" : undefined);
        await saving;
      });
      await act(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 0);
          }),
      );
      const whileLoading = shownWhileLoading();
      server.holdWishlist = false;
      await act(async () => {
        for (const release of server.heldWishlist) release();
      });
      await waitFor(() => expect(shownIn("wishlist all")).toEqual(["Next account's Saber"]));

      expect(whileLoading).toBe("loading");
    },
  );
});
