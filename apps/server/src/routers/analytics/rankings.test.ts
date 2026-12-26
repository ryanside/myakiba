import { beforeAll, expect, test } from "bun:test";
import { Elysia } from "elysia";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";
import "../../../test/session";

const { collection, entry, entry_to_item, item } = figureSchema;

const db = await createTestDatabase();
const { default: analyticsRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(analyticsRouter);

const userId = "user-1";
const SHOPS = ["Shop A", "Shop B", "Shop C", "Shop D", "Shop E", "Shop F"] as const;

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db.insert(item).values({
    id: "item-1",
    ownerId: userId,
    externalId: 101,
    title: "Miku",
    category: "Prepainted",
    scale: "1/7",
  });
  await db.insert(collection).values(
    SHOPS.flatMap((shop, index) =>
      Array.from({ length: SHOPS.length - index }, (_, copy) => ({
        id: `c-${index}-${copy}`,
        userId,
        itemId: "item-1",
        status: "Owned" as const,
        price: (index + 1) ** 3 * 100,
        shop,
      })),
    ),
  );
});

beforeAll(async () => {
  const owner = { ownerId: "user-2" };
  await db
    .insert(authSchema.user)
    .values({ id: "user-2", name: "Ann", email: "a@example.com", username: "ann" });
  const figures = ["item-b", "item-a"].map((id, index) => ({
    ...owner,
    id,
    externalId: index,
    title: id,
    category: "Prepainted" as const,
    scale: "1/8",
    imageKey: `items/${id}.jpg`,
  }));
  await db.insert(item).values(figures);
  await db.insert(entry).values([
    { ...owner, id: "company-1", name: "Company", category: "Companies" },
    { ...owner, id: "artist-1", name: "Artist", category: "Artists" },
  ]);
  await db
    .insert(entry_to_item)
    .values(
      figures.flatMap(({ id }) =>
        ["company-1", "artist-1"].map((entryId) => ({ ...owner, itemId: id, entryId })),
      ),
    );
  await db
    .insert(collection)
    .values(figures.map(({ id }) => ({ id, userId: "user-2", itemId: id, shop: "AmiAmi" })));
});

const get = async <T>(path: string): Promise<T> => {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, { headers: { "x-test-user": userId } }),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { readonly analytics: T };
  return body.analytics;
};

type ShopRanking = readonly { readonly shop: string }[];

test("the overview ranks the top five shops by count and by spend", async () => {
  const { shops } = await get<{
    readonly shops: {
      readonly uniqueOwned: number;
      readonly topByCount: ShopRanking;
      readonly topBySpend: ShopRanking;
    };
  }>("/analytics");
  expect(shops.uniqueOwned).toBe(6);
  expect(shops.topByCount.map((row) => row.shop)).toEqual(SHOPS.slice(0, 5));
  expect(shops.topBySpend.map((row) => row.shop)).toEqual([
    "Shop E",
    "Shop F",
    "Shop D",
    "Shop C",
    "Shop B",
  ]);
});

test("the shops section still lists every shop past the overview's five", async () => {
  const section = await get<{ readonly totalCount: number; readonly rows: readonly unknown[] }>(
    "/analytics/shops?limit=10",
  );
  expect(section.totalCount).toBe(6);
  expect(section.rows).toHaveLength(6);
});

test.each(["%2C", "a,b"])("a section search for %s answers with no rows", async (search) => {
  const section = await get<{ readonly totalCount: number }>(`/analytics/shops?search=${search}`);
  expect(section.totalCount).toBe(0);
});

test("the artists section counts an item with two artists once in its totals", async () => {
  const owner = { ownerId: userId };
  await db.insert(item).values(
    ["solo", "duet"].map((id, index) => ({
      ...owner,
      id,
      externalId: 201 + index,
      title: id,
      category: "Prepainted" as const,
    })),
  );
  await db
    .insert(entry)
    .values(["Ann", "Bea"].map((name) => ({ ...owner, id: name, name, category: "Artists" })));
  await db.insert(entry_to_item).values([
    { ...owner, entryId: "Ann", itemId: "solo" },
    { ...owner, entryId: "Ann", itemId: "duet" },
    { ...owner, entryId: "Bea", itemId: "duet" },
  ]);
  await db.insert(collection).values([
    { id: "c-solo", userId, itemId: "solo", status: "Owned", price: 2000 },
    { id: "c-duet", userId, itemId: "duet", status: "Owned", price: 3000 },
  ]);

  expect(await get("/analytics/artists")).toMatchObject({
    kpis: { uniqueCount: 2, totalItemCount: 2, totalSpent: 5000, averageSpent: 2500 },
    rows: [
      { name: "Ann", itemCount: 2, totalSpent: 5000 },
      { name: "Bea", itemCount: 1, totalSpent: 3000 },
    ],
  });
});

test.each([
  { relatedSection: "shops", id: null, name: "AmiAmi" },
  { relatedSection: "scales", id: null, name: "1/8" },
  { relatedSection: "artists", id: "artist-1", name: "Artist" },
])("a company's $relatedSection show the pictures of its items", async (related) => {
  const { relatedSection, ...shown } = related;
  const response = await app.handle(
    new Request(
      `http://localhost/api/analytics/companies/relationships?match=company-1&relatedSection=${relatedSection}`,
      { headers: { "x-test-user": "user-2" } },
    ),
  );
  expect(await response.json()).toMatchObject({
    section: relatedSection,
    totalCount: 1,
    items: [{ ...shown, itemCount: 2, previewItems: [{ id: "item-a" }, { id: "item-b" }] }],
  });
});

test("relating a section to itself answers 400", async () => {
  const response = await app.handle(
    new Request(
      "http://localhost/api/analytics/origins/relationships?match=Vocaloid&relatedSection=origins",
      { headers: { "x-test-user": userId } },
    ),
  );
  expect([response.status, await response.text()]).toEqual([
    400,
    "Related section must differ from source section",
  ]);
});
