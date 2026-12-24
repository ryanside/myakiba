import type { ColumnDef } from "@tanstack/react-table";
import { RowDragHandle } from "@/components/arranged-rows";
import { Skeleton } from "@/components/ui/skeleton";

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
