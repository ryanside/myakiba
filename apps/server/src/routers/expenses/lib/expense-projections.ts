import {
  differenceInCalendarMonths,
  eachMonthOfInterval,
  format,
  isAfter,
  parseISO,
} from "date-fns";
import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import type {
  CollectionCategoryRow,
  CollectionSummaryRow,
  MonthRow,
  OrderTotalRow,
  ShippingMethodTotalRow,
  SpendRow,
  UnpaidCostsRow,
} from "./expense-queries";

type ExpensesAnswer<Kpis, Part> = {
  readonly headline: SpendRow;
  readonly summary: { readonly spend: number };
  readonly kpis: Kpis;
  readonly breakdown: (Part & { readonly percentage: number })[];
  readonly months: MonthRow[];
};

const LONGEST_PLAUSIBLE_MONTHS = 200 * 12;

function fillMonths(filters: ExpenseFilters, rows: readonly MonthRow[]): MonthRow[] {
  const byMonth = new Map(rows.map((row) => [row.month, row.spend]));
  const first = filters.dateStart ?? (rows[0] ? `${rows[0].month}-01` : undefined);
  const last = filters.dateEnd ?? (rows.at(-1) ? `${rows.at(-1)?.month}-01` : undefined);
  if (!first || !last) return [...rows];
  const start = parseISO(first);
  const end = parseISO(last);
  const tooLong = differenceInCalendarMonths(end, start) >= LONGEST_PLAUSIBLE_MONTHS;
  if (isAfter(start, end) || tooLong) return [...rows];

  return eachMonthOfInterval({ start, end }).map((date) => {
    const month = format(date, "yyyy-MM");
    return { month, spend: byMonth.get(month) ?? 0 };
  });
}

export function projectCollectionDashboard({
  filters,
  spend,
  summary,
  categories,
  months,
}: {
  filters: ExpenseFilters;
  spend: SpendRow;
  summary: CollectionSummaryRow;
  categories: readonly CollectionCategoryRow[];
  months: readonly MonthRow[];
}): ExpensesAnswer<
  { itemCount: number; averageItemCost: number; shopCount: number },
  CollectionCategoryRow
> {
  const categorizedItemCount = categories.reduce((total, category) => total + category.count, 0);
  return {
    headline: spend,
    summary: { spend: summary.spend },
    kpis: {
      itemCount: summary.itemCount,
      averageItemCost:
        summary.paidItemCount > 0 ? Math.round(summary.spend / summary.paidItemCount) : 0,
      shopCount: summary.shopCount,
    },
    breakdown: categories.map((category) => ({
      ...category,
      percentage: categorizedItemCount > 0 ? (category.count / categorizedItemCount) * 100 : 0,
    })),
    months: fillMonths(filters, months),
  };
}

export function projectOrdersDashboard({
  filters,
  spend,
  total,
  months,
  unpaid,
}: {
  filters: ExpenseFilters;
  spend: SpendRow;
  total: OrderTotalRow;
  months: readonly MonthRow[];
  unpaid: UnpaidCostsRow;
}): ExpensesAnswer<
  UnpaidCostsRow & Pick<OrderTotalRow, "paidOrderCount" | "orderItemCount">,
  {
    key: "orderItems" | "shipping" | "taxes" | "duties" | "tariffs" | "misc";
    label: string;
    value: number;
  }
> {
  const breakdownValues = [
    { key: "orderItems", label: "Order Items", value: total.orderItemSpend },
    { key: "shipping", label: "Shipping", value: total.shippingSpend },
    { key: "taxes", label: "Taxes", value: total.taxesSpend },
    { key: "duties", label: "Duties", value: total.dutiesSpend },
    { key: "tariffs", label: "Tariffs", value: total.tariffsSpend },
    { key: "misc", label: "Misc", value: total.miscSpend },
  ] as const;

  return {
    headline: spend,
    summary: { spend: total.orderSpend },
    kpis: {
      paidOrderCount: total.paidOrderCount,
      orderItemCount: total.orderItemCount,
      unpaidOrderCount: unpaid.unpaidOrderCount,
      unpaidCosts: unpaid.unpaidCosts,
    },
    breakdown: breakdownValues
      .filter((entry) => entry.value > 0)
      .map((entry) => ({
        ...entry,
        percentage: total.orderSpend > 0 ? (entry.value / total.orderSpend) * 100 : 0,
      })),
    months: fillMonths(filters, months),
  };
}

export function projectShippingDashboard({
  filters,
  spend,
  methodTotals,
  months,
}: {
  filters: ExpenseFilters;
  spend: SpendRow;
  methodTotals: readonly ShippingMethodTotalRow[];
  months: readonly MonthRow[];
}): ExpensesAnswer<
  { chargedOrderCount: number; freeOrderCount: number; averageShipping: number },
  Pick<ShippingMethodTotalRow, "orderCount"> & {
    method: ShippingMethodTotalRow["shippingMethod"];
    spend: number;
    averageShipping: number;
  }
> {
  const shippingSpend = methodTotals.reduce((sum, row) => sum + row.shippingSpend, 0);
  const paidOrderCount = methodTotals.reduce((sum, row) => sum + row.orderCount, 0);
  const chargedOrderCount = methodTotals.reduce((sum, row) => sum + row.chargedOrderCount, 0);
  const freeOrderCount = methodTotals.reduce((sum, row) => sum + row.freeOrderCount, 0);
  const nonzeroMethods = methodTotals
    .filter((row) => row.shippingSpend > 0)
    .toSorted((left, right) => right.shippingSpend - left.shippingSpend);

  return {
    headline: spend,
    summary: { spend: shippingSpend },
    kpis: {
      chargedOrderCount,
      freeOrderCount,
      averageShipping: paidOrderCount > 0 ? Math.round(shippingSpend / paidOrderCount) : 0,
    },
    breakdown: nonzeroMethods.map((row) => ({
      method: row.shippingMethod,
      spend: row.shippingSpend,
      percentage: shippingSpend > 0 ? (row.shippingSpend / shippingSpend) * 100 : 0,
      orderCount: row.orderCount,
      averageShipping: Math.round(row.shippingSpend / row.orderCount),
    })),
    months: fillMonths(filters, months),
  };
}
