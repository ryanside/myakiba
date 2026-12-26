"use client";

import { useId } from "react";
import { useDataGrid } from "@/components/reui/data-grid/data-grid";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HugeiconsIcon } from "@hugeicons/react";
import { NextIcon, PreviousIcon } from "@/lib/icons";

interface DataGridPaginationProps {
  sizes?: number[];
  className?: string;
}

const PAGE_SIZES = [6, 12, 24, 48, 96];
const PAGES_PER_GROUP = 5;

function DataGridPagination({
  sizes = PAGE_SIZES,
  className,
}: DataGridPaginationProps): React.JSX.Element {
  const { table, recordCount } = useDataGrid();
  const pageSizeLabelId = useId();
  const btnBaseClasses = "size-7 p-0 text-sm";
  const btnArrowClasses = `${btnBaseClasses} rtl:transform rtl:rotate-180`;
  const pageIndex = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const offset = pageIndex * pageSize;
  const from = offset + 1;
  const to = Math.min(offset + pageSize, recordCount);
  const pageCount = table.getPageCount();
  const lastPageIndex = Math.max(pageCount - 1, 0);
  const isPastEnd = offset > 0 && offset >= recordCount;
  const previousPageIndex = isPastEnd ? lastPageIndex : Math.max(pageIndex - 1, 0);

  const paginationInfo =
    from > recordCount ? `0 of ${recordCount}` : `${from} - ${to} of ${recordCount}`;

  const smallestPageSize = Math.min(...sizes);
  const hasOtherPages = pageCount > 1 || offset > 0;
  const fitsOnSmallestPage = recordCount > 0 && !hasOtherPages && recordCount <= smallestPageSize;

  const currentGroupStart =
    Math.floor(Math.min(pageIndex, lastPageIndex) / PAGES_PER_GROUP) * PAGES_PER_GROUP;
  const currentGroupEnd = Math.min(currentGroupStart + PAGES_PER_GROUP, lastPageIndex + 1);

  const renderPageButtons = () => {
    const buttons = [];
    for (let i = currentGroupStart; i < currentGroupEnd; i++) {
      buttons.push(
        <Button
          key={i}
          size="icon-sm"
          variant="ghost"
          aria-current={pageIndex === i ? "page" : undefined}
          className={cn(btnBaseClasses, "text-muted-foreground", {
            "bg-accent text-accent-foreground": pageIndex === i,
          })}
          onClick={() => {
            if (pageIndex !== i) {
              table.setPageIndex(i);
            }
          }}
        >
          {i + 1}
        </Button>,
      );
    }
    return buttons;
  };

  const renderEllipsisPrevButton = () => {
    if (currentGroupStart > 0) {
      return (
        <Button
          size="icon-sm"
          className={btnBaseClasses}
          variant="ghost"
          aria-label={`Go to page ${currentGroupStart}`}
          onClick={() => table.setPageIndex(currentGroupStart - 1)}
        >
          ...
        </Button>
      );
    }
    return null;
  };

  const renderEllipsisNextButton = () => {
    if (currentGroupEnd < pageCount) {
      return (
        <Button
          className={btnBaseClasses}
          variant="ghost"
          size="icon-sm"
          aria-label={`Go to page ${currentGroupEnd + 1}`}
          onClick={() => table.setPageIndex(currentGroupEnd)}
        >
          ...
        </Button>
      );
    }
    return null;
  };

  if (fitsOnSmallestPage) return <div data-slot="data-grid-pagination" />;

  return (
    <div
      data-slot="data-grid-pagination"
      className={cn(
        "flex grow flex-col flex-wrap items-center justify-between gap-2.5 py-2.5 sm:flex-row sm:py-0",
        className,
      )}
    >
      <div className="order-2 flex flex-wrap items-center space-x-2.5 pb-2.5 sm:order-1 sm:pb-0">
        <div id={pageSizeLabelId} className="text-muted-foreground text-sm">
          Rows per page
        </div>
        <Select
          value={`${pageSize}`}
          onValueChange={(value) => {
            const newPageSize = Number(value);
            table.setPageSize(newPageSize);
          }}
        >
          <SelectTrigger
            aria-labelledby={pageSizeLabelId}
            className="w-auto min-w-14 gap-1"
            size="sm"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent side="top" className="min-w-18">
            {sizes.map((size: number) => (
              <SelectItem key={size} value={`${size}`}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="order-1 flex flex-col items-center justify-center gap-2.5 pt-2.5 sm:order-2 sm:flex-row sm:justify-end sm:pt-0">
        <div className="text-muted-foreground text-sm order-2 text-nowrap sm:order-1">
          {paginationInfo}
        </div>
        {hasOtherPages && (
          <div className="order-1 flex items-center space-x-1 sm:order-2">
            <Button
              size="icon-sm"
              variant="ghost"
              className={btnArrowClasses}
              onClick={() => table.setPageIndex(previousPageIndex)}
              disabled={offset === 0}
            >
              <span className="sr-only">Go to previous page</span>
              <HugeiconsIcon icon={PreviousIcon} strokeWidth={2} className="size-4" />
            </Button>

            {renderEllipsisPrevButton()}

            {renderPageButtons()}

            {renderEllipsisNextButton()}

            <Button
              size="icon-sm"
              variant="ghost"
              className={btnArrowClasses}
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              <span className="sr-only">Go to next page</span>
              <HugeiconsIcon icon={NextIcon} strokeWidth={2} className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export { DataGridPagination, type DataGridPaginationProps };
