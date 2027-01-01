import type { ReactElement } from "react";
import { useId, useMemo } from "react";
import { CalendarIcon } from "@/components/icons/calendar-icon";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { parseLocalDateOnly } from "@myakiba/utils/date-only";
import { formatReleaseDate } from "@/lib/date-display";
import { releaseDateKey, releaseDateOnDay } from "@myakiba/contracts/shared/release-date";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { useRead } from "@/data/client";
import { orders } from "@/data/resources/orders";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import type { OrderItemRelease } from "@/queries/orders";
import { format } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { editLabel } from "@/hooks/use-inline-edit";
import type { Saving } from "@/data/client";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";
import { useCellPopover } from "./use-cell-popover";
import { shownMessageOf } from "@/data/api";

interface PopoverReleaseDateCellProps {
  readonly id?: string;
  readonly label?: string;
  readonly value: ReleaseDate | null;
  readonly dateFormat: DateFormat;
  readonly onSubmit: (newValue: ReleaseDate | null) => Saving;
  readonly disabled?: boolean;
  readonly trigger?: ReactElement;
  readonly triggerVariant?: "ghost" | "outline";
  readonly triggerClassName?: string;
  readonly placeholder?: string;
  readonly orderId?: string;
}

interface GroupedRelease {
  readonly key: string;
  readonly date: ReleaseDate;
  readonly image: string | null;
}

function groupReleases(releases: readonly OrderItemRelease[]): readonly GroupedRelease[] {
  const grouped = new Map<string, GroupedRelease>();
  for (const r of releases) {
    const key = releaseDateKey(r.releaseDate);
    if (!grouped.has(key)) grouped.set(key, { key, date: r.releaseDate, image: r.itemImage });
  }
  return [...grouped.values()];
}

function ItemReleases({
  orderId,
  value,
  dateFormat,
  onSelect,
}: {
  readonly orderId: string;
  readonly value: ReleaseDate | null;
  readonly dateFormat: DateFormat;
  readonly onSelect: (date: ReleaseDate) => void;
}) {
  const {
    data: releases,
    isLoading,
    isLoadingError,
    error,
  } = useRead(orders.itemReleases, orderId);
  const headingId = useId();
  const choices = useMemo(() => (releases ? groupReleases(releases) : []), [releases]);
  const savedKey = value && releaseDateKey(value);

  return (
    <div className="relative w-34 shrink-0 border-r max-[22.5rem]:h-28 max-[22.5rem]:w-auto max-[22.5rem]:border-r-0 max-[22.5rem]:border-b">
      <div
        role="group"
        aria-labelledby={headingId}
        className="absolute inset-0 flex flex-col gap-0.5 overflow-y-auto p-2 scroll-fade-b"
      >
        <p id={headingId} className="px-2 pb-1 text-xs text-muted-foreground">
          From your items
        </p>
        {isLoading && <Skeleton className="h-7 shrink-0 rounded-full" />}
        {isLoadingError && <p className="px-2 text-xs text-destructive">{shownMessageOf(error)}</p>}
        {releases && choices.length === 0 && (
          <p className="px-2 text-xs text-muted-foreground">No dates yet</p>
        )}
        {choices.map(({ key, date, image }) => (
          <Button
            key={key}
            variant={key === savedKey ? "default" : "ghost"}
            size="sm"
            aria-pressed={key === savedKey}
            className="justify-start px-1.5 font-normal tabular-nums"
            onClick={() => onSelect(date)}
          >
            {image && (
              <img
                src={image}
                alt=""
                className="size-5 shrink-0 rounded-full object-cover object-top"
              />
            )}
            {formatReleaseDate(date, dateFormat)}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function PopoverReleaseDateCell({
  id,
  label,
  value,
  dateFormat,
  onSubmit,
  disabled = false,
  trigger,
  triggerVariant = "ghost",
  triggerClassName,
  placeholder,
  orderId,
}: PopoverReleaseDateCellProps) {
  const { isOpen, setIsOpen, ignoredWhileFadingOut } = useCellPopover();
  const valueId = useId();
  const isNamedByOuterLabel = Boolean(id);
  const dateValue = value ? parseLocalDateOnly(value.start) : undefined;

  const pick = ignoredWhileFadingOut(async (picked: ReleaseDate | null) => {
    setIsOpen(false);
    const isSame =
      picked && value ? releaseDateKey(picked) === releaseDateKey(value) : picked === value;
    if (!isSame) await onSubmit(picked);
  });

  const getDisplayValue = (): string | null => {
    if (!(value && dateValue)) return null;
    return formatReleaseDate(value, triggerVariant === "outline" ? "medium" : dateFormat);
  };
  const formattedDisplay = getDisplayValue();

  const defaultTrigger = (
    <Button
      id={id}
      variant={triggerVariant}
      data-empty={!dateValue}
      className={cn(
        "w-full justify-start",
        triggerVariant === "ghost" && [CELL_TRIGGER_CLASS_NAME, "text-foreground tabular-nums"],
        triggerVariant === "outline" &&
          "data-[empty=true]:text-muted-foreground min-w-0 overflow-hidden text-left font-normal",
        triggerClassName,
      )}
      disabled={disabled}
      aria-label={label && editLabel(formattedDisplay ?? placeholder ?? "Empty", label)}
      aria-describedby={isNamedByOuterLabel ? valueId : undefined}
    >
      {triggerVariant === "outline" && <CalendarIcon data-icon="inline-start" />}
      <span
        id={valueId}
        className={triggerVariant === "outline" ? "min-w-0 flex-1 truncate" : undefined}
        title={triggerVariant === "outline" && value ? formatReleaseDate(value, "long") : undefined}
      >
        {formattedDisplay ?? <EmptyValue placeholder={placeholder} />}
      </span>
    </Button>
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger render={trigger ?? defaultTrigger} />
      <PopoverContent aria-label={label ?? "Choose a date"} className="w-auto p-0" align="start">
        <Calendar
          selected={value?.precision === "day" ? dateValue : undefined}
          onSelect={(day) => pick(releaseDateOnDay(format(day, "yyyy-MM-dd")))}
          onClear={() => pick(null)}
          canClear={Boolean(value)}
          selectedMonth={value?.precision === "month" ? dateValue : undefined}
          onSelectMonth={(firstDay) =>
            pick({ start: format(firstDay, "yyyy-MM-dd"), precision: "month" })
          }
          beside={
            orderId && (
              <ItemReleases
                orderId={orderId}
                value={value}
                dateFormat={dateFormat}
                onSelect={pick}
              />
            )
          }
          defaultMonth={dateValue ?? new Date()}
          autoFocus={!orderId}
        />
      </PopoverContent>
    </Popover>
  );
}
