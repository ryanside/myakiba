import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Saving } from "@/data/client";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { Result } from "better-result";

type Write = { readonly name: string; finish: () => void; fail: () => void };
const server = { inFlight: [] as Write[], finished: [] as string[] };

const write =
  (name: string) =>
  (..._args: unknown[]) =>
    new Promise((resolve) => {
      server.inFlight.push({
        name,
        finish: () => {
          server.finished.push(name);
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

const realOrders = await import("@/queries/orders");
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  getOrderIds: async () =>
    Result.ok({
      ids: [],
      head: [],
      totalCount: 0,
      totalSpent: 0,
      activeOrders: 0,
      unpaidCosts: 0,
    }),
  getOrderRows: async () => Result.ok([]),
  getOrder: async () => {
    throw new Error("no order page in these tests");
  },
  getOrderItems: async () => Result.ok({ items: [], totalCount: 0 }),
  getOrderItemIds: async () => Result.ok({ ids: [], head: [], totalCount: 0 }),
  getOrderItemRows: async () => Result.ok([]),
  getOrderItemReleases: async () => Result.ok([]),
  getMergeDraft: async () => {
    throw new Error("no merge dialog in these tests");
  },
  getNewOrderDraft: async () => {
    throw new Error("no New Order dialog in these tests");
  },
  mergeOrders: write("merge"),
  splitOrders: write("split"),
  editOrder: write("edit order"),
  deleteOrders: write("delete orders"),
  deleteOrderItem: write("delete item"),
  deleteOrderItems: write("delete items"),
  moveItem: write("move items"),
  moveOrders: write("arrange orders"),
  arrangeOrderItems: write("arrange items"),
  fillOrders: write("fill orders"),
  fillOrderPaid: write("set paid"),
}));
await mock.module("@/queries/collection", () => ({
  getCollectionIds: async () => Result.ok({ ids: [], head: [], totalCount: 0 }),
  getCollectionRows: async () => Result.ok([]),
  updateCollectionItem: write("edit item"),
  deleteCollectionItems: write("delete collection items"),
  fillCollectionItems: write("fill items"),
  moveCollectionItems: write("arrange collection"),
}));

const { useOrdersMutations } = await import("./use-orders");

afterEach(() => {
  cleanup();
  server.inFlight.length = 0;
  server.finished.length = 0;
});

function renderOrdersPage() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useOrdersMutations(), { wrapper }).result;
}

const newOrder = { title: "Merged", shop: "AmiAmi" } as never;
const cascade = [] as never;
const ids = new Set(["a", "b"]);

type Handlers = ReturnType<typeof useOrdersMutations>;
const HANDLERS: readonly (readonly [string, (h: Handlers) => Saving])[] = [
  ["handleMerge", (h) => h.handleMerge(newOrder, ids)],
  ["handleSplit", (h) => h.handleSplit(newOrder, ids)],
  ["handleDeleteItems", (h) => h.handleDeleteItems(ids)],
  ["handleMoveItem", (h) => h.handleMoveItem("target", ids)],
  ["handleDeleteOrders", (h) => h.handleDeleteOrders(ids)],
  ["handleEditOrder", (h) => h.handleEditOrder({ orderId: "a" } as never, cascade)],
  ["handleEditItem", (h) => h.handleEditItem("order", { id: "a", count: 2 })],
  ["handleDeleteItem", (h) => h.handleDeleteItem("order", "a")],
  ["handleFillOrders", (h) => h.handleFillOrders(ids, { field: "paid", value: true })],
  ["handleFillItems", (h) => h.handleFillItems(ids, { field: "count", value: 2 })],
];

const settle = (ms: number) =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
  );

function serverWrite(): Write {
  const [pending] = server.inFlight;
  if (!pending) throw new Error("no write reached the server");
  return pending;
}

describe("an order action's promise settles after the server write", () => {
  test.each(HANDLERS)("%s: the caller's await waits for the write", async (_name, run) => {
    const handlers = renderOrdersPage();
    let callerResumed = false;
    const call = run(handlers.current).then(() => {
      callerResumed = true;
    });
    await waitFor(() => expect(server.inFlight).toHaveLength(1));
    await settle(100);

    expect({
      callerResumedBeforeWriteFinished: callerResumed,
      finished: server.finished,
    }).toEqual({
      callerResumedBeforeWriteFinished: false,
      finished: [],
    });
    await act(async () => serverWrite().finish());
    await call;
    expect(callerResumed).toBe(true);
  });

  test.each(HANDLERS)("%s: a rejected write rejects the caller's await", async (_name, run) => {
    const handlers = renderOrdersPage();
    const call = run(handlers.current).then((saved) => saved.status);
    await waitFor(() => expect(server.inFlight).toHaveLength(1));
    await act(async () => serverWrite().fail());

    expect(await call).toBe("error");
  });
});
