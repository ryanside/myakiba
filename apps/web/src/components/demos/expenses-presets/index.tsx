import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout, Point } from "@/components/stageshow/kit";
import { Panel, usd } from "@/components/showcase/screens/expenses-panel";
import {
  COLLECTION_MONTHS,
  monthName,
  MonthlyBars,
  RangePresets,
  ScopeTabs,
  SPEND,
  SpendHeadline,
} from "@/components/showcase/screens/expenses-parts";
import type { Scope } from "@/components/showcase/screens/expenses-parts";
import {
  CategoryPanel,
  ITEM_COUNT,
  ShopsPanel,
  ShopsTable,
} from "@/components/showcase/screens/expenses-shops";
import { buttonVariants } from "@/components/ui/button";
import { DisclosureIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { DemoProps } from "../demo-props";
import { useHalfStage } from "../use-half-stage";
import "./expenses-presets.css";

// The Expenses page. The pointer reads a month off the chart, opens the Orders
// tab, where Unpaid Costs stands, and scrolls to its shops and cost types.

type S = {
  readonly scope: Exclude<Scope, "Shipping">;
  readonly bar: number | null;
  readonly scroll: number;
};

const COLLECTION_SPEND = COLLECTION_MONTHS.reduce((sum, spend) => sum + spend, 0);

// What the orders' items and fees come to: with the items bought outside an
// order, they add up to the Spend above the tabs.
const COSTS = [
  { label: "Order Items", cents: 672_829, color: "var(--mk-cost-1)" },
  { label: "Shipping", cents: 121_240, color: "var(--chart-2)" },
  { label: "Taxes", cents: 28_413, color: "var(--chart-3)" },
  { label: "Duties", cents: 16_350, color: "var(--chart-4)" },
  { label: "Tariffs", cents: 14_800, color: "var(--chart-5)" },
  { label: "Miscellaneous", cents: 3750, color: "var(--chart-6)" },
] as const;
const ORDER_SPEND = COSTS.reduce((sum, cost) => sum + cost.cents, 0);

const MONTHS = {
  Collection: COLLECTION_MONTHS,
  Orders: COLLECTION_MONTHS.map((spend) => Math.round((spend * ORDER_SPEND) / COLLECTION_SPEND)),
} as const;

const KPIS = {
  Collection: [
    ["Collection Spend", usd(COLLECTION_SPEND)],
    ["Collection Items", String(ITEM_COUNT)],
    ["Average Item Cost", usd(Math.round(COLLECTION_SPEND / ITEM_COUNT))],
    ["Shops", "12"],
  ],
  Orders: [
    ["Order Spend", usd(ORDER_SPEND)],
    ["Paid Orders", "42"],
    ["Order Items", "88"],
    ["Unpaid Orders", "4"],
    ["Unpaid Costs", "$1,126.40"],
  ],
} as const satisfies Record<S["scope"], readonly (readonly [string, string])[]>;

const ORDER_SHOPS = [
  { shop: "AmiAmi", spend: 381_244, orders: 14, items: 33, fees: 62_010 },
  { shop: "HobbyLink Japan", spend: 96_218, orders: 5, items: 11, fees: 11_892 },
  { shop: "Plaza Japan", spend: 77_135, orders: 3, items: 6, fees: 9995 },
  { shop: "Solaris Japan", spend: 68_890, orders: 3, items: 7, fees: 8675 },
  { shop: "Good Smile Online", spend: 59_840, orders: 3, items: 6, fees: 7120 },
  { shop: "Nin-Nin-Game", spend: 45_215, orders: 2, items: 5, fees: 6045 },
] as const;

const REST = {
  wide: { x: 720, y: 150 },
  compact: { x: 300, y: 104 },
} as const satisfies Record<Layout, Point>;

const PHONE = { width: 358, height: 350 };
const SCROLL = 296;
const FIRST = 3;
const SECOND = 11;

const initial: S = { scope: "Collection", bar: null, scroll: 0 };
const poster: S = { scope: "Orders", bar: null, scroll: 0 };

export async function script(a: Act<S>): Promise<void> {
  await a.wait(1100);
  if (a.layout === "wide") {
    a.mark("read");
    for (const bar of [FIRST, SECOND]) {
      await a.moveCursor({ at: `bar-${bar}`, x: 0.5, y: 0.45 }, { duration: 800 });
      a.put({ bar });
      await a.wait(900);
    }
  }
  a.put({ bar: null });
  a.mark("orders");
  await a.moveCursor({ at: "tab-Orders", x: 0.6, y: 0.62 }, { duration: 800 });
  await a.wait(140);
  await a.click();
  a.put({ scope: "Orders" });
  await a.wait(2200);
  if (a.layout === "wide") {
    await a.moveCursor({ x: 560, y: 420 }, { duration: 620 });
    a.mark("scroll");
    a.put({ scroll: SCROLL });
    await a.wait(3400);
    a.put({ scroll: 0 });
    await a.wait(900);
  }
  a.mark("back");
  await a.moveCursor({ at: "tab-Collection", x: 0.6, y: 0.62 }, { duration: 700 });
  await a.wait(140);
  await a.click();
  a.put({ scope: "Collection" });
  await a.wait(500);
  await a.moveCursor(REST[a.layout], { duration: 700 });
  await a.wait(1200);
}

/** A narrow window has room for the first total and the last two. */
function Kpis({ scope, wide }: { readonly scope: S["scope"]; readonly wide: boolean }): ReactNode {
  const totals = KPIS[scope];
  const shown = wide ? totals : totals.filter((_, i) => i === 0 || i > totals.length - 3);
  return (
    <div className={cn("flex", wide ? "gap-10" : "justify-between gap-4")}>
      {shown.map(([title, value]) => (
        <div key={title} className={cn("flex min-w-0 flex-col gap-0.5", wide && "flex-1")}>
          <div className="text-xs whitespace-nowrap text-muted-foreground">{title}</div>
          <div className="animate-data-in text-base font-medium tabular-nums">{value}</div>
        </div>
      ))}
    </div>
  );
}

const ORDER_COLUMNS = [
  { label: "Shop", size: 132, numeric: false },
  { label: "Spend", size: 96, numeric: true },
  { label: "Share", size: 72, numeric: true },
  { label: "Orders", size: 64, numeric: true },
  { label: "Average Order", size: 104, numeric: true },
  { label: "Order Items", size: 88, numeric: true },
  { label: "Fees", size: 88, numeric: true },
];

function OrderShops(): ReactNode {
  return (
    <ShopsTable
      columns={ORDER_COLUMNS}
      rows={ORDER_SHOPS.map((row) => [
        row.shop,
        usd(row.spend),
        `${((row.spend / ORDER_SPEND) * 100).toFixed(1)}%`,
        String(row.orders),
        usd(Math.round(row.spend / row.orders)),
        String(row.items),
        usd(row.fees),
      ])}
    />
  );
}

function CostTypes(): ReactNode {
  return (
    <Panel title="Spend by cost type" panelClassName="flex flex-col gap-3">
      <div className="flex h-2.5 w-full overflow-hidden rounded-sm">
        {COSTS.map(({ label, cents, color }) => (
          <div
            key={label}
            style={{ width: `${Math.max(3, (cents / ORDER_SPEND) * 100)}%`, background: color }}
          />
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        {COSTS.map(({ label, cents, color }) => (
          <div key={label} className="flex items-center gap-2.5 py-1">
            <div className="h-4 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
            <span className="text-sm">{label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {((cents / ORDER_SPEND) * 100).toFixed(1)}%
            </span>
            <span className="ml-auto text-sm font-medium tabular-nums">{usd(cents)}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function ExpensesPresetsDemo({ theme }: DemoProps) {
  const { half, compact } = useHalfStage(PHONE);
  return (
    <Stage<S>
      width={960}
      height={560}
      compact={compact}
      theme={theme}
      play="loop"
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST }}
      className={cn("look-myakiba mk-expenses-presets", half && "mk-expenses-presets-half")}
    >
      {(s, rect, layout) => {
        const wide = layout === "wide";
        const months = MONTHS[s.scope];
        const shown = s.bar ?? FIRST;
        const bar = rect(`bar-${shown}`);
        return (
          <>
            <Window className="mk-expenses-presets-win">
              <div className="mk-expenses-presets-view">
                <div
                  className="mk-expenses-presets-body flex flex-col bg-background text-sm text-foreground"
                  style={{ transform: `translateY(${-s.scroll}px)` }}
                >
                  {wide ? (
                    <>
                      <div className="text-xl font-medium tracking-tight">Expenses</div>
                      <div className="mt-4 flex items-center gap-2">
                        <RangePresets />
                        <span
                          className={cn(
                            buttonVariants({ variant: "outline" }),
                            "w-36 justify-between",
                          )}
                        >
                          Shops
                          <HugeiconsIcon icon={DisclosureIcon} data-icon="inline-end" />
                        </span>
                      </div>
                    </>
                  ) : (
                    <RangePresets />
                  )}
                  <SpendHeadline spend={SPEND} className={wide ? "" : "text-3xl"} />
                  <ScopeTabs active={s.scope} />
                  <Kpis key={s.scope} scope={s.scope} wide={wide} />
                  <div className="mk-expenses-presets-chart">
                    <MonthlyBars key={s.scope} months={months} maxLabels={wide ? 12 : 6} />
                  </div>
                  {wide ? (
                    <div className="grid grid-cols-3 items-start gap-x-10">
                      <div className="col-span-2 min-w-0">
                        {s.scope === "Orders" ? <OrderShops /> : <ShopsPanel />}
                      </div>
                      {s.scope === "Orders" ? <CostTypes /> : <CategoryPanel />}
                    </div>
                  ) : null}
                </div>
              </div>
            </Window>
            <div
              className="mk-expenses-presets-tip"
              data-show={s.bar !== null || undefined}
              style={{ left: bar.x + bar.width / 2, top: Math.max(300, bar.y + 24) }}
            >
              <span className="font-medium">
                {monthName(shown)} {new Date().getFullYear()}
              </span>
              <span className="tabular-nums">{usd(months[shown] ?? 0)}</span>
            </div>
          </>
        );
      }}
    </Stage>
  );
}
