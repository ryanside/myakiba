import type { ColumnDef } from "@tanstack/react-table";
import { RowDragHandle } from "@/components/arranged-rows";
import { Skeleton } from "@/components/ui/skeleton";

/** The drag handles of a table inside `ArrangedRows`. It keeps its width when no row can be dragged, so a click on a header moves no column. */
export function dragColumn<TData>(titleOf: (row: TData) => string): ColumnDef<TData> {
  return {
    id: "drag",
    header: () => null,
    cell: ({ row }) => <RowDragHandle id={row.id} title={titleOf(row.original)} surface="cell" />,
    size: 28,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    meta: { skeleton: <Skeleton className="ml-1.5 size-4 rounded-sm" /> },
  };
}
