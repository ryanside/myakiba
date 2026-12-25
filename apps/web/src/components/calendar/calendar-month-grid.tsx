import type { ReactNode } from "react";
import { useMemo } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import { cn } from "@/lib/utils";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { calendarReleases, NO_WISHLIST_RELEASES } from "./calendar-releases";
import type { CalendarRelease } from "./calendar-releases";
import type { CalendarResponse, WishlistRelease } from "@/queries/calendar";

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
    readonly wishlisted: boolean;
  }[];
}

interface CalendarMonthGridProps {
  readonly month: number;
  readonly year: number;
  readonly data: CalendarResponse | undefined;
  readonly wishlist?: readonly WishlistRelease[];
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
  wishlist = NO_WISHLIST_RELEASES,
  isLoading = false,
  selectedDays,
  onToggleDay,
}: CalendarMonthGridProps): ReactNode {
  const buckets = useMemo(
    () => (data ? buildBuckets(calendarReleases(data, wishlist)) : []),
    [data, wishlist],
  );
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
            const wishlistCount = bucket?.thumbs.filter((thumb) => thumb.wishlisted).length ?? 0;
            const wishlistLabel = wishlistCount > 0 ? `, ${wishlistCount} on your Wishlist` : "";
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
                aria-label={`${stateLabel} ${date} (${releaseCount} ${releaseLabel}${wishlistLabel})`}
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
          <div
            key={thumb.key}
            className={cn("relative shrink-0", index > 0 && THUMB_STACK_OVERLAP)}
          >
            <ImageThumbnail
              images={thumb.images}
              title={thumb.title}
              fallbackIcon={null}
              className={cn("rounded-md shadow-sm border border-border", THUMB_STACK_SIZE)}
              loading="lazy"
              showRemainingCount
            />
            {thumb.wishlisted && (
              <span className="absolute bottom-0.5 left-0.5 rounded-full bg-background p-px">
                <HugeiconsIcon
                  icon={StarIcon}
                  fill="currentColor"
                  className="size-2.5 text-yellow-400"
                  aria-hidden="true"
                />
              </span>
            )}
          </div>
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

function thumbOf(release: CalendarRelease): CalendarDayBucket["thumbs"][number] {
  const { key, wishlisted } = release;
  if (release.kind === "order") {
    return { key, images: release.order.images, title: release.order.title, wishlisted };
  }
  const { image, title } = release.item;
  return { key, images: image ? [image] : [], title, wishlisted };
}

function buildBuckets(releases: readonly CalendarRelease[]): readonly CalendarDayBucket[] {
  const map = new Map<string, CalendarDayBucket["thumbs"][number][]>();
  for (const release of releases) {
    if (release.date.precision !== "day") continue;
    const existing = map.get(release.date.start);
    if (existing) {
      existing.push(thumbOf(release));
    } else {
      map.set(release.date.start, [thumbOf(release)]);
    }
  }
  return [...map.entries()].map(([date, thumbs]) => ({ date, thumbs }));
}
