import { beforeAll, describe, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import type { Query } from "drizzle-orm";
import type { PgSession } from "drizzle-orm/pg-core";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, entry, entry_to_item, item } from "@myakiba/db/schema/figure";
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

// Records the SQL of every statement a route runs, so before the routers prepare theirs.
type Prepared = { execute: <T>(...values: never[]) => Promise<T> };
type Prepare = (this: PgSession, query: Query, ...rest: never[]) => Prepared;
const sessions: { prepareQuery: Prepare } = Object.getPrototypeOf(db._.session);
const prepareQuery = sessions.prepareQuery;
const statements = new Set<string>();
sessions.prepareQuery = function (query, ...rest) {
  const prepared = prepareQuery.call(this, query, ...rest);
  const execute = prepared.execute.bind(prepared);
  prepared.execute = <T>(...values: never[]): Promise<T> => {
    statements.add(query.sql);
    return execute<T>(...values);
  };
  return prepared;
};

const { default: searchRouter } = await import("./index");
const { default: analyticsRouter } = await import("../analytics/index");
const app = new Elysia({ prefix: "/api" }).use(searchRouter).use(analyticsRouter);
const planner = new SQL({ url: process.env.DATABASE_URL, max: 1 });

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db.insert(item).values([
    { id: "saber", ownerId: userId, externalId: 1, title: "Saber Alter" },
    { id: "miku", ownerId: userId, externalId: 2, title: "初音ミク..." },
    { id: "rin", ownerId: userId, externalId: 3, title: "Rin" },
  ]);
  await db.insert(entry).values([
    { id: "saber-entry", ownerId: userId, name: "Saber", category: "Characters" },
    { id: "miku-entry", ownerId: userId, name: "初音ミク...", category: "Characters" },
  ]);
  await db.insert(entry_to_item).values([
    { ownerId: userId, entryId: "saber-entry", itemId: "saber" },
    { ownerId: userId, entryId: "miku-entry", itemId: "miku" },
  ]);
  await db.insert(collection).values([
    { id: "c-saber", userId, itemId: "saber" },
    { id: "c-miku", userId, itemId: "miku" },
  ]);
  // 20 other users with 500 Items, Item Entries and Collection Items each.
  await planner`INSERT INTO "user" (id, name, email, username, email_verified, created_at, updated_at)
    SELECT 'u' || u, 'u', 'u' || u || '@example.com', 'u' || u, true, now(), now()
    FROM generate_series(1, 20) u`;
  await planner`INSERT INTO item (id, owner_id, external_id, title)
    SELECT 'i' || u || 'x' || n, 'u' || u, n, 'Saber 初音ミク... ' || md5(u || 'x' || n)
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry (id, owner_id, external_id, name, category)
    SELECT 'e' || u || 'x' || n, 'u' || u, n, 'Saber 初音ミク... ' || md5(n || 'x' || u), 'Characters'
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry_to_item (owner_id, entry_id, item_id)
    SELECT 'u' || u, 'e' || u || 'x' || n, 'i' || u || 'x' || n
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO collection (id, user_id, item_id, tags)
    SELECT 'c' || u || 'x' || n, 'u' || u, 'i' || u || 'x' || n, '{}'
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`VACUUM ANALYZE item, entry, entry_to_item, collection`;
});

/** What a route answers, and the plan Postgres keeps for each of its statements once a connection has run it a few times. */
const planned = async (path: string) => {
  statements.clear();
  const response = await app.handle(new Request(`http://localhost/api${path}`));
  const body = await response.text();
  const plans: string[] = [];
  for (const statement of statements) {
    const lines: Record<string, string>[] = await planner.unsafe(
      `EXPLAIN (GENERIC_PLAN) ${statement}`,
    );
    plans.push(lines.map((line) => line["QUERY PLAN"]).join("\n"));
  }
  return { status: response.status, body, plan: plans.join("\n\n") };
};

const READS_EVERY_USER = /_trgm_idx|Seq Scan on (?:item|entry)\b/u;

describe.each([
  ["Cmd+K", "/search/command?search=", '"itemId":"miku"', '"itemId":"saber"'],
  [
    "Cmd+K's characters",
    "/search/command?search=",
    '"entryId":"miku-entry"',
    '"entryId":"saber-entry"',
  ],
  ["the Item Database", "/search/items?query=", '"itemId":"miku"', '"itemId":"saber"'],
  ["the Item Entry filter", "/search/entries?search=", '"id":"miku-entry"', '"id":"saber-entry"'],
  ["Analytics", "/analytics/characters?search=", '"id":"miku-entry"', '"id":"saber-entry"'],
])("a search in %s", (_, path, miku, saber) => {
  test.each([
    ["sa", saber],
    ["s", saber],
    ["初音", miku],
    ["...", miku],
  ])("for %s reads the viewer's rows alone", async (search, found) => {
    const { status, body, plan } = await planned(path + encodeURIComponent(search));

    expect(status).toBe(200);
    expect(body).toContain(found);
    expect(plan).toContain("owner_id");
    expect(plan).not.toMatch(READS_EVERY_USER);
  });

  test("for a whole word may use the trigram index", async () => {
    const { body, plan } = await planned(`${path}saber`);

    expect(body).toContain(saber);
    expect(plan).toContain("_trgm_idx");
  });
});
