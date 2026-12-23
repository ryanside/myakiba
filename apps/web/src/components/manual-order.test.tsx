import { afterEach, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { toast } from "@/components/ui/toast";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { answerCollection } from "../../test/collection-list";
import { order as baseOrder } from "../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../test/orders-list";

setDefaultTimeout(20_000);

let queryClient = new QueryClient();
beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const PAGES = [
  {
    path: "/orders",
    component: OrdersRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/orders_/$id",
    component: OrderRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/collection",
    component: CollectionRoute.options.component as RouteComponent,
    validateSearch: collectionSearchSchema,
  },
] as const;

type Page = {
  readonly name: string;
  readonly url: string;
  readonly move: string;
  readonly rows: string;
};
const ORDERS: Page = {
  name: "the Orders page",
  url: "/orders",
  move: "/api/orders/order",
  rows: "Orders",
};
const COLLECTION: Page = {
  name: "the Collection page",
  url: "/collection",
  move: "/api/collection/order",
  rows: "items",
};
const ORDER_PAGE: Page = {
  name: "an Order's own page",
  url: "/orders_/od-1",
  move: "/api/orders/od-1/items/order",
  rows: "items",
};
const EVERY_PAGE = [ORDERS, COLLECTION, ORDER_PAGE].map((page) => [page.name, page] as const);

const TITLES = ["Alpha", "Beta", "Gamma"];

function moved<Row>(rows: readonly Row[], idOf: (row: Row) => string, move: PositionOrderInput) {
  const isMoving = (row: Row) => move.movedIds.includes(idOf(row));
  const ends = [rows.filter(isMoving), rows.filter((row) => !isMoving(row))];
  return (move.placement === "before" ? ends : ends.toReversed()).flat();
}

/** Three rows on every page, in the order of the last saved move to an end. */
function fakeServer() {
  let orders = TITLES.map((title, index) => ({ ...baseOrder, orderId: `od-${index + 1}`, title }));
  let items = TITLES.map((itemTitle, index) =>
    collectionItem({ id: `co-${index + 1}`, itemTitle }),
  );
  const moves: {
    readonly path: string;
    readonly move: PositionOrderInput;
    readonly answer: (status?: number) => Promise<void>;
  }[] = [];
  const reads: string[] = [];
  let listsAnswer: Promise<unknown> = Promise.resolve();

  stubFetch(async (request) => {
    const url = new URL(request.url);
    if (request.method === "PUT") {
      const move = (await request.json()) as PositionOrderInput;
      return new Promise<Response>((resolve) => {
        moves.push({
          path: url.pathname,
          move,
          answer: (status = 200) =>
            act(async () => {
              if (status === 200 && url.pathname === ORDERS.move)
                orders = moved(orders, ({ orderId }) => orderId, move);
              else if (status === 200) items = moved(items, ({ id }) => id, move);
              resolve(new Response("The server refused the move", { status }));
              await Bun.sleep(20);
            }),
        });
      });
    }
    reads.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/ids")) await listsAnswer;
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.endsWith("/item-releases")) return Response.json([]);
    if (url.pathname.startsWith("/api/collection")) return answerCollection(url, items);
    if (readsOrderItems(url)) return answerOrderItems(url, items);
    if (url.pathname === "/api/orders/od-1")
      return Response.json({ ...baseOrder, orderId: "od-1", title: "An Order", itemCount: 3 });
    return answerOrders(url, orders);
  });
  /** Keeps every list read waiting until the returned function runs. */
  const holdLists = () => {
    const { promise, resolve } = Promise.withResolvers();
    listsAnswer = promise;
    return () => resolve();
  };
  return { moves, reads, holdLists };
}

async function open(url: string) {
  const user = userEvent.setup({ delay: null });
  const server = fakeServer();
  const { currentUrl } = await renderAppRoute(url, PAGES, queryClient);
  await screen.findByText("Beta");
  /** The titles of the rows, from the top, read from the box each row is selected with. */
  const shown = () =>
    [...document.querySelectorAll("tbody tr[data-row]")].map((row) =>
      TITLES.find((title) => row.textContent?.includes(title)),
    );
  return {
    server,
    user,
    currentUrl,
    shown,
    handles: () =>
      screen
        .queryAllByRole("button", { name: /^Reorder / })
        .map((handle) => handle.getAttribute("aria-label")),
    openRowMenu: async (title: string) => {
      const row = screen.getByText(title).closest("tr");
      if (!row) throw new Error(`No row holds ${title}`);
      await user.click(within(row).getByRole("button", { name: "Open menu" }));
    },
    openSort: async () => {
      await user.click(screen.getByRole("combobox", { name: /^Sorted by/ }));
      return screen.findByPlaceholderText("Search columns...");
    },
  };
}

const EVERY_HANDLE = ["Reorder Alpha", "Reorder Beta", "Reorder Gamma"];

describe.each(EVERY_PAGE)("%s", (_name, page) => {
  test("has a handle on every row until another sort is picked, says why in the Sort menu, and gets them back with Manual", async () => {
    const list = await open(page.url);
    expect(list.handles()).toEqual(EVERY_HANDLE);

    await list.openSort();
    expect(screen.queryByText(/^To drag/)).toBeNull();
    await list.user.click(screen.getByRole("option", { name: "Created At" }));
    await waitFor(() => expect(list.handles()).toEqual([]));
    expect(list.server.reads.at(-1)).toContain("sort=createdAt");
    expect(screen.getByText(`To drag ${page.rows}, sort by Manual.`)).toBeTruthy();

    await list.user.click(screen.getByRole("option", { name: "Manual" }));
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
    expect(screen.queryByText(/^To drag/)).toBeNull();
  });

  test("has no handle and no menu move while it still shows the sort before Manual", async () => {
    const list = await open(page.url);
    await list.openSort();
    await list.user.click(screen.getByRole("option", { name: "Created At" }));
    await waitFor(() => expect(list.server.reads.at(-1)).toContain("sort=createdAt"));
    await waitFor(() => expect(list.handles()).toEqual([]));
    queryClient.removeQueries({ type: "inactive" });

    const answerLists = list.server.holdLists();
    await list.user.click(screen.getByRole("option", { name: "Manual" }));
    await waitFor(() => expect(screen.queryByText(/^To drag/)).toBeNull());
    await list.user.keyboard("{Escape}");
    expect(list.shown()).toEqual(TITLES);
    expect(list.handles()).toEqual([]);
    await list.openRowMenu("Beta");
    expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
    await list.user.keyboard("{Escape}");

    await act(async () => answerLists());
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
  });

  test("moves a row to the bottom and another to the top at once, sends the second after the first, and keeps both", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]));
    await list.openRowMenu("Gamma");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));

    const { moves } = list.server;
    expect(moves).toHaveLength(1);
    await moves[0]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
    await waitFor(() => expect(moves).toHaveLength(2));
    await moves[1]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);

    expect(moves.map(({ path }) => path)).toEqual([page.move, page.move]);
    expect(moves.map(({ move }) => [move.anchorId, move.placement])).toEqual([
      [null, "after"],
      [null, "before"],
    ]);
    // The move is not a sort or a filter, so the address stays as it was.
    expect(list.currentUrl()).toBe(page.url);
  });

  test("puts a row back when its move fails and says why, and keeps the move made meanwhile", async () => {
    const added = spyOn(toast, "add");
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await list.openRowMenu("Gamma");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));

    await list.server.moves[0]?.answer(404);
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]));
    const toasts = added.mock.calls.map(([options]) => options);
    added.mockRestore();
    expect(toasts).toContainEqual(
      expect.objectContaining({ type: "error", title: "The server refused the move" }),
    );
    await waitFor(() => expect(list.server.moves).toHaveLength(2));
    await list.server.moves[1]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]);
  });

  test("keeps a waiting move in place while the list is read again", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    const readsBefore = list.server.reads.length;
    await act(() => queryClient.refetchQueries({ type: "active" }));
    expect(list.server.reads.length).toBeGreaterThan(readsBefore);
    expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
    await list.server.moves[0]?.answer();
    expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
  });
});

test.each([
  ["/orders?sort=total&order=asc", "To drag Orders, sort by Manual."],
  ["/orders?search=a", "To drag Orders, clear the search and filters."],
  ['/orders?status=["Ordered"]', "To drag Orders, clear the search and filters."],
  [
    "/collection?search=a&sort=price&order=asc",
    "To drag items, sort by Manual and clear the search and filters.",
  ],
] as const)("%s shows no handle and no menu move, and says why", async (url, note) => {
  const list = await open(url);
  expect(list.handles()).toEqual([]);
  await list.openRowMenu("Beta");
  await screen.findByRole("menuitem", { name: "Add to List" });
  expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
  await list.user.keyboard("{Escape}");
  await list.openSort();
  expect(screen.getByText(note)).toBeTruthy();
});

test.each([ORDERS, COLLECTION])(
  "the tiles of $name have handles, except in masonry",
  async ({ url }) => {
    const key = url.slice(1);
    localStorage.setItem(`${key}:viewMode`, JSON.stringify("grid"));
    const list = await open(url);
    expect(list.handles()).toEqual(EVERY_HANDLE);

    await list.user.click(screen.getByRole("button", { name: /gallery/i }));
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
    await list.user.click(screen.getByRole("button", { name: /masonry/i }));
    await waitFor(() => expect(list.handles()).toEqual([]));
    await list.openSort();
    expect(screen.getByText(/switch to Square\.$/)).toBeTruthy();
  },
);

test("a saved move does not pass for a newer read of the list", async () => {
  const list = await open("/orders");
  const readAt = () => queryClient.getQueryState(["orders", "ids", {}])?.dataUpdatedAt;
  const lastRead = readAt();
  expect(lastRead).toBeNumber();
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  const answerLists = list.server.holdLists();
  await list.server.moves[0]?.answer();
  expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
  expect(readAt()).toBe(lastRead);
  await act(async () => answerLists());
});

test("clearing a sort from its column header returns to Manual Order", async () => {
  const list = await open("/orders?sort=title&order=asc");
  await list.user.click(screen.getByRole("button", { name: "Order" }));
  await list.user.click(await screen.findByRole("menuitem", { name: /asc/i }));
  await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
  expect(list.currentUrl()).toBe("/orders");
});

test("the items under an expanded Order cannot move there", async () => {
  const list = await open("/orders");
  const [expand] = screen.getAllByRole("button", { name: "Expand row" });
  if (!expand) throw new Error("No Order can expand");
  await list.user.click(expand);
  await waitFor(() => expect(screen.getAllByText("Beta")).toHaveLength(2));
  expect(list.handles()).toEqual(EVERY_HANDLE);
  const itemRow = screen.getAllByText("Beta")[0]?.closest("tr");
  if (!itemRow) throw new Error("No item row");
  await list.user.click(within(itemRow).getByRole("button", { name: "Open menu" }));
  await screen.findByRole("menuitem", { name: "Remove item" });
  expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
});
