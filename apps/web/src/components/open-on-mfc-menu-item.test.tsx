import { afterEach, expect, test } from "bun:test";
import { Result } from "better-result";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { CollectionItemControls } from "./collection/collection-item-controls";
import { createCollectionColumns } from "./collection/collection-columns";
import { CollectionPendingContext } from "./collection/collection-pending-context";
import { createOrderItemSubColumns } from "./orders/order-item-sub-columns";
import { OrderPendingContext } from "./orders/order-pending-context";
import { collectionItem } from "../../test/collection-item";

afterEach(cleanup);

const orderItem = (itemExternalId: number | null) =>
  collectionItem({ itemExternalId, orderId: "order-1", status: "Ordered", shop: "AmiAmi" });

const saved = async () => Result.ok();
const collectionHandlers = {
  onEditCollectionItem: saved,
  onDeleteCollectionItems: saved,
  onAddCollectionItemsToOrder: saved,
  onAddCollectionItemsToNewOrder: saved,
  currency: "USD",
  dateFormat: "MM/DD/YYYY",
} as const;

function ActionsCell<Row>({
  row,
  columns,
}: {
  readonly row: Row;
  readonly columns: ColumnDef<Row>[];
}): ReactNode {
  const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
  const cell = table
    .getRowModel()
    .rows[0]?.getVisibleCells()
    .find((visible) => visible.column.id === "actions");
  return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
}

const MENUS: readonly (readonly [string, (externalId: number | null) => ReactNode])[] = [
  [
    "a collection card",
    (externalId) => (
      <CollectionItemControls
        {...collectionHandlers}
        item={collectionItem({ itemExternalId: externalId })}
        itemSize={300}
        variant="card"
        isPending={false}
        isSelected={false}
        onToggleSelection={() => {}}
      />
    ),
  ],
  [
    "a collection table row",
    (externalId) => (
      <CollectionPendingContext value={{ isItemPending: () => false }}>
        <ActionsCell
          row={collectionItem({ itemExternalId: externalId })}
          columns={createCollectionColumns({ ...collectionHandlers, locale: "en-US" })}
        />
      </CollectionPendingContext>
    ),
  ],
  [
    "an order item row",
    (externalId) => (
      <OrderPendingContext
        value={{ isOrderPending: () => false, isCollectionItemPending: () => false }}
      >
        <ActionsCell
          row={orderItem(externalId)}
          columns={createOrderItemSubColumns({
            orderId: "order-1",
            onEditItem: saved,
            onDeleteItem: saved,
            currency: "USD",
            locale: "en-US",
            dateFormat: "MM/DD/YYYY",
          })}
        />
      </OrderPendingContext>
    ),
  ],
];

async function openLoadedMenu(menu: () => ReactNode): Promise<void> {
  const router = createRouter({
    routeTree: createRootRoute({ component: menu }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ delay: null });
  await user.click(await screen.findByRole("button", { name: "Open menu" }));
  await screen.findByRole("menuitem", { name: "View details" });
}

for (const [name, Menu] of MENUS) {
  test(`${name}'s menu opens an MFC Item's page on MFC in a new tab`, async () => {
    await openLoadedMenu(() => Menu(1006));

    const link = await screen.findByRole("menuitem", { name: "Open on MFC" });
    expect(link.getAttribute("href")).toBe("https://myfigurecollection.net/item/1006");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  test(`${name}'s menu has no MFC entry for a custom Item`, async () => {
    await openLoadedMenu(() => Menu(null));

    expect(screen.queryByRole("menuitem", { name: "Open on MFC" }) === null).toBe(true);
    expect(screen.queryByRole("menuitem", { name: /MFC/u }) === null).toBe(true);
  });
}
