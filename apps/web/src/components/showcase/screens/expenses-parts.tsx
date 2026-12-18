import type { CSSProperties } from "react";
import { format } from "date-fns";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { cn } from "@/lib/utils";
import { usd } from "./expenses-panel";

// The Expenses page's controls and its monthly Spend chart, drawn by hand for
// the homepage's Expenses screen and Expenses demo, so the two cannot differ.

const RANGES = ["this-year", "last-year", "all-time"] as const;
export type Range = (typeof RANGES)[number];

const RANGE_LABELS = {
  "this-year": "This year",
  "last-year": "Last year",
  "all-time": "All time",
} satisfies Record<Range, string>;

const SCOPES = ["Collection", "Orders", "Shipping"] as const;

// Collection Spend per month in cents, from January two years back to this December
const COLLECTION_SPEND = [
  25_564, 34_139, 21_370, 59_728, 29_884, 38_459, 25_592, 46_973, 34_107, 55_488, 38_450, 68_271,
  38_427, 42_732, 29_866, 72_591, 34_112, 46_955, 29_917, 59_738, 42_700, 63_984, 42_677, 93_939,
  42_654, 51_229, 38_460, 102_431, 42_705, 55_452, 38_414, 76_869, 51_197, 81_115, 55_540, 111_023,
];

const MONTHS = COLLECTION_SPEND.map((spend, index) => ({ index, spend }));

type MonthSpend = (typeof MONTHS)[number];

export const MONTHS_IN = {
  "this-year": MONTHS.slice(24),
  "last-year": MONTHS.slice(12, 24),
  "all-time": MONTHS,
} satisfies Record<Range, readonly MonthSpend[]>;

/** Spend in cents: every Paid Order's Order Total and every item outside an Order, so above Collection Spend. */
export const SPEND_IN = {
  "this-year": 931_642,
  "last-year": 745_219,
  "all-time": 2_272_827,
} satisfies Record<Range, number>;

/** The date range presets, as the app's segmented ToggleGroup draws them. */
export function RangePresets({ active }: { readonly active: Range }) {
  return (
    <div className="flex w-fit flex-row items-center gap-0.5 rounded-full bg-muted p-0.5">
      {RANGES.map((range) => (
        <span
          key={range}
          data-target={range}
          className={cn(
            "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-full px-3 text-sm font-medium whitespace-nowrap text-muted-foreground",
            range === active && "bg-background text-foreground shadow-xs dark:bg-input",
          )}
        >
          {RANGE_LABELS[range]}
        </span>
      ))}
    </div>
  );
}

/** The Expense Scope tabs, as the app's TabsList draws them, with Collection on. */
export function ScopeTabs() {
  return (
    <div className="inline-flex h-8 w-fit items-center justify-center rounded-full bg-muted p-[3px] text-muted-foreground">
      {SCOPES.map((scope) => (
        <span
          key={scope}
          className={cn(
            "relative inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-full border border-transparent px-3 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground",
            scope === "Collection" && "bg-background text-foreground shadow-sm dark:bg-input",
          )}
        >
          {scope}
        </span>
      ))}
    </div>
  );
}

/** The page's one Spend headline. */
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

// Recharts' nice ticks for a zero-based axis of five ticks
function ticksUpTo(max: number): number[] {
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = (Math.ceil((rough / magnitude) * 2) / 2) * magnitude;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

/**
 * The page's monthly Spend bar chart: dashed grid, compact currency ticks,
 * month labels ("Jan", or "Jan 24" over several years) and bars that fade
 * toward the axis. `labels` caps how many month labels fit; the last month
 * always keeps its label. Each bar carries data-bar and its index as --i.
 */
export function MonthlyBars({
  months,
  labels,
}: {
  readonly months: readonly MonthSpend[];
  readonly labels: number;
}) {
  const ticks = ticksUpTo(Math.max(...months.map((m) => m.spend)));
  const top = ticks.at(-1) ?? 1;
  const oneYear = new Set(months.map((m) => Math.floor(m.index / 12))).size <= 1;
  const firstYear = new Date().getFullYear() - 2;
  const every = Math.ceil(months.length / labels);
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
        <div className="absolute inset-0 flex items-end [mask-image:linear-gradient(to_bottom,#000_20%,transparent_90%)]">
          {months.map((m, i) => (
            <div key={m.index} className="flex h-full flex-1 items-end justify-center">
              <div
                data-bar
                className="w-4/5 rounded-t-[2px] bg-(--chart-1)"
                style={{ height: `${(m.spend / top) * 100}%`, "--i": i } as CSSProperties}
              />
            </div>
          ))}
        </div>
      </div>
      <div />
      <div className="flex">
        {months.map((m, i) => (
          <span key={m.index} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {(months.length - 1 - i) % every === 0
              ? format(
                  new Date(firstYear + Math.floor(m.index / 12), m.index % 12),
                  oneYear ? "MMM" : "MMM yy",
                )
              : null}
          </span>
        ))}
      </div>
    </div>
  );
}
