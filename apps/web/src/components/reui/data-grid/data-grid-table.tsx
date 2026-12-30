import { Fragment } from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useDataGrid } from "@/components/reui/data-grid/data-grid";
import { flexRender } from "@tanstack/react-table";
import type { Cell, Column, Header, Row, Table } from "@tanstack/react-table";
import { cva } from "class-variance-authority";

import { ROW_HOVER_CLASS_NAME } from "@/components/media-tile";
import { getAriaSort } from "@/lib/aria-sort";
import { cn } from "@/lib/utils";

const headerCellSpacingVariants = cva("", {
  variants: {
    size: {
      dense: "px-2 h-8",
      default: "px-3",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

const bodyCellSpacingVariants = cva("", {
  variants: {
    size: {
      dense: "px-2 py-1.5",
      default: "px-3 py-2.5",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

function getPinningStyles<TData>(column: Column<TData>): CSSProperties {
  const isPinned = column.getIsPinned();

  return {
    left: isPinned === "left" ? `${column.getStart("left")}px` : undefined,
    right: isPinned === "right" ? `${column.getAfter("right")}px` : undefined,
    position: isPinned ? "sticky" : "relative",
    width: column.getSize(),
    zIndex: isPinned ? 1 : 0,
  };
}

/**
 * A fixed table wider than its columns stretches the ones sized in pixels, unless others are sized
 * in percent. So the resizable columns split what the rest leave, each by its own size, and the
 * columns that hold only controls keep their width.
 */
function getHeaderWidth<TData>(column: Column<TData>, table: Table<TData>): number | string {
  if (!column.getCanResize()) return column.getSize();
  const resizableWidth = table
    .getVisibleLeafColumns()
    .reduce((total, other) => total + (other.getCanResize() ? other.getSize() : 0), 0);
  return `${(column.getSize() / resizableWidth) * 100}%`;
}

function getLastColAttribute(
  isLastLeftPinned: boolean,
  isFirstRightPinned: boolean,
): "left" | "right" | undefined {
  if (isLastLeftPinned) return "left";
  if (isFirstRightPinned) return "right";
  return undefined;
}

function DataGridTableBase({ children }: { children: ReactNode }) {
  const { props, table } = useDataGrid();

  return (
    <table
      {...props.tableAria}
      data-slot="data-grid-table"
      className="text-foreground text-sm w-full min-w-full caption-bottom text-left align-middle font-normal rtl:text-right table-fixed border-separate border-spacing-0"
      style={props.tableLayout?.columnsResizable ? { width: table.getTotalSize() } : undefined}
    >
      {children}
    </table>
  );
}

function DataGridTableHead({
  children,
  ref,
}: {
  children: ReactNode;
  ref?: React.Ref<HTMLTableSectionElement>;
}) {
  const { props } = useDataGrid();

  return (
    <thead ref={ref} className={props.tableClassNames?.header}>
      {children}
    </thead>
  );
}

function DataGridTableHeadRow({ children }: { children: ReactNode }) {
  return (
    <tr data-row="head" className="[&>th]:border-b [&>th]:border-border/70">
      {children}
    </tr>
  );
}

function DataGridTableHeadRowCell<TData>({
  children,
  header,
}: {
  children: ReactNode;
  header: Header<TData, unknown>;
}) {
  const { props } = useDataGrid();

  const { column } = header;
  const isPinned = column.getIsPinned();
  const isLastLeftPinned = isPinned === "left" && column.getIsLastColumn("left");
  const isFirstRightPinned = isPinned === "right" && column.getIsFirstColumn("right");
  const headerCellSpacing = headerCellSpacingVariants({
    size: props.tableLayout?.dense ? "dense" : "default",
  });

  return (
    <th
      key={header.id}
      style={{
        ...(props.tableLayout?.columnsPinnable && column.getCanPin() && getPinningStyles(column)),
        width: props.tableLayout?.columnsResizable
          ? getHeaderWidth(column, header.getContext().table)
          : header.getSize(),
      }}
      aria-sort={getAriaSort(column)}
      data-col={column.id}
      data-pinned={(props.tableLayout?.columnsPinnable && isPinned) || undefined}
      data-last-col={getLastColAttribute(isLastLeftPinned, isFirstRightPinned)}
      className={cn(
        "text-secondary-foreground/80 h-9 relative text-left align-middle font-normal rtl:text-right [&:has([role=checkbox])]:pe-0",
        headerCellSpacing,
        props.tableLayout?.columnsResizable && column.getCanResize() && "truncate",
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          "[&[data-pinned][data-last-col]]:border-border data-pinned:bg-muted/90 data-pinned:backdrop-blur-xs [&:not([data-pinned]):has(+[data-pinned])_[data-slot=column-resize-handle]:last-child]:opacity-0 [&[data-last-col=left]_[data-slot=column-resize-handle]:last-child]:opacity-0 [&[data-pinned=left][data-last-col=left]]:border-e! [&[data-pinned=right]:last-child_[data-slot=column-resize-handle]:last-child]:opacity-0 [&[data-pinned=right][data-last-col=right]]:border-s!",
        header.column.columnDef.meta?.headerClassName,
      )}
    >
      {children}
    </th>
  );
}

function DataGridTableHeadRowCellResize<TData>({ header }: { header: Header<TData, unknown> }) {
  const { column } = header;

  return (
    <div
      {...{
        "data-slot": "column-resize-handle",
        onDoubleClick: () => column.resetSize(),
        onMouseDown: header.getResizeHandler(),
        onTouchStart: header.getResizeHandler(),
        className:
          "absolute top-0 h-full w-4 cursor-col-resize user-select-none touch-none -end-2 z-10 flex justify-center before:absolute before:w-px before:inset-y-0 before:bg-border before:-translate-x-px before:opacity-0 hover:before:opacity-100",
      }}
    />
  );
}

function DataGridTableBody({ children, className, ...bodyProps }: ComponentProps<"tbody">) {
  return (
    <tbody {...bodyProps} className={cn("[&_tr:last-child]:border-0", className)}>
      {children}
    </tbody>
  );
}

function DataGridTableBodyRowSkeleton({ children }: { children: ReactNode }) {
  const { table, props } = useDataGrid();

  return (
    <tr
      className={cn(
        table.options.enableRowSelection && "*:first:relative",
        props.tableClassNames?.bodyRow,
      )}
    >
      {children}
    </tr>
  );
}

function DataGridTableBodyRowSkeletonCell<TData>({
  children,
  column,
}: {
  children: ReactNode;
  column: Column<TData>;
}) {
  const { props } = useDataGrid();
  const bodyCellSpacing = bodyCellSpacingVariants({
    size: props.tableLayout?.dense ? "dense" : "default",
  });

  return (
    <td
      style={props.tableLayout?.columnsResizable ? { width: column.getSize() } : undefined}
      className={cn(
        "align-middle",
        bodyCellSpacing,
        props.tableLayout?.columnsResizable && column.getCanResize() && "truncate",
        column.columnDef.meta?.cellClassName,
      )}
    >
      {children}
    </td>
  );
}

function DataGridTableSkeletonRow() {
  const { table } = useDataGrid();

  return (
    <DataGridTableBodyRowSkeleton>
      {table.getVisibleFlatColumns().map((column) => (
        <DataGridTableBodyRowSkeletonCell column={column} key={column.id}>
          {column.columnDef.meta?.skeleton}
        </DataGridTableBodyRowSkeletonCell>
      ))}
    </DataGridTableBodyRowSkeleton>
  );
}

function DataGridTableBodyRow<TData extends object>({
  children,
  row,
  ariaRowIndex,
  animated = true,
}: {
  children: ReactNode;
  row: Row<TData>;
  ariaRowIndex?: number;
  animated?: boolean;
}) {
  const { props, table } = useDataGrid<TData>();

  return (
    <tr
      aria-rowindex={ariaRowIndex}
      data-row={row.id}
      data-state={table.options.enableRowSelection && row.getIsSelected() ? "selected" : undefined}
      onClick={(event) => props.onRowPointerClick?.(row.original, event)}
      className={cn(
        animated && "animate-data-in",
        "group/row data-[state=selected]:bg-muted/50",
        ROW_HOVER_CLASS_NAME,
        table.options.enableRowSelection && "*:first:relative",
        props.tableClassNames?.bodyRow,
      )}
    >
      {children}
    </tr>
  );
}

function DataGridTableBodyRowExpandded<TData extends object>({ row }: { row: Row<TData> }) {
  const { table } = useDataGrid<TData>();

  return (
    <tr className="[&:not(:last-child)>td]:border-b">
      <td colSpan={row.getVisibleCells().length}>
        {table
          .getAllColumns()
          .find((column) => column.columnDef.meta?.expandedContent)
          ?.columnDef.meta?.expandedContent?.(row.original)}
      </td>
    </tr>
  );
}

function DataGridExpandedPanel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      role="presentation"
      onClick={(event) => event.stopPropagation()}
      {...props}
      className={cn("space-y-2.5 bg-muted/30 p-4", className)}
    />
  );
}

function DataGridTableBodyRowFullWidth<TData extends object>({
  row,
  children,
}: {
  row: Row<TData>;
  children: ReactNode;
}) {
  const { props } = useDataGrid();
  const bodyCellSpacing = bodyCellSpacingVariants({
    size: props.tableLayout?.dense ? "dense" : "default",
  });

  return (
    <DataGridTableBodyRow row={row}>
      <td colSpan={row.getVisibleCells().length} className={cn("align-middle", bodyCellSpacing)}>
        {children}
      </td>
    </DataGridTableBodyRow>
  );
}

function DataGridTableBodyRowCell<TData>({
  children,
  cell,
}: {
  children: ReactNode;
  cell: Cell<TData, unknown>;
}) {
  const { props } = useDataGrid();

  const { column } = cell;
  const isPinned = column.getIsPinned();
  const isLastLeftPinned = isPinned === "left" && column.getIsLastColumn("left");
  const isFirstRightPinned = isPinned === "right" && column.getIsFirstColumn("right");
  const bodyCellSpacing = bodyCellSpacingVariants({
    size: props.tableLayout?.dense ? "dense" : "default",
  });

  return (
    <td
      key={cell.id}
      style={{
        ...(props.tableLayout?.columnsResizable && {
          width: column.getSize(),
        }),
        ...(props.tableLayout?.columnsPinnable && column.getCanPin() && getPinningStyles(column)),
      }}
      data-col={column.id}
      data-pinned={(props.tableLayout?.columnsPinnable && isPinned) || undefined}
      data-last-col={getLastColAttribute(isLastLeftPinned, isFirstRightPinned)}
      className={cn(
        "align-middle",
        bodyCellSpacing,
        props.tableLayout?.columnsResizable && column.getCanResize() && "truncate",
        cell.column.columnDef.meta?.cellClassName,
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          "[&[data-pinned][data-last-col]]:border-border data-pinned:backdrop-blur-xs [&[data-pinned=left][data-last-col=left]]:border-e! [&[data-pinned=right][data-last-col=right]]:border-s!",
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          (props.tableLayout.opaquePinnedCells
            ? "data-pinned:bg-background"
            : "data-pinned:bg-background/90"),
      )}
    >
      {children}
    </td>
  );
}

function DataGridTableRowCells<TData>({ row }: { row: Row<TData> }) {
  return row.getVisibleCells().map((cell: Cell<TData, unknown>, colIndex) => (
    <DataGridTableBodyRowCell cell={cell} key={colIndex}>
      {flexRender(cell.column.columnDef.cell, cell.getContext())}
    </DataGridTableBodyRowCell>
  ));
}

function DataGridTableEmpty() {
  const { table, props } = useDataGrid();

  return (
    <tr>
      <td
        colSpan={table.getVisibleFlatColumns().length}
        className="text-muted-foreground text-sm py-6 text-center"
      >
        {props.emptyMessage || "No data available"}
      </td>
    </tr>
  );
}

function DataGridTableHeader({ ref }: { ref?: React.Ref<HTMLTableSectionElement> }) {
  const { table, props } = useDataGrid();

  return (
    <DataGridTableHead ref={ref}>
      {table.getHeaderGroups().map((headerGroup, groupIndex) => {
        return (
          <DataGridTableHeadRow key={groupIndex}>
            {headerGroup.headers.map((header, headerIndex) => {
              const { column } = header;

              return (
                <DataGridTableHeadRowCell header={header} key={headerIndex}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                  {props.tableLayout?.columnsResizable && column.getCanResize() && (
                    <DataGridTableHeadRowCellResize header={header} />
                  )}
                </DataGridTableHeadRowCell>
              );
            })}
          </DataGridTableHeadRow>
        );
      })}
    </DataGridTableHead>
  );
}

function DataGridTable() {
  const { table, isLoading, props } = useDataGrid();
  const pagination = table.getState().pagination;
  const skeletonRowCount = props.skeletonRowCount ?? pagination?.pageSize;

  return (
    <DataGridTableBase>
      <DataGridTableHeader />

      <DataGridTableBody>
        {(() => {
          if (isLoading && skeletonRowCount) {
            return Array.from({ length: skeletonRowCount }).map((_, rowIndex) => (
              <DataGridTableSkeletonRow key={rowIndex} />
            ));
          }
          if (!table.getRowModel().rows.length) {
            return <DataGridTableEmpty />;
          }
          return table.getRowModel().rows.map((row) => {
            const fullWidth = props.fullWidthRow?.(row.original);
            return (
              <Fragment key={row.id}>
                {fullWidth ? (
                  <DataGridTableBodyRowFullWidth row={row}>
                    {fullWidth}
                  </DataGridTableBodyRowFullWidth>
                ) : (
                  <DataGridTableBodyRow row={row}>
                    <DataGridTableRowCells row={row} />
                  </DataGridTableBodyRow>
                )}
                {row.getIsExpanded() && <DataGridTableBodyRowExpandded row={row} />}
              </Fragment>
            );
          });
        })()}
      </DataGridTableBody>
    </DataGridTableBase>
  );
}

export {
  DataGridExpandedPanel,
  DataGridTable,
  DataGridTableBase,
  DataGridTableBody,
  DataGridTableBodyRow,
  DataGridTableBodyRowCell,
  DataGridTableBodyRowExpandded,
  DataGridTableBodyRowSkeleton,
  DataGridTableBodyRowSkeletonCell,
  DataGridTableEmpty,
  DataGridTableHead,
  DataGridTableHeadRow,
  DataGridTableHeadRowCell,
  DataGridTableHeadRowCellResize,
  DataGridTableHeader,
  DataGridTableRowCells,
  DataGridTableSkeletonRow,
};
