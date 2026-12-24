import { afterEach, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import { useRead, useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import { useOrdersMutations } from "@/hooks/use-orders";
import { order as baseOrder } from "../../../test/order";
import {
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
} from "./dashboard";
import { orders } from "./orders";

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
    ordersTable: open(() => useOrdersMutations()),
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
      board.current.status.run({ orderId, status: "Ordered", above: [], beside: null }),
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

function heldLimits() {
  const limits: { readonly ms: number; readonly runOut: () => void }[] = [];
  const timeout = spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const limit = new AbortController();
    limits.push({ ms, runOut: () => limit.abort(new DOMException("Too slow", "TimeoutError")) });
    return limit.signal;
  });
  return { limits, restore: () => timeout.mockRestore() };
}

const unanswered = (request: Request) =>
  new Promise<Response>((_resolve, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason));
  });

test("a delete that never answers holds the next Order edit for 30 seconds, not for good", async () => {
  const { limits, restore } = heldLimits();
  const { orderPage, ordersTable } = openPages();
  const sent: string[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method !== "GET") sent.push(request.method);
      if (request.method === "DELETE") return unanswered(request);
      return request.method === "GET" ? Response.json(alpha) : new Response("Saved");
    },
    { preconnect: realFetch.preconnect },
  );
  try {
    const settling: Saving[] = [];
    act(() => {
      settling.push(
        ordersTable.current.handleDeleteOrders(new Set(["od-alpha"])),
        orderPage.current.handleEditOrder({ orderId: "od-bravo", title: "Bravo" }, []),
      );
    });
    await act(() => Bun.sleep(20));
    expect(sent).toEqual(["DELETE"]);

    const limit = limits.at(-1);
    expect(limit?.ms).toBe(30_000);
    await act(async () => limit?.runOut());
    const settled = await act(() => Promise.all(settling));
    expect<string[]>(settled.map((saved) => saved.status)).toEqual(["error", "ok"]);
    expect(sent).toEqual(["DELETE", "PUT"]);
  } finally {
    restore();
  }
});

test.each([
  ["an edit that never answers holds the next Order edit for 30 seconds, not for good", "PUT"],
  ["a read that never answers holds no Order edit", "GET"],
])("%s", async (_name, silent) => {
  const { limits, restore } = heldLimits();
  const { queryClient, orderPage, ordersTable, wrapper } = openPages();
  const saves: string[] = [];
  let answering = false;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method === "PUT") saves.push(request.url);
      if (request.method === silent && !answering) return unanswered(request);
      return request.method === "GET" ? Response.json(alpha) : new Response("Saved");
    },
    { preconnect: realFetch.preconnect },
  );
  try {
    queryClient.setQueryData(orders.detail.key("od-alpha"), alpha);
    renderHook(() => useRead(orders.detail, "od-alpha"), { wrapper });
    const settling: Saving[] = [];
    act(() => {
      settling.push(
        orderPage.current.handleEditOrder({ orderId: "od-alpha", title: "Beta" }, []),
        ordersTable.current.handleEditOrder({ orderId: "od-bravo", title: "Bravo" }, []),
      );
    });
    await act(() => Bun.sleep(20));
    expect(saves).toHaveLength(silent === "PUT" ? 1 : 2);

    answering = true;
    if (silent === "PUT") {
      const limit = limits.at(-1);
      expect(limit?.ms).toBe(30_000);
      await act(async () => limit?.runOut());
    }
    const settled = await act(() => Promise.all(settling));
    expect<string[]>(settled.map((saved) => saved.status)).toEqual([
      silent === "PUT" ? "error" : "ok",
      "ok",
    ]);
    expect(saves).toHaveLength(2);
  } finally {
    restore();
  }
});
