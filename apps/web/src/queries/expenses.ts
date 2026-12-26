import type { Result } from "better-result";
import type {
  ExpenseFilters,
  ExpenseShopFilters,
  ExpenseShopsResponse,
} from "@myakiba/contracts/expenses/schema";
import { dataOf } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { app } from "@/lib/treaty-client";

type ExpensesApi = typeof app.api.expenses;
type ShopApi = ReturnType<ExpensesApi["shops"]>;
type Answer<TGet extends (...input: never[]) => Promise<{ data: unknown }>> = NonNullable<
  Awaited<ReturnType<TGet>>["data"]
>;

export type ExpensesCollectionResponse = Answer<ExpensesApi["collection"]["get"]>;
export type ExpensesOrdersResponse = Answer<ExpensesApi["orders"]["get"]>;
export type ExpensesShippingResponse = Answer<ExpensesApi["shipping"]["get"]>;
export type ShopExpansionResponse = Answer<ShopApi["expansion"]["get"]>;
export type ExpenseOrder = Extract<ShopExpansionResponse, { scope: "orders" }>["topOrders"][number];
type ExpenseFilterOptions = Answer<ExpensesApi["filter-options"]["get"]>;

export function getExpenseFilterOptions(): Promise<Result<ExpenseFilterOptions, ApiFailure>> {
  return dataOf(app.api.expenses["filter-options"].get(), "Failed to get expense filter options");
}

export function getExpensesCollection(
  filters: ExpenseFilters = {},
): Promise<Result<ExpensesCollectionResponse, ApiFailure>> {
  return dataOf(
    app.api.expenses.collection.get({ query: filters }),
    "Failed to get collection expenses",
  );
}

export function getExpensesOrders(
  filters: ExpenseFilters = {},
): Promise<Result<ExpensesOrdersResponse, ApiFailure>> {
  return dataOf(app.api.expenses.orders.get({ query: filters }), "Failed to get order expenses");
}

export function getExpensesShipping(
  filters: ExpenseFilters = {},
): Promise<Result<ExpensesShippingResponse, ApiFailure>> {
  return dataOf(
    app.api.expenses.shipping.get({ query: filters }),
    "Failed to get shipping expenses",
  );
}

export function getExpensesShops(
  filters: ExpenseShopFilters,
): Promise<Result<ExpenseShopsResponse, ApiFailure>> {
  return dataOf(app.api.expenses.shops.get({ query: filters }), "Failed to get expense shops");
}

export function getShopExpansion(
  shopId: string,
  filters: ExpenseShopFilters,
): Promise<Result<ShopExpansionResponse, ApiFailure>> {
  return dataOf(
    app.api.expenses.shops({ shop: encodeURIComponent(shopId) }).expansion.get({ query: filters }),
    "Failed to get shop expansion",
  );
}
