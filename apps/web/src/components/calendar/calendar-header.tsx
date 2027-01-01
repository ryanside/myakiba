import type { ReactNode } from "react";
import type { CalendarMonth, CalendarView } from "@myakiba/contracts/calendar/schema";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MONTH_NAMES } from "@/lib/date-display";
import { NextIcon, PreviousIcon } from "@/lib/icons";

interface CalendarHeaderProps {
  readonly shown: CalendarMonth;
  readonly view: CalendarView;
  readonly yearOptions: readonly number[];
  readonly isCurrentMonth: boolean;
  readonly filters: ReactNode;
  readonly onShiftMonth: (delta: number) => void;
  readonly onChangeYear: (year: number) => void;
  readonly onShowToday: () => void;
  readonly onChangeView: (view: string) => void;
}

export function CalendarHeader({
  shown: { month, year },
  view,
  yearOptions,
  isCurrentMonth,
  filters,
  onShiftMonth,
  onChangeYear,
  onShowToday,
  onChangeView,
}: CalendarHeaderProps): ReactNode {
  return (
    <div className="@container">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PageHeader
          title={
            // As wide as "September 2027", so the buttons beside it stay under the pointer.
            <span className="inline-block min-w-41 tabular-nums">
              {MONTH_NAMES[month - 1]} <span className="text-muted-foreground">{year}</span>
            </span>
          }
        />
        <div className="flex items-center gap-1.5" role="group" aria-label="Select month">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onShiftMonth(-1)}
            aria-label="Previous month"
          >
            <PreviousIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onShiftMonth(1)}
            aria-label="Next month"
          >
            <NextIcon className="size-4" />
          </Button>
          <NativeSelect
            size="sm"
            aria-label="Year"
            className="text-muted-foreground"
            value={year}
            onChange={(event) => onChangeYear(Number(event.target.value))}
          >
            {yearOptions.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {option}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isCurrentMonth}
            onClick={onShowToday}
          >
            Today
          </Button>
        </div>
        <div className="flex grow flex-wrap items-center justify-between gap-2 @4xl:justify-end">
          {filters}
          <Tabs value={view} onValueChange={onChangeView} className="shrink-0">
            <TabsList>
              <TabsTrigger value="items">Items</TabsTrigger>
              <TabsTrigger value="orders">Orders</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
