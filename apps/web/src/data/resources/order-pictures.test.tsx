import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { stubFetch } from "../../../test/app-route";
import { order } from "../../../test/order";
import { createQueryClient, preload, useRead, useResourceMutation } from "../client";
import { calendar } from "./calendar";
import { dashboard } from "./dashboard";
import { expenses } from "./expenses";
import { lists } from "./lists";
import { arrangeOrderItemsCommand, orders } from "./orders";
import type { OrderItemsMove } from "./orders";
import { searches } from "./search";

const JUNE = { month: 6, year: 2026, paid: undefined };
const ORDER_ROW = { ...order, orderId: "od-1" };
const MOVE: OrderItemsMove = {
  orderId: "od-1",
  movedIds: ["co-1"],
  anchorId: null,
  placement: "before",
};

let queryClient: QueryClient;
let reads: string[];
let answers: ((status?: number) => Promise<void>)[];
beforeEach(() => {
  queryClient = createQueryClient();
  reads = [];
  answers = [];
  stubFetch((request) => {
    const { pathname } = new URL(request.url);
    if (request.method === "GET") {
      reads.push(pathname);
      return Response.json({
        ids: ["od-1"],
        head: [ORDER_ROW],
        items: [],
        totalCount: 0,
        searchData: {},
      });
    }
    return new Promise((resolve) => {
      answers.push((status = 200) =>
        act(async () => {
          resolve(new Response("The server refused the move", { status }));
          await Bun.sleep(20);
        }),
      );
    });
  });
});
afterEach(() => {
  queryClient.clear();
});

const inApp = ({ children }: { readonly children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const openOrderPage = () =>
  renderHook(() => useResourceMutation(arrangeOrderItemsCommand), { wrapper: inApp }).result;

async function move(page: ReturnType<typeof openOrderPage>, times = 1) {
  act(() => {
    for (let count = 0; count < times; count++) void page.current.run(MOVE);
  });
  await waitFor(() => expect(answers).toHaveLength(1));
}

const LEFT_BEHIND = {
  "the Order's own page": () => preload(queryClient, orders.detail, "od-1"),
  "the Orders page": () => preload(queryClient, orders.ids, {}),
  "the Order picker": () => preload(queryClient, searches.orders, ""),
  "the Dashboard's Overview": () => preload(queryClient, dashboard.overview),
  "the Dashboard's month": () => preload(queryClient, dashboard.monthly, JUNE),
  "the Calendar": () => preload(queryClient, calendar.view, { ...JUNE, view: "orders" }),
  "the Calendar's year": () =>
    preload(queryClient, calendar.months, {
      view: "orders",
      paid: undefined,
      wishlist: undefined,
    }),
  "a Shop's Orders on Expenses": () =>
    preload(queryClient, expenses.shopExpansion, {
      shopId: "shop:AmiAmi",
      filters: { scope: "orders" },
    }),
  "the tiles on Lists": () => preload(queryClient, lists.overview),
  "an open List": () => preload(queryClient, lists.members, "li-1"),
  "a search in Cmd+K": () => preload(queryClient, searches.command, "alpha"),
} as const;

test.each(Object.entries(LEFT_BEHIND))(
  "%s is asked again when it next shows after an item of the Order moved, and not before",
  async (_name, show) => {
    await show();
    await show();
    expect(reads).toHaveLength(1);

    await move(openOrderPage());
    await answers[0]?.();
    expect(reads).toHaveLength(1);
    await show();
    expect(reads).toHaveLength(2);
  },
);

test("three quick moves ask for the Orders on screen once, when the last is saved", async () => {
  renderHook(() => useRead(orders.ids, {}), { wrapper: inApp });
  await waitFor(() => expect(reads).toHaveLength(1));

  await move(openOrderPage(), 3);
  await answers[0]?.();
  await waitFor(() => expect(answers).toHaveLength(2));
  await answers[1]?.();
  await waitFor(() => expect(answers).toHaveLength(3));
  expect(reads).toHaveLength(1);
  await answers[2]?.();
  await waitFor(() => expect(reads).toEqual(["/api/orders/ids", "/api/orders/ids"]));
});

test("a page that shows while more moves wait is asked again, though the first is saved", async () => {
  await preload(queryClient, dashboard.overview);
  await move(openOrderPage(), 2);
  await answers[0]?.();
  await preload(queryClient, dashboard.overview);
  expect(reads).toHaveLength(2);
});

test("a last move that fails still asks for what the moves before it changed", async () => {
  renderHook(() => useRead(orders.ids, {}), { wrapper: inApp });
  await waitFor(() => expect(reads).toHaveLength(1));

  await move(openOrderPage(), 2);
  await answers[0]?.();
  await waitFor(() => expect(answers).toHaveLength(2));
  await answers[1]?.(500);
  await waitFor(() => expect(reads).toHaveLength(2));
});
