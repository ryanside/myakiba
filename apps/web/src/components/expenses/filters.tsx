import type { ReactNode } from "react";
import { endOfYear, format, startOfYear, subYears } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import { FilterResetIcon } from "@hugeicons/core-free-icons";
import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import { Button } from "@/components/ui/button";
import { FieldTrigger } from "@/components/ui/field-trigger";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export const EXPENSE_RANGES = ["this-year", "last-year", "all-time"] as const;
export type ExpenseRange = (typeof EXPENSE_RANGES)[number];

const RANGE_LABELS = {
  "this-year": "This year",
  "last-year": "Last year",
  "all-time": "All time",
} satisfies Record<ExpenseRange, string>;

/** The range's days in the browser's calendar: a whole year, or no bounds for All time. */
export function rangeDates(
  range: ExpenseRange,
  today: Date = new Date(),
): Pick<ExpenseFilters, "dateStart" | "dateEnd"> {
  if (range === "all-time") return {};
  const year = range === "last-year" ? subYears(today, 1) : today;
  return {
    dateStart: format(startOfYear(year), "yyyy-MM-dd"),
    dateEnd: format(endOfYear(year), "yyyy-MM-dd"),
  };
}

export interface ExpensesView {
  readonly range?: Exclude<ExpenseRange, "this-year">;
  readonly shop?: string[];
}

interface ExpensesFiltersProps {
  readonly filters: ExpensesView;
  readonly isLoading: boolean;
  readonly shopOptions: readonly string[];
  readonly onChange: (filters: ExpensesView) => void;
  readonly onClear: () => void;
}

function multiSelectDisplay(items: readonly string[] | undefined, label: string): string {
  if (!items || items.length === 0) return label;
  if (items.length === 1) return items[0] ?? label;
  return `${items.length} selected`;
}

function toggleValue<T extends string>(
  items: readonly T[] | undefined,
  item: T,
  checked: boolean,
): T[] {
  const current = items ?? [];
  return checked ? [...current, item] : current.filter((value) => value !== item);
}

export function ExpensesFilters({
  filters,
  isLoading,
  shopOptions,
  onChange,
  onClear,
}: ExpensesFiltersProps): ReactNode {
  const selectedShops = new Set(filters.shop);
  const hasActiveFilters = Boolean(filters.range || filters.shop?.length);

  const handleRangeChange = (values: string[]): void => {
    const range = EXPENSE_RANGES.find((item) => item === values.at(-1));
    if (!range) return;
    onChange({ ...filters, range: range === "this-year" ? undefined : range });
  };

  let shopOptionsContent: ReactNode;
  if (isLoading) {
    shopOptionsContent = (
      <div className="flex flex-col gap-2 px-2 py-1.5" aria-hidden>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-20" />
      </div>
    );
  } else if (shopOptions.length === 0) {
    shopOptionsContent = (
      <div className="px-2 py-1.5 text-sm text-muted-foreground">No shops yet</div>
    );
  } else {
    shopOptionsContent = shopOptions.map((shop) => (
      <DropdownMenuCheckboxItem
        key={shop}
        className="animate-data-in"
        checked={selectedShops.has(shop)}
        onCheckedChange={(checked) => {
          const nextShop = toggleValue(filters.shop, shop, checked);
          onChange({
            ...filters,
            shop: nextShop.length > 0 ? nextShop : undefined,
          });
        }}
        onSelect={(event) => event.preventDefault()}
      >
        {shop}
      </DropdownMenuCheckboxItem>
    ));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Field className="w-auto">
        <ToggleGroup
          variant="segmented"
          spacing={0.5}
          value={[filters.range ?? "this-year"]}
          onValueChange={handleRangeChange}
          aria-label="Date range"
        >
          {EXPENSE_RANGES.map((range) => (
            <ToggleGroupItem key={range} value={range}>
              {RANGE_LABELS[range]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field className="w-36 shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<FieldTrigger>{multiSelectDisplay(filters.shop, "Shops")}</FieldTrigger>}
          />
          <DropdownMenuContent className="w-(--anchor-width)">
            <ScrollArea className="max-h-56" aria-busy={isLoading}>
              {shopOptionsContent}
            </ScrollArea>
          </DropdownMenuContent>
        </DropdownMenu>
      </Field>
      {hasActiveFilters ? (
        <Button type="button" variant="ghost" onClick={onClear} className="text-muted-foreground">
          <HugeiconsIcon icon={FilterResetIcon} data-icon="inline-start" />
          <span className="max-md:sr-only">Reset Filters</span>
        </Button>
      ) : null}
    </div>
  );
}
