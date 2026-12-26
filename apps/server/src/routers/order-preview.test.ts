import { beforeAll, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, list, listMember, order } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";

initLogger({ enabled: false });

const userId = "viewer";

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: {
      getSession: async () => ({
        user: { id: userId, emailVerified: true, currency: "JPY" },
        session: { id: "session" },
      }),
    },
  },
}));

const db = await createTestDatabase();
const { default: calendarRouter } = await import("./calendar/index");
const { default: dashboardRouter } = await import("./dashboard/index");
const { default: expensesRouter } = await import("./expenses/index");
const { default: listsRouter } = await import("./lists/index");
const { default: ordersRouter } = await import("./orders/index");
const { default: searchRouter } = await import("./search/index");
const app = new Elysia({ prefix: "/api" })
  .use(calendarRouter)
  .use(dashboardRouter)
  .use(expensesRouter)
  .use(listsRouter)
  .use(ordersRouter)
  .use(searchRouter);

const picture = (name: string) => `https://example.com/${name}.jpg`;

/** Oldest first. The picture "f" is on the oldest item and on a newer one. */
const PICTURES = ["f", "a", "b", "c", "f", "d", "e"];

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Viewer", email: "viewer@example.com", username: "viewer" });
  await db.insert(item).values(
    PICTURES.map((name, index) => ({
      id: `item-${index}`,
      ownerId: userId,
      externalId: index + 1,
      title: `Item ${index}`,
      legacyImageUrl: picture(name),
    })),
  );
  await db.insert(order).values({
    id: "order-1",
    userId,
    title: "Pictured",
    shop: "AmiAmi",
    status: "Shipped",
    paid: true,
    orderDate: "2026-06-01",
    paymentDate: "2026-06-01",
    releaseDate: "2026-06-15",
  });
  await db.insert(collection).values(
    PICTURES.map((_, index) => ({
      id: `c-${index}`,
      userId,
      itemId: `item-${index}`,
      orderId: "order-1",
      shop: "AmiAmi",
      price: 100,
      createdAt: new Date(Date.UTC(2026, 0, index + 1)),
    })),
  );
  await db.insert(list).values({ id: "list-1", userId, title: "Shelf" });
  await db.insert(listMember).values({ listId: "list-1", userId, orderId: "order-1", position: 0 });
  const moved = await app.handle(
    new Request("http://localhost/api/orders/order-1/items/order", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ movedIds: ["c-0"], anchorId: null, placement: "before" }),
    }),
  );
  expect(moved.status).toBe(200);
});

test.each([
  "/orders/ids",
  "/orders/rows?ids=order-1",
  "/dashboard",
  "/dashboard/monthly?month=6&year=2026",
  "/calendar?view=orders&month=6&year=2026",
  "/search/orders",
  "/search/command?search=Pictured",
  "/lists/list-1/members",
  "/lists?limit=20&offset=0",
  "/expenses/shops/shop:AmiAmi/expansion?scope=orders",
])("%s shows an Order's pictures in the order its items were moved into", async (path) => {
  const response = await app.handle(new Request(`http://localhost/api${path}`));
  const body = await response.text();
  const pictures = body.match(/https:\/\/example\.com\/\w\.jpg/gu);

  expect(pictures?.slice(0, 4)).toEqual(["f", "e", "d", "c"].map(picture));
});
