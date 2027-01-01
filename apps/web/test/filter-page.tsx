import { afterEach } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react/pure";
import { defaultParseSearch } from "@tanstack/react-router";
import userEvent from "@testing-library/user-event";
import type { SearchEntryResult, SuggestedEntriesResponse } from "@myakiba/contracts/search/schema";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import { CollectionQuickFilters } from "@/components/collection/collection-quick-filters";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { OrdersQuickFilters } from "@/components/orders/orders-quick-filters";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { renderAppRoute } from "./app-route";
import { answerCollection } from "./collection-list";
import { answerFetch } from "./fetch";
import { order } from "./order";
import { answerOrders } from "./orders-list";
import type { signedInSession } from "./session";

const usedAt = "2026-01-01T00:00:00.000Z";
export const shopTerm = (value: string, uses: number, orderUses = uses) => ({
  value,
  uses: uses + orderUses,
  ownedUses: uses,
  orderUses,
  lastUsedAt: usedAt,
});
export const tagTerm = (value: string, ownedUses: number) => ({
  value,
  uses: ownedUses,
  ownedUses,
  lastUsedAt: usedAt,
});

export type FilterPageServer = {
  readonly vocabulary?: Partial<VocabularyResponse> | "fails";
  readonly entries?: readonly SearchEntryResult[];
  readonly mostUsed?: SuggestedEntriesResponse["entries"] | "fails";
  readonly orderCount?: number;
  readonly answer?: (url: URL) => Response | Promise<Response> | undefined;
  readonly user?: NonNullable<Parameters<typeof signedInSession>[0]>["user"];
};

function respond(
  url: URL,
  { vocabulary = {}, entries = [], mostUsed = [], orderCount = 1, answer }: FilterPageServer,
): Response | Promise<Response> {
  const own = answer?.(url);
  if (own) return own;
  const { pathname, searchParams } = url;
  if (pathname === "/api/vocabulary") {
    if (vocabulary === "fails") return new Response("Internal failure", { status: 503 });
    return Response.json({
      shops: [],
      unassignedShop: { ownedUses: 0, orderUses: 0 },
      tags: [],
      scales: [],
      ...vocabulary,
    } satisfies VocabularyResponse);
  }
  if (pathname === "/api/search/entries/names") {
    const ids = new Set(searchParams.getAll("ids"));
    return Response.json({ entries: entries.filter(({ id }) => ids.has(id)) });
  }
  if (pathname === "/api/search/entries/suggested") {
    if (mostUsed === "fails") return new Response("Internal failure", { status: 503 });
    return Response.json({ entries: mostUsed });
  }
  if (pathname === "/api/search/entries") {
    const typed = (searchParams.get("search") ?? "").toLowerCase();
    return Response.json({
      entries: entries.filter(({ name }) => name.toLowerCase().includes(typed)),
    });
  }
  if (pathname.startsWith("/api/orders/")) {
    const orders = Array.from({ length: orderCount }, (_, index) => ({
      ...order,
      orderId: `order-${index}`,
    }));
    return answerOrders(url, orders);
  }
  return answerCollection(url, []);
}

const clients: QueryClient[] = [];

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
  localStorage.clear();
});

/** Opens the Orders or Collection page at a URL, with its quick filters, toolbar, chips and list. */
export async function openFilterPage(url: string, server: FilterPageServer = {}) {
  answerFetch((request) => respond(new URL(request.url), server));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = await renderAppRoute(
    url,
    [
      {
        path: "/orders",
        component: () => (
          <>
            <OrdersQuickFilters />
            <OrdersDataGrid />
          </>
        ),
        validateSearch: OrdersRoute.options.validateSearch,
      },
      {
        path: "/collection",
        component: () => (
          <>
            <CollectionQuickFilters />
            <CollectionDataGrid />
          </>
        ),
        validateSearch: CollectionRoute.options.validateSearch,
      },
    ],
    client,
    server.user,
  );
  await screen.findByRole("button", { name: "Filters" });
  const user = userEvent.setup({ delay: null });

  const filters = () => defaultParseSearch(new URL(page.currentUrl(), "http://app").search);
  const filtersButton = () => screen.getByRole("button", { name: "Filters" });
  const popup = (name: string) => screen.findByRole("dialog", { name });
  const openMenu = async () => {
    await user.click(filtersButton());
    return popup("Filters");
  };
  const openField = async (title: string) => {
    const menu = await openMenu();
    await user.click(within(menu).getByText(title, { exact: true }));
    return popup(title);
  };
  const chipRow = () => screen.queryByRole("group", { name: "Active filters" });
  const chips = () =>
    within(chipRow() ?? document.createElement("div"))
      .queryAllByRole("button", { name: /^Remove filter / })
      .map((button) => button.getAttribute("aria-label")?.replace("Remove filter ", ""));
  const closed = () =>
    waitFor(() => {
      if (screen.queryByRole("dialog")) throw new Error("a popup is still open");
    });

  return {
    ...page,
    user,
    filters,
    filtersButton,
    popup,
    openMenu,
    openField,
    chips,
    chipRow,
    editChip: (text: string) => screen.getByRole("button", { name: `Edit filter ${text}` }),
    removeChip: (text: string) => screen.getByRole("button", { name: `Remove filter ${text}` }),
    closed,
  };
}

export const optionTexts = (inside: HTMLElement): (string | null)[] =>
  within(inside)
    .getAllByRole("option")
    .map((option) => option.textContent);

export const checkedTexts = (inside: HTMLElement): (string | null)[] =>
  within(inside)
    .getAllByRole("option")
    .filter((option) => option.getAttribute("aria-checked") === "true")
    .map((option) => option.textContent);
