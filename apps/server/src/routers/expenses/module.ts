import { and, eq } from "drizzle-orm";
import { collection, order } from "@myakiba/db/schema/figure";
import { Result } from "better-result";
import { query } from "@/domain/kernel";
import type { ExpenseFilters, ExpenseShopFilters } from "@myakiba/contracts/expenses/schema";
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
    {
      action: "get_expense_filter_options",
      internalErrorMessage: "Failed to get expense filter options",
    },
    async (scope) => {
      const userId = scope.viewer.userId;
      const [collectionShops, orderShops] = await Promise.all([
        scope.pool
          .select({ shop: collection.shop })
          .from(collection)
          .where(and(eq(collection.userId, userId), eq(collection.status, "Owned")))
          .groupBy(collection.shop),
        scope.pool
          .select({ shop: order.shop })
          .from(order)
          .where(eq(order.userId, userId))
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
      internalErrorMessage: "Failed to get collection expenses",
    },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, summary, categories, months] = await Promise.all([
        getSpend(scope.pool, userId, filters),
        getCollectionSummary(scope.pool, userId, filters),
        getCollectionCategoryRows(scope.pool, userId, filters),
        getOwnedItemMonths(scope.pool, userId, filters),
      ]);

      return Result.ok(projectCollectionDashboard({ filters, spend, summary, categories, months }));
    },
  ),

  shops: query(
    { action: "get_expenses_shops", internalErrorMessage: "Failed to get expense shops" },
    async (scope, filters: ExpenseShopFilters) => {
      scope.log.set({ query: filters });
      return Result.ok(await getScopedShopRows(scope.pool, scope.viewer.userId, filters));
    },
  ),

  orders: query(
    { action: "get_expenses_orders", internalErrorMessage: "Failed to get order expenses" },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, totals, months, unpaid] = await Promise.all([
        getSpend(scope.pool, userId, filters),
        getOrderTotals(scope.pool, userId, filters),
        getOrderMonths(scope.pool, userId, filters),
        getUnpaidCosts(scope.pool, userId, filters.shop),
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
    { action: "get_expenses_shipping", internalErrorMessage: "Failed to get expenses shipping" },
    async (scope, filters: ExpenseFilters) => {
      scope.log.set({ query: filters });
      const userId = scope.viewer.userId;
      const [spend, methodTotals, months] = await Promise.all([
        getSpend(scope.pool, userId, filters),
        getShippingMethodTotals(scope.pool, userId, filters),
        getShippingMonths(scope.pool, userId, filters),
      ]);

      return Result.ok(projectShippingDashboard({ filters, spend, methodTotals, months }));
    },
  ),

  shopExpansion: query(
    { action: "get_expenses_shop_expansion", internalErrorMessage: "Failed to get shop expansion" },
    async (scope, input: { readonly shopId: string; readonly filters: ExpenseShopFilters }) => {
      scope.log.set({ shop: input.shopId, query: input.filters });
      return Result.ok(
        await loadScopedShopExpansion(scope.pool, scope.viewer.userId, input.shopId, input.filters),
      );
    },
  ),
};
