import { and, eq, ne } from "drizzle-orm";
import { collection, order } from "@myakiba/db/schema/figure";
import { Result } from "better-result";
import { query } from "@/domain/kernel";
import type { ExpenseFilters, ExpenseShopFilters } from "./model";
import {
  projectCollectionDashboard,
  projectOrdersDashboard,
  projectShippingDashboard,
} from "./lib/expense-projections";
import {
  EMPTY_ORDER_TOTAL,
  getCollectionCategoryRows,
  getCollectionSummary,
  getOrderMonths,
  getOrderTotals,
  getOwnedItemMonths,
  getShippingMethodTotals,
  getShippingMonths,
  getSpend,
  getUnpaidCosts,
} from "./lib/expense-queries";
import { getScopedShopRows, loadScopedShopExpansion } from "./lib/shop-aggregates";

export const Expenses = {
  filterOptions: query(
    { action: "get_expense_filter_options", failure: "Failed to get expense filter options" },
    async (scope) => {
      const userId = scope.viewer.userId;
      const [collectionShops, orderShops] = await Promise.all([
        scope.tx
          .select({ shop: collection.shop })
          .from(collection)
          .where(
            and(
              eq(collection.userId, userId),
              eq(collection.status, "Owned"),
              ne(collection.shop, ""),
            ),
          )
          .groupBy(collection.shop),
        scope.tx
          .select({ shop: order.shop })
          .from(order)
          .where(and(eq(order.userId, userId), ne(order.shop, "")))
          .groupBy(order.shop),
      ]);
      const shopOptions = [
        ...new Set([...collectionShops, ...orderShops].map(({ shop }) => shop)),
      ].toSorted((left, right) => left.localeCompare(right));

      return Result.ok({ shopOptions });
    },
  ),

  collection: query(
    {
      action: "get_expenses_collection",
      failure: "Failed to get collection expenses",
      snapshot: true,
    },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, summary, categories, months] = await Promise.all([
        getSpend(scope.tx, userId, filters),
        getCollectionSummary(scope.tx, userId, filters),
        getCollectionCategoryRows(scope.tx, userId, filters),
        getOwnedItemMonths(scope.tx, userId, filters),
      ]);

      return Result.ok(projectCollectionDashboard({ filters, spend, summary, categories, months }));
    },
  ),

  shops: query(
    { action: "get_expenses_shops", failure: "Failed to get expense shops" },
    async (scope, filters: ExpenseShopFilters) => {
      scope.log.set({ query: filters });
      return Result.ok(await getScopedShopRows(scope.tx, scope.viewer.userId, filters));
    },
  ),

  orders: query(
    { action: "get_expenses_orders", failure: "Failed to get order expenses", snapshot: true },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, totals, months, unpaid] = await Promise.all([
        getSpend(scope.tx, userId, filters),
        getOrderTotals(scope.tx, userId, filters),
        getOrderMonths(scope.tx, userId, filters),
        getUnpaidCosts(scope.tx, userId, filters.shop),
      ]);

      return Result.ok(
        projectOrdersDashboard({
          filters,
          spend,
          total: totals[0] ?? EMPTY_ORDER_TOTAL,
          months,
          unpaid,
        }),
      );
    },
  ),

  shipping: query(
    { action: "get_expenses_shipping", failure: "Failed to get expenses shipping", snapshot: true },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, methodTotals, months] = await Promise.all([
        getSpend(scope.tx, userId, filters),
        getShippingMethodTotals(scope.tx, userId, filters),
        getShippingMonths(scope.tx, userId, filters),
      ]);

      return Result.ok(projectShippingDashboard({ filters, spend, methodTotals, months }));
    },
  ),

  shopExpansion: query(
    { action: "get_expenses_shop_expansion", failure: "Failed to get shop expansion" },
    async (scope, input: { readonly shopId: string; readonly filters: ExpenseShopFilters }) => {
      scope.log.set({ shop: input.shopId, query: input.filters });
      return Result.ok(
        await loadScopedShopExpansion(scope.tx, scope.viewer.userId, input.shopId, input.filters),
      );
    },
  ),
};
