import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { Result } from "better-result";
import { CollectionItemCard } from "./collection-item-card";
import type { ItemCollectionEntry, ItemDetail, ItemRelatedOrder } from "./types";

afterEach(cleanup);

const item: ItemDetail = {
  id: "item-alpha",
  externalId: 1,
  source: "mfc",
  title: "Alpha Figure",
  mfcTitle: null,
  numbering: null,
  category: "Prepainted",
  version: [],
  scale: "1/7",
  height: null,
  width: null,
  depth: null,
  image: null,
  createdAt: new Date("2026-10-01T00:00:00.000Z"),
  updatedAt: new Date("2026-10-01T00:00:00.000Z"),
  releases: [],
  entries: [],
};

const entry = (fields: Partial<ItemCollectionEntry>): ItemCollectionEntry => ({
  id: "collection-alpha",
  itemId: "item-alpha",
  orderId: "order-alpha",
  status: "Shipped",
  count: 1,
  releaseId: null,
  score: "0.0",
  price: 1000,
  shop: "",
  orderDate: "2026-01-02",
  paymentDate: null,
  shippingDate: "2026-02-03",
  collectionDate: null,
  shippingMethod: "n/a",
  tags: [],
  condition: "New",
  notes: "",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
  ...fields,
});

const alphaOrder: ItemRelatedOrder = {
  id: "order-alpha",
  title: "Alpha Figure + 2 more",
  shop: "",
  releaseDate: null,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
};

async function card(collectionItem: ItemCollectionEntry, relatedOrder?: ItemRelatedOrder) {
  const saved = async () => Result.ok();
  const root = createRootRoute({
    component: () => (
      <CollectionItemCard
        collectionItem={collectionItem}
        item={item}
        externalId={1}
        relatedOrder={relatedOrder}
        currency="USD"
        locale="en-US"
        dateFormat="MM/DD/YYYY"
        onEdit={saved}
        onDelete={saved}
        onMoveToExisting={saved}
        onMoveToNew={saved}
        isOrderActionPending={false}
        isDeletingCollectionItems={false}
      />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: "/" })]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const links = () =>
  screen.queryAllByRole("link").map((link) => ({
    href: link.getAttribute("href"),
    text: link.textContent,
    title: link.getAttribute("title"),
  }));

const statusBadge = (status: string) => {
  const badge = [...document.querySelectorAll('[data-slot="badge"]')].find(
    ({ textContent }) => textContent === status,
  );
  return { shown: badge !== undefined, linked: Boolean(badge?.closest("a")) };
};

const tagDestination = (href: string | null) => {
  const url = new URL(href ?? "", "http://myakiba.test");
  return { path: url.pathname, tags: url.searchParams.get("tags") };
};

const statusEditor = () => screen.queryByRole("combobox", { name: "Status" })?.textContent;

test("a Collection Item in an Order leads with its status to edit, beside a link that opens the Order", async () => {
  await card(entry({}), alphaOrder);

  expect(statusEditor()).toBe("Shipped");
  expect(links()).toEqual([
    {
      href: "/orders/order-alpha",
      text: "Alpha Figure + 2 more",
      title: "Alpha Figure + 2 more",
    },
  ]);
});

test("a Collection Item in no Order is always Owned, so its status is a plain badge", async () => {
  await card(entry({ orderId: null, status: "Owned", collectionDate: "2026-03-04" }));

  expect(statusBadge("Owned")).toEqual({ shown: true, linked: false });
  expect(statusEditor()).toBeUndefined();
  expect(links()).toEqual([]);
});

test("the status can be edited before the card has its Order's title", async () => {
  await card(entry({}));

  expect(statusEditor()).toBe("Shipped");
  expect(links()).toEqual([]);
});

test("each Tag of an Owned Collection Item opens the Collection filtered by that tag", async () => {
  await card(
    entry({
      orderId: null,
      status: "Owned",
      collectionDate: "2026-03-04",
      tags: ["grail", "bonus box"],
    }),
  );

  expect(links().map(({ href, text }) => ({ text, ...tagDestination(href) }))).toEqual([
    { text: "grail", path: "/collection", tags: '["grail"]' },
    { text: "bonus box", path: "/collection", tags: '["bonus box"]' },
  ]);
});

test("the Tags of an Ordered or Shipped Collection Item are not links, since the Collection lists Owned ones only", async () => {
  await card(entry({ tags: ["grail"] }), alphaOrder);

  expect(links().map(({ href }) => href)).toEqual(["/orders/order-alpha"]);
  expect(screen.getByText("grail").closest("a") === null).toBe(true);
});
