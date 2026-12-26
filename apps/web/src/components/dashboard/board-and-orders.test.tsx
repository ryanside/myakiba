import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import * as z from "zod";
import OrderKanban from "@/components/dashboard/order-kanban";
import { useRead, useResourceMutation } from "@/data/client";
import {
  dashboard,
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
} from "@/data/resources/dashboard";
import { editOrderCommand, setOrderPaidCommand } from "@/data/resources/orders";
import type { OrderChange } from "@/queries/orders";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { uncutColumns } from "../../../test/kanban-columns";
import { cardsIn } from "../../../test/kanban-drag";
import { order as baseOrder } from "../../../test/order";
import { answerOrderItems, readsOrderItems } from "../../../test/orders-list";

const ORDER = { ...baseOrder, orderId: "od-alpha", title: "Alpha" };
const { orderId } = ORDER;
const CARD = { ...ORDER, itemImages: [] };

let queryClient = new QueryClient();
afterEach(() => {
  queryClient.clear();
});

function useWrites() {
  const cardStatus = useResourceMutation(updateKanbanOrderStatusCommand);
  const cardDate = useResourceMutation(updateKanbanOrderDateCommand);
  const cardPaid = useResourceMutation(updateKanbanOrderPaidCommand);
  const orderEdit = useResourceMutation(editOrderCommand);
  const orderPaid = useResourceMutation(setOrderPaidCommand);
  const edit = (change: Omit<OrderChange, "orderId">) =>
    orderEdit.run({ values: { orderId, ...change }, cascadeOptions: [] });
  return {
    "a card dropped in Shipped": () =>
      cardStatus.run({ orderId, status: "Shipped", above: [], beside: null }),
    "a card's Order Date": () =>
      cardDate.run({ orderId, change: { field: "orderDate", date: "2026-11-20" } }),
    "a card's Paid": () => cardPaid.run({ orderId, paid: true }),
    "an Order's status": () => edit({ status: "Shipped" }),
    "an Order's Order Date": () => edit({ orderDate: "2026-11-20" }),
    "an Order's Paid": () => orderPaid.run({ orderId, paid: true }),
    "an Order's fees": () => edit({ shippingFee: 300, taxes: 50 }),
  };
}

function Board() {
  const { data } = useRead(dashboard.overview);
  const writes = Object.entries(useWrites());
  return (
    <>
      {writes.map(([name, write]) => (
        <button key={name} type="button" onClick={write}>
          {name}
        </button>
      ))}
      <OrderKanban
        {...uncutColumns([])}
        {...(data ?? { orders: [] })}
        isLoading={!data}
        currency="USD"
        dateFormat="MM/DD/YYYY"
      />
    </>
  );
}

async function openBoth(missing: readonly string[] = []) {
  const card = Object.fromEntries(Object.entries(CARD).filter(([name]) => !missing.includes(name)));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const saves: ((status: number) => void)[] = [];
  let isDown = false;
  stubFetch((request) => {
    if (request.method === "PUT") {
      return new Promise((resolve) => {
        saves.push((status) => resolve(new Response("Answered", { status })));
      });
    }
    const url = new URL(request.url);
    if (isDown) return new Response("Failed", { status: 500 });
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.endsWith("/item-releases")) return Response.json([]);
    if (readsOrderItems(url)) return answerOrderItems(url);
    if (url.pathname === "/api/dashboard") {
      return Response.json({ orders: [card], ...uncutColumns([CARD]) });
    }
    return Response.json(ORDER);
  });
  const pages = [
    { path: "/board", component: Board, validateSearch: z.object({}) },
    {
      path: "/orders_/$id",
      component: OrderRoute.options.component as RouteComponent,
      validateSearch: z.object({}),
    },
  ] as const;
  const board = await renderAppRoute("/board", pages, queryClient);
  const page = await renderAppRoute(`/orders_/${orderId}`, pages, queryClient);
  const onBoard = within(board.container);
  const onPage = within(page.container);
  const paidIn = (place: typeof onBoard) =>
    place.getByRole("checkbox", { name: /paid/iu }).getAttribute("aria-checked");
  await waitFor(() => {
    expect(cardsIn("Ordered")).toEqual([orderId]);
    expect(paidIn(onPage)).toBe("false");
  });
  return {
    shown: () => ({
      board: {
        status: cardsIn("Shipped").length === 1 ? "Shipped" : "Ordered",
        orderDate: board.container.textContent.includes("11/20/2026"),
        paid: paidIn(onBoard),
        total: /\$[\d.]+/u.exec(board.container.textContent)?.[0],
      },
      page: {
        status: onPage.getByRole("combobox", { name: /status/iu }).textContent,
        orderDate: page.container.textContent.includes("11/20/2026"),
        paid: paidIn(onPage),
        total: /Total(\$[\d.]+)/u.exec(page.container.textContent)?.[1],
      },
    }),
    write: async (name: string) => {
      fireEvent.click(onBoard.getByRole("button", { name }));
      await waitFor(() => expect(saves).toHaveLength(1));
    },
    answer: async (status: number) => {
      isDown = true;
      act(() => saves[0]?.(status));
      await waitFor(() => expect(queryClient.isMutating() + queryClient.isFetching()).toBe(0));
      await waitFor(() => expect(queryClient.getQueryState(["dashboard"])?.status).toBe("error"));
    },
  };
}

const BEFORE = { status: "Ordered", orderDate: false, paid: "false", total: "$10.00" };

describe.each([
  ["a card dropped in Shipped", { ...BEFORE, status: "Shipped" }],
  ["a card's Order Date", { ...BEFORE, orderDate: true }],
  ["a card's Paid", { ...BEFORE, paid: "true" }],
  ["an Order's status", { ...BEFORE, status: "Shipped" }],
  ["an Order's Order Date", { ...BEFORE, orderDate: true }],
  ["an Order's Paid", { ...BEFORE, paid: "true" }],
  ["an Order's fees", { ...BEFORE, total: "$12.50" }],
] as const)("%s", (name, after) => {
  test("shows on the board and the Order's page while it waits, and stays when the reads after it fail", async () => {
    const { shown, write, answer } = await openBoth();
    expect(shown()).toEqual({ board: BEFORE, page: BEFORE });

    await write(name);
    expect(shown()).toEqual({ board: after, page: after });

    await answer(200);
    expect(shown()).toEqual({ board: after, page: after });
  });
});

test.each(["a card dropped in Shipped", "an Order's status", "an Order's fees"])(
  "%s goes back in both places when it fails",
  async (name) => {
    const { shown, write, answer } = await openBoth();
    await write(name);
    await answer(500);
    expect(shown()).toEqual({ board: BEFORE, page: BEFORE });
  },
);

test("a card from an older server, which sends no fees, keeps its total until the next read", async () => {
  const fees = ["shippingFee", "taxes", "duties", "tariffs", "miscFees"];
  const { shown, write, answer } = await openBoth(fees);

  await write("an Order's fees");
  expect(shown().board.total).toBe("$10.00");
  await answer(200);
  expect(shown().board.total).toBe("$10.00");
  expect(shown().page.total).toBe("$12.50");
});
