import { afterEach, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { Result } from "better-result";
import { useMemo } from "react";
import { InlineCountCell } from "@/components/cells/inline-count-cell";
import type { Saving } from "@/data/client";
import { cellHoldingItsEdit, withRowPending } from "./row-pending";

afterEach(cleanup);

type Row = { readonly id: string; readonly count: number };

const answers: (() => void)[] = [];
const editRow = cellHoldingItsEdit(
  withRowPending(
    () => () => false,
    (row: Row) => row.id,
  ),
  () =>
    new Promise<Awaited<Saving>>((resolve) => {
      answers.push(() => resolve(Result.ok()));
    }),
);
const COLUMNS: ColumnDef<Row>[] = [
  {
    accessorKey: "count",
    cell: editRow("count", (row, edit) => (
      <InlineCountCell label="Count" value={row.count} {...edit} />
    )),
  },
];

function Table({ count }: { readonly count: number }) {
  const data = useMemo(() => [{ id: "co-alpha", count }], [count]);
  const table = useReactTable({
    data,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
  });
  const cell = table.getRowModel().rows[0]?.getAllCells()[0];
  return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
}

function setCount(count: number) {
  fireEvent.click(screen.getByRole("button", { name: /, edit Count$/ }));
  fireEvent.change(screen.getByLabelText("Count"), { target: { value: `${count}` } });
  fireEvent.keyDown(screen.getByLabelText("Count"), { key: "Enter" });
}

test("a cell whose row holds only what is saved shows its newest edit until that edit saves", async () => {
  const shown = () => screen.getByRole("button").textContent;
  const { rerender } = render(<Table count={1} />);
  setCount(2);
  expect(shown()).toBe("2");
  setCount(3);

  rerender(<Table count={2} />);
  await act(async () => answers[0]?.());
  expect(shown()).toBe("3");

  rerender(<Table count={3} />);
  await act(async () => answers[1]?.());
  rerender(<Table count={5} />);
  expect(shown()).toBe("5");
});
