import { afterEach, expect, test } from "bun:test";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { useMemo } from "react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { useOrdersListInput, useOrdersMutations, useOrdersQuery } from "@/hooks/use-orders";
import { order as baseOrder } from "../../test/order";
import { OrderPendingContext } from "./orders/order-pending-context";
import { createOrdersColumns } from "./orders/orders-columns";

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

const SHOWN = new Set(["shippingFee", "total", "actions"]);

function OrdersTable() {
  const { orders } = useOrdersQuery();
  const {
    handleEditOrder,
    handleSetOrderPaid,
    handleDeleteOrders,
    handleEditItem,
    handleDeleteItem,
    isOrderPending,
    isCollectionItemPending,
  } = useOrdersMutations({ filters: useOrdersListInput() });
  const columns = useMemo(
    () =>
      createOrdersColumns({
        onEditOrder: handleEditOrder,
        onSetPaid: handleSetOrderPaid,
        onDeleteOrders: handleDeleteOrders,
        onEditItem: handleEditItem,
        onDeleteItem: handleDeleteItem,
        currency: "USD",
        locale: "en-US",
        dateFormat: "MM/DD/YYYY",
      }),
    [handleEditOrder, handleSetOrderPaid, handleDeleteOrders, handleEditItem, handleDeleteItem],
  );
  const table = useReactTable({
    data: orders,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.orderId,
  });
  return (
    <OrderPendingContext value={{ isOrderPending, isCollectionItemPending }}>
      {table.getRowModel().rows.flatMap((row) =>
        row
          .getAllCells()
          .filter(({ column }) => SHOWN.has(column.id))
          .map((cell) => (
            <div key={cell.id} data-testid={cell.column.id}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </div>
          )),
      )}
    </OrderPendingContext>
  );
}

/** Opens the table on one Order that costs $60.00, $10.00 of it shipping. Each save waits to be answered. */
async function openTable() {
  const saved: Order = {
    ...baseOrder,
    orderId: "od-alpha",
    title: "Alpha",
    shippingFee: 1000,
    total: 6000,
  };
  const saves: { readonly body: unknown; readonly answer: (status?: number) => void }[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method === "PUT") {
        const body = (await request.json()) as { readonly order: Partial<Order> };
        return new Promise<Response>((resolve) => {
          saves.push({
            body: body.order,
            answer: (status = 200) => {
              if (status === 200) {
                const fees = (order: Order) => order.shippingFee + order.taxes;
                const before = fees(saved);
                Object.assign(saved, body.order);
                saved.total += fees(saved) - before;
              }
              resolve(new Response("Order updated successfully", { status }));
            },
          });
        });
      }
      if (!new URL(request.url).pathname.endsWith("/orders")) {
        return Response.json({ shops: [], tags: [], scales: [] });
      }
      return Response.json({
        items: [saved],
        totalCount: 1,
        totalSpent: 0,
        activeOrders: 1,
        unpaidCosts: 0,
      });
    },
    { preconnect: realFetch.preconnect },
  );
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "(app)", component: Outlet });
  const page = createRoute({
    getParentRoute: () => app,
    path: "/orders",
    component: OrdersTable,
    validateSearch: ordersPageSearchSchema,
  });
  const history = createMemoryHistory({ initialEntries: ["/orders"] });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history,
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "$60.00" });
  const goTo = (search: string) => act(async () => history.push(`/orders${search}`));
  return { user: userEvent.setup(), saves, goTo };
}

const cell = (column: string) => within(screen.getByTestId(column));
const total = () => cell("total").getByRole("button").textContent;

async function setFeeInColumn(user: UserEvent, amount: string) {
  await user.click(cell("shippingFee").getByRole("button", { name: /edit Shipping fee$/ }));
  await user.clear(cell("shippingFee").getByRole("textbox"));
  await user.keyboard(`${amount}{Enter}`);
}

/** Sets a fee in the Total's popover and returns the amount it opened on. */
async function setFeeInPopover(user: UserEvent, fee: string, amount: string) {
  await user.click(cell("total").getByRole("button"));
  const input = await screen.findByLabelText<HTMLInputElement>(fee);
  const opened = input.value;
  await user.clear(input);
  await user.type(input, amount);
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByLabelText(fee)).toBeNull());
  return opened;
}

async function openedInSheet(user: UserEvent, field: string) {
  await user.click(cell("actions").getByRole("button", { name: "Edit order" }));
  const { value } = await screen.findByLabelText<HTMLInputElement>(field);
  await user.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByLabelText(field)).toBeNull());
  return value;
}

test.each([
  ["page", "?offset=10"],
  ["filter", '?shop=["AmiAmi"]'],
  ["sort", "?sort=total"],
])(
  "after a change of %s, the Total and the Edit Order sheet still hold the fee being saved",
  async (_change, search) => {
    const { user, saves, goTo } = await openTable();
    await setFeeInColumn(user, "20");
    await waitFor(() => expect(saves).toHaveLength(1));
    await goTo(search);
    await act(() => Bun.sleep(20));

    expect(total()).toBe("$70.00");
    expect(await openedInSheet(user, "Shipping")).toBe("$20.00");

    await act(async () => saves[0]?.answer());
    await act(() => Bun.sleep(20));
    expect(total()).toBe("$70.00");
  },
);

test("the fees popover opens on a newer amount from the fee's own column", async () => {
  const { user, saves } = await openTable();
  expect(await setFeeInPopover(user, "Shipping", "20")).toBe("$10.00");
  await waitFor(() => expect(saves).toHaveLength(1));
  await setFeeInColumn(user, "30");
  expect(total()).toBe("$80.00");
  expect(await setFeeInPopover(user, "Shipping", "40")).toBe("$30.00");

  for (const index of [0, 1, 2]) {
    await waitFor(() => expect(saves).toHaveLength(index + 1));
    expect(total()).toBe("$90.00");
    await act(async () => saves[index]?.answer());
  }
  expect(saves.map(({ body }) => body)).toEqual([
    { shippingFee: 2000 },
    { shippingFee: 3000 },
    { shippingFee: 4000 },
  ]);
});

test("the fees popover sets a waiting fee back, and its Total keeps every fee until each save settles", async () => {
  const { user, saves } = await openTable();
  await setFeeInPopover(user, "Shipping", "20");
  expect(await setFeeInPopover(user, "Shipping", "10")).toBe("$20.00");
  await setFeeInPopover(user, "Taxes", "5");

  for (const index of [0, 1, 2]) {
    await waitFor(() => expect(saves).toHaveLength(index + 1));
    expect(total()).toBe("$65.00");
    await act(async () => saves[index]?.answer());
  }
  await act(() => Bun.sleep(20));
  expect(total()).toBe("$65.00");
  expect(saves.map(({ body }) => body)).toEqual([
    { shippingFee: 2000 },
    { shippingFee: 1000 },
    { taxes: 500 },
  ]);
});

test("a fee that fails to save leaves the Total and the sheet once its save settles", async () => {
  const { user, saves, goTo } = await openTable();
  await setFeeInColumn(user, "20");
  await waitFor(() => expect(saves).toHaveLength(1));
  await goTo('?shop=["AmiAmi"]');
  await act(() => Bun.sleep(20));
  expect(total()).toBe("$70.00");

  await act(async () => saves[0]?.answer(500));
  await waitFor(() => expect(total()).toBe("$60.00"));
  expect(await openedInSheet(user, "Shipping")).toBe("$10.00");
});
