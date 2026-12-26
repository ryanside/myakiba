import { afterEach, expect, spyOn, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import { toast } from "@/components/ui/toast";
import { stubFetch } from "../../../test/app-route";
import { runWrite } from "../client";
import type { Saving } from "../client";
import { assignToNewOrderCommand, assignToOrderCommand } from "./collection";
import { mergeOrdersCommand, splitOrdersCommand } from "./orders";

const toastAdd = spyOn(toast, "add");

afterEach(() => {
  toastAdd.mockClear();
});

const NEW_ORDER: NewOrder = {
  title: "New Order",
  shop: "",
  status: "Ordered",
  paid: false,
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};
const collectionIds = new Set(["co-miku"]);
const client = new QueryClient();

const WRITES: readonly (readonly [string, string, () => Saving, string])[] = [
  [
    "assigning items to an Order",
    "Order not found",
    () => runWrite(client, assignToOrderCommand, { targetOrderId: "od-gone", collectionIds }),
    "Failed to assign items to an order. Please try again.",
  ],
  [
    "assigning items to a new Order",
    "Order items not found",
    () => runWrite(client, assignToNewOrderCommand, { values: NEW_ORDER, collectionIds }),
    "Failed to assign items to a new order. Please try again.",
  ],
  [
    "moving items to a new Order",
    "Order items not found",
    () => runWrite(client, splitOrdersCommand, { values: NEW_ORDER, collectionIds }),
    "Failed to move items to a new order. Please try again.",
  ],
  [
    "merging Orders",
    "Orders not found",
    () =>
      runWrite(client, mergeOrdersCommand, { values: NEW_ORDER, orderIds: new Set(["od-gone"]) }),
    "Failed to merge orders. Please try again.",
  ],
];

test.each(WRITES)("%s says %p when the server does", async (_write, reason, write) => {
  stubFetch(() => new Response(reason, { status: 404 }));
  await write();
  expect(toastAdd.mock.calls).toEqual([[{ type: "error", title: reason }]]);
});

test.each(WRITES)(
  "%s offers another try when the server is down",
  async (_write, _reason, write, retry) => {
    stubFetch(() => new Response("Bad gateway", { status: 502 }));
    await write();
    expect(toastAdd.mock.calls).toEqual([[{ type: "error", title: retry }]]);
  },
);
