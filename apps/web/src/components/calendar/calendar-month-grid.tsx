import type { ReactNode } from "react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import type { CalendarResponse } from "@/queries/calendar";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";

const MAX_THUMBS = 3;
const THUMB_STACK_SIZE = "size-9";
const THUMB_STACK_OVERLAP = "-ml-5";
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

interface CalendarDayBucket {
  readonly date: string;
  readonly thumbs: readonly {
    readonly key: string;
    readonly images: readonly string[];
    readonly title: string;
  }[];
}

interface CalendarMonthGridProps {
  readonly month: number;
  readonly year: number;
  readonly data: CalendarResponse | undefined;
  readonly isLoading?: boolean;
  readonly selectedDays?: ReadonlySet<number>;
  readonly onToggleDay?: (day: number) => void;
}

/** A day at midnight UTC, which skips no day, so a day the local time zone skipped keeps its cell. */
function utcDay(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

export function CalendarMonthGrid({
  month,
  year,
  data,
  isLoading = false,
  selectedDays,
  onToggleDay,
}: CalendarMonthGridProps): ReactNode {
  const buckets = useMemo<readonly CalendarDayBucket[]>(() => {
    if (!data) return [];
    if (data.view === "items") {
      return buildBuckets(data.items, (item) => ({
        date: item.releaseDate,
        thumb: {
          key: item.releaseId,
          images: item.image ? [item.image] : [],
          title: item.title,
        },
      }));
    }
    return buildBuckets(data.orders, (order) => ({
      date: order.releaseDate,
      thumb: { key: order.orderId, images: order.images, title: order.title },
    }));
  }, [data]);
  const today = useMemo(() => {
    const date = new Date();
    const y = String(date.getFullYear()).padStart(4, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const grid = useMemo(() => {
    const leadingDays = utcDay(year, month - 1, 1).getUTCDay();

    const daysInMonth = utcDay(year, month, 0).getUTCDate();
    const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
    const cells = Array.from({ length: cellCount }, (_, idx) => {
      const date = utcDay(year, month - 1, 1 - leadingDays + idx);
      const y = String(date.getUTCFullYear()).padStart(4, "0");
      const m = String(date.getUTCMonth() + 1).padStart(2, "0");
      const d = String(date.getUTCDate()).padStart(2, "0");
      return {
        date: `${y}-${m}-${d}`,
        inMonth: date.getUTCMonth() === month - 1,
      };
    });

    return { cells };
  }, [month, year]);

  const bucketByDate = useMemo(() => {
    const map = new Map<string, CalendarDayBucket>();
    for (const bucket of buckets) {
      map.set(bucket.date, bucket);
    }
    return map;
  }, [buckets]);

  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAY_LABELS.map((label) => (
          <div
            key={label}
            className="px-2.5 py-2 text-left text-xs font-medium text-muted-foreground select-none"
          >
            {label}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {grid.cells.map((cell) => {
          const bucket = bucketByDate.get(cell.date);
          const { date, inMonth } = cell;
          const isToday = date === today;
          const dayNumber = Number(date.slice(8, 10));
          const releaseCount = bucket?.thumbs.length ?? 0;
          const isSelected = inMonth && selectedDays?.has(dayNumber) === true;
          const isClickable = !isLoading && inMonth && onToggleDay != null;
          const cellClassName = cn(
            "group/cell relative flex min-h-24 flex-col gap-1 border-b border-r border-border/60 p-2.5 text-left sm:min-h-28",
            "nth-[7n]:border-r-0",
            !inMonth && "bg-muted/50 text-muted-foreground",
            inMonth && !isSelected && "hover:bg-muted/30",
            isSelected && "bg-primary/8 hover:bg-primary/12",
            isClickable &&
              "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          );

          if (isClickable) {
            const releaseLabel = releaseCount === 1 ? "release" : "releases";
            const stateLabel = isSelected ? "selected" : "filter";
            return (
              <button
                key={date}
                type="button"
                data-in-month={inMonth}
                data-today={isToday}
                data-selected={isSelected}
                aria-pressed={isSelected}
                onClick={() => onToggleDay(dayNumber)}
                aria-label={`${stateLabel} ${date} (${releaseCount} ${releaseLabel})`}
                className={cellClassName}
              >
                <CalendarDayCellContent
                  dayNumber={dayNumber}
                  isToday={isToday}
                  inMonth={inMonth}
                  bucket={bucket}
                />
                {isSelected && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-none ring-2 ring-inset ring-primary"
                  />
                )}
              </button>
            );
          }

          return (
            <div key={date} data-in-month={inMonth} data-today={isToday} className={cellClassName}>
              <CalendarDayCellContent
                dayNumber={dayNumber}
                isToday={isToday}
                inMonth={inMonth}
                bucket={bucket}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CalendarDayCellContent({
  dayNumber,
  isToday,
  inMonth,
  bucket,
}: {
  readonly dayNumber: number;
  readonly isToday: boolean;
  readonly inMonth: boolean;
  readonly bucket: CalendarDayBucket | undefined;
}): ReactNode {
  return (
    <>
      <span className="flex items-center justify-between gap-1">
        <span
          className={cn(
            "inline-flex h-5 items-center self-start text-xs font-medium tabular-nums color-motion",
            isToday &&
              "min-w-5 justify-center rounded-full bg-primary px-1.5 text-primary-foreground",
            !isToday && inMonth && "text-foreground",
            !isToday && !inMonth && "text-muted-foreground/70",
          )}
        >
          {dayNumber}
        </span>
        {bucket != null && bucket.thumbs.length > 0 ? (
          <span
            aria-hidden
            className="rounded-full bg-muted px-1.5 text-[0.6875rem] leading-4 font-medium text-foreground tabular-nums"
          >
            {bucket.thumbs.length}
          </span>
        ) : null}
      </span>
      {bucket != null && bucket.thumbs.length > 0 && (
        <CalendarDayThumbStack thumbs={bucket.thumbs} className="animate-data-in mt-2" />
      )}
    </>
  );
}

function CalendarDayThumbStack({
  thumbs,
  className,
}: {
  readonly thumbs: CalendarDayBucket["thumbs"];
  readonly className?: string;
}): ReactNode {
  const hasOverflow = thumbs.length > MAX_THUMBS;
  const visibleCount = hasOverflow ? MAX_THUMBS - 1 : MAX_THUMBS;
  const visible = thumbs.slice(0, visibleCount);
  const overflow = thumbs.length - visible.length;

  return (
    <div className={cn("flex min-w-0 max-w-full items-center overflow-hidden", className)}>
      <div className="flex min-w-0 items-center">
        {visible.map((thumb, index) => (
          <ImageThumbnail
            key={thumb.key}
            images={thumb.images}
            title={thumb.title}
            fallbackIcon={null}
            className={cn(
              "relative shrink-0 rounded-md shadow-sm border border-border",
              THUMB_STACK_SIZE,
              index > 0 && THUMB_STACK_OVERLAP,
            )}
            showRemainingCount
          />
        ))}
        {hasOverflow && (
          <span
            className={cn(
              "relative inline-flex shrink-0 items-center justify-center rounded-md border border-background bg-muted text-[0.6875rem] font-medium tabular-nums text-foreground",
              THUMB_STACK_SIZE,
              visible.length > 0 && THUMB_STACK_OVERLAP,
            )}
          >
            +{overflow}
          </span>
        )}
      </div>
    </div>
  );
}

function buildBuckets<TItem>(
  items: readonly TItem[],
  project: (item: TItem) => {
    readonly date: ReleaseDate | null;
    readonly thumb: CalendarDayBucket["thumbs"][number];
  },
): readonly CalendarDayBucket[] {
  const map = new Map<string, CalendarDayBucket["thumbs"][number][]>();
  for (const item of items) {
    const { date, thumb } = project(item);
    if (date?.precision !== "day") continue;
    const existing = map.get(date.start);
    if (existing) {
      existing.push(thumb);
    } else {
      map.set(date.start, [thumb]);
    }
  }
  return [...map.entries()].map(([date, thumbs]) => ({ date, thumbs }));
}
