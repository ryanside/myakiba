import { expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { useTableLayout } from "./use-table-layout";

const ORDER = ["title", "shop"];
const VISIBILITY = { shop: false };

test("a table nobody customized keeps one layout across renders, so its columns are not built again", () => {
  const { result, rerender } = renderHook(() => useTableLayout("orders", ORDER, VISIBILITY));
  const first = result.current;

  rerender();

  for (const part of ["columnVisibility", "columnSizing", "columnPinning"] as const)
    expect(result.current.layout[part]).toBe(first.layout[part]);
  for (const part of ["onColumnSizingChange", "onColumnPinningChange"] as const)
    expect(result.current.layoutHandlers[part]).toBe(first.layoutHandlers[part]);

  act(() => result.current.layoutHandlers.onColumnSizingChange({ title: 240 }));
  expect(result.current.layout.columnSizing).toEqual({ title: 240 });
  expect(result.current.layout.columnPinning).toEqual({});
});
