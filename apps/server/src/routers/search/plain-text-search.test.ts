import { beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as z from "zod";
import { searchCommandDataSchema } from "@myakiba/contracts/search/schema";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, entry, entry_to_item, item, list, order } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";

initLogger({ enabled: false });

const userId = "viewer";

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: { getSession: async () => ({ user: { id: userId }, session: { id: "session" } }) },
  },
}));

const db = await createTestDatabase();
const { default: analyticsRouter } = await import("../analytics/index");
const { default: collectionRouter } = await import("../collection/index");
const { default: expensesRouter } = await import("../expenses/index");
const { default: ordersRouter } = await import("../orders/index");
const { default: searchRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" })
  .use(analyticsRouter)
  .use(collectionRouter)
  .use(expensesRouter)
  .use(ordersRouter)
  .use(searchRouter);

const TEXTS = [
  ["100%", "Bape 100%", "Bape 1000 Yen"],
  ["MG_01", "MG_01", "MGX01"],
  [String.raw`A\B`, String.raw`Side A\B`, "Side AB"],
  ["%", "Bape 100%", undefined],
  ["_", "MG_01", undefined],
] as const;

const STORED = [...new Set(TEXTS.flatMap(([, held, other]) => [held, other ?? held]))];

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Viewer", email: "viewer@example.com", username: "viewer" });
  const rows = STORED.map((text, index) => ({ text, id: `row-${index}` }));
  await db.insert(item).values(
    rows.map(({ text, id }, index) => ({
      id,
      ownerId: userId,
      externalId: index + 1,
      title: text,
      scale: text,
      category: "Prepainted" as const,
    })),
  );
  await db
    .insert(entry)
    .values(
      rows.map(({ text, id }) => ({ id, ownerId: userId, name: text, category: "Characters" })),
    );
  await db
    .insert(entry_to_item)
    .values(rows.map(({ id }) => ({ ownerId: userId, entryId: id, itemId: id })));
  await db.insert(order).values(
    rows.map(({ text, id }) => ({
      id,
      userId,
      title: text,
      shop: text,
      paid: true,
      orderDate: "2026-01-01",
      shippingFee: 100,
    })),
  );
  await db.insert(collection).values(
    rows.map(({ text, id }) => ({
      id,
      userId,
      itemId: id,
      orderId: id,
      shop: text,
      status: "Owned" as const,
      price: 100,
      orderDate: "2026-01-01",
    })),
  );
  await db.insert(list).values(rows.map(({ text, id }) => ({ id, userId, title: text })));
});

const SURFACES = {
  "the Item Entry filter": "/search/entries?search=",
  "the Order picker": "/search/orders?title=",
  Orders: "/orders/ids?search=",
  Collection: "/collection/ids?search=",
  "Analytics characters": "/analytics/characters?search=",
  "Analytics shops": "/analytics/shops?search=",
  "Analytics scales": "/analytics/scales?search=",
  "Expenses collection shops": "/expenses/shops?scope=collection&search=",
  "Expenses order shops": "/expenses/shops?scope=orders&search=",
  "Expenses shipping shops": "/expenses/shops?scope=shipping&search=",
} as const;

describe.each(Object.entries(SURFACES))("a search in %s", (_, path) => {
  test.each(TEXTS)("for %s finds only the text that holds it", async (search, held) => {
    const response = await app.handle(
      new Request(`http://localhost/api${path}${encodeURIComponent(search)}`),
    );

    expect(response.status).toBe(200);
    const body = await response.text();
    expect(STORED.filter((text) => body.includes(JSON.stringify(text)))).toEqual([held]);
  });
});

const MAX_LENGTH = 200;

test.each(
  Object.entries({
    ...SURFACES,
    "Cmd+K": "/search/command?search=",
    "the Item Database": "/search/items?query=",
    "an Expenses shop's row": "/expenses/shops/unassigned/expansion?scope=collection&search=",
  }),
)("%s takes a search of 200 characters and refuses a longer one", async (_, path) => {
  const statusOf = async (length: number) => {
    const response = await app.handle(
      new Request(`http://localhost/api${path}${"m".repeat(length)}`),
    );
    return response.status;
  };

  expect({
    longest: await statusOf(MAX_LENGTH),
    longer: await statusOf(MAX_LENGTH + 1),
  }).toEqual({ longest: 200, longer: 422 });
});

test("a saved Shop or scale longer than a search still opens its Analytics row", async () => {
  const long = { shop: "s".repeat(300), scale: "1".repeat(2000) };
  await db.insert(item).values({
    id: "long",
    ownerId: userId,
    externalId: 1000,
    title: "Long",
    scale: long.scale,
    category: "Prepainted",
  });
  await db
    .insert(collection)
    .values({ id: "long", userId, itemId: "long", shop: long.shop, status: "Owned" });
  const itemsOf = async (section: "shops" | "scales", match: string) => {
    const response = await app.handle(
      new Request(`http://localhost/api/analytics/${section}/items?match=${match}`),
    );
    const { items } = z
      .object({ items: z.array(z.object({ id: z.string() })) })
      .parse(await response.json());
    return items.map(({ id }) => id);
  };

  expect({
    shop: await itemsOf("shops", long.shop),
    scale: await itemsOf("scales", long.scale),
  }).toEqual({ shop: ["long"], scale: ["long"] });
});

test.each(TEXTS)(
  "Cmd+K for %s lists only the character, Order and List that hold it",
  async (search, held) => {
    const response = await app.handle(
      new Request(`http://localhost/api/search/command?search=${encodeURIComponent(search)}`),
    );
    const { searchData } = z
      .object({ searchData: searchCommandDataSchema })
      .parse(await response.json());

    expect({
      characters: searchData.characterResults.map(({ name }) => name),
      orders: searchData.orderResults.map(({ orderTitle }) => orderTitle),
      lists: searchData.listResults.map(({ listTitle }) => listTitle),
    }).toEqual({ characters: [held], orders: [held], lists: [held] });
  },
);
