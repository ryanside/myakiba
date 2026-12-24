import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import type { ReactNode } from "react";
import type { ItemCollectionEntry, ItemDetail } from "./types";

const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#order">{children}</a>,
}));

const { CollectionItemCard } = await import("./collection-item-card");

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

const release: ItemDetail["releases"][number] = {
  id: "release-alpha",
  itemId: "item-alpha",
  date: { start: "2026-06-01", precision: "month" },
  type: "Standard",
  price: null,
  priceCurrency: null,
  barcode: null,
};

function card(collectionItem: ItemCollectionEntry, itemFields: Partial<ItemDetail> = {}) {
  const saved = async () => Result.ok();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemCard
        collectionItem={collectionItem}
        item={{ ...item, ...itemFields }}
        externalId={1}
        relatedOrder={undefined}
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
    </QueryClientProvider>,
  );
}

const steps = () =>
  [...document.querySelectorAll('[data-slot="timeline-title"]')].map((title) => title.textContent);
const dates = () =>
  [...document.querySelectorAll('[data-slot="timeline-date"]')].map((date) => date.textContent);

test("the steps are Ordered, Shipped and Owned with their dates, and nothing says Paid or Unpaid", () => {
  card(entry({}));

  expect(steps()).toEqual(["Ordered", "Shipped", "Owned"]);
  expect(dates()).toEqual(["01/02/2026", "02/03/2026", "Pending"]);
  expect(screen.queryByText(/^(Paid|Unpaid)$/)).toBeNull();
});

test("the steps follow the status, so an Owned item without dates offers all three", () => {
  card(entry({ orderId: null, status: "Owned", orderDate: null, shippingDate: null }));

  expect(dates()).toEqual(["Add date", "Add date", "Add date"]);
});

test("each blank field keeps its row and offers a way in", () => {
  card(entry({ price: 0 }), { releases: [release] });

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

test("each filled field shows its value", () => {
  card(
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

test("an Item without releases offers no release to pick", () => {
  card(entry({}));

  expect(screen.queryByRole("combobox", { name: "Release" })).toBeNull();
});
