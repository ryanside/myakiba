import { afterEach, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import type { AnyValidator } from "@tanstack/react-router";
import { cleanup } from "@testing-library/react";
import { DEFAULT_PAGE_SIZE } from "@myakiba/contracts/shared/constants";
import { Route as AnalyticsRoute } from "@/routes/(app)/analytics_.$sectionName";
import { Route as CalendarRoute } from "@/routes/(app)/calendar";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as DashboardRoute } from "@/routes/(app)/dashboard";
import { Route as LoginRoute } from "@/routes/(auth)/login";
import { Route as SignupRoute } from "@/routes/(auth)/signup";
import { Route as ExpensesRoute } from "@/routes/(app)/expenses";
import { Route as ItemsRoute } from "@/routes/(app)/items";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { Route as WishlistRoute } from "@/routes/(app)/wishlist";
import { renderAppRoute } from "../../test/app-route";

afterEach(cleanup);

function ShownSearch() {
  return JSON.stringify(useSearch({ strict: false }));
}

const page = (
  path: `/${string}`,
  { options }: { readonly options: { validateSearch?: AnyValidator } },
) => ({
  path,
  component: ShownSearch,
  validateSearch: options.validateSearch,
});
const PAGES = [
  page("/analytics/shops", AnalyticsRoute),
  page("/calendar", CalendarRoute),
  page("/collection", CollectionRoute),
  page("/dashboard", DashboardRoute),
  page("/expenses", ExpensesRoute),
  page("/items", ItemsRoute),
  page("/login", LoginRoute),
  page("/orders", OrdersRoute),
  page("/signup", SignupRoute),
  page("/wishlist", WishlistRoute),
];

test.each([
  ['/orders?status=["Shipped","Bogus","Owned"]', { status: ["Shipped", "Owned"] }],
  ['/orders?status=["Bogus"]&search=miku', { search: "miku" }],
  ['/calendar?month=13&year=2026&days=[3,"x",1]', { year: 2026, days: [1, 3] }],
  ["/items?query=39&page=-1", { query: "39", page: 1, pageSize: DEFAULT_PAGE_SIZE }],
  ["/expenses?tab=bogus&range=2020&shop=AmiAmi", { range: 2020, shop: ["AmiAmi"] }],
  ["/wishlist?releaseStatus=soon", { releaseStatus: "all" }],
  ["/dashboard?tab=bogus", {}],
  ["/login?redirect=/orders&redirect=/items", { redirect: "/orders" }],
  ["/login?email=not-an-email&redirect=/orders", { redirect: "/orders" }],
  ["/signup?redirect=/orders&redirect=/items", { redirect: "/orders" }],
  ["/orders?search=miku&search=rin", { search: "miku" }],
  ["/analytics/shops?sort=name&limit=abc", { sort: "name" }],
])("%s opens with the values it can read", async (url, read) => {
  const { container } = await renderAppRoute(url, PAGES, new QueryClient());

  expect(container.textContent).toBe(JSON.stringify(read));
});

const TOO_LONG = "m".repeat(201);

test.each([
  ["Orders", `/orders?paid=true&search=${TOO_LONG}`, { paid: true }],
  ["Collection", `/collection?shop=["AmiAmi"]&search=${TOO_LONG}`, { shop: ["AmiAmi"] }],
  ["Analytics", `/analytics/shops?sort=name&search=${TOO_LONG}`, { sort: "name" }],
  ["the Item Database", `/items?query=${TOO_LONG}`, { page: 1, pageSize: DEFAULT_PAGE_SIZE }],
])("a search too long for the server is left out when %s opens", async (_, url, read) => {
  const { container } = await renderAppRoute(url, PAGES, new QueryClient());

  expect(container.textContent).toBe(JSON.stringify(read));
});
