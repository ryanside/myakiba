import type { ReactElement } from "react";
import { useId, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Calendar01Icon from "@hugeicons/core-free-icons/Calendar01Icon";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseDateOnly } from "@myakiba/utils/date-only";
import { formatReleaseDate } from "@/lib/date-display";
import { releaseDateKey, releaseDateOnDay } from "@myakiba/contracts/shared/release-date";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { useRead } from "@/data/client";
import { orders } from "@/data/resources/orders";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import type { OrderItemRelease } from "@/queries/orders";
import { addMonths, format, parseISO, startOfMonth } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { editLabel } from "@/hooks/use-inline-edit";
import type { Saving } from "@/data/client";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";
import { shownMessageOf } from "@/data/api";
import { useToday } from "@/hooks/use-today";

interface PopoverReleaseDateCellProps {
  readonly id?: string;
  readonly label?: string;
  readonly value: ReleaseDate | null;
  readonly dateFormat?: DateFormat;
  readonly onSubmit: (newValue: ReleaseDate | null) => Saving;
  readonly disabled?: boolean;
  readonly trigger?: ReactElement;
  readonly triggerVariant?: "ghost" | "outline";
  readonly triggerClassName?: string;
  readonly placeholder?: string;
  readonly orderId?: string;
  readonly offerMonths?: boolean;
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

const CLEAR_VALUE = "__clear__";

function ReleaseSelect({
  orderId,
  value,
  dateFormat,
  onSelect,
}: {
  readonly orderId: string;
  readonly value: ReleaseDate | null;
  readonly dateFormat: DateFormat;
  readonly onSelect: (date: ReleaseDate | null) => void;
}) {
  const {
    data: releases,
    isLoading,
    isLoadingError,
    error,
  } = useRead(orders.itemReleases, orderId);

  const itemReleaseDates = useMemo(() => (releases ? groupReleases(releases) : []), [releases]);

  if (isLoading) {
    return (
      <div className="border-b p-2">
        <Skeleton className="h-7 w-full rounded-[min(var(--radius-md),10px)]" />
      </div>
    );
  }

  if (isLoadingError) {
    return (
      <div className="border-b p-2">
        <p className="text-destructive flex h-7 items-center text-xs">{shownMessageOf(error)}</p>
      </div>
    );
  }

  if (itemReleaseDates.length === 0) return null;

  const selectItems = itemReleaseDates.map((r) => ({
    label: formatReleaseDate(r.date, dateFormat),
    value: r.key,
  }));

  const valueKey = value ? releaseDateKey(value) : null;
  const matchedValue = selectItems.some((i) => i.value === valueKey) ? valueKey : null;

  return (
    <div className="border-b p-2">
      <Select
        value={matchedValue}
        onValueChange={(val) => {
          if (val === CLEAR_VALUE) {
            onSelect(null);
            return;
          }
          const picked = itemReleaseDates.find((release) => release.key === val);
          if (picked) onSelect(picked.date);
        }}
        items={selectItems}
      >
        <SelectTrigger size="sm" className="w-full" aria-label="From item release">
          <SelectValue placeholder="From item release" />
        </SelectTrigger>
        <SelectContent align="start">
          <SelectGroup>
            {value && (
              <SelectItem value={CLEAR_VALUE} className="text-muted-foreground">
                Clear
              </SelectItem>
            )}
            {itemReleaseDates.map((release) => (
              <SelectItem key={release.key} value={release.key}>
                <div className="flex items-center gap-2">
                  {release.image && (
                    <img
                      src={release.image}
                      alt=""
                      className="size-5 shrink-0 rounded object-cover object-top"
                    />
                  )}
                  {formatReleaseDate(release.date, dateFormat)}
                </div>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

const MONTHS_OFFERED = 12;

function MonthSelect({
  value,
  onSelect,
}: {
  readonly value: ReleaseDate | null;
  readonly onSelect: (date: ReleaseDate) => void;
}) {
  const thisMonth = startOfMonth(parseISO(useToday()));
  const months = Array.from({ length: MONTHS_OFFERED }, (_, offset): ReleaseDate => ({
    start: format(addMonths(thisMonth, offset), "yyyy-MM-dd"),
    precision: "month",
  }));
  const items = months.map((month) => ({ label: formatReleaseDate(month), value: month.start }));
  const selected =
    value?.precision === "month" && items.some((item) => item.value === value.start)
      ? value.start
      : null;

  return (
    <div className="border-b p-2">
      <Select
        value={selected}
        onValueChange={(start) => {
          const picked = months.find((month) => month.start === start);
          if (picked) onSelect(picked);
        }}
        items={items}
      >
        <SelectTrigger size="sm" className="w-full" aria-label="Month">
          <SelectValue placeholder="Month" />
        </SelectTrigger>
        <SelectContent align="start">
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

export function PopoverReleaseDateCell({
  id,
  label,
  value,
  dateFormat = "MM/DD/YYYY",
  onSubmit,
  disabled = false,
  trigger,
  triggerVariant = "ghost",
  triggerClassName,
  placeholder,
  orderId,
  offerMonths = false,
}: PopoverReleaseDateCellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const valueId = useId();
  const dateValue = value ? parseDateOnly(value.start) : undefined;

  const handleSelect = async (date: Date | undefined): Promise<void> => {
    // The popup still takes a press while it fades out, and a second one on a day clears it.
    if (!isOpen) return;
    setIsOpen(false);
    await onSubmit(releaseDateOnDay(date ? format(date, "yyyy-MM-dd") : null));
  };

  const handleReleaseSelect = async (picked: ReleaseDate | null): Promise<void> => {
    if (!isOpen) return;
    setIsOpen(false);
    await onSubmit(picked);
  };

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
        triggerVariant === "ghost" && [CELL_TRIGGER_CLASS_NAME, "text-foreground"],
        triggerVariant === "outline" &&
          "data-[empty=true]:text-muted-foreground min-w-0 overflow-hidden text-left font-normal",
        triggerClassName,
      )}
      disabled={disabled}
      aria-label={label && editLabel(formattedDisplay ?? placeholder ?? "Empty", label)}
      aria-describedby={id ? valueId : undefined}
    >
      {triggerVariant === "outline" && (
        <HugeiconsIcon icon={Calendar01Icon} data-icon="inline-start" />
      )}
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
        {orderId && (
          <ReleaseSelect
            orderId={orderId}
            value={value}
            dateFormat={dateFormat}
            onSelect={handleReleaseSelect}
          />
        )}
        {offerMonths && <MonthSelect value={value} onSelect={handleReleaseSelect} />}
        <Calendar
          selected={value?.precision === "day" ? dateValue : undefined}
          onSelect={handleSelect}
          defaultMonth={dateValue ?? new Date()}
          autoFocus={!orderId}
        />
      </PopoverContent>
    </Popover>
  );
}
