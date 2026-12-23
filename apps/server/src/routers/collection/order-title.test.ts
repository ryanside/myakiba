import { expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";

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
const { default: collectionRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(collectionRouter);

const listSchema = z.object({
  head: z.array(z.object({ id: z.string(), orderTitle: z.string().nullable() })),
});

async function orderTitlesOf(userId: string) {
  const response = await app.handle(
    new Request("http://localhost/api/collection/ids", { headers: { "x-test-user": userId } }),
  );
  const { head } = listSchema.parse(await response.json());
  return Object.fromEntries(head.map((row) => [row.id, row.orderTitle]));
}

test("the Collection list names each Order Item's own Order, and no Order for an item outside one", async () => {
  await db.insert(authSchema.user).values([
    { id: "user-1", name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: "user-2", name: "Aki", email: "a@example.com", username: "aki" },
  ]);
  await db.insert(item).values([
    { id: "item-1", ownerId: "user-1", externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "item-aki", ownerId: "user-2", externalId: 186, title: "Nendoroid Hatsune Miku" },
  ]);
  await db.insert(order).values([
    { id: "order-1", userId: "user-1", title: "AmiAmi preorder" },
    { id: "order-aki", userId: "user-2", title: "Aki's order" },
  ]);
  await db.insert(collection).values([
    { id: "c-ordered", userId: "user-1", itemId: "item-1", orderId: "order-1", status: "Owned" },
    { id: "c-loose", userId: "user-1", itemId: "item-1", status: "Owned" },
    { id: "c-aki", userId: "user-2", itemId: "item-aki", orderId: "order-aki", status: "Owned" },
  ]);

  expect(await orderTitlesOf("user-1")).toEqual({
    "c-ordered": "AmiAmi preorder",
    "c-loose": null,
  });
  expect(await orderTitlesOf("user-2")).toEqual({ "c-aki": "Aki's order" });
});
