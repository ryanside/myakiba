import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { SelectionCell, SelectionCheckbox } from "@/components/cells/selection-cell";
import { Skeleton } from "@/components/ui/skeleton";
import { withSelected } from "@/hooks/use-selection";

/**
 * The checkbox column of a table that names its rows in `meta.matchingIds`. The header selects
 * every one of them, loaded or not.
 */
export function selectColumn<TData>({
  size = 32,
  skeleton = <Skeleton className="size-5 rounded-xs" />,
}: {
  readonly size?: number;
  readonly skeleton?: ReactNode;
} = {}): ColumnDef<TData> {
  return {
    id: "select",
    header: ({ table }) => {
      const matchingIds = table.options.meta?.matchingIds;
      const { rowSelection } = table.getState();
      const selectedCount = matchingIds?.filter((id) => rowSelection[id]).length ?? 0;
      const allSelected = selectedCount > 0 && selectedCount === matchingIds?.length;
      return (
        <SelectionCheckbox
          label="Select all"
          checked={allSelected}
          indeterminate={selectedCount > 0 && !allSelected}
          disabled={matchingIds === undefined}
          stopRowClick
          onCheckedChange={(value) =>
            table.setRowSelection((current) => withSelected(current, matchingIds ?? [], value))
          }
        />
      );
    },
    cell: ({ row, table }) => (
      <SelectionCell selected={row.getIsSelected()}>
        <SelectionCheckbox
          label="Select row"
          checked={row.getIsSelected()}
          stopRowClick
          onCheckedChange={(value) =>
            table.setRowSelection((current) => withSelected(current, [row.id], value))
          }
        />
      </SelectionCell>
    ),
    size,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    meta: { skeleton },
  };
}
