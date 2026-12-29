import { useMemo } from "react";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Skeleton } from "@/components/ui/skeleton";
import type { ShopBreakdownEntry } from "@/queries/dashboard";
import type { Currency } from "@myakiba/contracts/shared/types";
import { BreakdownChart } from "@/components/breakdown-chart";
import { CHART_COLORS } from "@/lib/chart-colors";
import { shopName } from "@/lib/shop-name";

interface ShopBreakdownProps {
  readonly data: readonly ShopBreakdownEntry[];
  readonly currency: Currency;
  readonly locale: string;
  readonly isLoading?: boolean;
}

export function ShopBreakdown({
  data,
  currency,
  locale,
  isLoading,
}: ShopBreakdownProps): React.ReactNode {
  const { totalOrders, entries } = useMemo(() => {
    const totalOrderCount = data.reduce((acc, s) => acc + s.orderCount, 0);
    return {
      totalOrders: totalOrderCount,
      entries: data.map((s, i) => ({
        ...s,
        id: s.shopName,
        label: shopName(s.shopName),
        color: CHART_COLORS[i % 6] ?? CHART_COLORS[0],
        percentage: totalOrderCount > 0 ? (s.orderCount / totalOrderCount) * 100 : 0,
        detail: `${s.orderCount} ${s.orderCount === 1 ? "order" : "orders"}`,
      })),
    };
  }, [data]);

  const shopCount = data.filter((s) => s.shopName !== "").length;

  return (
    <Frame className="min-h-[320px]">
      <FrameHeader>
        {isLoading ? (
          <Skeleton className="h-4 my-1 w-32" />
        ) : (
          <FrameTitle className="animate-data-in text-base font-medium tabular-nums">
            {totalOrders} {totalOrders === 1 ? "order" : "orders"}
            {shopCount > 0 && ` across ${shopCount} ${shopCount === 1 ? "shop" : "shops"}`}
          </FrameTitle>
        )}
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <BreakdownChart
          data={entries}
          isLoading={Boolean(isLoading)}
          emptyMessage="No orders this month"
          variant="scrollable"
        >
          {({ item, rowProps, markerProps }) => (
            <div {...rowProps}>
              <div {...markerProps} />
              <span className="text-sm text-foreground truncate">{item.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                {item.orderCount}
              </span>
              <span className="ml-auto text-sm tabular-nums font-medium shrink-0">
                {formatCurrencyFromMinorUnits(item.totalAmount, currency, locale)}
              </span>
            </div>
          )}
        </BreakdownChart>
      </FramePanel>
    </Frame>
  );
}
