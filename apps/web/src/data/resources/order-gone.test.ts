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

const WRITES: readonly (readonly [string, string, string, () => Saving])[] = [
  [
    "assigning items to an Order",
    "Order not found",
    "Failed to assign items to an order",
    () => runWrite(client, assignToOrderCommand, { targetOrderId: "od-gone", collectionIds }),
  ],
  [
    "assigning items to a new Order",
    "Order items not found",
    "Failed to assign items to a new order",
    () => runWrite(client, assignToNewOrderCommand, { values: NEW_ORDER, collectionIds }),
  ],
  [
    "moving items to a new Order",
    "Order items not found",
    "Failed to move items to a new order",
    () => runWrite(client, splitOrdersCommand, { values: NEW_ORDER, collectionIds }),
  ],
  [
    "merging Orders",
    "Orders not found",
    "Failed to merge orders",
    () =>
      runWrite(client, mergeOrdersCommand, { values: NEW_ORDER, orderIds: new Set(["od-gone"]) }),
  ],
];

test.each(WRITES)("%s says %p when the server does", async (_write, reason, title, write) => {
  stubFetch(() => new Response(reason, { status: 404 }));
  await write();
  expect(toastAdd.mock.calls).toEqual([[{ type: "error", title, description: reason }]]);
});

test("merging Orders says the server did not answer when it is down", async () => {
  stubFetch(() => new Response("Bad gateway", { status: 502 }));
  await runWrite(client, mergeOrdersCommand, { values: NEW_ORDER, orderIds: new Set(["od-1"]) });
  expect(toastAdd.mock.calls).toEqual([
    [{ type: "error", title: "Failed to merge orders", description: "The server didn't answer." }],
  ]);
});

test.each([
  [1, "Moved 1 item to a new order"],
  [12, "Moved 12 items to a new order"],
])("a move of %i to a new Order says %p", async (count, title) => {
  stubFetch(() => Response.json({}));
  const moved = new Set(Array.from({ length: count }, (_, index) => `co-${index}`));
  await runWrite(client, splitOrdersCommand, { values: NEW_ORDER, collectionIds: moved });
  expect(toastAdd.mock.calls).toEqual([[{ type: "success", title }]]);
});
