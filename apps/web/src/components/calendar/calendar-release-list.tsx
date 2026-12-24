import type { ReactNode } from "react";
import { useMemo } from "react";
import type { CalendarView } from "@myakiba/contracts/calendar/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import { CalendarItemRow } from "@/components/calendar/calendar-item-row";
import { CalendarOrderRow } from "@/components/calendar/calendar-order-row";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { releaseCalendarOrder, releaseGroupCaption } from "@/lib/date-display";
import { releaseDateKey } from "@myakiba/contracts/shared/release-date";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { calendarReleases, NO_WISHLIST_RELEASES } from "./calendar-releases";
import type { CalendarRelease } from "./calendar-releases";
import type { CalendarResponse, WishlistRelease } from "@/queries/calendar";

function onSelectedDay(date: ReleaseDate, selectedDays: ReadonlySet<number>): boolean {
  return date.precision === "day" && selectedDays.has(Number(date.start.slice(8, 10)));
}

const CALENDAR_RELEASE_SKELETON_ROWS = [
  { id: "first", titleWidth: "w-36", detailWidth: "w-16" },
  { id: "second", titleWidth: "w-28", detailWidth: "w-20" },
] as const;

interface CalendarReleaseListProps<TItem> {
  readonly items: readonly TItem[];
  readonly getDate: (item: TItem) => ReleaseDate | null;
  readonly getKey: (item: TItem) => string;
  readonly renderRow: (item: TItem) => ReactNode;
  readonly emptyLabel: string;
  readonly selectedDays?: ReadonlySet<number>;
}

function CalendarReleaseList<TItem>({
  items,
  getDate,
  getKey,
  renderRow,
  emptyLabel,
  selectedDays,
}: CalendarReleaseListProps<TItem>): ReactNode {
  const isFilteringByDay = selectedDays != null && selectedDays.size > 0;
  const groups = useMemo(() => {
    const map = new Map<string, { date: ReleaseDate; items: TItem[] }>();
    for (const item of items) {
      const date = getDate(item);
      if (!date) continue;
      const key = releaseDateKey(date);
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(key, { date, items: [item] });
      }
    }
    return [...map.entries()].toSorted(([, a], [, b]) => releaseCalendarOrder(a.date, b.date));
  }, [items, getDate]);

  if (groups.length === 0) {
    return (
      <p className="animate-data-in py-4 text-center text-sm text-muted-foreground">{emptyLabel}</p>
    );
  }

  return (
    <ol className="flex flex-col gap-5">
      {groups.map(([key, { date, items: dayItems }]) => {
        const isSelected = isFilteringByDay && onSelectedDay(date, selectedDays);
        const caption = releaseGroupCaption(date);

        return (
          <li key={key} className="flex flex-col gap-1.5">
            {caption === null ? null : (
              <div className="flex items-center gap-2 pb-1">
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums",
                    isSelected
                      ? "rounded-md bg-primary/10 px-2 py-0.5 text-primary ring-1 ring-inset ring-primary/30"
                      : "text-muted-foreground",
                  )}
                >
                  {isSelected && (
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
                  )}
                  {caption}
                </span>
              </div>
            )}
            <ul>
              {dayItems.map((item) => (
                <li key={getKey(item)}>{renderRow(item)}</li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

const releaseDateOf = (release: CalendarRelease) => release.date;
const releaseKeyOf = (release: CalendarRelease) => release.key;

function emptyMonthText(view: CalendarView, paid: boolean | undefined): string {
  let filter = "";
  if (paid !== undefined) filter = paid ? "paid " : "unpaid ";
  return view === "items"
    ? `Nothing ${filter}releasing this month`
    : `No ${filter}orders releasing this month`;
}

interface CalendarReleasePanelProps {
  readonly data: CalendarResponse | undefined;
  readonly wishlist?: readonly WishlistRelease[];
  readonly paid?: boolean | undefined;
  readonly isPending: boolean;
  readonly view: CalendarView;
  readonly selectedDays: ReadonlySet<number>;
  readonly currency: Currency;
  readonly locale: string;
}

export function CalendarReleasePanel({
  data,
  wishlist = NO_WISHLIST_RELEASES,
  paid,
  isPending,
  view,
  selectedDays,
  currency,
  locale,
}: CalendarReleasePanelProps): ReactNode {
  const rows = useMemo(() => (data ? calendarReleases(data, wishlist) : []), [data, wishlist]);

  if (!data || (isPending && rows.length === 0)) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" aria-busy="true">
        <div className="min-h-0 flex-1 overflow-y-auto pb-6 scroll-fade-b">
          <CalendarReleaseListSkeleton view={view} />
        </div>
      </div>
    );
  }

  return (
    <FilteredReleaseList
      rows={rows}
      selectedDays={selectedDays}
      getDate={releaseDateOf}
      getKey={releaseKeyOf}
      renderRow={(release) =>
        release.kind === "order" ? (
          <CalendarOrderRow order={release.order} currency={currency} locale={locale} />
        ) : (
          <CalendarItemRow
            item={release.item}
            wishlisted={release.wishlisted}
            currency={currency}
          />
        )
      }
      emptyMonthLabel={emptyMonthText(view, paid)}
      emptyFilteredLabel={
        view === "items" ? "No releases on the selected days" : "No orders on the selected days"
      }
    />
  );
}

function CalendarReleaseListSkeleton({ view }: { readonly view: CalendarView }): ReactNode {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 pb-1">
        <span className="flex h-4 shrink-0 items-center">
          <Skeleton className="h-3 w-20" />
        </span>
      </div>
      <div>
        {CALENDAR_RELEASE_SKELETON_ROWS.map((row) =>
          view === "items" ? (
            <CalendarItemRowSkeleton key={row.id} {...row} />
          ) : (
            <CalendarOrderRowSkeleton key={row.id} {...row} />
          ),
        )}
      </div>
    </div>
  );
}

interface CalendarRowSkeletonProps {
  readonly titleWidth: string;
  readonly detailWidth: string;
}

function CalendarItemRowSkeleton({ titleWidth, detailWidth }: CalendarRowSkeletonProps): ReactNode {
  return (
    <div className="flex min-w-0 items-center gap-2.5 overflow-hidden rounded-md p-1.5">
      <Skeleton className="size-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex h-4.5 items-center">
          <Skeleton className={cn("h-3.5 max-w-full", titleWidth)} />
        </div>
        <div className="mt-0.5 flex h-4 items-center gap-1.5">
          <Skeleton className={cn("h-3 max-w-full", detailWidth)} />
          <Skeleton className="h-3 w-12 shrink-0" />
        </div>
      </div>
    </div>
  );
}

function CalendarOrderRowSkeleton({
  titleWidth,
  detailWidth,
}: CalendarRowSkeletonProps): ReactNode {
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 overflow-hidden rounded-md p-1.5">
      <Skeleton className="size-10 shrink-0 rounded-md" />
      <div className="min-w-0">
        <div className="flex h-4.5 items-center">
          <Skeleton className={cn("h-3.5 max-w-full", titleWidth)} />
        </div>
        <div className="mt-0.5 flex h-4 items-center gap-2.5">
          <Skeleton className={cn("h-3 max-w-full", detailWidth)} />
          <Skeleton className="h-3 w-10 shrink-0" />
        </div>
      </div>
      <div className="flex items-center gap-2 justify-self-end">
        <Skeleton className="h-4.5 w-14 rounded-sm" />
        <Skeleton className="h-4 w-16" />
      </div>
    </div>
  );
}

interface FilteredReleaseListProps<TItem> {
  readonly rows: readonly TItem[];
  readonly selectedDays: ReadonlySet<number>;
  readonly getDate: (row: TItem) => ReleaseDate | null;
  readonly getKey: (row: TItem) => string;
  readonly renderRow: (row: TItem) => ReactNode;
  readonly emptyMonthLabel: string;
  readonly emptyFilteredLabel: string;
}

function FilteredReleaseList<TItem>({
  rows,
  selectedDays,
  getDate,
  getKey,
  renderRow,
  emptyMonthLabel,
  emptyFilteredLabel,
}: FilteredReleaseListProps<TItem>): ReactNode {
  const sortedRows = useMemo(() => {
    const valid = rows.filter((row): row is TItem => getDate(row) != null);
    return valid.toSorted((a, b) => {
      const dateA = getDate(a);
      const dateB = getDate(b);
      if (!dateA || !dateB) return 0;
      return releaseCalendarOrder(dateA, dateB);
    });
  }, [rows, getDate]);

  const filteredRows = useMemo(() => {
    if (selectedDays.size === 0) return sortedRows;
    return sortedRows.filter((row) => {
      const date = getDate(row);
      return date !== null && onSelectedDay(date, selectedDays);
    });
  }, [sortedRows, selectedDays, getDate]);

  const hasMonthData = sortedRows.length > 0;
  const isFilteringEmpty = hasMonthData && filteredRows.length === 0;
  const emptyLabel = isFilteringEmpty ? emptyFilteredLabel : emptyMonthLabel;

  return (
    <div className="animate-data-in flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto pb-6 scroll-fade-b">
        <CalendarReleaseList
          items={filteredRows}
          getDate={getDate}
          getKey={getKey}
          renderRow={renderRow}
          emptyLabel={emptyLabel}
          selectedDays={selectedDays}
        />
      </div>
    </div>
  );
}
