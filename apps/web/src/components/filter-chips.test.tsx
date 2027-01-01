import { afterEach, expect, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import { QueryClient } from "@tanstack/react-query";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { order } from "../../test/order";
import { answerCollection } from "../../test/collection-list";
import { answerOrders } from "../../test/orders-list";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let listed: URLSearchParams[] = [];

afterEach(() => {
  queryClient.clear();
  listed = [];
});

const ENTRIES = [
  { id: "entry-miku", name: "Hatsune Miku", category: "Characters" },
  { id: "entry-gsc", name: "Good Smile Company", category: "Companies" },
];

async function open(url: string) {
  stubFetch((request) => {
    const asked = new URL(request.url);
    const { pathname, searchParams } = asked;
    if (pathname === "/api/search/entries/names") {
      const ids = new Set(searchParams.getAll("ids"));
      return Response.json({ entries: ENTRIES.filter(({ id }) => ids.has(id)) });
    }
    if (pathname === "/api/collection/ids" || pathname === "/api/orders/ids") {
      listed.push(searchParams);
    }
    if (pathname.startsWith("/api/orders/")) return answerOrders(asked, [order]);
    return answerCollection(asked, []);
  });
  await renderAppRoute(
    url,
    [
      {
        path: "/collection",
        component: CollectionDataGrid,
        validateSearch: CollectionRoute.options.validateSearch,
      },
      {
        path: "/orders",
        component: OrdersDataGrid,
        validateSearch: OrdersRoute.options.validateSearch,
      },
    ],
    queryClient,
  );
  await screen.findByRole("button", { name: "Filters" });
  await waitFor(() => expect(listed).toHaveLength(1));
  return userEvent.setup({ delay: null });
}

const row = () => screen.queryByRole("group", { name: "Active filters" });
const chips = () => {
  const shown = row();
  return shown
    ? within(shown)
        .getAllByRole("button", { name: /^Remove filter / })
        .map((chip) => chip.getAttribute("aria-label")?.replace("Remove filter ", ""))
    : [];
};
const chip = (text: string) => screen.getByRole("button", { name: `Remove filter ${text}` });
const clearAll = () => screen.queryByRole("button", { name: "Clear all" });
const lastListed = () => Object.fromEntries(listed.at(-1) ?? []);

test("Collection lists each active filter, and a click removes one and keeps the rest", async () => {
  const user = await open(
    '/collection?shop=["AmiAmi"]&paidMin=1000&paidMax=5000&search=miku&sort=price&order=asc',
  );
  expect(chips()).toEqual(["Shop: AmiAmi", "Price: $10.00 – $50.00"]);

  await user.click(chip("Price: $10.00 – $50.00"));

  await waitFor(() => expect(chips()).toEqual(["Shop: AmiAmi"]));
  await waitFor(() =>
    expect(lastListed()).toEqual({
      shop: "AmiAmi",
      search: "miku",
      sort: "price",
      order: "asc",
    }),
  );
});

test("Orders lists each active filter, and a click removes one and keeps the rest", async () => {
  const user = await open('/orders?shop=["AmiAmi"]&totalMin=100&releaseMonth=next&paid=false');
  expect(chips()).toEqual(["Shop: AmiAmi", "Total: $1.00 or more", "Release Date: Next month"]);

  await user.click(chip("Release Date: Next month"));

  await waitFor(() => expect(chips()).toEqual(["Shop: AmiAmi", "Total: $1.00 or more"]));
  await waitFor(() => expect(lastListed()).not.toHaveProperty("releaseDateStart"));
  expect(lastListed()).toMatchObject({ shop: "AmiAmi", totalMin: "100", paid: "false" });
});

test.each([
  '/orders?status=["Ordered","Shipped"]&paid=false&overdue=true&releaseMonth=this',
  `/collection?category=${JSON.stringify(ITEM_CATEGORY_GROUPS.Figures)}`,
])("%s adds no chips, because its pressed quick filters show it", async (url) => {
  await open(url);

  expect(row()).toBeNull();
});

test.each(["orders", "collection"])(
  "%s filtered by no Shop asks for those records under one chip, and its removal lists every Shop",
  async (page) => {
    const user = await open(`/${page}?shop=[""]`);
    expect(chips()).toEqual(["Shop: Unassigned"]);
    expect(listed.at(-1)?.getAll("shop")).toEqual([""]);

    await user.click(chip("Shop: Unassigned"));

    await waitFor(() => expect(row()).toBeNull());
    await waitFor(() => expect(lastListed()).not.toHaveProperty("shop"));
  },
);

test.each([
  ["/orders?shop=AmiAmi&status=Bogus&totalMin=abc", "Shop: AmiAmi", { shop: "AmiAmi" }],
  ["/collection?tags=Miku&search=39&paidMin=abc", "Tags: Miku", { tags: "Miku", search: "39" }],
])("%s, typed by hand, filters by what it can read", async (url, shown, asked) => {
  await open(url);

  expect(chips()).toEqual([shown]);
  expect(lastListed()).toEqual({ sort: "manual", order: "desc", ...asked });
});

test("a Category picked beside a pressed quick filter has its own chip, and its removal keeps the quick filter", async () => {
  const figures = ITEM_CATEGORY_GROUPS.Figures;
  const [other] = ITEM_CATEGORY_GROUPS.Goods;
  const user = await open(`/collection?category=${JSON.stringify([...figures, other])}`);
  expect(chips()).toEqual([`Category: ${other}`]);

  await user.click(chip(`Category: ${other}`));

  await waitFor(() => expect(row()).toBeNull());
  await waitFor(() => expect(listed.at(-1)?.getAll("category")).toEqual([...figures]));
});

test("a search and a sort alone show no chips", async () => {
  await open("/orders?search=miku&sort=total&order=asc");

  expect(row()).toBeNull();
});

test("an entry chip names its entries after a reload", async () => {
  await open('/collection?entries=["entry-miku","entry-gsc"]');

  expect(await screen.findByText("Entries: Hatsune Miku, Good Smile Company")).toBeTruthy();
});

test("the keyboard removes chips one after another and ends on Filters", async () => {
  const user = await open('/collection?category=["Prepainted"]&shop=["AmiAmi"]&tags=["Grail"]');
  chip("Shop: AmiAmi").focus();

  await user.keyboard("{Enter}");
  await waitFor(() => expect(chips()).toEqual(["Category: Prepainted", "Tags: Grail"]));
  expect(document.activeElement).toBe(chip("Tags: Grail"));

  await user.keyboard("{Enter}");
  await waitFor(() => expect(chips()).toEqual(["Category: Prepainted"]));
  expect(document.activeElement).toBe(chip("Category: Prepainted"));

  await user.keyboard("{Enter}");
  await waitFor(() => expect(row()).toBeNull());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filters" }));
});

test("Clear all on Orders removes every chip and keeps the search, the sort and the pressed quick filters", async () => {
  const user = await open(
    '/orders?status=["Ordered"]&paid=false&overdue=true&releaseMonth=this&search=miku&sort=total&order=asc&shop=["AmiAmi"]&totalMin=100',
  );
  expect(chips()).toEqual(["Shop: AmiAmi", "Total: $1.00 or more"]);
  const { shop: _shop, totalMin: _totalMin, ...kept } = lastListed();

  await user.click(screen.getByRole("button", { name: "Clear all" }));

  await waitFor(() => expect(row()).toBeNull());
  await waitFor(() => expect(lastListed()).toEqual(kept));
  expect(kept).toMatchObject({
    status: "Ordered",
    paid: "false",
    overdue: "true",
    releaseDateStart: expect.any(String),
    search: "miku",
    sort: "total",
    order: "asc",
  });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filters" }));
});

test("Clear all on Collection removes every chip and keeps the search, the sort and the pressed category groups", async () => {
  const figures = ITEM_CATEGORY_GROUPS.Figures;
  const [other] = ITEM_CATEGORY_GROUPS.Goods;
  const user = await open(
    `/collection?category=${JSON.stringify([...figures, other])}&tags=["Grail"]&search=miku&sort=price&order=asc`,
  );
  expect(chips()).toEqual([`Category: ${other}`, "Tags: Grail"]);

  await user.click(screen.getByRole("button", { name: "Clear all" }));

  await waitFor(() => expect(row()).toBeNull());
  await waitFor(() => expect(listed.at(-1)?.getAll("category")).toEqual([...figures]));
  const { category: _category, ...rest } = lastListed();
  expect(rest).toEqual({ search: "miku", sort: "price", order: "asc" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filters" }));
});

test("Clear all shows only beside two or more chips", async () => {
  const user = await open('/orders?shop=["AmiAmi"]&totalMin=100');
  expect(clearAll()).not.toBeNull();

  await user.click(chip("Shop: AmiAmi"));

  await waitFor(() => expect(chips()).toEqual(["Total: $1.00 or more"]));
  expect(clearAll()).toBeNull();
});

test("Reset Filters removes every chip", async () => {
  const user = await open(
    '/orders?status=["Owned"]&shop=["AmiAmi"]&totalMin=100&releaseMonth=this',
  );
  expect(chips()).toHaveLength(2);

  await user.click(screen.getByRole("button", { name: "Reset Filters" }));

  await waitFor(() => expect(row()).toBeNull());
  await waitFor(() => expect(lastListed()).not.toHaveProperty("status"));
});
