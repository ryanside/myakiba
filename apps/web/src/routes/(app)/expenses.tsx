import { useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { preload, preloadPage, useRead } from "@/data/client";
import { expenses, shopTableInput } from "@/data/resources/expenses";
import * as z from "zod";
import { EXPENSE_SCOPES, expenseFiltersSchema } from "@myakiba/contracts/expenses/schema";
import type { ExpenseScope } from "@myakiba/contracts/expenses/schema";
import CollectionTab from "@/components/expenses/collection/collection-tab";
import OrdersTab from "@/components/expenses/orders/orders-tab";
import ShippingTab from "@/components/expenses/shipping/shipping-tab";
import { SpendHeadline } from "@/components/expenses/dashboard-shell";
import { ExpensesFilters } from "@/components/expenses/filters";
import { rangeDates, rangeOfYear } from "@/components/expenses/range";
import type { ExpensesView } from "@/components/expenses/range";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { LoadError } from "@/components/page-states";
import { useUserPreferences } from "@/hooks/use-user-preferences";

const rangeSearch = z.union([
  z.enum(["last-year", "all-time"]),
  z
    .number()
    .int()
    .min(1000)
    .max(9999)
    .transform((year) => rangeOfYear(year)),
]);
const expensesSearchSchema = expenseFiltersSchema.pick({ shop: true }).extend({
  tab: z.enum(EXPENSE_SCOPES).optional(),
  range: z
    .unknown()
    .transform((value) => rangeSearch.safeParse(value).data)
    .optional(),
});
const TAB_LABELS = {
  collection: "Collection",
  orders: "Orders",
  shipping: "Shipping",
} satisfies Record<ExpenseScope, string>;

function expensesViewOf(search: z.infer<typeof expensesSearchSchema>) {
  return {
    tab: search.tab ?? "collection",
    filters: { ...rangeDates(search.range ?? "this-year"), shop: search.shop },
  };
}

export const Route = createFileRoute("/(app)/expenses")({
  // A function keeps links typed by the parsed range, not by the unknown value it accepts.
  validateSearch: expensesSearchSchema.parse,
  loaderDeps: ({ search }) => expensesViewOf(search),
  loader: ({ context: { queryClient }, cause, deps: { tab, filters } }) =>
    preloadPage(cause, () => [
      preload(queryClient, expenses.filterOptions),
      preload(queryClient, expenses[tab], filters),
      preload(queryClient, expenses.shops, shopTableInput(tab, filters)),
    ]),
  component: RouteComponent,
  head: () => ({
    meta: [{ name: "description", content: "your expenses" }, { title: "Expenses - myakiba" }],
  }),
});

function RouteComponent(): ReactNode {
  const navigate = useNavigate({ from: Route.fullPath });
  const { currency, dateFormat, locale } = useUserPreferences();
  const search = Route.useSearch();
  const { tab, filters } = expensesViewOf(search);
  const { range } = search;
  const filterOptionsQuery = useRead(expenses.filterOptions);
  const collectionQuery = useRead(expenses.collection, filters, { enabled: tab === "collection" });
  const ordersQuery = useRead(expenses.orders, filters, { enabled: tab === "orders" });
  const shippingQuery = useRead(expenses.shipping, filters, { enabled: tab === "shipping" });
  const activeQuery = {
    collection: collectionQuery,
    orders: ordersQuery,
    shipping: shippingQuery,
  }[tab];

  const setFilters = useCallback(
    (next: ExpensesView): void => {
      navigate({
        search: { ...next, tab: tab === "collection" ? undefined : tab },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, tab],
  );
  const clearFilters = useCallback((): void => {
    navigate({
      search: { range, tab: tab === "collection" ? undefined : tab },
      replace: true,
      resetScroll: false,
    });
  }, [navigate, range, tab]);
  const pageRef = useRef<HTMLDivElement>(null);
  const rangeToFocus = useRef<{ readonly range: ExpensesView["range"] } | null>(null);
  const openYear = useCallback(
    (year: number, { keyboard }: { readonly keyboard: boolean }): void => {
      const opened = rangeOfYear(year);
      rangeToFocus.current = keyboard ? { range: opened } : null;
      setFilters({ range: opened, shop: search.shop });
    },
    [setFilters, search.shop],
  );
  useEffect(() => {
    if (!rangeToFocus.current || rangeToFocus.current.range !== range) return;
    rangeToFocus.current = null;
    pageRef.current
      ?.querySelector<HTMLElement>('[aria-label="Date range"] [aria-pressed="true"]')
      ?.focus();
  }, [range]);
  const setTab = useCallback(
    (nextTab: ExpenseScope): void => {
      navigate({
        search: {
          range,
          shop: search.shop,
          tab: nextTab === "collection" ? undefined : nextTab,
        },
        resetScroll: false,
      });
    },
    [navigate, range, search.shop],
  );

  return (
    <div
      ref={pageRef}
      className="mx-auto flex max-w-[88rem] flex-col gap-8"
      aria-busy={activeQuery.isPending}
    >
      <output className="sr-only" aria-live="polite">
        {activeQuery.isPending ? `Loading ${TAB_LABELS[tab]} expenses` : ""}
      </output>

      <PageHeader title="Expenses" />

      <div className="flex flex-col gap-6">
        <ExpensesFilters
          filters={{ range, shop: search.shop }}
          isLoading={filterOptionsQuery.isPending}
          shopOptions={filterOptionsQuery.data?.shopOptions ?? []}
          onChange={setFilters}
          onClear={clearFilters}
        />
        {activeQuery.error ? null : (
          <SpendHeadline
            headline={activeQuery.data?.headline}
            shop={search.shop}
            isLoading={activeQuery.isPending}
            currency={currency}
            locale={locale}
          />
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList className="w-full lg:w-fit">
          {EXPENSE_SCOPES.map((item) => (
            <TabsTrigger key={item} value={item}>
              {TAB_LABELS[item]}
            </TabsTrigger>
          ))}
        </TabsList>

        {activeQuery.error ? (
          <LoadError
            title={`Couldn't load ${TAB_LABELS[tab]} expenses`}
            error={activeQuery.error}
          />
        ) : (
          <>
            <TabsContent value="collection">
              {tab === "collection" ? (
                <CollectionTab
                  data={collectionQuery.data}
                  isLoading={collectionQuery.isPending}
                  isError={collectionQuery.isError}
                  filters={filters}
                  currency={currency}
                  locale={locale}
                  dateFormat={dateFormat}
                  onOpenYear={openYear}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="orders">
              {tab === "orders" ? (
                <OrdersTab
                  data={ordersQuery.data}
                  isLoading={ordersQuery.isPending}
                  isError={ordersQuery.isError}
                  filters={filters}
                  currency={currency}
                  locale={locale}
                  dateFormat={dateFormat}
                  onOpenYear={openYear}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="shipping">
              {tab === "shipping" ? (
                <ShippingTab
                  data={shippingQuery.data}
                  isLoading={shippingQuery.isPending}
                  isError={shippingQuery.isError}
                  filters={filters}
                  currency={currency}
                  locale={locale}
                  dateFormat={dateFormat}
                  onOpenYear={openYear}
                />
              ) : null}
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
