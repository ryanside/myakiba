import type { CSSProperties } from "react";
import { format } from "date-fns";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { cn } from "@/lib/utils";
import { usd } from "./expenses-panel";

const RANGES = ["This year", "Last year", "All time"] as const;

const SCOPES = ["Collection", "Orders", "Shipping"] as const;

/** What the items of the collection cost, month by month. */
export const COLLECTION_MONTHS = [
  42_654, 51_229, 38_460, 102_431, 42_705, 55_452, 38_414, 76_869, 51_197, 81_115, 55_540, 111_023,
] as const;

/** The year's items and fees together, above the tabs. */
export const SPEND = 931_642;

/** The page's date ranges, on This year. */
export function RangePresets() {
  return (
    <div className="flex w-fit flex-row items-center gap-0.5 rounded-full bg-muted p-0.5">
      {RANGES.map((range) => (
        <span
          key={range}
          data-range
          className={cn(
            "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-full px-3 text-sm font-medium whitespace-nowrap text-muted-foreground",
            range === "This year" && "bg-background text-foreground shadow-xs dark:bg-input",
          )}
        >
          {range}
        </span>
      ))}
    </div>
  );
}

export type Scope = (typeof SCOPES)[number];

export function ScopeTabs({ active }: { readonly active: Scope }) {
  return (
    <div className="inline-flex h-8 w-fit items-center justify-center rounded-full bg-muted p-[3px] text-muted-foreground">
      {SCOPES.map((scope) => (
        <span
          key={scope}
          data-target={`tab-${scope}`}
          className={cn(
            "relative inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-full border border-transparent px-3 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground",
            scope === active && "bg-background text-foreground shadow-sm dark:bg-input",
          )}
        >
          {scope}
        </span>
      ))}
    </div>
  );
}

export function SpendHeadline({
  spend,
  className,
}: {
  readonly spend: number;
  readonly className?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="eyebrow">Spend</div>
      <div className={cn("display text-4xl font-medium tabular-nums", className)}>{usd(spend)}</div>
    </div>
  );
}

function ticksUpTo(max: number): number[] {
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = (Math.ceil((rough / magnitude) * 2) / 2) * magnitude;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

export const monthName = (index: number): string => format(new Date(2000, index), "MMM");

/** One bar for each month of a year. */
export function MonthlyBars({
  months,
  maxLabels,
}: {
  readonly months: readonly number[];
  readonly maxLabels: number;
}) {
  const ticks = ticksUpTo(Math.max(...months));
  const top = ticks.at(-1) ?? 1;
  const every = Math.ceil(months.length / maxLabels);
  return (
    <div className="grid h-full grid-cols-[auto_1fr] grid-rows-[1fr_auto] gap-x-2 gap-y-2 pt-1.5 text-xs text-muted-foreground tabular-nums">
      <div className="flex flex-col-reverse justify-between">
        {ticks.map((tick) => (
          <span key={tick} className="flex h-0 items-center justify-end">
            {formatCurrencyFromMinorUnits(tick, "USD", "en-US", { compact: true })}
          </span>
        ))}
      </div>
      <div className="relative">
        {ticks.map((tick) => (
          <div
            key={tick}
            className="absolute inset-x-0 border-t border-dashed border-border/50"
            style={{ bottom: `${(tick / top) * 100}%` }}
          />
        ))}
        <div className="absolute inset-0 flex items-end [mask-image:linear-gradient(to_bottom,#000_20%,transparent_105%)]">
          {months.map((spend, i) => (
            <div key={monthName(i)} className="flex h-full flex-1 items-end justify-center">
              <div
                data-bar
                data-target={`bar-${i}`}
                className="w-4/5 rounded-t-[2px] bg-(--chart-1)"
                style={{ height: `${(spend / top) * 100}%`, "--i": i } as CSSProperties}
              />
            </div>
          ))}
        </div>
      </div>
      <div />
      <div className="flex">
        {months.map((_, i) => (
          <span key={monthName(i)} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {(months.length - 1 - i) % every === 0 ? monthName(i) : null}
          </span>
        ))}
      </div>
    </div>
  );
}
