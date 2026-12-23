import { afterEach, describe, expect, mock, setDefaultTimeout, spyOn, test } from "bun:test";
import { act, cleanup, configure, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { EditedOrder, NewOrder, OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Saving } from "@/data/client";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { Result } from "better-result";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

type ServerOrder = {
  readonly orderId: string;
  readonly title: string;
  readonly total: number;
  readonly paid: boolean;
};
type Write = {
  readonly name: string;
  readonly args: readonly unknown[];
  finish: () => void;
  fail: () => void;
};

const ALPHA = { orderId: "od-alpha", title: "Alpha", total: 1000, paid: false };
const BRAVO = { orderId: "od-bravo", title: "Bravo", total: 500, paid: false };
const CHARLIE = { orderId: "od-charlie", title: "Charlie", total: 200, paid: false };

const LOADED_ITEMS = [
  { id: "co-alpha-1", orderId: ALPHA.orderId, title: "Alpha Miku" },
  { id: "co-bravo-1", orderId: BRAVO.orderId, title: "Bravo Rin" },
];

const ALPHA_ITEMS = [
  { id: "co-alpha-1", itemTitle: "Miku", price: 300 },
  { id: "co-alpha-2", itemTitle: "Luka", price: 700 },
];

const server = {
  orders: [ALPHA, BRAVO, CHARLIE] as ServerOrder[],
  items: ALPHA_ITEMS,
  listReads: 0,
  rowReads: [] as string[][],
  draftReads: 0,
  heldReads: null as Promise<null> | null,
  heldItemReads: null as Promise<null> | null,
  writes: [] as Write[],
};

const holdReads = (reads: "heldReads" | "heldItemReads") => () => {
  const { promise, resolve } = Promise.withResolvers<null>();
  server[reads] = promise;
  return async () => {
    server[reads] = null;
    await act(async () => resolve(null));
  };
};
const holdListReads = holdReads("heldReads");
const holdItemReads = holdReads("heldItemReads");

const listRow = (order: ServerOrder) => ({
  ...order,
  shop: "AmiAmi",
  shippingFee: 100,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  itemCount: 2,
});

const held =
  (name: string, apply: (...args: never[]) => void) =>
  (...args: never[]) =>
    new Promise((resolve) => {
      server.writes.push({
        name,
        args,
        finish: () => {
          apply(...args);
          resolve(Result.ok(null));
        },
        fail: () =>
          resolve(
            Result.err(
              new ApiServerError({
                status: 500,
                body: `${name} rejected by server`,
                message: `${name} rejected by server`,
              }),
            ),
          ),
      });
    });

const removeOrders = (orderIds: ReadonlySet<string>) => {
  server.orders = server.orders.filter((order) => !orderIds.has(order.orderId));
};
const editServerOrder = (values: EditedOrder) => {
  server.orders = server.orders.map((order) =>
    order.orderId === values.orderId
      ? { ...order, total: order.total + values.shippingFee - 100 }
      : order,
  );
};

await mock.module("@/queries/orders", () => ({
  getOrderIds: async (filters: OrderFilters) => {
    server.listReads++;
    const matching = server.orders.filter((order) => order.title.includes(filters.search ?? ""));
    const totals = { totalCount: matching.length, totalSpent: 0, activeOrders: 0, unpaidCosts: 0 };
    await server.heldReads;
    return Result.ok({
      ids: matching.map((order) => order.orderId),
      head: matching.map(listRow),
      ...totals,
    });
  },
  getOrderRows: async (ids: readonly string[]) => {
    server.rowReads.push([...ids]);
    const rows = server.orders.filter((order) => ids.includes(order.orderId)).map(listRow);
    await server.heldReads;
    return Result.ok(rows);
  },
  getOrder: async () => {
    throw new Error("no order page in these tests");
  },
  getOrderItems: async () => {
    await server.heldItemReads;
    return Result.ok({ items: server.items, totalCount: server.items.length });
  },
  getOrderItemIds: async () => {
    await server.heldItemReads;
    return Result.ok({
      ids: server.items.map(({ id }) => id),
      head: server.items,
      totalCount: server.items.length,
    });
  },
  getOrderItemRows: async (_orderId: string, ids: readonly string[]) => {
    await server.heldItemReads;
    return Result.ok(server.items.filter(({ id }) => ids.includes(id)));
  },
  getOrderItemReleases: async () => Result.ok([]),
  getMergeDraft: async (orderIds: readonly string[]) => {
    server.draftReads++;
    const sources = server.orders.filter((order) => orderIds.includes(order.orderId));
    return Result.ok({ shop: "AmiAmi", notes: sources.map((order) => order.title).join("\n\n") });
  },
  getNewOrderDraft: async () => {
    throw new Error("no New Order dialog in these tests");
  },
  editOrder: held("edit order", editServerOrder),
  deleteOrders: held("delete orders", removeOrders),
  mergeOrders: held("merge", (_values: NewOrder, orderIds: ReadonlySet<string>) =>
    removeOrders(orderIds),
  ),
  splitOrders: held("split", () => {}),
  deleteOrderItem: held("delete item", () => {}),
  deleteOrderItems: held("delete items", () => {}),
  moveItem: held("move items", () => {}),
  moveOrders: held("arrange orders", () => {}),
  arrangeOrderItems: held("arrange items", () => {}),
  fillOrders: held("fill orders", () => {}),
  fillOrderPaid: held("set paid", (orderId: string, paid: boolean) => {
    server.orders = server.orders.map((order) =>
      order.orderId === orderId ? { ...order, paid } : order,
    );
  }),
}));
await mock.module("@/queries/collection", () => ({
  getCollectionIds: async () => Result.ok({ ids: [], head: [], totalCount: 0 }),
  getCollectionRows: async () => Result.ok([]),
  updateCollectionItem: held("edit item", () => {}),
  deleteCollectionItems: held("delete collection items", () => {}),
  moveCollectionItems: held("arrange collection", () => {}),
  fillCollectionItems: held("fill items", () => {}),
}));

const url = { filters: {} as OrderFilters, listeners: new Set<() => void>() };
const subscribe = (listener: () => void) => {
  url.listeners.add(listener);
  return () => url.listeners.delete(listener);
};
await mock.module("@/hooks/use-filters", () => ({
  useFilters: () => ({
    filters: useSyncExternalStore(subscribe, () => url.filters),
    setFilters: async () => {},
    resetFilters: async () => {},
  }),
}));

const { toast } = await import("@/components/ui/toast");
const { useOrdersMutations, useOrdersQuery } = await import("@/hooks/use-orders");
const { useRead } = await import("@/data/client");
const { useRow } = await import("@/data/ordered-list");
const { useWaitingItemEdits } = await import("@/data/item-edits");
const {
  orderItemIdsInput,
  orderItemRowRead,
  orderItemsInput,
  orders: orderReads,
  useWaitingEdits,
} = await import("@/data/resources/orders");

const ALPHA_ITEM_READ = orderItemRowRead(ALPHA.orderId);

const toastAdd = spyOn(toast, "add");
const toastClose = spyOn(toast, "close");

afterEach(() => {
  cleanup();
  server.orders = [ALPHA, BRAVO, CHARLIE];
  server.items = ALPHA_ITEMS;
  server.listReads = 0;
  server.rowReads.length = 0;
  server.draftReads = 0;
  server.heldReads = null;
  server.heldItemReads = null;
  server.writes.length = 0;
  url.filters = {};
  toastAdd.mockClear();
  toastClose.mockClear();
});

type Actions = ReturnType<typeof useOrdersMutations>;

/** Where the collector sees Alpha's items: in its expanded row, a page at a time, or on its own page. */
type ItemsShownIn = "row" | "page";

function AlphaItem({ id, isLast }: { readonly id: string; readonly isLast: boolean }) {
  const { row: item } = useRow(ALPHA_ITEM_READ, id, useWaitingItemEdits());
  return `${item?.itemTitle} ${item?.price}${isLast ? "" : ", "}`;
}

function AlphaItemsOnItsPage() {
  const ids = useRead(orderReads.itemIds, orderItemIdsInput(ALPHA.orderId)).data?.ids ?? [];
  return ids.map((id, index) => <AlphaItem key={id} id={id} isLast={index === ids.length - 1} />);
}

function AlphaItemsInItsRow() {
  const items = useRead(orderReads.items, orderItemsInput(ALPHA.orderId)).data?.items ?? [];
  const withWaitingEdits = useWaitingItemEdits();
  return items
    .map(withWaitingEdits)
    .map(({ itemTitle, price }) => `${itemTitle} ${price}`)
    .join(", ");
}

function AlphaItems({ shownIn }: { readonly shownIn: ItemsShownIn }) {
  const { row: order } = useRow(orderReads.row, ALPHA.orderId, useWaitingEdits());
  return (
    <p aria-label="Alpha's items">
      {order?.itemCount}: {shownIn === "row" ? <AlphaItemsInItsRow /> : <AlphaItemsOnItsPage />}
    </p>
  );
}

function OrderLine({ id, saving }: { readonly id: string; readonly saving: boolean }) {
  const { row: order } = useRow(orderReads.row, id, useWaitingEdits());
  if (!order) return <li>loading</li>;
  return (
    <li>{`${order.title} ${order.total}${order.paid ? " paid" : ""}${saving ? " saving" : ""}`}</li>
  );
}

function renderOrdersPage(initialFilters: OrderFilters, itemsShownIn: ItemsShownIn = "row") {
  url.filters = initialFilters;
  let actions: Actions | null = null;
  let showItemsIn: (place: ItemsShownIn) => void = () => {};
  function OrdersPage() {
    const [shownIn, setShownIn] = useState(itemsShownIn);
    const { ids, totalCount } = useOrdersQuery();
    const mutations = useOrdersMutations();
    useEffect(() => {
      actions = mutations;
      showItemsIn = setShownIn;
    }, [mutations]);
    return (
      <>
        <p aria-label="order count">{totalCount}</p>
        <ul aria-label="orders">
          {ids.map((id) => (
            <OrderLine key={id} id={id} saving={mutations.isOrderPending(id)} />
          ))}
        </ul>
        {ids.includes(ALPHA.orderId) && <AlphaItems shownIn={shownIn} />}
        <p aria-label="pending items">
          {LOADED_ITEMS.filter((item) => mutations.isCollectionItemPending(item.id, item.orderId))
            .map((item) => item.title)
            .join(",")}
        </p>
      </>
    );
  }
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <OrdersPage />
    </QueryClientProvider>,
  );
  return {
    showItemsIn: (place: ItemsShownIn) => act(async () => showItemsIn(place)),
    rereadItems: () => act(() => queryClient.refetchQueries({ queryKey: ["orderItems"] })),
    /** Reads what is on screen again, as a return to the browser tab does. */
    returnToTab: () => act(() => queryClient.refetchQueries({ type: "active" })),
    filterTo: async (next: OrderFilters) => {
      await act(async () => {
        url.filters = next;
        for (const listener of url.listeners) listener();
      });
    },
    act: (run: (current: Actions) => Saving) => {
      if (!actions) throw new Error("the orders page has not rendered");
      return run(actions).then((saved) => saved.status);
    },
  };
}

const shown = () => ({
  count: screen.getByLabelText("order count").textContent,
  orders: [...screen.getByRole("list", { name: "orders" }).querySelectorAll("li")].map(
    (li) => li.textContent,
  ),
});

const loaded = () =>
  waitFor(() =>
    expect(shown()).toEqual({ count: "3", orders: ["Alpha 1000", "Bravo 500", "Charlie 200"] }),
  );

async function answer(index: number, outcome: "finish" | "fail") {
  await waitFor(() => expect(server.writes.length).toBeGreaterThan(index));
  const write = server.writes[index];
  if (!write) throw new Error(`write ${index} never reached the server`);
  await act(async () => write[outcome]());
}

const toastTitles = () =>
  toastAdd.mock.calls.map(([options]) => `${options.type}: ${String(options.title)}`);

const alphaWithShippingFee = (shippingFee: number) =>
  ({
    orderId: ALPHA.orderId,
    title: ALPHA.title,
    shop: "AmiAmi",
    shippingFee,
    taxes: 0,
    duties: 0,
    tariffs: 0,
    miscFees: 0,
  }) as EditedOrder;

describe("an Order write on the orders page", () => {
  test.each<[string, OrderFilters]>([
    ["an unfiltered", {}],
    ["a filtered", { shop: ["AmiAmi"] }],
  ])("%s delete hides the Order before the server answers", async (_list, filters) => {
    const orders = renderOrdersPage(filters);
    await loaded();
    const readsBeforeWrite = server.listReads;

    const deleting = orders.act((actions) => actions.handleDeleteOrders(new Set([BRAVO.orderId])));
    await waitFor(() =>
      expect(shown()).toEqual({ count: "2", orders: ["Alpha 1000", "Charlie 200"] }),
    );

    await answer(0, "finish");
    expect(await deleting).toBe("ok");
    await waitFor(() => expect(server.listReads).toBe(readsBeforeWrite + 1));
    expect({ shown: shown(), toasts: toastTitles() }).toEqual({
      shown: { count: "2", orders: ["Alpha 1000", "Charlie 200"] },
      toasts: ["success: Order deleted"],
    });
  });

  test("a saved edit reads the ids once and the Orders on screen in one request", async () => {
    const orders = renderOrdersPage({ shop: ["AmiAmi"] });
    await loaded();
    const readsBeforeWrite = server.listReads;
    expect(server.rowReads).toEqual([]);

    const editing = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await waitFor(() => expect(shown().orders).toEqual(["Alpha 1200", "Bravo 500", "Charlie 200"]));
    await answer(0, "finish");
    expect(await editing).toBe("ok");
    await waitFor(() =>
      expect({ lists: server.listReads - readsBeforeWrite, rows: server.rowReads }).toEqual({
        lists: 1,
        rows: [[ALPHA.orderId, BRAVO.orderId, CHARLIE.orderId]],
      }),
    );
    expect(shown().orders).toEqual(["Alpha 1200", "Bravo 500", "Charlie 200"]);
  });

  test("a failed edit puts the Order back, says so and refetches the list", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const readsBeforeWrite = server.listReads;

    const editing = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await waitFor(() => expect(shown().orders).toEqual(["Alpha 1200", "Bravo 500", "Charlie 200"]));

    await answer(0, "fail");
    expect({ settled: await editing, toasts: toastTitles() }).toEqual({
      settled: "error",
      toasts: ["error: Failed to update order. Please try again."],
    });
    await waitFor(() =>
      expect(shown()).toEqual({
        count: "3",
        orders: ["Alpha 1000", "Bravo 500", "Charlie 200"],
      }),
    );
    expect(server.listReads).toBe(readsBeforeWrite + 1);
  });

  test("an edit waiting its turn shows in the row at once, and a failed one before it leaves it there", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const showsAlpha = (total: number) =>
      waitFor(() => expect(shown().orders).toEqual([`Alpha ${total}`, "Bravo 500", "Charlie 200"]));

    const first = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await showsAlpha(1200);
    const second = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(500), []));
    await showsAlpha(1400);
    expect(server.writes).toHaveLength(1);

    await answer(0, "fail");
    expect(await first).toBe("error");
    await showsAlpha(1400);
    await answer(1, "fail");
    expect(await second).toBe("error");
    await showsAlpha(1000);
  });

  test("a list read that began before an edit saved leaves the saved edit in its row", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const editing = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await waitFor(() => expect(server.writes).toHaveLength(1));

    const answerOldRead = holdListReads();
    await orders.filterTo({ search: "Alpha" });
    const answerRefetch = holdListReads();
    await answer(0, "finish");
    expect(await editing).toBe("ok");
    await answerOldRead();
    await act(() => Bun.sleep(10));
    expect(shown().orders).toContain("Alpha 1200");

    await answerRefetch();
    await waitFor(() => expect(shown()).toEqual({ count: "1", orders: ["Alpha 1200"] }));
  });

  test("two deletes that fail put both Orders back where they were", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const first = orders.act((actions) => actions.handleDeleteOrders(new Set([ALPHA.orderId])));
    await waitFor(() => expect(shown().orders).toEqual(["Bravo 500", "Charlie 200"]));
    const second = orders.act((actions) => actions.handleDeleteOrders(new Set([BRAVO.orderId])));
    await waitFor(() => expect(shown()).toEqual({ count: "1", orders: ["Charlie 200"] }));

    const releaseReads = holdListReads();
    await answer(0, "fail");
    await waitFor(() =>
      expect(shown()).toEqual({ count: "2", orders: ["Alpha 1000", "Charlie 200"] }),
    );
    await answer(1, "fail");
    await loaded();
    await releaseReads();
    expect([await first, await second]).toEqual(["error", "error"]);
  });

  test("a delete that fails leaves out an Order that another delete removed meanwhile", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const failing = orders.act((actions) => actions.handleDeleteOrders(new Set([ALPHA.orderId])));
    await waitFor(() => expect(shown().orders).toEqual(["Bravo 500", "Charlie 200"]));
    const saving = orders.act((actions) => actions.handleDeleteOrders(new Set([BRAVO.orderId])));
    await waitFor(() => expect(shown().orders).toEqual(["Charlie 200"]));

    const releaseReads = holdListReads();
    await answer(1, "finish");
    await answer(0, "fail");
    await act(() => Bun.sleep(10));
    expect(shown()).toEqual({ count: "2", orders: ["Alpha 1000", "Charlie 200"] });
    await releaseReads();
    expect([await failing, await saving]).toEqual(["error", "ok"]);
  });

  test("an edit that fails while a delete of the same Order is saving shows the Order until the delete lands", async () => {
    const orders = renderOrdersPage({});
    await loaded();

    const editing = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await waitFor(() =>
      expect(shown()).toEqual({
        count: "3",
        orders: ["Alpha 1200", "Bravo 500", "Charlie 200"],
      }),
    );

    const deleting = orders.act((actions) => actions.handleDeleteOrders(new Set([ALPHA.orderId])));
    await waitFor(() =>
      expect(shown()).toEqual({ count: "2", orders: ["Bravo 500", "Charlie 200"] }),
    );

    await answer(0, "fail");
    expect(await editing).toBe("error");
    await waitFor(() =>
      expect(shown()).toEqual({
        count: "3",
        orders: ["Alpha 1000", "Bravo 500", "Charlie 200"],
      }),
    );

    await answer(1, "finish");
    expect(await deleting).toBe("ok");
    await waitFor(() =>
      expect(shown()).toEqual({ count: "2", orders: ["Bravo 500", "Charlie 200"] }),
    );
    expect(toastTitles()).toEqual([
      "error: Failed to update order. Please try again.",
      "success: Order deleted",
    ]);
  });
});

describe("a merge from the Merge dialog", () => {
  test("does not read the merge draft again once the merged Orders are gone", async () => {
    const mergedIds = [ALPHA.orderId, BRAVO.orderId];
    let actions: Actions | null = null;
    function MergeDialog() {
      useOrdersQuery();
      const mutations = useOrdersMutations();
      const draft = useRead(orderReads.mergeDraft, {
        dialogOpening: "opening-1",
        orderIds: mergedIds,
      });
      useEffect(() => {
        actions = mutations;
      });
      return <p aria-label="draft">{draft.data?.notes ?? ""}</p>;
    }
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
      >
        <MergeDialog />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText("draft").textContent).toBe("Alpha\n\nBravo"));
    await waitFor(() => expect(server.listReads).toBe(1));

    const merging = (actions as Actions | null)?.handleMerge(
      { title: "Merged" } as never,
      new Set(mergedIds),
    );
    const listReadsBeforeMerge = server.listReads;
    await answer(0, "finish");
    const merged = await merging;
    expect(merged?.status).toBe("ok");
    await waitFor(() => expect(server.listReads).toBe(listReadsBeforeMerge + 1));
    expect(server.draftReads).toBe(1);
  });
});

describe("a Paid click on the orders page", () => {
  test("sets Paid on the Order in one write and shows it before the server answers", async () => {
    const orders = renderOrdersPage({ shop: ["AmiAmi"] });
    await loaded();

    const setting = orders.act((actions) => actions.handleSetOrderPaid(ALPHA.orderId, true));
    await waitFor(() =>
      expect(shown().orders).toEqual(["Alpha 1000 paid", "Bravo 500", "Charlie 200"]),
    );

    await answer(0, "finish");
    expect(await setting).toBe("ok");
    await waitFor(() =>
      expect(shown().orders).toEqual(["Alpha 1000 paid", "Bravo 500", "Charlie 200"]),
    );
    expect({
      writes: server.writes.map(({ name, args }) => [name, args]),
      toasts: toastTitles(),
    }).toEqual({
      writes: [["set paid", [ALPHA.orderId, true]]],
      toasts: ["success: Order updated"],
    });
  });
});

describe("a fill on the orders page", () => {
  const FILL_SHOP: OrderFill = { field: "shop", value: "Mandarake" };
  const pendingItems = () => screen.getByLabelText("pending items").textContent;
  const wait = (ms: number) =>
    act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
    );

  test("an Order fill sends the ids in one request and keeps the Orders and their items pending through the refetch", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const readsBeforeWrite = server.listReads;

    const filling = orders.act((actions) =>
      actions.handleFillOrders(new Set([ALPHA.orderId, "od-unloaded"]), FILL_SHOP),
    );
    await waitFor(() =>
      expect({ orders: shown().orders, items: pendingItems() }).toEqual({
        orders: ["Alpha 1000 saving", "Bravo 500", "Charlie 200"],
        items: "Alpha Miku",
      }),
    );

    const releaseReads = holdListReads();
    await answer(0, "finish");
    await wait(50);
    expect({ orders: shown().orders, items: pendingItems() }).toEqual({
      orders: ["Alpha 1000 saving", "Bravo 500", "Charlie 200"],
      items: "Alpha Miku",
    });

    await releaseReads();
    expect(await filling).toBe("ok");
    expect({
      sent: server.writes.map(({ name, args }) => [name, ...args]),
      refetched: server.listReads > readsBeforeWrite,
      orders: shown().orders,
      items: pendingItems(),
      toasts: toastTitles(),
    }).toEqual({
      sent: [["fill orders", [ALPHA.orderId, "od-unloaded"], FILL_SHOP]],
      refetched: true,
      orders: ["Alpha 1000", "Bravo 500", "Charlie 200"],
      items: "",
      toasts: ["loading: Filling orders...", "success: Filled Shop on 2 orders and their items"],
    });
  });

  test("an Order fill of Paid names only the Orders in its toast, since Paid is the Order's alone", async () => {
    const orders = renderOrdersPage({});
    await loaded();

    const filling = orders.act((actions) =>
      actions.handleFillOrders(new Set([ALPHA.orderId, "od-unloaded"]), {
        field: "paid",
        value: true,
      }),
    );
    await answer(0, "finish");

    expect(await filling).toBe("ok");
    expect(toastTitles()).toEqual([
      "loading: Filling orders...",
      "success: Filled Paid on 2 orders",
    ]);
  });

  test("an Order fill of one Order names the Order, and its items only for a field that cascades", async () => {
    const orders = renderOrdersPage({});
    await loaded();

    const paid = orders.act((actions) =>
      actions.handleFillOrders(new Set([ALPHA.orderId]), { field: "paid", value: false }),
    );
    await answer(0, "finish");
    expect(await paid).toBe("ok");
    const shop = orders.act((actions) =>
      actions.handleFillOrders(new Set([ALPHA.orderId]), FILL_SHOP),
    );
    await answer(1, "finish");
    expect(await shop).toBe("ok");

    expect(toastTitles()).toEqual([
      "loading: Filling orders...",
      "success: Filled Paid on 1 order",
      "loading: Filling orders...",
      "success: Filled Shop on 1 order and its items",
    ]);
  });

  test("a failed Order fill shows the server's sentence and clears the pending marks", async () => {
    const orders = renderOrdersPage({ shop: ["AmiAmi"] });
    await loaded();

    const filling = orders.act((actions) =>
      actions.handleFillOrders(new Set([BRAVO.orderId]), { field: "paid", value: false }),
    );
    await waitFor(() => expect(pendingItems()).toBe("Bravo Rin"));
    await answer(0, "fail");
    expect(await filling).toBe("error");
    await waitFor(() => expect(pendingItems()).toBe(""));
    expect({ orders: shown().orders, items: pendingItems(), toasts: toastTitles() }).toEqual({
      orders: ["Alpha 1000", "Bravo 500", "Charlie 200"],
      items: "",
      toasts: ["loading: Filling orders...", "error: fill orders rejected by server"],
    });
  });

  test("an Order Item fill marks only its items pending and leaves their Orders alone", async () => {
    const orders = renderOrdersPage({});
    await loaded();
    const fill: ItemFill = { field: "status", value: "Shipped" };

    const filling = orders.act((actions) =>
      actions.handleFillItems(new Set(["co-bravo-1", "co-unloaded"]), fill),
    );
    await waitFor(() => expect(pendingItems()).toBe("Bravo Rin"));
    expect(shown().orders).toEqual(["Alpha 1000", "Bravo 500", "Charlie 200"]);

    await answer(0, "finish");
    expect(await filling).toBe("ok");
    await waitFor(() => expect(pendingItems()).toBe(""));
    expect({
      sent: server.writes.map(({ name, args }) => [name, ...args]),
      items: pendingItems(),
      toasts: toastTitles(),
    }).toEqual({
      sent: [["fill items", ["co-bravo-1", "co-unloaded"], fill]],
      items: "",
      toasts: ["loading: Filling items...", "success: Filled Status on 2 items"],
    });
  });
});

describe("a failed Order write after the filter changes", () => {
  test("leaves the new list as the server sent it", async () => {
    const orders = renderOrdersPage({});
    await loaded();

    const deleting = orders.act((actions) => actions.handleDeleteOrders(new Set([BRAVO.orderId])));
    await waitFor(() =>
      expect(shown()).toEqual({ count: "2", orders: ["Alpha 1000", "Charlie 200"] }),
    );
    await orders.filterTo({ search: "Alpha" });
    await waitFor(() => expect(shown()).toEqual({ count: "1", orders: ["Alpha 1000"] }));

    const releaseReads = holdListReads();
    await answer(0, "fail");
    await waitFor(() =>
      expect(toastTitles()).toContain("error: Failed to delete order(s). Please try again."),
    );
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 50);
        }),
    );
    expect(shown()).toEqual({ count: "1", orders: ["Alpha 1000"] });

    await releaseReads();
    expect(await deleting).toBe("error");
  });
});

const removeMiku = (actions: Actions) => actions.handleDeleteItem(ALPHA.orderId, "co-alpha-1");
const priceMiku = (actions: Actions) =>
  actions.handleEditItem(ALPHA.orderId, { id: "co-alpha-1", price: 350 });
const REMOVED = ["Alpha 700", "1: Luka 700"] as const;
const PRICED = ["Alpha 1050", "2: Miku 350, Luka 700"] as const;

describe.each<[string, ItemsShownIn, (actions: Actions) => Saving, string, string]>([
  ["a removal", "row", removeMiku, ...REMOVED],
  ["a price edit", "row", priceMiku, ...PRICED],
  ["on its Order's page, a removal", "page", removeMiku, ...REMOVED],
  ["on its Order's page, a price edit", "page", priceMiku, ...PRICED],
])("%s of an Order Item that fails", (_write, shownIn, write, alpha, items) => {
  const alphaItems = () => screen.getByLabelText("Alpha's items").textContent;
  const UNCHANGED = "2: Miku 300, Luka 700";

  /** Starts the write, and waits until the page shows it. */
  async function start() {
    const orders = renderOrdersPage({}, shownIn);
    await loaded();
    await waitFor(() => expect(alphaItems()).toBe(UNCHANGED));
    const writing = orders.act(write);
    await waitFor(() =>
      expect({ alpha: shown().orders[0], items: alphaItems() }).toEqual({ alpha, items }),
    );
    await waitFor(() => expect(server.writes).toHaveLength(1));
    return { orders, writing };
  }

  /** Fails the write, and expects the Order's own total before and after the reads answer. */
  async function failAndExpect(writing: Promise<string>, total: string) {
    const releaseReads = holdListReads();
    const releaseItems = holdItemReads();
    await answer(0, "fail");
    await act(() => Bun.sleep(10));
    expect({ alpha: shown().orders[0], items: alphaItems() }).toEqual({
      alpha: total,
      items: UNCHANGED,
    });
    await releaseReads();
    await releaseItems();
    expect(await writing).toBe("error");
    expect(shown().orders[0]).toBe(total);
  }

  test("puts back the item, the count and the total", async () => {
    const { writing } = await start();
    await failAndExpect(writing, "Alpha 1000");
  });

  test("keeps a fee saved meanwhile, before the Order is read again", async () => {
    const { orders, writing } = await start();
    const releaseReads = holdListReads();
    const fee = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await answer(1, "finish");
    expect(await fee).toBe("ok");
    await waitFor(() => expect(alphaItems()).toMatch(/Miku 3[05]0/));
    await act(() => Bun.sleep(10));

    await answer(0, "fail");
    await act(() => Bun.sleep(10));
    expect(shown().orders[0]).toBe("Alpha 1200");
    await releaseReads();
    expect(await writing).toBe("error");
    expect(shown().orders[0]).toBe("Alpha 1200");
  });

  test("keeps a fee saved meanwhile, once the Order is read again", async () => {
    const { orders, writing } = await start();
    const fee = orders.act((actions) => actions.handleEditOrder(alphaWithShippingFee(300), []));
    await answer(1, "finish");
    expect(await fee).toBe("ok");
    await waitFor(() => expect(shown().orders[0]).toBe("Alpha 1200"));

    await failAndExpect(writing, "Alpha 1200");
  });

  test("leaves the total of a list filtered meanwhile as the server sent it", async () => {
    const { orders, writing } = await start();
    await orders.filterTo({ search: "Alpha" });
    await waitFor(() => expect(shown()).toEqual({ count: "1", orders: ["Alpha 1000"] }));

    await failAndExpect(writing, "Alpha 1000");
  });
});

describe.each<[string, ItemsShownIn]>([
  ["a price edit", "row"],
  ["on its Order's page, a price edit", "page"],
])("%s of an Order Item while another write of it saves", (_write, shownIn) => {
  const alpha = () => ({
    order: shown().orders[0],
    price: screen.getByLabelText("Alpha's items").textContent?.match(/Miku (\d+)/)?.[1],
  });
  const showsAlpha = (order: string, price: string) =>
    waitFor(() => expect(alpha()).toEqual({ order, price }));

  async function load() {
    const orders = renderOrdersPage({}, shownIn);
    await loaded();
    await showsAlpha("Alpha 1000", "300");
    const editPrice = async (price: number) => {
      const writes = server.writes.length;
      const saving = orders.act((actions) =>
        actions.handleEditItem(ALPHA.orderId, { id: "co-alpha-1", price }),
      );
      await waitFor(() => expect(server.writes).toHaveLength(writes + 1));
      return saving;
    };
    return { orders, editPrice };
  }

  const holdEveryRead = () => {
    const releaseLists = holdListReads();
    const releaseItems = holdItemReads();
    return async () => {
      await releaseLists();
      await releaseItems();
    };
  };

  /** Answers a write while every read waits, so the page shows what the write left. */
  async function answerAndExpect(
    index: number,
    outcome: "finish" | "fail",
    order: string,
    price: string,
  ) {
    await answer(index, outcome);
    await act(() => Bun.sleep(10));
    expect(alpha()).toEqual({ order, price });
  }

  type Answer = Parameters<typeof answerAndExpect>;
  test.each<[string, Answer, Answer]>([
    [
      "both fail in order: the saved price is back",
      [0, "fail", "Alpha 1100", "400"],
      [1, "fail", "Alpha 1000", "300"],
    ],
    [
      "both fail in reverse: the saved price is back",
      [1, "fail", "Alpha 1050", "350"],
      [0, "fail", "Alpha 1000", "300"],
    ],
    [
      "the first fails and the second saves: the second shows",
      [0, "fail", "Alpha 1100", "400"],
      [1, "finish", "Alpha 1100", "400"],
    ],
    [
      "the first saves and the second fails: the first shows",
      [0, "finish", "Alpha 1100", "400"],
      [1, "fail", "Alpha 1050", "350"],
    ],
  ])("%s", async (_case, first, second) => {
    const { editPrice } = await load();
    void editPrice(350);
    await showsAlpha("Alpha 1050", "350");
    void editPrice(400);
    await showsAlpha("Alpha 1100", "400");

    const releaseReads = holdEveryRead();
    await answerAndExpect(...first);
    await answerAndExpect(...second);
    await releaseReads();
  });

  test("both fail after the list was read between them: the total is the server's", async () => {
    const { orders, editPrice } = await load();
    void editPrice(350);
    await showsAlpha("Alpha 1050", "350");
    await orders.filterTo({ search: "Alpha" });
    await showsAlpha("Alpha 1000", "350");
    void editPrice(400);
    await showsAlpha("Alpha 1050", "400");

    const releaseReads = holdEveryRead();
    await answerAndExpect(0, "fail", "Alpha 1050", "400");
    await answerAndExpect(1, "fail", "Alpha 1000", "300");
    await releaseReads();
  });

  test("both fail after only the items were read between them: the total follows the price", async () => {
    const { orders, editPrice } = await load();
    void editPrice(350);
    await showsAlpha("Alpha 1050", "350");
    await orders.rereadItems();
    await act(() => Bun.sleep(10));
    await showsAlpha("Alpha 1050", "350");
    void editPrice(400);
    await showsAlpha("Alpha 1100", "400");

    const releaseReads = holdEveryRead();
    await answerAndExpect(0, "fail", "Alpha 1100", "400");
    await answerAndExpect(1, "fail", "Alpha 1000", "300");
    await releaseReads();
  });

  test("two edits of different items both fail: each gets its own price back", async () => {
    const { orders, editPrice } = await load();
    void editPrice(350);
    await showsAlpha("Alpha 1050", "350");
    void orders.act((actions) =>
      actions.handleEditItem(ALPHA.orderId, { id: "co-alpha-2", price: 800 }),
    );
    await showsAlpha("Alpha 1150", "350");
    await waitFor(() => expect(server.writes).toHaveLength(2));

    const releaseReads = holdEveryRead();
    await answerAndExpect(0, "fail", "Alpha 1100", "300");
    await answerAndExpect(1, "fail", "Alpha 1000", "300");
    expect(screen.getByLabelText("Alpha's items").textContent).toBe("2: Miku 300, Luka 700");
    await releaseReads();
  });

  test("an edit that fails once its item is removed leaves the total to the removal", async () => {
    const { orders, editPrice } = await load();
    void editPrice(350);
    await showsAlpha("Alpha 1050", "350");
    void orders.act((actions) => actions.handleDeleteItem(ALPHA.orderId, "co-alpha-1"));
    await waitFor(() => expect(shown().orders[0]).toBe("Alpha 700"));

    const releaseReads = holdEveryRead();
    await answer(0, "fail");
    await act(() => Bun.sleep(10));
    expect(shown().orders[0]).toBe("Alpha 700");
    await releaseReads();
  });
});

test("after a visit to the Order's page, removing an item from its expanded row takes off the price shown there", async () => {
  const orders = renderOrdersPage({}, "page");
  await loaded();
  const items = () => screen.getByLabelText("Alpha's items").textContent;
  await waitFor(() => expect(items()).toBe("2: Miku 300, Luka 700"));
  await orders.showItemsIn("row");
  // The price changes on another device.
  server.items = ALPHA_ITEMS.map((item) =>
    item.id === "co-alpha-1" ? { ...item, price: 500 } : item,
  );
  server.orders = [{ ...ALPHA, total: 1200 }, BRAVO, CHARLIE];
  await orders.returnToTab();
  await waitFor(() => expect(items()).toBe("2: Miku 500, Luka 700"));
  expect(shown().orders[0]).toBe("Alpha 1200");

  void orders.act(removeMiku);
  await waitFor(() => expect(items()).toBe("1: Luka 700"));
  expect(shown().orders[0]).toBe("Alpha 700");
});

test("on its Order's page, an item read that began before an edit leaves the edit in its row", async () => {
  const orders = renderOrdersPage({}, "page");
  await loaded();
  const items = () => screen.getByLabelText("Alpha's items").textContent;
  await waitFor(() => expect(items()).toBe("2: Miku 300, Luka 700"));
  void orders.act(priceMiku);
  await waitFor(() => expect(server.writes).toHaveLength(1));
  const answerOldReads = holdItemReads();
  await answer(0, "finish");

  void orders.act((actions) =>
    actions.handleEditItem(ALPHA.orderId, { id: "co-alpha-1", price: 400 }),
  );
  await waitFor(() => expect(server.writes).toHaveLength(2));
  await answerOldReads();
  await act(() => Bun.sleep(10));
  expect(items()).toBe("2: Miku 400, Luka 700");
});

test("on its Order's page, an Order Item whose edit and then its removal fail is back at the saved price", async () => {
  const orders = renderOrdersPage({}, "page");
  await loaded();
  const items = () => screen.getByLabelText("Alpha's items").textContent;
  await waitFor(() => expect(items()).toBe("2: Miku 300, Luka 700"));
  void orders.act(priceMiku);
  await waitFor(() => expect(items()).toBe("2: Miku 350, Luka 700"));
  void orders.act(removeMiku);
  await waitFor(() => expect(items()).toBe("1: Luka 700"));
  await waitFor(() => expect(server.writes).toHaveLength(2));

  const releaseLists = holdListReads();
  const releaseItems = holdItemReads();
  await answer(0, "fail");
  await answer(1, "fail");
  await act(() => Bun.sleep(10));
  expect({ order: shown().orders[0], items: items() }).toEqual({
    order: "Alpha 1000",
    items: "2: Miku 300, Luka 700",
  });
  await releaseLists();
  await releaseItems();
});
