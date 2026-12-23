import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { Result } from "better-result";
import type { Order } from "@myakiba/contracts/orders/types";
import { OrderSummary } from "./order-summary";

afterEach(cleanup);

const order: Order = {
  orderId: "order",
  title: "Order",
  shop: "Shop",
  releaseDate: null,
  shippingMethod: "EMS",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: "Owned",
  paid: true,
  total: 0,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: 0,
  images: [],
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
};

function summary(fields: Partial<Order> = {}) {
  return render(
    <OrderSummary
      order={{ ...order, ...fields }}
      isLoading={false}
      currency="USD"
      locale="en-US"
      dateFormat="MM/DD/YYYY"
      onEditField={async () => Result.ok()}
      onSetPaid={async () => Result.ok()}
    />,
  );
}

test("an Owned order without dates shows three completed undated steps: Ordered, Shipped, Owned", () => {
  summary();
  expect(screen.queryByText("Pending")).toBeNull();
  expect(
    ["Order Date", "Shipping Date", "Collection Date"].map(
      (date) => screen.getByRole("button", { name: `Add date, edit ${date}` }).textContent,
    ),
  ).toEqual(["Add date", "Add date", "Add date"]);
  expect(["Ordered", "Shipped", "Owned"].map((step) => screen.getAllByText(step).length)).toEqual([
    1, 1, 1,
  ]);
});

test("only future undated steps show Pending", () => {
  summary({ status: "Ordered", paid: false });
  expect(screen.getAllByText("Pending")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Add date, edit Order Date" })).not.toBeNull();
});

test("a recorded timeline date stays visible", () => {
  summary({ orderDate: "2026-01-02" });
  expect(screen.getByText("01/02/2026")).not.toBeNull();
});

test("payment shows apart from the steps, with the Payment Date when there is one", () => {
  summary({ status: "Shipped", paid: true, paymentDate: "2026-02-03" });
  expect(screen.getByRole("checkbox", { name: "Paid" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("02/03/2026")).not.toBeNull();
  expect(screen.getAllByText("Pending")).toHaveLength(1);
});

test("an unpaid order leaves Paid unticked and offers a Payment Date", () => {
  summary({ status: "Ordered", paid: false });
  expect(screen.getByRole("checkbox", { name: "Paid" }).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByRole("button", { name: "Add date, edit Payment Date" })).not.toBeNull();
});

test("every Order Fee has its row, and a fee of zero offers to add one", () => {
  summary({ total: 6000, shippingFee: 1000 });
  expect(screen.getByText("$50.00")).not.toBeNull();
  expect(screen.getByRole("button", { name: "$10.00, edit Shipping" })).not.toBeNull();
  for (const fee of ["Taxes", "Duties", "Tariffs", "Other fees"]) {
    expect(screen.getByRole("button", { name: `Add, edit ${fee}` })).not.toBeNull();
  }
});
