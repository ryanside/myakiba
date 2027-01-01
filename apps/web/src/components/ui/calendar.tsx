"use client";

import * as React from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import type { CustomComponents, DayButton, PropsBase } from "react-day-picker";
import {
  addYears,
  endOfYear,
  format,
  isSameMonth,
  max,
  min,
  startOfMonth,
  startOfYear,
  subYears,
} from "date-fns";

import { cn } from "@/lib/utils";
import { YEARS_AHEAD } from "@/lib/date-display";
import { Button, buttonVariants } from "@/components/ui/button";
import { DisclosureIcon, NextIcon, PreviousIcon } from "@/lib/icons";

function CalendarRoot({
  className,
  rootRef,
  ...props
}: React.ComponentProps<CustomComponents["Root"]>) {
  return <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />;
}

function CalendarChevron({
  className,
  orientation,
  size = 24,
  ...props
}: React.ComponentProps<CustomComponents["Chevron"]>) {
  let Icon = DisclosureIcon;
  if (orientation === "left") Icon = PreviousIcon;
  else if (orientation === "right") Icon = NextIcon;

  return <Icon width={size} height={size} className={cn("size-4", className)} {...props} />;
}

const YEARS_BACK = 100;

type CalendarProps = Pick<PropsBase, "autoFocus" | "defaultMonth"> & {
  readonly selected: Date | undefined;
  readonly onSelect: (day: Date) => void;
  readonly onClear: () => void;
  readonly canClear: boolean;
  readonly selectedMonth?: Date;
  readonly onSelectMonth?: (firstDay: Date) => void;
  readonly beside?: React.ReactNode;
};

function Calendar({
  onClear,
  canClear,
  selectedMonth,
  onSelectMonth,
  beside,
  ...props
}: CalendarProps) {
  const defaultClassNames = getDefaultClassNames();
  const today = new Date();
  const openedOn = props.defaultMonth ?? today;
  const [shownMonth, setShownMonth] = React.useState(openedOn);
  const reached = [subYears(today, YEARS_BACK), addYears(today, YEARS_AHEAD), openedOn, shownMonth];

  return (
    <div>
      <div className="flex max-[22.5rem]:flex-col">
        {beside}
        <div>
          <DayPicker
            startMonth={startOfYear(min(reached))}
            endMonth={endOfYear(max(reached))}
            onMonthChange={setShownMonth}
            mode="single"
            required
            showOutsideDays
            fixedWeeks
            className={cn(
              "group/calendar bg-background p-2 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(7)] in-data-[slot=card-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent",
              String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
              String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
            )}
            captionLayout="dropdown"
            formatters={{
              formatMonthDropdown: (date) => date.toLocaleString(undefined, { month: "short" }),
            }}
            classNames={{
              root: cn("w-fit", defaultClassNames.root),
              months: cn("relative flex flex-col gap-4 md:flex-row", defaultClassNames.months),
              month: cn("flex w-full flex-col gap-4", defaultClassNames.month),
              nav: cn(
                "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
                defaultClassNames.nav,
              ),
              button_previous: cn(
                buttonVariants({ variant: "ghost" }),
                "size-(--cell-size) p-0 select-none aria-disabled:opacity-50",
                defaultClassNames.button_previous,
              ),
              button_next: cn(
                buttonVariants({ variant: "ghost" }),
                "size-(--cell-size) p-0 select-none aria-disabled:opacity-50",
                defaultClassNames.button_next,
              ),
              month_caption: cn(
                "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
                defaultClassNames.month_caption,
              ),
              dropdowns: cn(
                "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
                defaultClassNames.dropdowns,
              ),
              dropdown_root: cn(
                "relative rounded-(--cell-radius)",
                defaultClassNames.dropdown_root,
              ),
              dropdown: cn(
                "absolute inset-0 bg-popover opacity-0 pointer-coarse:text-base",
                defaultClassNames.dropdown,
              ),
              caption_label: cn(
                "font-medium select-none",
                "flex items-center gap-1 rounded-(--cell-radius) text-sm [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
                defaultClassNames.caption_label,
              ),
              month_grid: "w-full border-collapse",
              weekdays: cn("flex", defaultClassNames.weekdays),
              weekday: cn(
                "flex-1 rounded-(--cell-radius) text-[0.8rem] font-normal text-muted-foreground select-none",
                defaultClassNames.weekday,
              ),
              week: cn("mt-2 flex w-full", defaultClassNames.week),
              day: cn(
                "group/day relative aspect-square h-full w-full rounded-(--cell-radius) p-0 text-center select-none",
                defaultClassNames.day,
              ),
              today: cn("bg-muted data-[selected=true]:bg-transparent", defaultClassNames.today),
              disabled: cn("text-muted-foreground opacity-50", defaultClassNames.disabled),
              hidden: cn("invisible", defaultClassNames.hidden),
            }}
            components={{
              Root: CalendarRoot,
              Chevron: CalendarChevron,
              DayButton: CalendarDayButton,
            }}
            {...props}
          />
          {onSelectMonth && (
            <div className="px-2 pb-2">
              <Button
                variant={
                  selectedMonth && isSameMonth(selectedMonth, shownMonth) ? "default" : "outline"
                }
                size="sm"
                className="w-full"
                aria-pressed={selectedMonth !== undefined && isSameMonth(selectedMonth, shownMonth)}
                onClick={() => onSelectMonth(startOfMonth(shownMonth))}
              >
                Sometime in {format(shownMonth, "MMM yyyy")}
              </Button>
            </div>
          )}
        </div>
      </div>
      <div className="border-t p-2">
        <Button variant="ghost" size="sm" className="w-full" disabled={!canClear} onClick={onClear}>
          Clear
        </Button>
      </div>
    </div>
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  ...props
}: React.ComponentProps<typeof DayButton>) {
  const defaultClassNames = getDefaultClassNames();

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toLocaleDateString()}
      data-selected-single={modifiers.selected}
      className={cn(
        "relative isolate z-10 flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 border-0 leading-none font-normal group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-[3px] group-data-[focused=true]/day:ring-ring data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground [&>span]:text-xs [&>span]:opacity-70",
        modifiers.outside && !modifiers.selected && "text-muted-foreground",
        defaultClassNames.day,
        className,
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
