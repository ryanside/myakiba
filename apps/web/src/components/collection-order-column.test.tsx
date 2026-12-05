import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

let queryClient = new QueryClient();

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const rows = [
  collectionItem({
    id: "c-ordered",
    itemTitle: "Nendoroid Hatsune Miku",
    orderId: "order-1",
    orderTitle: "AmiAmi preorder",
  }),
  collectionItem({ id: "c-loose", itemTitle: "figma Kagamine Rin" }),
];

async function renderCollection(view: "compact" | "table") {
  localStorage.setItem("collection:viewMode", JSON.stringify(view));
  stubFetch(() =>
    Response.json({
      items: rows,
      totalCount: rows.length,
      totalValue: 0,
      paidItemCount: 0,
      totalItemsThisMonth: 0,
    }),
  );
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderAppRoute(
    "/collection",
    [
      {
        path: "/collection",
        component: CollectionDataGrid,
        validateSearch: collectionSearchSchema,
      },
    ],
    queryClient,
  );
}

async function orderLinksOf(itemTitle: string) {
  const title = await screen.findByText(itemTitle);
  const row = title.closest("tr");
  if (!row) throw new Error(`no row holds ${itemTitle}`);
  return within(row)
    .queryAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/orders/"))
    .map((link) => `${link.textContent} -> ${link.getAttribute("href")}`);
}

const headers = () =>
  screen
    .getAllByRole("columnheader")
    .map((header) => header.textContent)
    .filter(Boolean);

test.each(["compact", "table"] as const)(
  "the %s view links an Order Item to its Order by title, after Shop, and links no Order outside one",
  async (view) => {
    await renderCollection(view);

    expect(await orderLinksOf("Nendoroid Hatsune Miku")).toEqual([
      "AmiAmi preorder -> /orders/order-1",
    ]);
    expect(await orderLinksOf("figma Kagamine Rin")).toEqual([]);
    expect(headers()).toEqual(["Item", "Score", "Price", "Shop", "Order", "Collected"]);
  },
);

test("a column order saved before the Order column existed still shows it after Shop", async () => {
  localStorage.setItem(
    "collection:columnOrder:v1",
    JSON.stringify([
      "select",
      "itemTitle",
      "shop",
      "itemScale",
      "count",
      "score",
      "price",
      "releaseDate",
      "orderDate",
      "paymentDate",
      "shippingDate",
      "collectionDate",
      "actions",
    ]),
  );
  await renderCollection("table");
  await screen.findByText("Nendoroid Hatsune Miku");

  expect(headers()).toEqual(["Item", "Shop", "Order", "Score", "Price", "Collected"]);
});

test("the default columns are together as wide as before the Order column, so the table still fits beside the sidebar at 1280 px", async () => {
  await renderCollection("table");
  await screen.findByText("Nendoroid Hatsune Miku");

  expect(screen.getByRole("table").style.width).toBe("988px");
});
