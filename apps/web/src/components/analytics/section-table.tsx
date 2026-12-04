import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  functionalUpdate,
  getCoreRowModel,
  getExpandedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type {
  Column,
  ColumnDef,
  ExpandedState,
  OnChangeFn,
  SortingState,
} from "@tanstack/react-table";
import type { AnalyticsSection } from "@myakiba/contracts/shared/types";
import type {
  AnalyticsSectionSort,
  AnalyticsSectionSortOrder,
} from "@myakiba/contracts/analytics/schema";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { DataTable, DataTableEmpty, DATA_TABLE_SKELETON } from "@/components/data-table/data-table";
import { RowExpandButton, ROW_EXPAND_SKELETON } from "@/components/data-table/row-expand-button";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { AnalyticsSectionRow } from "@/queries/analytics";
import { cn } from "@/lib/utils";
import { ExpandedRowContent } from "@/components/analytics/section-expanded-row";
import type { ExpandingSection } from "@/components/analytics/section-expanded-row";
import { SortHeader } from "@/components/analytics/sort-header";

const ROW_NUMBER_COLUMN_ID = "__rowNumber";
const EXPAND_COLUMN_ID = "__expand";

function isExpandingSection(sectionName: AnalyticsSection): sectionName is ExpandingSection {
  return sectionName === "shops" || sectionName === "scales";
}

function createSectionColumns({
  currency,
  locale,
  offset,
  expanding,
}: {
  readonly currency: ReturnType<typeof useUserPreferences>["currency"];
  readonly locale: string;
  readonly offset: number;
  readonly expanding: boolean;
}): ColumnDef<AnalyticsSectionRow>[] {
  const expandColumn: ColumnDef<AnalyticsSectionRow> = {
    id: EXPAND_COLUMN_ID,
    header: "",
    cell: ({ row }) => <RowExpandButton row={row} />,
    size: 40,
    meta: { headerClassName: "max-[440px]:w-[11.2%]", skeleton: ROW_EXPAND_SKELETON },
  };

  return [
    ...(expanding ? [expandColumn] : []),
    {
      id: ROW_NUMBER_COLUMN_ID,
      header: "#",
      cell: ({ row }) => offset + row.index + 1,
      size: 40,
      meta: { headerClassName: "max-[440px]:w-[9.7%]", skeleton: DATA_TABLE_SKELETON.rank },
    },
    {
      id: "name",
      accessorFn: (row) => row.name,
      header: ({ column }) => <SortableHeader column={column} title="name" />,
      cell: ({ row, getValue }) =>
        !expanding && row.original.id ? (
          <Link
            to="/entries/$entryId"
            params={{ entryId: row.original.id }}
            className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.original.name}
          </Link>
        ) : (
          (getValue() ?? "—")
        ),
      size: 150,
      sortDescFirst: false,
      meta: { headerClassName: expanding ? "max-[440px]:w-[32.7%]" : "max-[440px]:w-[43.9%]" },
    },
    {
      id: "itemCount",
      accessorFn: (row) => row.itemCount,
      header: ({ column }) => <SortableHeader column={column} title="count" />,
      cell: ({ getValue }) => getValue() ?? "—",
      size: 80,
      sortDescFirst: false,
      meta: { headerClassName: "max-[440px]:w-[20.6%]", skeleton: DATA_TABLE_SKELETON.count },
    },
    {
      id: "totalSpent",
      accessorFn: (row) => row.totalSpent,
      header: ({ column }) => <SortableHeader column={column} title="spent" />,
      cell: ({ getValue }) => {
        const value = getValue() as number | null;
        return value === null ? "—" : formatCurrencyFromMinorUnits(value, currency, locale);
      },
      size: 100,
      sortDescFirst: false,
      meta: { headerClassName: "max-[440px]:w-[25.8%]", skeleton: DATA_TABLE_SKELETON.money },
    },
  ];
}

export function SectionTable({
  rows,
  sectionName,
  offset,
  pageSize,
  isLoading,
  sort,
  order,
  onSortChange,
}: {
  readonly rows: readonly AnalyticsSectionRow[];
  readonly sectionName: AnalyticsSection;
  readonly offset: number;
  readonly pageSize: number;
  readonly isLoading: boolean;
  readonly sort?: AnalyticsSectionSort;
  readonly order?: AnalyticsSectionSortOrder;
  readonly onSortChange: (
    sort: AnalyticsSectionSort | undefined,
    order: AnalyticsSectionSortOrder | undefined,
  ) => void;
}): ReactNode {
  const { currency, locale } = useUserPreferences();
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const expanding = isExpandingSection(sectionName);

  const tableData = useMemo(() => [...rows], [rows]);
  const sorting = useMemo<SortingState>(
    () => (sort && order ? [{ id: sort, desc: order === "desc" }] : []),
    [order, sort],
  );
  const sortingRef = useRef(sorting);

  useEffect(() => {
    sortingRef.current = sorting;
  }, [sorting]);

  const handleSortingChange = useCallback<OnChangeFn<SortingState>>(
    (updater) => {
      const nextSorting = functionalUpdate(updater, sortingRef.current);
      const nextSort = nextSorting[0];
      let nextOrder: AnalyticsSectionSortOrder | undefined;

      sortingRef.current = nextSorting;

      if (nextSort) {
        nextOrder = nextSort.desc ? "desc" : "asc";
      }

      onSortChange(nextSort?.id as AnalyticsSectionSort | undefined, nextOrder);
    },
    [onSortChange],
  );

  const columns = useMemo<ColumnDef<AnalyticsSectionRow>[]>(
    () => createSectionColumns({ currency, locale, offset, expanding }),
    [currency, locale, offset, expanding],
  );

  const table = useReactTable({
    data: tableData,
    columns,
    state: { expanded, sorting },
    onExpandedChange: setExpanded,
    onSortingChange: handleSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getRowId: (row) => `${sectionName}:${row.id ?? row.name}`,
    getRowCanExpand: () => expanding,
    enableMultiSort: false,
    enableSortingRemoval: true,
    manualSorting: true,
  });

  return (
    <DataTable
      table={table}
      isLoading={isLoading}
      skeletonRowCount={pageSize}
      empty={<DataTableEmpty title={`No ${sectionName} found`} />}
      variant="sized"
      onRowClick={expanding ? (row) => row.toggleExpanded() : undefined}
      renderExpandedRow={
        isExpandingSection(sectionName)
          ? (row) => <ExpandedRowContent row={row.original} sectionName={sectionName} />
          : undefined
      }
      getCellClassName={(_, columnId) =>
        cn(
          columnId === ROW_NUMBER_COLUMN_ID && "text-muted-foreground",
          (columnId === ROW_NUMBER_COLUMN_ID ||
            columnId === "itemCount" ||
            columnId === "totalSpent") &&
            "tabular-nums",
        )
      }
    />
  );
}

function SortableHeader({
  column,
  title,
}: {
  readonly column: Column<AnalyticsSectionRow>;
  readonly title: string;
}): ReactNode {
  return (
    <SortHeader
      column={column}
      title={title}
      label={`Sort by ${title}, ${NEXT_DIRECTION[column.getIsSorted() || "none"]}`}
    />
  );
}

const NEXT_DIRECTION = { none: "ascending", asc: "descending", desc: "default" } as const;
