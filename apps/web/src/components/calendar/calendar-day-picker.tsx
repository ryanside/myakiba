import { useMemo } from "react";
import type { ReactNode } from "react";
import type { CalendarMonth } from "@myakiba/contracts/calendar/schema";
import { toUtcDateOnly } from "@myakiba/utils/date-only";
import { Button } from "@/components/ui/button";
import { useToday } from "@/hooks/use-today";
import { cn } from "@/lib/utils";
import type { CalendarRelease } from "./calendar-releases";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

interface CalendarDayPickerProps {
  readonly shown: CalendarMonth;
  readonly releases: readonly CalendarRelease[];
  readonly selectedDays: ReadonlySet<number>;
  readonly onToggleDay: (day: number) => void;
}

/** A day at midnight UTC, which skips no day, so a day the local time zone skipped keeps its place. */
function utcDay(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

export function CalendarDayPicker({
  shown: { month, year },
  releases,
  selectedDays,
  onToggleDay,
}: CalendarDayPickerProps): ReactNode {
  const today = useToday();
  const releasesByDate = useMemo(
    () =>
      Map.groupBy(
        releases.filter(({ date }) => date.precision === "day"),
        ({ date }) => date.start,
      ),
    [releases],
  );
  const firstWeekday = utcDay(year, month - 1, 1).getUTCDay();
  const days = Array.from({ length: utcDay(year, month, 0).getUTCDate() }, (_, index) => index + 1);

  return (
    <div
      role="group"
      aria-label="Days"
      tabIndex={-1}
      className="grid w-fit grid-cols-[repeat(7,--spacing(7.5))] gap-1 text-center text-xs tabular-nums outline-none pointer-coarse:grid-cols-[repeat(7,--spacing(10))]"
    >
      {WEEKDAYS.map((weekday) => (
        <span
          key={weekday}
          aria-hidden="true"
          className="h-6 leading-6 text-muted-foreground select-none"
        >
          {weekday.charAt(0)}
        </span>
      ))}
      {days.map((day) => {
        const date = toUtcDateOnly(utcDay(year, month - 1, day));
        const onDay = releasesByDate.get(date) ?? [];
        const isSelected = selectedDays.has(day);
        const isToday = date === today;
        const shared = {
          "aria-current": isToday ? ("date" as const) : undefined,
          style: day === 1 ? { gridColumnStart: firstWeekday + 1 } : undefined,
        };
        if (onDay.length === 0 && !isSelected) {
          return (
            <span
              key={day}
              {...shared}
              className={cn(
                "flex size-7.5 items-center justify-center rounded-full border border-transparent text-muted-foreground pointer-coarse:size-10",
                isToday && "border-muted-foreground text-foreground",
              )}
            >
              {day}
            </span>
          );
        }
        return (
          <Button
            key={day}
            {...shared}
            type="button"
            variant={isSelected ? "default" : "secondary"}
            aria-pressed={isSelected}
            aria-label={dayLabel(date, onDay, isSelected)}
            onClick={(event) => {
              // Clearing a day with no releases turns its button into text, which cannot hold the focus.
              if (onDay.length === 0) event.currentTarget.parentElement?.focus();
              onToggleDay(day);
            }}
            className={cn(
              "fill-gap size-7.5 text-xs [--half-gap-x:2px] [--half-gap-y:2px] pointer-coarse:size-10",
              isToday && "border-muted-foreground",
            )}
          >
            {day}
          </Button>
        );
      })}
    </div>
  );
}

function dayLabel(date: string, onDay: readonly CalendarRelease[], isSelected: boolean): string {
  const wished = onDay.filter(({ wishlisted }) => wishlisted).length;
  const counted = `${onDay.length} ${onDay.length === 1 ? "release" : "releases"}`;
  const onWishlist = wished > 0 ? `, ${wished} on your Wishlist` : "";
  return `${isSelected ? "selected" : "filter"} ${date} (${counted}${onWishlist})`;
}
