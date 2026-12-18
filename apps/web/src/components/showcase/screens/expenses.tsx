import { HugeiconsIcon } from "@hugeicons/react";
import { buttonVariants } from "@/components/ui/button";
import { DisclosureIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { DATA_LAYER, usd } from "./expenses-panel";
import {
  MONTHS_IN,
  MonthlyBars,
  RangePresets,
  ScopeTabs,
  SPEND_IN,
  SpendHeadline,
} from "./expenses-parts";
import { ShopsAndCategories } from "./expenses-shops";

/** Pictures the screen shows. */
export const images: readonly string[] = [];

const RANGE = "all-time";

const COLLECTION_SPEND = MONTHS_IN[RANGE].reduce((sum, month) => sum + month.spend, 0);
const ITEM_COUNT = 237;

const KPIS = [
  { title: "Collection Spend", value: usd(COLLECTION_SPEND) },
  { title: "Collection Items", value: String(ITEM_COUNT) },
  { title: "Average Item Cost", value: usd(Math.round(COLLECTION_SPEND / ITEM_COUNT)) },
  { title: "Shops", value: "20" },
] as const;

function Filters() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RangePresets active={RANGE} />
      <div className="flex w-36 shrink-0 flex-col">
        <span className={cn(buttonVariants({ variant: "outline" }), "w-full justify-between")}>
          Shops
          <HugeiconsIcon icon={DisclosureIcon} data-icon="inline-end" />
        </span>
      </div>
    </div>
  );
}

function KpiStrip() {
  return (
    <div className="relative -mx-3 flex flex-col">
      <div className="relative flex grow gap-10 overflow-hidden rounded-2xl p-3 pt-0">
        {KPIS.map((kpi) => (
          <div key={kpi.title} className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">{kpi.title}</p>
            <p className={cn("text-base font-medium tabular-nums", DATA_LAYER)}>
              <span>{kpi.value}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The page the app shows at /expenses, under the app frame. */
export function Screen({ now }: { readonly now: Date }) {
  return (
    <div className="mx-auto flex max-w-[88rem] flex-col gap-8">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <h1 className="page-title min-w-0 break-words">Expenses</h1>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <Filters />
        <SpendHeadline spend={SPEND_IN[RANGE]} className={DATA_LAYER} />
      </div>
      <div className="flex flex-col gap-4 text-sm">
        <ScopeTabs />
        <KpiStrip />
        <div className="relative -mx-3 flex h-[280px] flex-col">
          <div className={cn("relative grow overflow-hidden rounded-2xl p-3", DATA_LAYER)}>
            <MonthlyBars months={MONTHS_IN[RANGE]} byYear maxLabels={18} now={now} />
          </div>
        </div>
        <ShopsAndCategories />
      </div>
    </div>
  );
}
