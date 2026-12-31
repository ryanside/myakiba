import { expect, test } from "bun:test";
import { Result } from "better-result";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { createCollectionColumns } from "@/components/collection/collection-columns";
import { createOrderItemSubColumns } from "@/components/orders/order-item-sub-columns";
import { createOrdersColumns } from "@/components/orders/orders-columns";
import { DataGrid } from "@/components/reui/data-grid/data-grid";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { DataGridColumnCombobox } from "./data-grid-column-combobox";
import { runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

const saved = async () => Result.ok();
const formats = { currency: "USD", locale: "en-US", dateFormat: "MM/DD/YYYY" } as const;

function Grid<TData extends object>({ columns }: { readonly columns: ColumnDef<TData>[] }) {
  const table = useReactTable({ data: [], columns, getCoreRowModel: getCoreRowModel() });
  return (
    <DataGrid table={table} recordCount={1} tableLayout={{ columnsVisibility: true }}>
      <DataGridColumnCombobox table={table} />
      <DataGridTable />
    </DataGrid>
  );
}

function headerOf(columnId: string | undefined): string {
  const header = screen.getAllByRole("columnheader").find((cell) => cell.dataset.col === columnId);
  return header?.textContent ?? `no header for ${columnId}`;
}

async function expectMenusToNameColumnsAsHeadersDo<TData extends object>(
  columns: ColumnDef<TData>[],
): Promise<void> {
  const user = userEvent.setup({ delay: null });
  render(<Grid columns={columns} />);

  await user.click(screen.getByRole("combobox"));
  const entries = await screen.findAllByRole("option");
  expect(entries.length).toBeGreaterThan(1);
  expect(entries.map((entry) => entry.textContent)).toEqual(
    entries.map((entry) => headerOf(entry.dataset.value ?? undefined)),
  );
  const names = entries.map((entry) => entry.textContent);

  const search = screen.getByPlaceholderText("Search columns...");
  const found: string[][] = [];
  for (const name of names) {
    await user.clear(search);
    await user.type(search, name);
    found.push(screen.queryAllByRole("option").map((entry) => entry.textContent));
  }
  expect(found.map((shown, index) => shown.includes(names[index] ?? ""))).toEqual(
    names.map(() => true),
  );
  await user.keyboard("{Escape}");

  const [firstName] = names;
  await user.click(screen.getByRole("button", { name: firstName }));
  await user.click(await screen.findByRole("menuitem", { name: "Columns" }));
  const headerMenuEntries = await screen.findAllByRole("menuitemcheckbox");
  expect(headerMenuEntries.map((entry) => entry.textContent)).toEqual(names);
}

test("the Collection table's Columns menus name every column as its header does", async () => {
  await expectMenusToNameColumnsAsHeadersDo(
    createCollectionColumns({
      ...formats,
      onEditCollectionItem: saved,
      onDeleteCollectionItems: saved,
      onAddCollectionItemsToOrder: saved,
      onAddCollectionItemsToNewOrder: saved,
    }),
  );
});

test("the Orders table's Columns menus name every column as its header does", async () => {
  await expectMenusToNameColumnsAsHeadersDo(
    createOrdersColumns({
      ...formats,
      onEditOrder: saved,
      onSetPaid: saved,
      onDeleteOrders: saved,
      onEditItem: saved,
      onDeleteItem: saved,
    }),
  );
});

test("an Order's items table's Columns menus name every column as its header does", async () => {
  await expectMenusToNameColumnsAsHeadersDo(
    createOrderItemSubColumns({
      ...formats,
      orderId: "order-1",
      onEditItem: saved,
      onDeleteItem: saved,
    }),
  );
});
