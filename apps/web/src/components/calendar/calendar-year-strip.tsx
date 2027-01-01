import type { ReactNode, Ref } from "react";
import type { CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import { MediaImage } from "@/components/media-tile";
import { Button } from "@/components/ui/button";
import { MONTH_NAMES } from "@/lib/date-display";
import { cn } from "@/lib/utils";

interface CalendarYearStripProps {
  readonly ref?: Ref<HTMLDivElement>;
  readonly months: readonly CalendarMonthSummary[];
  readonly isLoaded: boolean;
  readonly shownMonth: number;
  readonly countsOrders: boolean;
  readonly onChangeMonth: (month: number) => void;
}

export function CalendarYearStrip({
  ref,
  months,
  isLoaded,
  shownMonth,
  countsOrders,
  onChangeMonth,
}: CalendarYearStripProps): ReactNode {
  const counted = (count: number) => {
    const noun = countsOrders ? "order" : "release";
    return `${count === 0 ? "no" : count} ${count === 1 ? noun : `${noun}s`}`;
  };
  return (
    <div className="@container">
      <div
        ref={ref}
        role="group"
        aria-label="Months"
        className="grid grid-cols-6 gap-1 @3xl:grid-cols-12"
      >
        {months.map(({ year, month, count, images }) => {
          const name = MONTH_NAMES[month - 1] ?? "";
          const isShown = month === shownMonth;
          return (
            <Button
              key={month}
              type="button"
              variant="ghost"
              aria-label={`${name} ${year}${isLoaded ? `, ${counted(count)}` : ""}`}
              aria-current={isShown ? "true" : undefined}
              onClick={() => onChangeMonth(month)}
              className={cn(
                "fill-gap h-auto min-h-11 min-w-0 flex-col items-stretch gap-2 rounded-lg px-1 [--half-gap-x:2px] [--half-gap-y:2px] @lg:px-2.5 @lg:py-2",
                isShown ? "bg-muted" : "hover:bg-(--row-hover)",
              )}
            >
              <span className="flex flex-col items-center tabular-nums @lg:flex-row @lg:justify-between">
                <span
                  className={cn(isLoaded && count === 0 && !isShown && "text-muted-foreground/80")}
                >
                  {name.slice(0, 3)}
                </span>
                <span className="h-4 text-xs font-normal text-muted-foreground">
                  {count > 0 && <span className="animate-data-in">{count}</span>}
                </span>
              </span>
              {/* A cover without room wraps to the next line, which is out of sight. */}
              <span
                aria-hidden="true"
                className="hidden h-5.5 flex-wrap content-start gap-0.5 overflow-hidden @lg:flex"
              >
                {isLoaded && count === 0 && (
                  <span className="animate-data-in h-px w-full self-center bg-border" />
                )}
                {images.map((image, index) => (
                  <MediaImage key={index} className="animate-data-in h-5.5 w-4 rounded-[4px]">
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover object-top"
                    />
                  </MediaImage>
                ))}
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
