"use client";

import { createContext, useContext, useMemo } from "react";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import type { Column, RowData, Table } from "@tanstack/react-table";

import { cn } from "@/lib/utils";

declare module "@tanstack/react-table" {
  interface ColumnMeta<TData extends RowData, TValue> {
    headerTitle?: string;
    headerClassName?: string;
    cellClassName?: string;
    skeleton?: ReactNode;
    expandedContent?: (row: TData) => ReactNode;
  }
  interface TableMeta<TData extends RowData> {
    matchingIds?: readonly string[];
  }
}

export interface DataGridContextProps<TData extends object> {
  props: Omit<DataGridProps<TData>, "table">;
  table: Table<TData>;
  recordCount: number;
  isLoading: boolean;
}

export interface DataGridProps<TData extends object> {
  className?: string;
  table: Table<TData>;
  recordCount: number;
  children?: ReactNode;
  /** A pointer shortcut only: the row stays out of the tab order. */
  onRowPointerClick?: (row: TData, event: MouseEvent<HTMLTableRowElement>) => void;
  isLoading?: boolean;
  skeletonRowCount?: number;
  emptyMessage?: ReactNode | string;
  /** A row that has no cells to show, such as one with no record behind it, spans the table. */
  fullWidthRow?: (row: TData) => ReactNode;
  /** The table's accessible name, what describes it, and its row count when only some mount. */
  tableAria?: Pick<ComponentProps<"table">, "aria-label" | "aria-describedby" | "aria-rowcount">;
  tableLayout?: {
    dense?: boolean;
    columnsVisibility?: boolean;
    columnsResizable?: boolean;
    columnsPinnable?: boolean;
    columnsMovable?: boolean;
  };
  tableClassNames?: {
    header?: string;
    bodyRow?: string;
  };
}

const DataGridContext = createContext<
  // oxlint-disable-next-line typescript/no-explicit-any -- A React context cannot carry the grid's row type parameter (until 2027-04-16, approved by root, pending operator review)
  DataGridContextProps<any> | undefined
>(undefined);

function useDataGrid() {
  const context = useContext(DataGridContext);
  if (!context) {
    throw new Error("useDataGrid must be used within a DataGrid");
  }
  return context;
}

function DataGrid<TData extends object>({ children, table, ...props }: DataGridProps<TData>) {
  const contextValue = useMemo(
    () => ({
      props,
      table,
      recordCount: props.recordCount,
      isLoading: props.isLoading || false,
    }),
    [props, table],
  );

  return <DataGridContext.Provider value={contextValue}>{children}</DataGridContext.Provider>;
}

function DataGridContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-slot="data-grid"
      className={cn("w-full min-w-0 max-w-full overflow-x-auto overflow-y-hidden", className)}
    >
      {children}
    </div>
  );
}

const NUMERIC_COLUMN_META = {
  headerClassName:
    "pe-6 [&>div:not([data-slot=column-resize-handle])]:justify-end [&_button]:-me-3 [&_button]:ms-0 [&_button]:flex-row-reverse",
  cellClassName: "pe-6 text-right tabular-nums [&_button]:justify-end [&_input]:text-right",
} as const;

function columnTitle<TData, TValue>(column: Column<TData, TValue>): string {
  return column.columnDef.meta?.headerTitle ?? column.id;
}

export { useDataGrid, DataGrid, DataGridContainer, NUMERIC_COLUMN_META, columnTitle };
