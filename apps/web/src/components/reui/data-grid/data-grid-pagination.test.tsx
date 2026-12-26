import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { DataGrid } from "./data-grid";
import { DataGridPagination } from "./data-grid-pagination";

afterEach(cleanup);

function Pager({
  recordCount,
  pageIndex,
  sizes,
  onPageIndexChange,
}: {
  recordCount: number;
  pageIndex: number;
  sizes?: number[];
  onPageIndexChange?: (pageIndex: number) => void;
}) {
  const pagination = { pageIndex, pageSize: 10 };
  const table = useReactTable<{ id: string }>({
    data: [],
    columns: [],
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: Math.ceil(recordCount / 10),
    state: { pagination },
    onPaginationChange: (updater) =>
      onPageIndexChange?.(functionalUpdate(updater, pagination).pageIndex),
  });
  return (
    <DataGrid table={table} recordCount={recordCount}>
      <DataGridPagination {...(sizes === undefined ? {} : { sizes })} />
    </DataGrid>
  );
}

function pageRequestedBy(button: string, props: { recordCount: number; pageIndex: number }) {
  let requested: number | undefined;
  render(<Pager {...props} onPageIndexChange={(pageIndex) => (requested = pageIndex)} />);
  fireEvent.click(screen.getByRole("button", { name: button }));
  return requested;
}

describe("DataGridPagination range", () => {
  test("a page with rows shows the rows it holds", () => {
    render(<Pager recordCount={50} pageIndex={4} />);
    expect(screen.getByText("41 - 50 of 50")).toBeTruthy();
  });

  test("a page past the end shows no rows of the total", () => {
    render(<Pager recordCount={50} pageIndex={10} />);
    expect(screen.getByText("0 of 50")).toBeTruthy();
  });

  test("an empty result shows no rows of none", () => {
    render(<Pager recordCount={0} pageIndex={0} />);
    expect(screen.getByText("0 of 0")).toBeTruthy();
  });
});

describe("DataGridPagination past the end", () => {
  test("a one-page result offers its only page", () => {
    expect(pageRequestedBy("1", { recordCount: 3, pageIndex: 10 })).toBe(0);
  });

  test("an empty result offers page 1", () => {
    expect(pageRequestedBy("1", { recordCount: 0, pageIndex: 10 })).toBe(0);
  });

  test("a longer result offers its last page", () => {
    expect(pageRequestedBy("5", { recordCount: 50, pageIndex: 10 })).toBe(4);
  });

  test("previous goes to the last page with rows", () => {
    expect(pageRequestedBy("Go to previous page", { recordCount: 50, pageIndex: 10 })).toBe(4);
  });

  test("a one-page result on its own page shows no page controls", () => {
    render(<Pager recordCount={3} pageIndex={0} />);
    expect(screen.queryByRole("button", { name: "1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Go to previous page" })).toBeNull();
  });
});

describe("DataGridPagination with page sizes in any order", () => {
  test("a result larger than the smallest page size keeps its footer", () => {
    render(<Pager recordCount={8} pageIndex={0} sizes={[24, 6]} />);
    expect(screen.getByText("1 - 8 of 8")).toBeTruthy();
  });
});

test("the pager marks the current page and says where each jump goes", () => {
  render(<Pager recordCount={120} pageIndex={6} />);

  expect(screen.getByRole("button", { current: "page" }).textContent).toBe("7");
  expect(
    ["Go to page 5", "Go to page 11"].map(
      (name) => screen.getByRole("button", { name }).textContent,
    ),
  ).toEqual(["...", "..."]);
  expect(screen.getByRole("combobox", { name: "Rows per page" })).toBeTruthy();
});
