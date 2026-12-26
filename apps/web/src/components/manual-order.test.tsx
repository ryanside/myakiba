import { afterEach, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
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
import { frame } from "../../test/kanban-drag";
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

const ITEM_PATH = /^\/api\/collection\/co-\d+$/u;

function fakeServer(orderCount: number) {
  let orders = Array.from({ length: orderCount }, (_, index) => ({
    ...baseOrder,
    orderId: `od-${index + 1}`,
    title: TITLES[index] ?? `Order ${index + 1}`,
  }));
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
  const answerRead = (url: URL): Response => {
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.endsWith("/item-releases")) return Response.json([]);
    if (url.pathname.startsWith("/api/collection")) return answerCollection(url, items);
    if (readsOrderItems(url)) return answerOrderItems(url, items);
    const images = items.map(({ id }) => `https://example.com/${id}.jpg`);
    if (url.pathname === "/api/orders/od-1")
      return Response.json({
        ...baseOrder,
        orderId: "od-1",
        title: "An Order",
        itemCount: 3,
        images,
      });
    return answerOrders(
      url,
      orders.map((order) => (order.orderId === "od-1" ? { ...order, images } : order)),
    );
  };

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
              else if (status === 200 && ITEM_PATH.test(url.pathname))
                items = items.map((item) =>
                  url.pathname.endsWith(`/${item.id}`) ? { ...item, ...move } : item,
                );
              else if (status === 200) items = moved(items, ({ id }) => id, move);
              resolve(new Response("The server refused the move", { status }));
              await Bun.sleep(20);
            }),
        });
      });
    }
    reads.push(`${url.pathname}${url.search}`);
    const answer = answerRead(url);
    if (/\/(?:ids|items)$/u.test(url.pathname)) await listsAnswer;
    return answer;
  });
  const holdLists = () => {
    const { promise, resolve } = Promise.withResolvers();
    listsAnswer = promise;
    return () => resolve();
  };
  const moveElsewhere = (move: PositionOrderInput) => {
    orders = moved(orders, ({ orderId }) => orderId, move);
    items = moved(items, ({ id }) => id, move);
  };
  return { moves, reads, holdLists, moveElsewhere };
}

async function open(url: string, orderCount = TITLES.length) {
  const user = userEvent.setup({ delay: null });
  const server = fakeServer(orderCount);
  const { currentUrl, goTo } = await renderAppRoute(url, PAGES, queryClient);
  await screen.findByText("Beta");
  const shown = () =>
    [...document.querySelectorAll("tbody tr[data-row]")].map((row) =>
      TITLES.find((title) => row.textContent?.includes(title)),
    );
  return {
    server,
    user,
    currentUrl,
    goTo,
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

  test("reads the list again once a move is saved, and shows what another tab moved", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    list.server.moveElsewhere({ movedIds: ["od-3", "co-3"], anchorId: null, placement: "before" });
    await list.server.moves[0]?.answer();
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));
  });
});

test("a search first read while a move saves shows the move, and the one that waits behind it", async () => {
  const list = await open("/orders");
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await list.openRowMenu("Gamma");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
  const answerLists = list.server.holdLists();
  const searches = () => list.server.reads.filter((read) => /\/ids\?.*search=a/u.test(read));
  await list.user.type(screen.getByLabelText("Search Orders"), "a");
  await waitFor(() => expect(searches()).toHaveLength(1));

  await list.server.moves[0]?.answer();
  await act(async () => answerLists());
  await frame();
  expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
  expect(searches()).toHaveLength(2);

  await waitFor(() => expect(list.server.moves).toHaveLength(2));
  await list.server.moves[1]?.answer();
  expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
});

test("an Order first expanded while a move of its items saves shows the move", async () => {
  const list = await open("/orders_/od-1");
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  await act(async () => list.goTo("/orders"));
  const [expand] = await screen.findAllByRole("button", { name: "Expand row" });
  if (!expand) throw new Error("No Order can expand");
  const answerLists = list.server.holdLists();
  await list.user.click(expand);
  await waitFor(() => expect(list.server.reads.at(-1)).toContain("/api/orders/od-1/items?"));

  await list.server.moves[0]?.answer();
  await act(async () => answerLists());
  const items = () =>
    [...document.querySelectorAll<HTMLElement>('tr[data-row^="co-"]')].map(
      (row) => row.dataset["row"],
    );
  await waitFor(() => expect(items()).toEqual(["co-2", "co-3", "co-1"]));
});

test("an item moved to the top gives its Order the first picture there, and on the Orders page after Back", async () => {
  const list = await open("/orders");
  const pictureIn = (place: Element | null | undefined) =>
    place?.querySelector("img")?.getAttribute("src");
  const onOrders = () => pictureIn(screen.queryAllByRole("link", { name: "View Alpha" })[0]);
  const onOrderPage = () =>
    pictureIn(screen.queryByRole("heading", { level: 1 })?.parentElement?.parentElement);
  await waitFor(() => expect(onOrders()).toContain("co-1.jpg"));
  await act(async () => list.goTo("/orders_/od-1"));
  await waitFor(() => expect(onOrderPage()).toContain("co-1.jpg"));

  await list.openRowMenu("Gamma");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  await list.server.moves[0]?.answer();
  await waitFor(() => expect(onOrderPage()).toContain("co-3.jpg"));

  await act(async () => list.goTo("/orders"));
  await waitFor(() => expect(onOrders()).toContain("co-3.jpg"));
});

describe.each([
  [COLLECTION.name, COLLECTION],
  [ORDER_PAGE.name, ORDER_PAGE],
] as const)("on %s, an item's new price and its move that save at once", (_name, page) => {
  test.each([
    ["price", 0, 1],
    ["move", 1, 0],
  ] as const)("both show when the %s saves first", async (_first, first, second) => {
    const list = await open(page.url);
    const alpha = () => within(screen.getByText("Alpha").closest("tr") ?? document.body);
    const expectBoth = () => {
      expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
      expect(alpha().getByRole("button", { name: "$12.50, edit Price" })).toBeTruthy();
    };
    await list.user.click(alpha().getByRole("button", { name: "Empty, edit Price" }));
    await list.user.keyboard("{Control>}a{/Control}12.50{Enter}");
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(2));
    expectBoth();
    await act(() => queryClient.refetchQueries({ type: "active" }));
    expectBoth();

    await list.server.moves[first]?.answer();
    expectBoth();
    await list.server.moves[second]?.answer();
    expectBoth();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expectBoth();
  });
});

describe("dragging an Order", () => {
  const ROW_HEIGHT = 40;
  let layout: ReturnType<typeof spyOn>;
  beforeEach(() => {
    layout = spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function getBoundingClientRect(this: HTMLElement) {
        const row = this.closest<HTMLElement>("tbody[data-index]");
        if (row) return new DOMRect(0, Number(row.dataset["index"]) * ROW_HEIGHT, 900, ROW_HEIGHT);
        // dnd-kit lays what is in hand over the row it left, inside the page's one fixed box.
        const box = this.parentElement?.style;
        if (box?.position !== "fixed") return new DOMRect();
        const [, y = "0"] = /translate3d\([^,]+, (-?[\d.]+)px/u.exec(box.transform) ?? [];
        return new DOMRect(0, Number.parseFloat(box.top) + Number(y), 900, ROW_HEIGHT);
      },
    );
  });
  afterEach(() => layout.mockRestore());

  const select = (list: Awaited<ReturnType<typeof open>>, title: string) => {
    const row = screen.getByText(title).closest("tr");
    if (!row) throw new Error(`No row holds ${title}`);
    return list.user.click(within(row).getByRole("checkbox", { name: /select/i }));
  };
  const press = async (title: string, ...codes: readonly string[]) => {
    const handle = screen.getByRole("button", { name: `Reorder ${title}` });
    await act(async () => handle.focus());
    for (const code of codes) {
      fireEvent.keyDown(handle, { code, key: code === "Space" ? " " : code });
      await frame();
    }
  };

  test("keeps the label on a mouse that moves on before the label first renders", async () => {
    await open("/orders");
    fireEvent.mouseDown(screen.getByRole("button", { name: "Reorder Alpha" }), {
      clientX: 450,
      clientY: 20,
    });
    act(() => {
      fireEvent.mouseMove(document, { clientX: 450, clientY: 30 });
      fireEvent.mouseMove(document, { clientX: 450, clientY: 40 });
    });
    await frame();
    fireEvent.mouseMove(document, { clientX: 450, clientY: 300 });
    await frame();
    const label = document.querySelector('[aria-hidden="true"].bg-popover')?.parentElement;
    if (!label) throw new Error("The drag has no label");
    const { y, height } = label.getBoundingClientRect();
    fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
    await frame();
    expect(y + height / 2).toBe(300);
  });

  test("brings the whole selection, in the order it is listed", async () => {
    const list = await open("/orders");
    await select(list, "Beta");
    await select(list, "Alpha");
    await press("Beta", "Space", "ArrowDown", "Space");
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    expect(list.server.moves[0]?.move).toEqual({
      movedIds: ["od-1", "od-2"],
      anchorId: "od-3",
      placement: "after",
    });
    expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]);
  });

  test("moves nothing when it lands on another selected Order", async () => {
    const list = await open("/orders");
    await select(list, "Alpha");
    await select(list, "Beta");
    await press("Alpha", "Space", "ArrowDown", "Space");
    expect(list.server.moves).toEqual([]);
    expect(list.shown()).toEqual(TITLES);
  });

  test("stops at Escape and keeps the selection, which the next Escape clears", async () => {
    const list = await open("/orders");
    await select(list, "Alpha");
    await screen.findByText("1 order selected");
    await press("Alpha", "Space", "ArrowDown", "Escape");
    expect(list.server.moves).toEqual([]);
    expect(screen.getByText("1 order selected")).toBeTruthy();
    await press("Alpha", "Escape");
    await waitFor(() => expect(screen.queryByText("1 order selected")).toBeNull());
  });

  test.each([
    [5000, 1],
    [5001, 0],
  ])("a drop of %d Orders sends %d moves", async (selected, sent) => {
    const list = await open("/orders", selected + 1);
    await list.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await select(list, "Alpha");
    await press("Beta", "Space", "ArrowUp", "Space");
    expect(list.server.moves.map(({ move }) => move.movedIds.length)).toEqual(
      sent === 1 ? [selected] : [],
    );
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

test.each([
  ["/orders?overdue=false&undated=false", ORDERS],
  ["/collection?undated=false", COLLECTION],
])("a saved move on %s stays while the list is read again", async (url, page) => {
  const list = await open(url);
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  const answerLists = list.server.holdLists();
  await list.server.moves[0]?.answer();
  expect(list.server.moves[0]?.path).toBe(page.move);
  expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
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
