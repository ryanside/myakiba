import { expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

const item: ItemDetail = {
  id: "item-alpha",
  externalId: 1,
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
  ...fields,
});

const release: ItemDetail["releases"][number] = {
  id: "release-alpha",
  itemId: "item-alpha",
  date: { start: "2026-06-01", precision: "month" },
  type: "Standard",
  price: null,
  priceCurrency: null,
  barcode: null,
};

async function card(
  collectionItem: ItemCollectionEntry,
  {
    relatedOrder,
    ...itemFields
  }: Partial<ItemDetail> & { readonly relatedOrder?: ItemRelatedOrder } = {},
) {
  const saved = async () => Result.ok();
  const root = createRootRoute({
    component: () => (
      <CollectionItemCard
        collectionItem={collectionItem}
        item={{ ...item, ...itemFields }}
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

const steps = () =>
  [...document.querySelectorAll('[data-slot="timeline-title"]')].map((title) => title.textContent);
const dates = () =>
  [...document.querySelectorAll('[data-slot="timeline-date"]')].map((date) => date.textContent);

test("the steps are Ordered, Shipped and Owned with their dates, and nothing says Paid or Unpaid", async () => {
  await card(entry({}));

  expect(steps()).toEqual(["Ordered", "Shipped", "Owned"]);
  expect(dates()).toEqual(["01/02/2026", "02/03/2026", "Pending"]);
  expect(screen.queryByText(/^(Paid|Unpaid)$/)).toBeNull();
});

test("the steps follow the status, so an Owned item without dates offers all three", async () => {
  await card(entry({ orderId: null, status: "Owned", orderDate: null, shippingDate: null }));

  expect(dates()).toEqual(["Add date", "Add date", "Add date"]);
});

test("each blank field keeps its row and offers a way in", async () => {
  await card(entry({ price: 0 }), { releases: [release] });

  for (const name of [
    "Add, edit Price",
    "Add, edit Shop",
    "Add, edit Payment Date",
    "Add, edit Score",
    "Add, edit Tags",
    "Add notes, edit Notes",
  ]) {
    expect(screen.getByRole("button", { name })).toBeTruthy();
  }
  for (const name of ["Shipping method", "Release"]) {
    expect(screen.getByRole("combobox", { name }).textContent).toBe("Add");
  }
});

test("each filled field shows its value", async () => {
  await card(
    entry({
      count: 2,
      price: 1000,
      shop: "AmiAmi",
      shippingMethod: "EMS",
      paymentDate: "2026-01-05",
      score: "8.0",
      releaseId: "release-alpha",
    }),
    { releases: [release] },
  );

  for (const name of [
    "2, edit Count",
    "$10.00, edit Price",
    "AmiAmi, edit Shop",
    "01/05/2026, edit Payment Date",
    "8.0, edit Score",
  ]) {
    expect(screen.getByRole("button", { name })).toBeTruthy();
  }
  expect(screen.getByRole("combobox", { name: "Shipping method" }).textContent).toBe("EMS");
  expect(screen.getByRole("combobox", { name: "Release" }).textContent).toBe("Jun 2026");
});

test("an Item without releases offers no release to pick", async () => {
  await card(entry({}));

  expect(screen.queryByRole("combobox", { name: "Release" })).toBeNull();
});

const alphaOrder: ItemRelatedOrder = {
  id: "order-alpha",
  title: "Alpha Figure + 2 more",
};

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
  await card(entry({}), { relatedOrder: alphaOrder });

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
  await card(entry({ tags: ["grail"] }), { relatedOrder: alphaOrder });

  expect(links().map(({ href }) => href)).toEqual(["/orders/order-alpha"]);
  expect(screen.getByText("grail").closest("a") === null).toBe(true);
});

// In an Order the item leaves it for another one. Outside an Order it only joins one.
test.each([
  { where: "in an Order", orderId: "order-alpha", says: /\bmove\b/iu, not: /\bassign\b/iu },
  { where: "outside an Order", orderId: null, says: /\bassign\b/iu, not: /\bmove\b/iu },
])("for a Collection Item $where the button and its dialog say what will happen", async (state) => {
  await card(entry({ orderId: state.orderId, status: state.orderId ? "Ordered" : "Owned" }));

  fireEvent.click(screen.getByRole("button", { name: state.says }));
  const dialog = screen.getByRole("dialog", { name: state.says });
  expect(within(dialog).getByRole("button", { name: state.says })).toBeTruthy();
  expect(dialog.textContent).not.toMatch(state.not);
});
