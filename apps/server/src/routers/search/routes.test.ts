import { beforeEach, describe, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as z from "zod";
import {
  itemDatabaseSearchResponseSchema,
  searchCommandDataSchema,
  searchEntriesResponseSchema,
  suggestedEntriesResponseSchema,
} from "@myakiba/contracts/search/schema";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";
import { SUGGESTED_ENTRY_LIMIT } from "./model";

const { collection, entry, entry_to_item, item, item_release, list, order, wishlistItem } =
  figureSchema;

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
const { default: searchRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(searchRouter);

const userId = "user-1";

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item, entry CASCADE');
  await db.insert(authSchema.user).values([
    { id: userId, name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: "user-2", name: "Aki", email: "a@example.com", username: "aki" },
  ]);
  await db.insert(item).values([
    { id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "item-2", ownerId: userId, externalId: 1860, title: "Figma Miku" },
    { id: "item-3", ownerId: userId, externalId: 300, title: "Rin" },
    {
      id: "item-custom",
      ownerId: userId,
      externalId: null,
      source: "custom",
      title: "Custom Miku",
    },
    { id: "aki-1", ownerId: "user-2", externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "aki-2", ownerId: "user-2", externalId: 1860, title: "Figma Miku" },
    { id: "aki-3", ownerId: "user-2", externalId: 300, title: "Rin" },
  ]);
  await db.insert(item_release).values([
    {
      itemId: "item-1",
      date: "2026-01-01",
      datePrecision: "day",
      price: 4000,
      priceCurrency: "JPY",
    },
    {
      itemId: "item-1",
      date: "2026-06-01",
      datePrecision: "day",
      price: 4500,
      priceCurrency: "JPY",
    },
  ]);
  await db.insert(entry).values([
    { id: "entry-1", ownerId: userId, name: "Miku Artist", category: "Artists" },
    { id: "entry-2", ownerId: userId, name: "Another Miku", category: "Characters" },
    {
      id: "entry-custom",
      ownerId: userId,
      name: "Custom Miku",
      category: "Artists",
      source: "custom",
    },
    { id: "aki-entry", ownerId: "user-2", name: "Their Miku", category: "Characters" },
  ]);
  await db
    .insert(entry_to_item)
    .values({ ownerId: userId, entryId: "entry-1", itemId: "item-3", role: "" });
  await db.insert(order).values([
    { id: "order-1", userId, title: "Miku preorder" },
    { id: "order-2", userId, title: "Rin preorder" },
    { id: "order-3", userId: "user-2", title: "Other user's Miku order" },
  ]);
  await db.insert(collection).values([
    { id: "c-1", userId, itemId: "item-1", orderId: "order-1" },
    { id: "c-other", userId: "user-2", itemId: "aki-2", orderId: "order-3" },
  ]);
});

const call = async (path: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/search${path}`, { headers: { "x-test-user": userId } }),
  );
  const json = response.headers.get("content-type")?.includes("json");
  return { status: response.status, body: json ? await response.json() : await response.text() };
};

describe("each search route answers as before", () => {
  test("command search finds the viewer's Items, characters and Orders", async () => {
    await db
      .insert(entry_to_item)
      .values({ ownerId: userId, entryId: "entry-2", itemId: "item-1", role: "" });
    await db.insert(wishlistItem).values({ userId, itemId: "item-2" });
    await db
      .update(order)
      .set({ shop: "AmiAmi", status: "Shipped", paid: true })
      .where(eq(order.id, "order-1"));

    expect(await call("/command?search=miku")).toEqual({
      status: 200,
      body: {
        searchData: {
          itemResults: [
            {
              itemId: "item-2",
              externalId: 1860,
              title: "Figma Miku",
              image: null,
              category: null,
              collectionCount: 0,
              onOrderCount: 0,
              wishlisted: true,
            },
            {
              itemId: "item-1",
              externalId: 186,
              title: "Nendoroid Hatsune Miku",
              image: null,
              category: null,
              collectionCount: 1,
              onOrderCount: 0,
              wishlisted: false,
            },
            {
              itemId: "item-3",
              externalId: 300,
              title: "Rin",
              image: null,
              category: null,
              collectionCount: 0,
              onOrderCount: 0,
              wishlisted: false,
            },
          ],
          characterResults: [{ entryId: "entry-2", name: "Another Miku", ownedCount: 1 }],
          orderResults: [
            {
              orderId: "order-1",
              orderTitle: "Miku preorder",
              itemImages: [],
              shop: "AmiAmi",
              status: "Shipped",
              paid: true,
            },
          ],
          listResults: [],
        },
      },
    });
  });

  test.each(["miku", "186", "artist", "nendoroid hatsune miku", "mikku", "0186", "4580590123456"])(
    "command search for %s shows the Items the Item Database page opens on",
    async (search) => {
      await db.insert(item).values(
        Array.from({ length: 4 }, (_, index) => ({
          id: `item-more-${index}`,
          ownerId: userId,
          externalId: 18_600 + index,
          title: `Miku ${"extra ".repeat(index)}`,
          createdAt: new Date(2026, 0, index + 1),
        })),
      );

      const [menu, page] = await Promise.all([
        call(`/command?search=${search}`),
        call(`/items?query=${search}`),
      ]);

      const { searchData } = z.object({ searchData: searchCommandDataSchema }).parse(menu.body);
      const { items } = itemDatabaseSearchResponseSchema.parse(page.body);
      expect(searchData.itemResults.map((found) => found.itemId)).toEqual(
        items.slice(0, 3).map((found) => found.itemId),
      );
    },
  );

  const itemIdsFor = async (search: string) => {
    const query = encodeURIComponent(search);
    const [menu, page] = await Promise.all([
      call(`/command?search=${query}`),
      call(`/items?query=${query}`),
    ]);
    const { searchData } = z.object({ searchData: searchCommandDataSchema }).parse(menu.body);
    const { items } = itemDatabaseSearchResponseSchema.parse(page.body);
    return {
      menu: searchData.itemResults.map(({ itemId }) => itemId),
      page: items.map(({ itemId }) => itemId),
    };
  };

  test.each([
    ["100%", "Be@rbrick Bape 100%", "Be@rbrick Bape 1000 Yen"],
    ["MG_01", "Gundam MG_01", "Gundam MGX01"],
    ["A\\B", "Side A\\B Set", "Side AB Set"],
  ])("Item search takes %s as plain text", async (search, title, lookalike) => {
    await db.insert(item).values([
      { id: "item-plain", ownerId: userId, externalId: 7001, title },
      { id: "item-lookalike", ownerId: userId, externalId: 7002, title: lookalike },
    ]);

    expect(await itemIdsFor(search)).toEqual({ menu: ["item-plain"], page: ["item-plain"] });
  });

  test("Item search for one or two letters lists the newest matches first", async () => {
    await db.insert(item).values([
      {
        id: "item-word",
        ownerId: userId,
        externalId: 7001,
        title: "Doll Zu",
        createdAt: new Date(2030, 0, 1),
      },
      {
        id: "item-newer",
        ownerId: userId,
        externalId: 7002,
        title: "Suzuka",
        createdAt: new Date(2030, 0, 2),
      },
    ]);

    const newestFirst = { menu: ["item-newer", "item-word"], page: ["item-newer", "item-word"] };
    expect(await itemIdsFor("zu")).toEqual(newestFirst);
    expect(await itemIdsFor("z")).toEqual(newestFirst);
  });

  test("command search counts a character's Owned Collection Items, as the Collection page lists", async () => {
    await db.insert(entry).values([
      { id: "entry-exact", ownerId: userId, name: "Miku", category: "Characters" },
      { id: "entry-wished", ownerId: userId, name: "Miku Nakano", category: "Characters" },
      { id: "entry-no-items", ownerId: userId, name: "Miku Itemless", category: "Characters" },
    ]);
    await db.insert(entry_to_item).values([
      { ownerId: userId, entryId: "entry-2", itemId: "item-1", role: "" },
      { ownerId: userId, entryId: "entry-2", itemId: "item-3", role: "" },
      { ownerId: userId, entryId: "entry-exact", itemId: "item-2", role: "" },
      { ownerId: userId, entryId: "entry-wished", itemId: "item-2", role: "" },
      { ownerId: "user-2", entryId: "aki-entry", itemId: "aki-2", role: "" },
    ]);
    await db.insert(collection).values([
      { id: "c-second-copy", userId, itemId: "item-1" },
      { id: "c-ordered", userId, itemId: "item-3", orderId: "order-2", status: "Ordered" },
    ]);

    expect(await call("/command?search=miku")).toMatchObject({
      status: 200,
      body: {
        searchData: {
          characterResults: [
            { entryId: "entry-exact", name: "Miku", ownedCount: 0 },
            { entryId: "entry-2", name: "Another Miku", ownedCount: 2 },
            { entryId: "entry-wished", name: "Miku Nakano", ownedCount: 0 },
          ],
        },
      },
    });
  });

  test("command search finds only the viewer's Lists, in the order the viewer arranged them", async () => {
    await db.insert(list).values([
      { id: "list-second", userId, title: "Miku shelf", position: 1 },
      { id: "list-first", userId, title: "Best of MIKU", position: 0 },
      { id: "list-rin", userId, title: "Rin shelf", position: 2 },
      { id: "list-other", userId: "user-2", title: "Other user's Miku shelf", position: 0 },
    ]);

    expect(await call("/command?search=miku")).toMatchObject({
      status: 200,
      body: {
        searchData: {
          listResults: [
            { listId: "list-first", listTitle: "Best of MIKU" },
            { listId: "list-second", listTitle: "Miku shelf" },
          ],
        },
      },
    });
  });

  test("command search stops at 5 Lists", async () => {
    await db.insert(list).values(
      Array.from({ length: 6 }, (_, position) => ({
        id: `list-${position}`,
        userId,
        title: `Miku ${position}`,
        position,
      })),
    );

    expect(await call("/command?search=miku")).toMatchObject({
      status: 200,
      body: {
        searchData: {
          listResults: [
            { listId: "list-0" },
            { listId: "list-1" },
            { listId: "list-2" },
            { listId: "list-3" },
            { listId: "list-4" },
          ],
        },
      },
    });
  });

  test("item database search ranks an exact id before a prefix, then a title, then an entry", async () => {
    const { status, body } = await call("/items?query=186");

    expect(status).toBe(200);
    expect(body).toEqual({
      items: [
        {
          itemId: "item-1",
          externalId: 186,
          title: "Nendoroid Hatsune Miku",
          image: null,
          category: null,
          latestRelease: {
            date: { start: "2026-06-01", precision: "day" },
            price: 4500,
            priceCurrency: "JPY",
          },
          collectionCount: 1,
          onOrderCount: 0,
          wishlisted: false,
        },
        {
          itemId: "item-2",
          externalId: 1860,
          title: "Figma Miku",
          image: null,
          category: null,
          latestRelease: null,
          collectionCount: 0,
          onOrderCount: 0,
          wishlisted: false,
        },
      ],
      totalCount: 2,
    });
    expect(await call("/items?query=artist")).toMatchObject({
      status: 200,
      body: { items: [{ itemId: "item-3" }] },
    });
  });

  test("item database search puts an Item at its best match, and ties newest first, then by id", async () => {
    const old = new Date("2026-01-01T00:00:00Z");
    const recent = new Date("2026-02-01T00:00:00Z");
    await db.insert(entry).values([
      { id: "has", ownerId: userId, name: "No 1234", category: "Companies" },
      { id: "like", ownerId: userId, name: "1235", category: "Artists" },
    ]);
    // In the order the search ranks them. All but the last also match by an Item Entry.
    const ranked = [
      { id: "exact-id", externalId: 1234, title: "Rei", createdAt: old },
      { id: "id-prefix", externalId: 12_345, title: "1234", createdAt: old },
      { id: "equal-title", externalId: 21, title: "1234", createdAt: old },
      { id: "word-newer", externalId: 22, title: "Figure 1234", createdAt: recent },
      { id: "word-b", externalId: 23, title: "Figure 1234", createdAt: old },
      { id: "word-a", externalId: 24, title: "Figure 1234", createdAt: old },
      { id: "part-of-word", externalId: 25, title: "Figure 12340", createdAt: recent },
      { id: "like-title", externalId: 26, title: "1235", createdAt: recent },
      { id: "entry-b", externalId: 27, title: "Rin", createdAt: recent },
      { id: "entry-a", externalId: 28, title: "Rin", createdAt: recent },
      { id: "like-entry", externalId: 29, title: "Rin", createdAt: recent },
    ];
    await db.insert(item).values(ranked.map((row) => ({ ...row, ownerId: userId })));
    await db
      .insert(entry_to_item)
      .values(
        ranked.flatMap(({ id }) => [
          { ownerId: userId, entryId: "like", itemId: id },
          ...(id === "like-entry" ? [] : [{ ownerId: userId, entryId: "has", itemId: id }]),
        ]),
      );

    const search = async (page: number, pageSize: number) => {
      const { body } = await call(`/items?query=1234&page=${page}&pageSize=${pageSize}`);
      const { items, totalCount } = itemDatabaseSearchResponseSchema.parse(body);
      expect(totalCount).toBe(ranked.length);
      return items.map(({ itemId }) => itemId);
    };
    const ids = ranked.map(({ id }) => id);
    expect(await search(1, 100)).toEqual(ids);
    const single = await Promise.all(ids.map((_, page) => search(page + 1, 1)));
    expect(single.flat()).toEqual(ids);
  });

  test("item database search badges count only the viewer's Collection Items and Wishlist", async () => {
    await db.insert(collection).values([
      { id: "c-plain", userId, itemId: "item-1" },
      { id: "c-ordered", userId, itemId: "item-2", orderId: "order-2", status: "Ordered" },
      { id: "c-paid", userId, itemId: "item-3", status: "Ordered" },
      { id: "c-shipped", userId, itemId: "item-3", status: "Shipped" },
      { id: "c-other-2", userId: "user-2", itemId: "aki-1", status: "Ordered" },
      { id: "c-other-3", userId: "user-2", itemId: "aki-3" },
    ]);
    await db.insert(wishlistItem).values([
      { userId, itemId: "item-2" },
      { userId: "user-2", itemId: "aki-1" },
    ]);

    const { status, body } = await call("/items?query=miku");

    expect(status).toBe(200);
    const badges = Object.fromEntries(
      itemDatabaseSearchResponseSchema.parse(body).items.map((found) => [
        found.itemId,
        {
          collectionCount: found.collectionCount,
          onOrderCount: found.onOrderCount,
          wishlisted: found.wishlisted,
        },
      ]),
    );
    expect(badges).toEqual({
      "item-1": { collectionCount: 2, onOrderCount: 0, wishlisted: false },
      "item-2": { collectionCount: 0, onOrderCount: 1, wishlisted: true },
      "item-3": { collectionCount: 0, onOrderCount: 2, wishlisted: false },
    });
  });

  test("item database search with no query lists every MFC item of the viewer's, newest first", async () => {
    expect(await call("/items?page=1&pageSize=2")).toMatchObject({
      status: 200,
      body: { items: [{}, {}], totalCount: 3 },
    });
  });

  test("item database search past the last page", async () => {
    expect(await call("/items?page=9&pageSize=2")).toEqual({
      status: 200,
      body: { items: [], totalCount: 3 },
    });
  });

  test("entry search finds the viewer's MFC entries by name", async () => {
    expect(await call("/entries?search=miku")).toEqual({
      status: 200,
      body: {
        entries: [
          { id: "entry-2", name: "Another Miku", category: "Characters" },
          { id: "entry-1", name: "Miku Artist", category: "Artists" },
        ],
      },
    });
  });

  test("entry names answers the viewer's entries with those ids and leaves out the rest", async () => {
    const { status, body } = await call(
      "/entries/names?ids=entry-2&ids=entry-1&ids=aki-entry&ids=entry-gone",
    );

    expect(status).toBe(200);
    const { entries } = searchEntriesResponseSchema.parse(body);
    expect(entries.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "entry-1", name: "Miku Artist", category: "Artists" },
      { id: "entry-2", name: "Another Miku", category: "Characters" },
    ]);
    expect(await call("/entries/names?ids=entry-1")).toEqual({
      status: 200,
      body: { entries: [{ id: "entry-1", name: "Miku Artist", category: "Artists" }] },
    });
  });

  test("suggested entries rank the viewer's entries by Collection Items, then name, then id", async () => {
    await db.insert(entry).values([
      { id: "entry-b", ownerId: userId, name: "Tied", category: "Companies" },
      { id: "entry-a", ownerId: userId, name: "Tied", category: "Companies" },
      { id: "entry-unused", ownerId: userId, name: "Unused", category: "Origins" },
      { id: "aki-entry-2", ownerId: "user-2", name: "Their Busy Entry", category: "Origins" },
    ]);
    await db.insert(entry_to_item).values([
      { ownerId: userId, entryId: "entry-2", itemId: "item-1", role: "" },
      { ownerId: userId, entryId: "entry-2", itemId: "item-2", role: "" },
      { ownerId: userId, entryId: "entry-a", itemId: "item-2", role: "" },
      { ownerId: userId, entryId: "entry-b", itemId: "item-2", role: "" },
      { ownerId: userId, entryId: "entry-unused", itemId: "item-custom", role: "" },
      { ownerId: userId, entryId: "entry-custom", itemId: "item-1", role: "" },
      { ownerId: "user-2", entryId: "aki-entry", itemId: "aki-1", role: "" },
      { ownerId: "user-2", entryId: "aki-entry-2", itemId: "aki-2", role: "" },
    ]);
    await db.insert(collection).values([
      { id: "c-2", userId, itemId: "item-1" },
      { id: "c-3", userId, itemId: "item-2" },
      { id: "c-other-2", userId: "user-2", itemId: "aki-1" },
      { id: "c-other-3", userId: "user-2", itemId: "aki-2" },
      { id: "c-other-4", userId: "user-2", itemId: "aki-2" },
    ]);

    expect(await call("/entries/suggested")).toEqual({
      status: 200,
      body: {
        entries: [
          { id: "entry-2", name: "Another Miku", category: "Characters", uses: 3 },
          { id: "entry-a", name: "Tied", category: "Companies", uses: 1 },
          { id: "entry-b", name: "Tied", category: "Companies", uses: 1 },
        ],
      },
    });
  });

  test("suggested entries count only Owned Collection Items, as the Collection page lists", async () => {
    await db
      .insert(entry)
      .values([
        { id: "entry-preorder", ownerId: userId, name: "Preorder Only", category: "Origins" },
      ]);
    await db
      .insert(entry_to_item)
      .values([{ ownerId: userId, entryId: "entry-2", itemId: "item-2", role: "" }]);
    await db.insert(collection).values([
      { id: "c-owned", userId, itemId: "item-2", status: "Owned" },
      { id: "c-ordered", userId, itemId: "item-2", status: "Ordered" },
      { id: "c-paid", userId, itemId: "item-2", status: "Ordered" },
      { id: "c-shipped", userId, itemId: "item-2", status: "Shipped" },
    ]);
    await db
      .insert(entry_to_item)
      .values([{ ownerId: userId, entryId: "entry-preorder", itemId: "item-3", role: "" }]);
    await db
      .insert(collection)
      .values([{ id: "c-preorder", userId, itemId: "item-3", status: "Ordered" }]);

    expect(await call("/entries/suggested")).toEqual({
      status: 200,
      body: { entries: [{ id: "entry-2", name: "Another Miku", category: "Characters", uses: 1 }] },
    });
  });

  test("suggested entries are empty when no Collection Item links an entry", async () => {
    expect(await call("/entries/suggested")).toEqual({ status: 200, body: { entries: [] } });
  });

  test("suggested entries stop at the cap", async () => {
    const many = Array.from({ length: SUGGESTED_ENTRY_LIMIT + 5 }, (_, index) => ({
      id: `entry-many-${String(index).padStart(2, "0")}`,
      ownerId: userId,
      name: `Entry ${String(index).padStart(2, "0")}`,
      category: "Origins",
    }));
    await db.insert(entry).values(many);
    await db
      .insert(entry_to_item)
      .values(
        many.map((row) => ({ ownerId: userId, entryId: row.id, itemId: "item-1", role: "" })),
      );

    const { status, body } = await call("/entries/suggested");

    expect(status).toBe(200);
    const { entries } = suggestedEntriesResponseSchema.parse(body);
    expect(entries.map((found) => found.id)).toEqual(
      many.slice(0, SUGGESTED_ENTRY_LIMIT).map((row) => row.id),
    );
  });

  test("order search lists the viewer's orders, with or without a title", async () => {
    const all = await call("/orders");
    expect(all).toMatchObject({ status: 200, body: { orderIdsAndTitles: [{}, {}] } });
    expect(all.body).toEqual({
      orderIdsAndTitles: expect.arrayContaining([
        { id: "order-1", title: "Miku preorder", images: [] },
        { id: "order-2", title: "Rin preorder", images: [] },
      ]),
    });
    expect(await call("/orders?title=miku")).toEqual({
      status: 200,
      body: { orderIdsAndTitles: [{ id: "order-1", title: "Miku preorder", images: [] }] },
    });
  });

  test("order search gives each Order its Items' pictures", async () => {
    await db.update(item).set({ legacyImageUrl: "miku.jpg" }).where(eq(item.id, "item-1"));
    expect(await call("/orders?title=miku")).toEqual({
      status: 200,
      body: {
        orderIdsAndTitles: [{ id: "order-1", title: "Miku preorder", images: ["miku.jpg"] }],
      },
    });
  });
});
