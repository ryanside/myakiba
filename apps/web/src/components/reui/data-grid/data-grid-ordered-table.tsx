import { createRow } from "@tanstack/react-table";
import type { Table } from "@tanstack/react-table";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef } from "react";
import type { ComponentProps, ReactNode, RefObject } from "react";
import { useDataGrid } from "@/components/reui/data-grid/data-grid";
import {
  DataGridTableBase,
  DataGridTableBody,
  DataGridTableBodyRow,
  DataGridTableBodyRowExpandded,
  DataGridTableEmpty,
  DataGridTableHeader,
  DataGridTableRowCells,
  DataGridTableSkeletonRow,
} from "@/components/reui/data-grid/data-grid-table";
import { useDropRow } from "@/components/arranged-rows";
import { RowLoadFailed } from "@/components/data-table/row-load-failed";
import { useReadAhead, useRow } from "@/data/ordered-list";
import type { WritableFamily } from "@/data/catalog";
import type { RowRead, ShowRow } from "@/data/ordered-list";
import { useWindowRows } from "@/hooks/use-window-rows";
import type { RowHeights } from "@/hooks/use-window-rows";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 12;

type OrderedTableProps<F extends WritableFamily, TData> = {
  /** Every row's id, in order. */
  readonly ids: readonly string[];
  readonly read: RowRead<F, TData>;
  readonly showRow?: ShowRow<TData>;
  readonly heights: RowHeights;
  /** How tall a row is before it mounts and is measured. */
  readonly rowHeight: number;
  /** What a row that failed to load says. */
  readonly failure: string;
};

/**
 * A data grid's table over a list that loads as you scroll. It mounts the rows near the window and
 * loads each by its id. The grid's own table holds the columns, sorting, selection and expansion,
 * and no rows.
 */
export function DataGridOrderedTable<F extends WritableFamily, TData extends object>(
  props: OrderedTableProps<F, TData>,
) {
  const { isLoading, props: grid } = useDataGrid();
  const headRef = useRef<HTMLTableSectionElement>(null);

  // The browser's own scroll anchoring would follow the focused row when an edit moves it.
  return (
    <DataGridTableBase className="[overflow-anchor:none]">
      <DataGridTableHeader ref={headRef} />
      {(() => {
        if (isLoading) {
          return (
            <DataGridTableBody>
              {Array.from({ length: grid.skeletonRowCount ?? SKELETON_ROWS }, (_, index) => (
                <DataGridTableSkeletonRow key={index} />
              ))}
            </DataGridTableBody>
          );
        }
        if (props.ids.length === 0) {
          return (
            <DataGridTableBody>
              <DataGridTableEmpty />
            </DataGridTableBody>
          );
        }
        return <OrderedRows {...props} headRef={headRef} />;
      })()}
    </DataGridTableBase>
  );
}

function OrderedRows<F extends WritableFamily, TData extends object>({
  ids,
  read,
  showRow,
  heights,
  rowHeight,
  failure,
  headRef,
}: OrderedTableProps<F, TData> & { readonly headRef: RefObject<HTMLTableSectionElement | null> }) {
  const { table, props } = useDataGrid();
  const density = props.tableLayout?.dense ? "dense" : "default";
  const { rows, spaceAfter, firstShown, lastShown, measure, hold } = useWindowRows({
    keys: ids,
    layout: `table:${density}`,
    heights,
    estimatedHeight: rowHeight,
    topOf: useCallback(() => headRef.current?.getBoundingClientRect().bottom, [headRef]),
  });
  useReadAhead(read, ids, firstShown, lastShown);

  const painted = useRef(false);
  useEffect(() => {
    painted.current = true;
  }, []);

  return (
    <>
      {rows.map(({ key, index, spaceBefore }) => (
        <Fragment key={key}>
          {spaceBefore > 0 && <Spacer height={spaceBefore} />}
          <OrderedRow
            id={key}
            index={index}
            read={read}
            showRow={showRow}
            table={table}
            tableState={table.getState()}
            failure={failure}
            measure={measure}
            hold={hold}
            painted={painted}
          />
        </Fragment>
      ))}
      {spaceAfter > 0 && <Spacer height={spaceAfter} />}
    </>
  );
}

function Spacer({ height }: { readonly height: number }) {
  return (
    <tbody aria-hidden="true">
      <tr style={{ height }} />
    </tbody>
  );
}

type OrderedRowProps<F extends WritableFamily, TData> = {
  readonly id: string;
  readonly index: number;
  readonly read: RowRead<F, TData>;
  readonly showRow?: ShowRow<TData>;
  readonly table: Table<TData>;
  /** Changes when the grid does, not when the page scrolls, so scrolling renders only new rows. */
  readonly tableState: object;
  readonly failure: string;
  readonly measure: (element: HTMLElement | null) => void;
  readonly hold: (id: string) => void;
  readonly painted: RefObject<boolean>;
};

function Row<F extends WritableFamily, TData extends object>({
  id,
  index,
  read,
  showRow,
  table,
  failure,
  measure,
  hold,
  painted,
}: OrderedRowProps<F, TData>): ReactNode {
  const { row: data, failed, retry } = useRow(read, id, showRow);
  // Only the rows of the first paint arrive with motion.
  const animated = useMemo(() => !painted.current, [painted]);
  const row = useMemo(
    () => (data === undefined ? undefined : createRow(table, id, data, index, 0)),
    [table, id, data, index],
  );
  const columnCount = table.getVisibleFlatColumns().length;

  return (
    <DropBody
      id={id}
      measure={measure}
      data-index={index}
      onFocus={() => hold(id)}
      onPointerDownCapture={() => hold(id)}
    >
      {(() => {
        if (row) {
          return (
            <>
              <DataGridTableBodyRow row={row} ariaRowIndex={index + 2} animated={animated}>
                <DataGridTableRowCells row={row} />
              </DataGridTableBodyRow>
              {row.getIsExpanded() && <DataGridTableBodyRowExpandded row={row} />}
            </>
          );
        }
        if (failed) {
          return (
            <tr>
              <td colSpan={columnCount} className="px-3 py-2.5">
                <RowLoadFailed message={failure} onRetry={retry} />
              </td>
            </tr>
          );
        }
        return <DataGridTableSkeletonRow />;
      })()}
    </DropBody>
  );
}

const DROP_LINE = {
  before: "[&>tr:first-child>td]:shadow-[inset_0_2px_0_var(--primary)]",
  after: "[&>tr:last-child>td]:shadow-[inset_0_-2px_0_var(--primary)]",
} as const;

/** A row's body, which takes the drop of another. A drag renders it alone, not the row's cells. */
function DropBody({
  id,
  measure,
  ...props
}: Omit<ComponentProps<typeof DataGridTableBody>, "ref" | "className"> & {
  readonly id: string;
  readonly measure: (element: HTMLElement | null) => void;
}) {
  const { setNodeRef, dropPlacement, isDragged } = useDropRow(id);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      measure(element);
      setNodeRef(element);
    },
    [measure, setNodeRef],
  );
  return (
    <DataGridTableBody
      {...props}
      ref={ref}
      className={cn(isDragged && "opacity-50", dropPlacement && DROP_LINE[dropPlacement])}
    />
  );
}

const OrderedRow = memo(Row) as typeof Row;
