import type { CSSProperties } from "react";
import { format } from "date-fns";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { cn } from "@/lib/utils";
import { usd } from "./expenses-panel";

const RANGES = ["this-year", "last-year", "all-time"] as const;
export type Range = (typeof RANGES)[number];

const RANGE_LABELS = {
  "this-year": "This year",
  "last-year": "Last year",
  "all-time": "All time",
} satisfies Record<Range, string>;

const SCOPES = ["Collection", "Orders", "Shipping"] as const;

const COLLECTION_CENTS_BY_MONTH = [
  25_564, 34_139, 21_370, 59_728, 29_884, 38_459, 25_592, 46_973, 34_107, 55_488, 38_450, 68_271,
  38_427, 42_732, 29_866, 72_591, 34_112, 46_955, 29_917, 59_738, 42_700, 63_984, 42_677, 93_939,
  42_654, 51_229, 38_460, 102_431, 42_705, 55_452, 38_414, 76_869, 51_197, 81_115, 55_540, 111_023,
];

const MONTHS = COLLECTION_CENTS_BY_MONTH.map((spend, index) => ({ index, spend }));

type MonthSpend = (typeof MONTHS)[number];

export const MONTHS_IN = {
  "this-year": MONTHS.slice(24),
  "last-year": MONTHS.slice(12, 24),
  "all-time": MONTHS,
} satisfies Record<Range, readonly MonthSpend[]>;

export const SPEND_IN = {
  "this-year": 931_642,
  "last-year": 745_219,
  "all-time": 2_272_827,
} satisfies Record<Range, number>;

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

export function MonthlyBars({
  months,
  byYear = false,
  maxLabels,
  now,
}: {
  readonly months: readonly MonthSpend[];
  readonly byYear?: boolean;
  readonly maxLabels: number;
  readonly now: Date;
}) {
  const firstYear = now.getFullYear() - 2;
  const oneYear = new Set(months.map((m) => Math.floor(m.index / 12))).size <= 1;
  const bars = byYear
    ? [...Map.groupBy(months, (m) => Math.floor(m.index / 12))].map(([year, inYear]) => ({
        key: year,
        spend: inYear.reduce((sum, m) => sum + m.spend, 0),
        label: String(firstYear + year),
      }))
    : months.map((m) => ({
        key: m.index,
        spend: m.spend,
        label: format(
          new Date(firstYear + Math.floor(m.index / 12), m.index % 12),
          oneYear ? "MMM" : "MMM yy",
        ),
      }));
  const ticks = ticksUpTo(Math.max(...bars.map((bar) => bar.spend)));
  const top = ticks.at(-1) ?? 1;
  const every = Math.ceil(bars.length / maxLabels);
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
          {bars.map((bar, i) => (
            <div key={bar.key} className="flex h-full flex-1 items-end justify-center">
              <div
                data-bar
                className={cn("w-4/5 rounded-t-[2px] bg-(--chart-1)", byYear && "max-w-16")}
                style={{ height: `${(bar.spend / top) * 100}%`, "--i": i } as CSSProperties}
              />
            </div>
          ))}
        </div>
      </div>
      <div />
      <div className="flex" data-by-year={byYear || undefined}>
        {bars.map((bar, i) => (
          <span key={bar.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {(bars.length - 1 - i) % every === 0 ? bar.label : null}
          </span>
        ))}
      </div>
    </div>
  );
}
