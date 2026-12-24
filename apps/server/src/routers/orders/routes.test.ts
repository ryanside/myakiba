import { beforeEach, describe, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import type { OrderItem, OrderedOrders } from "@myakiba/contracts/orders/types";
import type { OrderedList } from "@myakiba/contracts/shared/ordered-list";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase, writeUnguarded } from "../../../test/database";

const { collection, item, order } = figureSchema;

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-user");
        return id ? { user: { id }, session: { id: `session-${id}` } } : null;
      },
    },
  },
}));

const db = await createTestDatabase();
const { default: ordersRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(ordersRouter);

const failWhenArmed = (body: string) =>
  db.execute(
    `CREATE OR REPLACE FUNCTION fail_when_armed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${body} END $$`,
  );
await failWhenArmed("RETURN OLD;");
await db.execute(
  'CREATE TRIGGER fail_order_delete BEFORE DELETE ON "order" FOR EACH ROW EXECUTE FUNCTION fail_when_armed()',
);

const userId = "user-1";

beforeEach(async () => {
  await failWhenArmed("RETURN OLD;");
  await db.execute('TRUNCATE "user", item CASCADE');
  await db.insert(authSchema.user).values([
    { id: userId, name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: "user-2", name: "Aki", email: "a@example.com", username: "aki" },
  ]);
  await db.insert(item).values([
    { id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "item-1-other", ownerId: "user-2", externalId: 186, title: "Nendoroid Hatsune Miku" },
  ]);
  await db.insert(order).values([
    { id: "order-1", userId, title: "AmiAmi preorder" },
    { id: "order-2", userId, title: "HLJ preorder" },
    { id: "order-3", userId: "user-2", title: "Other user's order" },
  ]);
  await db.insert(collection).values([
    { id: "c-owned", userId, itemId: "item-1", orderId: "order-1", status: "Owned" },
    { id: "c-ordered", userId, itemId: "item-1", orderId: "order-1", status: "Ordered" },
    { id: "c-2", userId, itemId: "item-1", orderId: "order-2", status: "Ordered" },
    {
      id: "c-other",
      userId: "user-2",
      itemId: "item-1-other",
      orderId: "order-3",
      status: "Ordered",
    },
  ]);
});

const call = async (method: string, path: string, body?: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/orders${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body,
    }),
  );
  const json = response.headers.get("content-type")?.includes("json");
  return { status: response.status, body: json ? await response.json() : await response.text() };
};

const newOrder = {
  status: "Shipped",
  paid: false,
  title: "Combined shipment",
  shop: "AmiAmi",
  orderDate: "2026-01-05",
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

const answers = [
  [
    "merge",
    "POST",
    "/merge",
    { orderIds: ["order-1", "order-2"], newOrder, cascadeOptions: [] },
    200,
    "Orders merged successfully",
  ],
  [
    "split",
    "POST",
    "/split",
    { collectionIds: ["c-2"], newOrder, cascadeOptions: ["status"] },
    200,
    "Items split successfully",
  ],
  [
    "move",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-ordered"], orderIds: ["order-1"] },
    200,
    "Items moved successfully",
  ],
  [
    "move into another user's order",
    "PUT",
    "/move-items",
    { targetOrderId: "order-3", collectionIds: ["c-ordered"] },
    404,
    "Order not found",
  ],
  [
    "move another user's item",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-other"] },
    404,
    "Order items not found",
  ],
  [
    "move an item deleted in another tab",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-deleted"], orderIds: ["order-1"] },
    404,
    "Order items not found",
  ],
  [
    "update",
    "PUT",
    "/order-1?today=2026-06-15",
    { order: { title: "Renamed" }, cascadeOptions: [] },
    200,
    "Order updated successfully",
  ],
  [
    "update another user's order",
    "PUT",
    "/order-3?today=2026-06-15",
    { order: { title: "x" }, cascadeOptions: [] },
    404,
    "Order not found",
  ],
  [
    "fill",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: ["order-1"], fill: { field: "status", value: "Shipped" } },
    200,
    "Orders filled successfully",
  ],
  [
    "fill another user's order",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: ["order-3"], fill: { field: "status", value: "Shipped" } },
    404,
    "One or more orders not found",
  ],
  ["delete orders", "DELETE", "/", { orderIds: ["order-2"] }, 200, "Orders deleted successfully"],
  [
    "delete items",
    "DELETE",
    "/items",
    { collectionIds: ["c-2"] },
    200,
    "Order items deleted successfully",
  ],
  [
    "delete an item",
    "DELETE",
    "/order-1/items/c-ordered",
    undefined,
    200,
    "Order item deleted successfully",
  ],
  [
    "delete another user's item",
    "DELETE",
    "/order-3/items/c-other",
    undefined,
    404,
    "Order item not found",
  ],
  ["get another user's order", "GET", "/order-3", undefined, 404, "Order not found"],
  [
    "list another user's order items",
    "GET",
    "/order-3/items",
    undefined,
    200,
    { items: [], totalCount: 0 },
  ],
  ["list another user's item releases", "GET", "/order-3/item-releases", undefined, 200, []],
] as const;

describe("each orders route answers as before", () => {
  test.each(answers)("%s", async (_, method, path, body, status, answer) => {
    expect(await call(method, path, body && JSON.stringify(body))).toEqual({
      status,
      body: answer,
    });
  });

  test("ids", async () => {
    const { status, body } = await call("GET", "/ids?sort=title&order=asc");

    expect(status).toBe(200);
    expect(body).toMatchObject({
      ids: ["order-1", "order-2"],
      head: [
        { orderId: "order-1", itemCount: 2 },
        { orderId: "order-2", itemCount: 1 },
      ],
      totalCount: 2,
      activeOrders: 2,
    });
  });

  test("rows, in the order asked, without an id that is gone or another user's", async () => {
    const { status, body } = await call("GET", "/rows?ids=order-2,order-3,order-gone,order-1");

    expect(status).toBe(200);
    expect(body).toMatchObject([
      { orderId: "order-2", itemCount: 1 },
      { orderId: "order-1", itemCount: 2 },
    ]);
    expect(body).toHaveLength(2);
  });

  test.each([
    ["no ids", "/rows"],
    ["an empty list of ids", "/rows?ids="],
    ["more than 100 ids", `/rows?ids=${Array.from({ length: 101 }, (_, i) => `o-${i}`).join(",")}`],
  ])("rows with %s are refused", async (_, path) => {
    expect(await call("GET", path)).toMatchObject({ status: 422 });
  });

  test("ids answers every match in order and the rows of the first 50", async () => {
    const titles = Array.from({ length: 120 }, (_, i) => `Bulk ${String(i).padStart(3, "0")}`);
    await db.insert(order).values(titles.map((title, i) => ({ id: `bulk-${i}`, userId, title })));

    const { body } = (await call("GET", "/ids?search=Bulk&sort=title&order=desc")) as {
      body: OrderedOrders;
    };
    const ids = titles.map((_, i) => `bulk-${i}`).toReversed();

    expect(body).toMatchObject({ ids, totalCount: 120 });
    expect(body.head.map((row) => row.orderId)).toEqual(ids.slice(0, 50));
  });

  test.each(["shop", "total", "releaseDate"])(
    "ids sorted by %s sends its first rows exactly as rows does",
    async (sort) => {
      await db.insert(order).values(
        Array.from({ length: 60 }, (_, i) => ({
          id: `same-${i}`,
          userId,
          title: `Same ${i}`,
          shop: `Shop ${i % 7}`,
          taxes: i % 5,
          releaseDate: i % 3 === 0 ? null : `2026-0${1 + (i % 6)}-01`,
          releaseDatePrecision: "month" as const,
          createdAt: new Date(1_780_000_000_000 + i),
        })),
      );
      for (const direction of ["asc", "desc"]) {
        const { body } = (await call("GET", `/ids?sort=${sort}&order=${direction}`)) as {
          body: OrderedOrders;
        };
        const first = body.ids.slice(0, 50);
        expect(body.head).toHaveLength(50);
        expect(await call("GET", `/rows?ids=${first.join(",")}`)).toEqual({
          status: 200,
          body: body.head,
        });
      }
    },
  );

  test("ids stops at 20,000 and still counts every match in its totals", async () => {
    await db.execute(
      `INSERT INTO "order" (id, user_id, title, shipping_fee)
       SELECT 'many-' || n, '${userId}', 'Many ' || lpad(n::text, 5, '0'), 1
       FROM generate_series(1, 20003) AS n`,
    );
    const { body } = (await call("GET", "/ids?search=Many&sort=title&order=asc")) as {
      readonly body: OrderedOrders;
    };
    expect(body.ids).toHaveLength(20_000);
    expect([body.ids[0], body.ids.at(-1)]).toEqual(["many-1", "many-20000"]);
    expect(body).toMatchObject({ totalCount: 20_003, activeOrders: 20_003, unpaidCosts: 20_003 });
  });

  test("a fill and a delete each take 5,000 Orders", async () => {
    const orderIds = Array.from({ length: 5000 }, (_, i) => `many-${i}`);
    await db.insert(order).values(orderIds.map((id) => ({ id, userId, title: id })));

    const fill = { field: "shop", value: "HLJ" };
    expect(
      await call("PUT", "/fill?today=2026-06-15", JSON.stringify({ orderIds, fill })),
    ).toMatchObject({ status: 200 });
    expect(await call("GET", "/ids?shop=HLJ")).toMatchObject({ body: { totalCount: 5000 } });
    expect(await call("DELETE", "/", JSON.stringify({ orderIds }))).toMatchObject({ status: 200 });
    expect(await call("GET", "/ids?shop=HLJ")).toMatchObject({ body: { totalCount: 0 } });
  });

  test("get", async () => {
    expect(await call("GET", "/order-1")).toMatchObject({
      status: 200,
      body: { orderId: "order-1", title: "AmiAmi preorder", itemCount: 2 },
    });
  });

  test("items", async () => {
    const { status, body } = await call("GET", "/order-1/items?sort=createdAt&order=asc");

    expect(status).toBe(200);
    expect(body).toMatchObject({ items: [{ id: "c-ordered" }, { id: "c-owned" }], totalCount: 2 });
  });

  test("item ids answers every item of the Order in order and the rows of the first 50", async () => {
    await db.insert(collection).values(
      Array.from({ length: 120 }, (_, i) => ({
        id: `bulk-${i}`,
        userId,
        itemId: "item-1",
        orderId: "order-2",
        status: "Ordered" as const,
        price: i + 1,
        tags: i % 2 === 0 ? ["shelf"] : [],
      })),
    );

    const { body } = (await call("GET", "/order-2/items/ids?sort=price&order=desc")) as {
      body: OrderedList<OrderItem>;
    };

    const bulk = Array.from({ length: 120 }, (_, i) => `bulk-${i}`).toReversed();
    expect(body).toMatchObject({ ids: [...bulk, "c-2"], totalCount: 121 });
    expect(body.head).toHaveLength(50);
    const first = body.ids.slice(0, 50).join(",");
    expect(await call("GET", `/order-2/items/rows?ids=${first}`)).toEqual({
      status: 200,
      body: [...body.head],
    });
    const page = await call("GET", "/order-2/items?sort=price&order=desc&limit=50");
    expect(page.body).toEqual({
      items: [...body.head],
      totalCount: 121,
    });
  });

  test("an item of an Order answers its score as the text the Collection answers", async () => {
    await db.update(collection).set({ score: "8.0" }).where(eq(collection.id, "c-ordered"));

    const rows = await call("GET", "/order-1/items/rows?ids=c-ordered");
    expect(rows.body).toMatchObject([{ id: "c-ordered", score: "8.0" }]);
  });

  test("item rows, in the order asked, only of the Order's own items", async () => {
    const { status, body } = await call(
      "GET",
      "/order-1/items/rows?ids=c-owned,c-2,c-other,c-gone,c-ordered",
    );

    expect(status).toBe(200);
    expect(body).toMatchObject([{ id: "c-owned" }, { id: "c-ordered" }]);
    expect(body).toHaveLength(2);
  });
});

const readState = async () => ({
  orders: await db.select().from(order).orderBy(order.id),
  items: await db.select().from(collection).orderBy(collection.id),
});

const foreignIdWrites = [
  [
    "merge an own and another user's order",
    "POST",
    "/merge",
    { orderIds: ["order-1", "order-3"], newOrder, cascadeOptions: ["status"] },
    "One or more orders not found",
  ],
  [
    "merge only another user's order",
    "POST",
    "/merge",
    { orderIds: ["order-3"], newOrder, cascadeOptions: [] },
    "Order items not found",
  ],
  [
    "split an own and another user's item",
    "POST",
    "/split",
    { collectionIds: ["c-2", "c-other"], newOrder, cascadeOptions: ["status"] },
    "Order items not found",
  ],
  [
    "split only another user's item",
    "POST",
    "/split",
    { collectionIds: ["c-other"], newOrder, cascadeOptions: [] },
    "Order items not found",
  ],
  [
    "move an own and another user's item",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-ordered", "c-other"] },
    "Order items not found",
  ],
  [
    "move only another user's item",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-other"] },
    "Order items not found",
  ],
  [
    "fill an own and another user's order",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: ["order-1", "order-3"], fill: { field: "paid", value: true } },
    "One or more orders not found",
  ],
  [
    "fill only another user's order",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: ["order-3"], fill: { field: "paid", value: true } },
    "One or more orders not found",
  ],
  [
    "delete an own and another user's order",
    "DELETE",
    "/",
    { orderIds: ["order-2", "order-3"] },
    "One or more orders not found",
  ],
  [
    "delete only another user's order",
    "DELETE",
    "/",
    { orderIds: ["order-3"] },
    "One or more orders not found",
  ],
  [
    "delete an own and another user's item",
    "DELETE",
    "/items",
    { collectionIds: ["c-2", "c-other"] },
    "One or more order items not found",
  ],
  [
    "delete only another user's item",
    "DELETE",
    "/items",
    { collectionIds: ["c-other"] },
    "One or more order items not found",
  ],
] as const;

describe("a write that names any id the caller does not own answers 404 and changes nothing", () => {
  test.each(foreignIdWrites)("%s", async (_, method, path, body, answer) => {
    const before = await readState();

    expect(await call(method, path, JSON.stringify(body))).toEqual({ status: 404, body: answer });
    expect(await readState()).toEqual(before);
  });
});

const fixtureOrderIds = new Set(["order-1", "order-2", "order-3"]);
const orderName = (id: string | null) => (id === null || fixtureOrderIds.has(id) ? id : "new");
type Placement = {
  readonly orders: readonly (string | null)[];
  readonly items: Record<string, string | null>;
};
const readPlacement = async (): Promise<Placement> => {
  const orders = await db.select({ id: order.id }).from(order);
  const items = await db
    .select({ id: collection.id, orderId: collection.orderId })
    .from(collection);
  return {
    orders: orders.map(({ id }) => orderName(id)).toSorted(),
    items: Object.fromEntries(items.map(({ id, orderId }) => [id, orderName(orderId)])),
  };
};
const fixtureItems = {
  "c-owned": "order-1",
  "c-ordered": "order-1",
  "c-2": "order-2",
  "c-other": "order-3",
};

const repeatedIdWrites = [
  [
    "merge",
    "POST",
    "/merge",
    { orderIds: ["order-1", "order-1", "order-2"], newOrder, cascadeOptions: [] },
    "Orders merged successfully",
    {
      orders: ["new", "order-3"],
      items: { "c-owned": "new", "c-ordered": "new", "c-2": "new", "c-other": "order-3" },
    },
  ],
  [
    "split",
    "POST",
    "/split",
    { collectionIds: ["c-2", "c-2"], newOrder, cascadeOptions: [] },
    "Items split successfully",
    { orders: ["new", "order-1", "order-2", "order-3"], items: { ...fixtureItems, "c-2": "new" } },
  ],
  [
    "move",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: ["c-ordered", "c-ordered"], orderIds: ["order-1"] },
    "Items moved successfully",
    {
      orders: ["order-1", "order-2", "order-3"],
      items: { ...fixtureItems, "c-ordered": "order-2" },
    },
  ],
  [
    "fill",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: ["order-2", "order-2"], fill: { field: "paid", value: true } },
    "Orders filled successfully",
    { orders: ["order-1", "order-2", "order-3"], items: fixtureItems },
  ],
  [
    "delete orders",
    "DELETE",
    "/",
    { orderIds: ["order-2", "order-2"] },
    "Orders deleted successfully",
    {
      orders: ["order-1", "order-3"],
      items: { "c-owned": "order-1", "c-ordered": "order-1", "c-other": "order-3" },
    },
  ],
  [
    "delete items",
    "DELETE",
    "/items",
    { collectionIds: ["c-2", "c-2"] },
    "Order items deleted successfully",
    {
      orders: ["order-1", "order-2", "order-3"],
      items: { "c-owned": "order-1", "c-ordered": "order-1", "c-other": "order-3" },
    },
  ],
] as const;

describe("a write that repeats an own id applies it once", () => {
  test.each(repeatedIdWrites)("%s", async (_, method, path, body, answer, placement) => {
    expect(await call(method, path, JSON.stringify(body))).toEqual({ status: 200, body: answer });
    expect(await readPlacement()).toEqual(placement);
  });
});

const emptyListWrites = [
  [
    "merge",
    "POST",
    "/merge",
    { orderIds: [], newOrder, cascadeOptions: [] },
    "Order items not found",
  ],
  [
    "split",
    "POST",
    "/split",
    { collectionIds: [], newOrder, cascadeOptions: [] },
    "Order items not found",
  ],
  [
    "move",
    "PUT",
    "/move-items",
    { targetOrderId: "order-2", collectionIds: [] },
    "Order items not found",
  ],
  [
    "fill",
    "PUT",
    "/fill?today=2026-06-15",
    { orderIds: [], fill: { field: "paid", value: true } },
    "One or more orders not found",
  ],
  ["delete orders", "DELETE", "/", { orderIds: [] }, "One or more orders not found"],
  ["delete items", "DELETE", "/items", { collectionIds: [] }, "One or more order items not found"],
] as const;

describe("a write with an empty id list answers 404 and changes nothing", () => {
  test.each(emptyListWrites)("%s", async (_, method, path, body, answer) => {
    const before = await readState();

    expect(await call(method, path, JSON.stringify(body))).toEqual({ status: 404, body: answer });
    expect(await readState()).toEqual(before);
  });
});

describe("a failure after a write leaves nothing behind", () => {
  test("a merge that finds no order to delete keeps the new order and the moved items out", async () => {
    await writeUnguarded(db, (tx) =>
      tx
        .insert(collection)
        .values({ id: "c-stray", userId, itemId: "item-1", orderId: "order-3", status: "Ordered" }),
    );
    const before = await readState();

    expect(
      await call(
        "POST",
        "/merge",
        JSON.stringify({ orderIds: ["order-3"], newOrder, cascadeOptions: [] }),
      ),
    ).toEqual({
      status: 404,
      body: "One or more orders not found",
    });
    expect(await readState()).toEqual(before);
  });

  test("a database error in an order delete keeps the items it already deleted", async () => {
    await failWhenArmed("RAISE EXCEPTION 'injected order delete failure';");
    const before = await readState();

    expect(await call("DELETE", "/", JSON.stringify({ orderIds: ["order-1"] }))).toEqual({
      status: 500,
      body: "Failed to delete orders",
    });
    expect(await readState()).toEqual(before);
  });
});

type OrderRead = { readonly paid: boolean; readonly payment?: string };
type ItemRead = { readonly id: string; readonly paid?: boolean };

describe("Paid on an Order", () => {
  const read = async <T>(path: string): Promise<T> => {
    const { body } = await call("GET", path);
    return body as T;
  };
  const setPaid = (orderId: string, paid: boolean, cascadeOptions: string[]) =>
    call(
      "PUT",
      `/${orderId}?today=2026-06-15`,
      JSON.stringify({ order: { paid }, cascadeOptions }),
    );
  const fillPaid = (orderId: string, paid: boolean) =>
    call(
      "PUT",
      "/fill?today=2026-06-15",
      JSON.stringify({ orderIds: [orderId], fill: { field: "paid", value: paid } }),
    );

  test("an Order and its items answer the Order's Paid alone, with no payment state and no item Paid", async () => {
    expect(await setPaid("order-1", true, [])).toMatchObject({ status: 200 });
    const paidOrder = await read<OrderRead>("/order-1");
    expect(await fillPaid("order-1", false)).toMatchObject({ status: 200 });
    const unpaidOrder = await read<OrderRead>("/order-1");
    const { items } = await read<{ items: ItemRead[] }>("/order-1/items?limit=10");

    expect({
      paid: [paidOrder.paid, unpaidOrder.paid],
      payment: "payment" in paidOrder,
      itemPaid: items.some((row) => "paid" in row),
    }).toEqual({ paid: [true, false], payment: false, itemPaid: false });
  });

  test("the list narrows to Paid or Unpaid Orders", async () => {
    expect(await setPaid("order-2", true, [])).toMatchObject({ status: 200 });
    const ids = async (query: string) => {
      const answered = await read<{ ids: string[] }>(`/ids?${query}`);
      return answered.ids;
    };
    expect(await ids("paid=true")).toEqual(["order-2"]);
    expect(await ids("paid=false")).toEqual(["order-1"]);
  });
});
