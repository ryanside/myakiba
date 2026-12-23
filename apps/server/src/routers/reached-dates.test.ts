import { beforeEach, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { asc } from "drizzle-orm";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";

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
const { default: ordersRouter } = await import("./orders/index");
const { default: collectionRouter } = await import("./collection/index");
const app = new Elysia({ prefix: "/api" }).use(ordersRouter).use(collectionRouter);

const userId = "user-1";
const createdAt = new Date("2026-01-05T10:20:30.456Z");
const COLLECTORS_TODAY = "2031-07-04";
const DATED = {
  paymentDate: "2026-01-10",
  shippingDate: "2026-01-20",
  collectionDate: "2026-01-25",
};

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  const orderRow = { userId, title: "Preorder", createdAt, updatedAt: createdAt };
  await db.insert(order).values([
    { ...orderRow, id: "o-dated", ...DATED },
    { ...orderRow, id: "o-ordered" },
    { ...orderRow, id: "o-owned", status: "Owned", collectionDate: DATED.collectionDate },
    { ...orderRow, id: "o-shipped", status: "Shipped", paid: true },
  ]);
  const itemRow = {
    userId,
    itemId: "item-1",
    orderId: "o-ordered",
    createdAt,
    updatedAt: createdAt,
  };
  await db.insert(collection).values([
    { ...itemRow, id: "i-dated", status: "Ordered", ...DATED },
    { ...itemRow, id: "i-loose", status: "Owned", orderId: null },
    { ...itemRow, id: "i-ordered", status: "Ordered" },
    { ...itemRow, id: "i-owned", status: "Owned" },
    { ...itemRow, id: "i-shipped", status: "Shipped" },
  ]);
});

type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };
type Changes = Readonly<Record<string, Readonly<Record<string, Json>>>>;

const put = async (path: string, body: Json, query = `?today=${COLLECTORS_TODAY}`) => {
  const response = await app.handle(
    new Request(`http://localhost/api${path}${query}`, {
      method: "PUT",
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return response.status;
};

const editOrder = (orderId: string, edit: Json, cascadeOptions: readonly string[] = ["status"]) =>
  put(`/orders/${orderId}`, { order: edit, cascadeOptions });
const fillOrders = (orderIds: readonly string[], fill: Json) =>
  put("/orders/fill", { orderIds, fill });
const fillItems = (ids: readonly string[], fill: Json) => put("/collection/fill", { ids, fill });

const readState = async () => ({
  orders: await db.select().from(order).orderBy(asc(order.id)),
  items: await db.select().from(collection).orderBy(asc(collection.id)),
});
type State = Awaited<ReturnType<typeof readState>>;

const itemEdit = (row: State["items"][number], changes: Readonly<Record<string, Json>>) => ({
  status: row.status,
  count: row.count,
  score: row.score,
  price: row.price,
  shop: row.shop,
  orderDate: row.orderDate,
  paymentDate: row.paymentDate,
  shippingDate: row.shippingDate,
  collectionDate: row.collectionDate,
  shippingMethod: row.shippingMethod,
  tags: row.tags,
  notes: row.notes,
  releaseId: row.releaseId,
  condition: row.condition,
  ...changes,
});
const editItem = (row: State["items"][number], changes: Readonly<Record<string, Json>>) =>
  put(`/collection/${row.id}`, itemEdit(row, changes));

const withChanges = <Row extends { readonly id: string; readonly updatedAt: Date }>(
  rows: readonly Row[],
  changes: Changes = {},
) => rows.map(({ updatedAt: _updatedAt, ...row }) => ({ ...row, ...changes[row.id] }));

async function expectOnly(before: State, changes: { orders?: Changes; items?: Changes }) {
  const after = await readState();
  expect(withChanges(after.orders)).toEqual(withChanges(before.orders, changes.orders));
  expect(withChanges(after.items)).toEqual(withChanges(before.items, changes.items));
}

const itemOf = (state: State, id: string) => {
  const row = state.items.find((candidate) => candidate.id === id);
  if (!row) throw new Error(`${id} is gone`);
  return row;
};

const REACHED = [
  [{ status: "Shipped" }, "shippingDate"],
  [{ status: "Owned" }, "collectionDate"],
  [{ paid: true }, "paymentDate"],
] as const;
const STATUS_REACHED = [
  ["Shipped", "shippingDate"],
  ["Owned", "collectionDate"],
] as const;

describe("an Order edit that reaches Shipped, Owned or Paid", () => {
  test.each(REACHED)("%o dates a blank %s with the collector's today", async (sent, date) => {
    const before = await readState();

    expect(await editOrder("o-ordered", sent, [])).toBe(200);

    await expectOnly(before, { orders: { "o-ordered": { ...sent, [date]: COLLECTORS_TODAY } } });
  });

  test.each(REACHED)(
    "%o with a blank %s sent beside it still dates it today",
    async (sent, date) => {
      const before = await readState();

      expect(await editOrder("o-ordered", { ...sent, [date]: null }, [])).toBe(200);

      await expectOnly(before, { orders: { "o-ordered": { ...sent, [date]: COLLECTORS_TODAY } } });
    },
  );

  test.each(REACHED)("%o stores a %s sent beside it as sent", async (sent, date) => {
    const before = await readState();

    expect(await editOrder("o-ordered", { ...sent, [date]: "2026-02-02" }, [])).toBe(200);

    await expectOnly(before, { orders: { "o-ordered": { ...sent, [date]: "2026-02-02" } } });
  });

  test.each(REACHED)("%o keeps a %s the Order already holds", async (sent) => {
    const before = await readState();

    expect(await editOrder("o-dated", sent, [])).toBe(200);

    await expectOnly(before, { orders: { "o-dated": sent } });
  });

  test.each(STATUS_REACHED)(
    "%s dates each Order Item the status cascade moves by its own blank %s",
    async (status, date) => {
      const before = await readState();

      expect(await editOrder("o-ordered", { status })).toBe(200);

      await expectOnly(before, {
        orders: { "o-ordered": { status, [date]: COLLECTORS_TODAY } },
        items: { "i-ordered": { status, [date]: COLLECTORS_TODAY }, "i-dated": { status } },
      });
    },
  );

  test("a Shipping Date sent with Shipped reaches the Order Items it is copied to, in place of today", async () => {
    const before = await readState();
    const sent = { status: "Shipped", shippingDate: "2026-02-02" };

    expect(await editOrder("o-ordered", sent, ["status", "shippingDate"])).toBe(200);

    await expectOnly(before, {
      orders: { "o-ordered": sent },
      items: {
        "i-dated": { status: "Shipped" },
        "i-ordered": sent,
        "i-owned": { shippingDate: "2026-02-02" },
        "i-shipped": { shippingDate: "2026-02-02" },
      },
    });
  });

  test("Paid dates the Order alone", async () => {
    const before = await readState();

    expect(await editOrder("o-ordered", { paid: true }, ["status", "paymentDate"])).toBe(200);

    await expectOnly(before, {
      orders: { "o-ordered": { paid: true, paymentDate: COLLECTORS_TODAY } },
    });
  });

  test("an Order already Shipped and Paid is never dated, so a cleared date stays cleared", async () => {
    const before = await readState();
    const resent = { title: "Renamed", status: "Shipped", paid: true, shippingDate: null };

    expect(await editOrder("o-shipped", { ...resent, paymentDate: null })).toBe(200);

    await expectOnly(before, { orders: { "o-shipped": { title: "Renamed" } } });
  });

  test("Owned back to Shipped keeps the Collection Date and dates a blank Shipping Date", async () => {
    const before = await readState();

    expect(await editOrder("o-owned", { status: "Shipped" }, [])).toBe(200);

    await expectOnly(before, {
      orders: { "o-owned": { status: "Shipped", shippingDate: COLLECTORS_TODAY } },
    });
  });

  test("back to Ordered and Unpaid clears no date", async () => {
    await db.update(order).set({ status: "Owned", paid: true });
    const before = await readState();

    expect(await editOrder("o-dated", { status: "Ordered", paid: false }, [])).toBe(200);

    await expectOnly(before, { orders: { "o-dated": { status: "Ordered", paid: false } } });
  });

  test("entering a date sets no status and no Paid", async () => {
    const before = await readState();
    const dates = {
      paymentDate: "2026-03-01",
      shippingDate: "2026-03-02",
      collectionDate: "2026-03-03",
    };

    expect(await editOrder("o-ordered", dates, [])).toBe(200);

    await expectOnly(before, { orders: { "o-ordered": dates } });
  });
});

describe("an Order fill that reaches Shipped, Owned or Paid", () => {
  test("Paid dates each Order it turns Paid, and no Order Item", async () => {
    const before = await readState();

    expect(
      await fillOrders(["o-dated", "o-ordered", "o-shipped"], { field: "paid", value: true }),
    ).toBe(200);

    await expectOnly(before, {
      orders: {
        "o-dated": { paid: true },
        "o-ordered": { paid: true, paymentDate: COLLECTORS_TODAY },
      },
    });
  });

  test("Unpaid clears no Payment Date", async () => {
    await db.update(order).set({ paid: true });
    const before = await readState();

    expect(await fillOrders(["o-dated", "o-ordered"], { field: "paid", value: false })).toBe(200);

    await expectOnly(before, {
      orders: { "o-dated": { paid: false }, "o-ordered": { paid: false } },
    });
  });

  test("Shipped dates each Order and Order Item it moves, by that row's own status and date", async () => {
    const before = await readState();
    const orderIds = ["o-dated", "o-ordered", "o-owned", "o-shipped"];
    const status = "Shipped";

    expect(await fillOrders(orderIds, { field: "status", value: status })).toBe(200);

    await expectOnly(before, {
      orders: {
        "o-dated": { status },
        "o-ordered": { status, shippingDate: COLLECTORS_TODAY },
        "o-owned": { status, shippingDate: COLLECTORS_TODAY },
      },
      items: {
        "i-dated": { status },
        "i-ordered": { status, shippingDate: COLLECTORS_TODAY },
        "i-owned": { status, shippingDate: COLLECTORS_TODAY },
      },
    });
  });

  test("Owned dates each Order and Order Item it moves, by that row's own status and date", async () => {
    const before = await readState();
    const orderIds = ["o-dated", "o-ordered", "o-owned", "o-shipped"];
    const status = "Owned";

    expect(await fillOrders(orderIds, { field: "status", value: status })).toBe(200);

    await expectOnly(before, {
      orders: {
        "o-dated": { status },
        "o-ordered": { status, collectionDate: COLLECTORS_TODAY },
        "o-shipped": { status, collectionDate: COLLECTORS_TODAY },
      },
      items: {
        "i-dated": { status },
        "i-ordered": { status, collectionDate: COLLECTORS_TODAY },
        "i-shipped": { status, collectionDate: COLLECTORS_TODAY },
      },
    });
  });
});

describe("a Collection Item edit that reaches Shipped or Owned", () => {
  test.each(STATUS_REACHED)(
    "%s dates a blank %s with the collector's today",
    async (status, date) => {
      const before = await readState();

      expect(await editItem(itemOf(before, "i-ordered"), { status })).toBe(200);

      await expectOnly(before, { items: { "i-ordered": { status, [date]: COLLECTORS_TODAY } } });
    },
  );

  test.each(STATUS_REACHED)("%s stores a %s sent beside it as sent", async (status, date) => {
    const before = await readState();
    const sent = { status, [date]: "2026-02-02" };

    expect(await editItem(itemOf(before, "i-ordered"), sent)).toBe(200);

    await expectOnly(before, { items: { "i-ordered": sent } });
  });

  test("an Order Item already Shipped is never dated, so a cleared date stays cleared", async () => {
    const before = await readState();

    expect(await editItem(itemOf(before, "i-shipped"), { notes: "Box dented" })).toBe(200);

    await expectOnly(before, { items: { "i-shipped": { notes: "Box dented" } } });
  });
});

describe("a Collection fill that reaches Shipped or Owned", () => {
  test.each(STATUS_REACHED)(
    "%s dates each Order Item it moves, by that row's own status and %s",
    async (status, date) => {
      const before = await readState();
      const ids = ["i-dated", "i-ordered", "i-owned", "i-shipped"];
      const moved = (id: string) =>
        itemOf(before, id).status === status ? {} : { [date]: COLLECTORS_TODAY };

      expect(await fillItems(ids, { field: "status", value: status })).toBe(200);

      await expectOnly(before, {
        items: {
          "i-dated": { status },
          "i-ordered": { status, [date]: COLLECTORS_TODAY },
          "i-owned": { status, ...moved("i-owned") },
          "i-shipped": { status, ...moved("i-shipped") },
        },
      });
    },
  );
});

describe("a write that could reach a status needs the collector's today", () => {
  const YEAR_ZERO = "?today=0000-01-01";
  const shippedEdit = { order: { status: "Shipped" }, cascadeOptions: [] };
  const paidFill = { orderIds: ["o-ordered"], fill: { field: "paid", value: true } };
  const boardMove = { status: "Shipped", anchorId: "o-dated", placement: "after" };
  const ownedFill = { ids: ["i-ordered"], fill: { field: "status", value: "Owned" } };
  const WRITES = [
    ["an Order edit without it", "/orders/o-ordered", shippedEdit, ""],
    ["a move on the board without it", "/orders/o-ordered/board-move", boardMove, ""],
    ["a move on the board in year zero", "/orders/o-ordered/board-move", boardMove, YEAR_ZERO],
    ["an Order fill without it", "/orders/fill", paidFill, ""],
    ["a Collection fill without it", "/collection/fill", ownedFill, ""],
    [
      "a Collection fill on a day that is no date",
      "/collection/fill",
      ownedFill,
      "?today=tomorrow",
    ],
    ["an Order edit in year zero", "/orders/o-ordered", shippedEdit, YEAR_ZERO],
    ["an Order fill in year zero", "/orders/fill", paidFill, YEAR_ZERO],
    ["a Collection fill in year zero", "/collection/fill", ownedFill, YEAR_ZERO],
  ] as const;

  test.each(WRITES)("%s answers 422 and writes nothing", async (_, path, body, query) => {
    const before = await readState();

    expect(await put(path, body, query)).toBe(422);

    await expectOnly(before, {});
  });

  test.each([
    ["without it", ""],
    ["in year zero", YEAR_ZERO],
  ])("a Collection Item edit %s answers 422 and writes nothing", async (_, query) => {
    const before = await readState();
    const body = itemEdit(itemOf(before, "i-ordered"), { status: "Shipped" });

    expect(await put("/collection/i-ordered", body, query)).toBe(422);

    await expectOnly(before, {});
  });
});
