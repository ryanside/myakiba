import { afterEach, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Order, OrdersPage } from "@myakiba/contracts/orders/types";
import { useRead, useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import { useOrdersMutations } from "@/hooks/use-orders";
import { order as baseOrder } from "../../../test/order";
import {
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
} from "./dashboard";
import { orders, useWaitingEdits } from "./orders";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const alpha: Order = { ...baseOrder, orderId: "od-alpha", title: "Alpha" };

function openPages() {
  const sent: { readonly body: unknown; readonly answer: (status: number) => void }[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method !== "PUT") return Response.json(alpha);
      const body: unknown = await request.json();
      return new Promise<Response>((resolve) => {
        sent.push({ body, answer: (status) => resolve(new Response("Answered", { status })) });
      });
    },
    { preconnect: realFetch.preconnect },
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const open = <Page,>(page: () => Page) => renderHook(page, { wrapper }).result;
  return {
    sent,
    queryClient,
    wrapper,
    orderPage: open(() => useOrdersMutations()),
    ordersTable: open(() => useOrdersMutations({ filters: {} })),
    shown: open(() => useWaitingEdits()),
    board: open(() => ({
      status: useResourceMutation(updateKanbanOrderStatusCommand),
      date: useResourceMutation(updateKanbanOrderDateCommand),
      paid: useResourceMutation(updateKanbanOrderPaidCommand),
    })),
  };
}

test("every Order edit, Paid change and Order Fill waits for the one before it, whichever page made it", async () => {
  const { sent, orderPage, ordersTable, board } = openPages();
  const orderId = "od-alpha";
  const saves: Saving[] = [];
  act(() => {
    saves.push(
      orderPage.current.handleEditOrder({ orderId, status: "Shipped" }, ["status"]),
      ordersTable.current.handleEditOrder({ orderId, status: "Owned" }, ["status"]),
      ordersTable.current.handleEditOrder({ orderId: "od-bravo", title: "Bravo" }, []),
      orderPage.current.handleSetOrderPaid(orderId, true),
      ordersTable.current.handleFillOrders(new Set([orderId]), { field: "shop", value: "HLJ" }),
      board.current.status.run({ orderId, status: "Ordered" }),
      board.current.date.run({ orderId, change: { field: "orderDate", date: "2026-03-10" } }),
      board.current.paid.run({ orderId, paid: false }),
    );
  });

  const expected = [
    { order: { status: "Shipped" } },
    { order: { status: "Owned" } },
    { order: { title: "Bravo" } },
    { orderIds: [orderId], fill: { field: "paid", value: true } },
    { orderIds: [orderId], fill: { field: "shop", value: "HLJ" } },
    { order: { status: "Ordered" } },
    { order: { orderDate: "2026-03-10" } },
    { orderIds: [orderId], fill: { field: "paid", value: false } },
  ];
  for (const [index, body] of expected.entries()) {
    await waitFor(() => expect(sent.length).toBeGreaterThan(index));
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 10);
        }),
    );
    expect(sent).toHaveLength(index + 1);
    expect(sent[index]?.body).toMatchObject(body);
    sent[index]?.answer(200);
  }
  await act(() => Promise.all(saves));
});

test("a failed Order edit puts back only its own change when another page's edit follows it", async () => {
  const { sent, queryClient, orderPage, ordersTable } = openPages();
  const listKey = orders.list.key({});
  queryClient.setQueryData<OrdersPage>(listKey, {
    items: [alpha],
    totalCount: 1,
    totalSpent: 0,
    activeOrders: 1,
    unpaidCosts: 0,
  });
  const saves: Saving[] = [];
  act(() => {
    saves.push(orderPage.current.handleEditOrder({ orderId: "od-alpha", status: "Shipped" }, []));
  });
  await waitFor(() => expect(sent).toHaveLength(1));
  act(() => {
    saves.push(ordersTable.current.handleEditOrder({ orderId: "od-alpha", title: "Beta" }, []));
  });
  sent[0]?.answer(500);
  await waitFor(() => expect(sent).toHaveLength(2));

  expect(queryClient.getQueryData<OrdersPage>(listKey)?.items[0]).toMatchObject({
    title: "Beta",
    status: alpha.status,
  });
  sent[1]?.answer(200);
  await act(() => Promise.all(saves));
});

test("an Order shows its waiting edits, the newest last, until each has had its turn", async () => {
  const { sent, orderPage, ordersTable, shown } = openPages();
  const orderId = "od-alpha";
  const saves: Saving[] = [];
  act(() => {
    saves.push(
      orderPage.current.handleEditOrder({ orderId: "od-bravo", title: "Bravo" }, []),
      orderPage.current.handleEditOrder({ orderId, taxes: 500, shop: "HLJ" }, []),
      ordersTable.current.handleEditOrder({ orderId, taxes: 700 }, []),
      ordersTable.current.handleEditOrder({ orderId: "od-bravo", title: "Charlie" }, []),
      orderPage.current.handleSetOrderPaid(orderId, true),
    );
  });
  const total = alpha.total - alpha.taxes + 700;
  await waitFor(() =>
    expect(shown.current(alpha)).toEqual({ ...alpha, shop: "HLJ", taxes: 700, paid: true, total }),
  );

  for (const [index, status] of [200, 500, 500, 200, 500].entries()) {
    await waitFor(() => expect(sent).toHaveLength(index + 1));
    sent[index]?.answer(status);
  }
  await act(() => Promise.all(saves));
  expect(shown.current(alpha)).toBe(alpha);
});

/** Stands in for the clock: each request's limit runs out only when its test says so. */
function heldLimits() {
  const limits: { readonly ms: number; readonly runOut: () => void }[] = [];
  const timeout = spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const limit = new AbortController();
    limits.push({ ms, runOut: () => limit.abort(new DOMException("Too slow", "TimeoutError")) });
    return limit.signal;
  });
  return { limits, restore: () => timeout.mockRestore() };
}

/** Answers nothing, and fails as a fetch does once its limit runs out. */
const unanswered = (request: Request) =>
  new Promise<Response>((_resolve, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason));
  });

test.each([
  ["an edit", "PUT", ["error", "ok"]],
  ["a read its refetch waits for", "GET", ["ok", "ok"]],
])(
  "%s that never answers holds the next Order edit for 30 seconds, not for good",
  async (_request, silent, statuses) => {
    const { limits, restore } = heldLimits();
    const { queryClient, orderPage, ordersTable, wrapper } = openPages();
    const requests: string[] = [];
    let answering = false;
    globalThis.fetch = Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const request = new Request(input, init);
        requests.push(request.method);
        if (request.method === silent && !answering) return unanswered(request);
        return request.method === "GET" ? Response.json(alpha) : new Response("Saved");
      },
      { preconnect: realFetch.preconnect },
    );
    try {
      queryClient.setQueryData(orders.detail.key("od-alpha"), alpha);
      renderHook(() => useRead(orders.detail, "od-alpha"), { wrapper });
      const saves: Saving[] = [];
      act(() => {
        saves.push(
          orderPage.current.handleEditOrder({ orderId: "od-alpha", title: "Beta" }, []),
          ordersTable.current.handleEditOrder({ orderId: "od-bravo", title: "Bravo" }, []),
        );
      });
      await waitFor(() => expect(requests).toContain(silent));
      const held = requests.length;
      await act(() => Bun.sleep(20));
      expect(requests).toHaveLength(held);

      answering = true;
      const limit = limits.at(-1);
      expect(limit?.ms).toBe(30_000);
      await act(async () => limit?.runOut());

      const settled = await act(() => Promise.all(saves));
      expect<string[]>(settled.map((saved) => saved.status)).toEqual(statuses);
      expect(requests.filter((method) => method === "PUT")).toHaveLength(2);
    } finally {
      restore();
    }
  },
);
