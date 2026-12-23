import { afterEach, expect, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import { useResourceMutation } from "@/data/client";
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
  const rowKey = orders.row.key("od-alpha");
  queryClient.setQueryData<Order>(rowKey, alpha);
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

  expect(queryClient.getQueryData<Order>(rowKey)).toMatchObject({
    title: "Beta",
    status: alpha.status,
  });
  sent[1]?.answer(200);
  await act(() => Promise.all(saves));
});
