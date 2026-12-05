import { afterAll, afterEach, expect, setSystemTime, test } from "bun:test";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type { EditedOrder } from "@myakiba/contracts/orders/schema";

const realFetch = globalThis.fetch;
const realTimeZone = process.env.TZ;
const requested: URL[] = [];
globalThis.fetch = Object.assign(
  async (input: string | URL | Request, init?: RequestInit) => {
    requested.push(new URL(new Request(input, init).url));
    return new Response("Saved");
  },
  { preconnect: realFetch.preconnect },
);

const { editOrder, fillOrderPaid, fillOrders, updateOrderDate, updateOrderStatus } =
  await import("./orders");
const { fillCollectionItems, updateCollectionItem } = await import("./collection");

afterEach(() => {
  if (realTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = realTimeZone;
  setSystemTime();
  requested.length = 0;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

const order: EditedOrder = {
  orderId: "order-1",
  status: "Shipped",
  paid: true,
  title: "AmiAmi preorder",
  shop: "AmiAmi",
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};

const orderItem: CollectionItemFormValues = {
  id: "collection-1",
  orderId: "order-1",
  itemId: "item-1",
  itemExternalId: 186,
  itemTitle: "Nendoroid Hatsune Miku",
  itemImage: null,
  status: "Owned",
  count: 1,
  score: "0",
  price: 0,
  shop: "AmiAmi",
  condition: "New",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  tags: [],
  notes: "",
  releaseId: null,
  releaseDate: null,
  releasePrice: null,
  releaseType: null,
  releaseCurrency: null,
  releaseBarcode: null,
};

const WRITES = [
  ["an Order edit", () => editOrder(order, ["status"])],
  ["a move on the Dashboard board", () => updateOrderStatus("order-1", "Shipped")],
  [
    "a date on a Dashboard card",
    () => updateOrderDate("order-1", { field: "orderDate", date: null }),
  ],
  ["an Order fill", () => fillOrders(["order-1"], { field: "status", value: "Owned" })],
  ["a Paid tick", () => fillOrderPaid("order-1", true)],
  ["a Collection Item edit", () => updateCollectionItem(orderItem)],
  [
    "a Collection fill",
    () => fillCollectionItems(["collection-1"], { field: "status", value: "Owned" }),
  ],
] as const;

test.each(WRITES)(
  "%s sends the collector's local day, which is not the UTC day",
  async (_, write) => {
    process.env.TZ = "Asia/Tokyo";
    setSystemTime(new Date("2026-03-01T15:30:00Z"));

    await write();

    expect(requested.map((url) => url.searchParams.get("today"))).toEqual(["2026-03-02"]);
  },
);
