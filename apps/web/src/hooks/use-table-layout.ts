import { useMemo } from "react";
import type { ColumnPinningState, ColumnSizingState, VisibilityState } from "@tanstack/react-table";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { withNewColumns } from "@/lib/column-order";
import { TABLE_LAYOUTS } from "@/lib/layout-preferences";

const NO_SIZES: ColumnSizingState = {};
const NO_PINS: ColumnPinningState = {};

/** The columns the user hid, moved, resized or pinned in one table, for its state and handlers. */
export function useTableLayout(
  table: keyof typeof TABLE_LAYOUTS,
  defaultOrder: string[],
  defaultVisibility: VisibilityState,
) {
  const keys = TABLE_LAYOUTS[table];
  const [columnVisibility, onColumnVisibilityChange] = useLocalStorage(
    keys.visibility,
    defaultVisibility,
  );
  const [savedOrder, onColumnOrderChange] = useLocalStorage(keys.order, defaultOrder);
  const columnOrder = useMemo(
    () => withNewColumns(savedOrder, defaultOrder),
    [savedOrder, defaultOrder],
  );
  const [columnSizing, onColumnSizingChange] = useLocalStorage(keys.sizing, NO_SIZES);
  const [columnPinning, onColumnPinningChange] = useLocalStorage(keys.pinning, NO_PINS);
  return {
    layout: { columnVisibility, columnOrder, columnSizing, columnPinning },
    layoutHandlers: {
      onColumnVisibilityChange,
      onColumnOrderChange,
      onColumnSizingChange,
      onColumnPinningChange,
    },
  };
}
