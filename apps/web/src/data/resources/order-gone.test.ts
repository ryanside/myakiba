import { afterEach, expect, spyOn, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import { toast } from "@/components/ui/toast";
import { stubFetch } from "../../../test/app-route";
import { runWrite } from "../client";
import type { Saving } from "../client";
import { assignToNewOrderCommand, assignToOrderCommand } from "./collection";
import {
  deleteOrderItemsCommand,
  mergeOrdersCommand,
  moveOrderItemsCommand,
  splitOrdersCommand,
} from "./orders";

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
    "Couldn't assign to Order",
    () => runWrite(client, assignToOrderCommand, { targetOrderId: "od-gone", collectionIds }),
  ],
  [
    "assigning items to a new Order",
    "Order items not found",
    "Couldn't assign to new Order",
    () => runWrite(client, assignToNewOrderCommand, { values: NEW_ORDER, collectionIds }),
  ],
  [
    "moving items to a new Order",
    "Order items not found",
    "Couldn't move to new Order",
    () => runWrite(client, splitOrdersCommand, { values: NEW_ORDER, collectionIds }),
  ],
  [
    "merging Orders",
    "Orders not found",
    "Couldn't merge Orders",
    () =>
      runWrite(client, mergeOrdersCommand, { values: NEW_ORDER, orderIds: new Set(["od-gone"]) }),
  ],
];

test.each(WRITES)("%s says %p when the server does", async (_write, reason, title, write) => {
  stubFetch(() => new Response(reason, { status: 404 }));
  await write();
  expect(toastAdd.mock.calls).toEqual([[{ type: "error", title, description: reason }]]);
});

test("merging Orders says only what failed when the server is down", async () => {
  stubFetch(() => new Response("Bad gateway", { status: 502 }));
  await runWrite(client, mergeOrdersCommand, { values: NEW_ORDER, orderIds: new Set(["od-1"]) });
  expect(toastAdd.mock.calls).toEqual([[{ type: "error", title: "Couldn't merge Orders" }]]);
});

const itemIds = (count: number) =>
  new Set(Array.from({ length: count }, (_, index) => `co-${index}`));

const ITEM_WRITES: readonly (readonly [
  write: (ids: Set<string>) => Saving,
  saved: readonly [one: string, many: string],
  failed: readonly [one: string, many: string],
])[] = [
  [
    (ids) => runWrite(client, splitOrdersCommand, { values: NEW_ORDER, collectionIds: ids }),
    ["Moved to new Order", "Moved 12 items to new Order"],
    ["Couldn't move to new Order", "Couldn't move items to new Order"],
  ],
  [
    (ids) => runWrite(client, assignToNewOrderCommand, { values: NEW_ORDER, collectionIds: ids }),
    ["Assigned to new Order", "Assigned 12 items to new Order"],
    ["Couldn't assign to new Order", "Couldn't assign items to new Order"],
  ],
  [
    (ids) => runWrite(client, assignToOrderCommand, { targetOrderId: "od-1", collectionIds: ids }),
    ["Assigned to Order", "Assigned 12 items to Order"],
    ["Couldn't assign to Order", "Couldn't assign items to Order"],
  ],
  [
    (ids) => runWrite(client, moveOrderItemsCommand, { targetOrderId: "od-1", collectionIds: ids }),
    ["Item moved", "Moved 12 items"],
    ["Couldn't move item", "Couldn't move items"],
  ],
];

test.each(ITEM_WRITES)(
  "write %# names one item and several apart, saved or failed",
  async (write, saved, failed) => {
    stubFetch(() => Response.json({}));
    await write(itemIds(1));
    await write(itemIds(12));
    stubFetch(() => new Response("down", { status: 503 }));
    await write(itemIds(1));
    await write(itemIds(12));
    expect(toastAdd.mock.calls.map(([options]) => options)).toEqual([
      ...saved.map((title) => ({ type: "success", title })),
      ...failed.map((title) => ({ type: "error", title })),
    ]);
  },
);

test.each([
  [1, "Couldn't remove item"],
  [12, "Couldn't remove items"],
])("a removal of %i that fails says %p", async (count, title) => {
  stubFetch(() => new Response("down", { status: 503 }));
  await runWrite(client, deleteOrderItemsCommand, { collectionIds: itemIds(count) });
  expect(toastAdd.mock.calls).toEqual([[{ type: "error", title }]]);
});
