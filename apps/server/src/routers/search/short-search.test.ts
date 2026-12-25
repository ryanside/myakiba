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
    { id: "marks", ownerId: userId, externalId: 4, title: "a__ sa% a_b a-- a b" },
    { id: "letter", ownerId: userId, externalId: 5, title: "Q" },
  ]);
  await db.insert(entry).values([
    { id: "saber-entry", ownerId: userId, name: "Saber", category: "Characters" },
    { id: "miku-entry", ownerId: userId, name: "初音ミク...", category: "Characters" },
    { id: "marks-entry", ownerId: userId, name: "a__ sa% a_b a-- a b", category: "Characters" },
  ]);
  await db.insert(entry_to_item).values([
    { ownerId: userId, entryId: "saber-entry", itemId: "saber" },
    { ownerId: userId, entryId: "miku-entry", itemId: "miku" },
    { ownerId: userId, entryId: "marks-entry", itemId: "marks" },
  ]);
  await db.insert(collection).values([
    { id: "c-saber", userId, itemId: "saber" },
    { id: "c-miku", userId, itemId: "miku" },
    { id: "c-marks", userId, itemId: "marks" },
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

const SURFACES = {
  "Cmd+K": "/search/command?search=",
  "the Item Database": "/search/items?query=",
  "the Item Entry filter": "/search/entries?search=",
  Analytics: "/analytics/characters?search=",
} as const;

describe.each(Object.entries(SURFACES))("a search in %s", (_, path) => {
  test.each([
    "sa",
    "s",
    "初音",
    "...",
    "a__",
    "sa%",
    "ab_",
    "a_b",
    "a--",
    "a b",
    "1/7",
    "2.5",
    "s²",
    "sa--",
    "½½½",
  ])("for %s reads the viewer's rows alone", async (search) => {
    const { status, plan } = await planned(path + encodeURIComponent(search));

    expect(status).toBe(200);
    expect(plan).toContain("owner_id");
    expect(plan).not.toMatch(READS_EVERY_USER);
  });

  test.each(["saber", "初音ミ"])("for %s may use the trigram index", async (search) => {
    const { plan } = await planned(path + encodeURIComponent(search));

    expect(plan).toContain("_trgm_idx");
  });
});

const idsIn = (body: string) =>
  [...body.matchAll(/"(?:itemId|entryId|id)":"([^"]+)"/gu)].map(([, id]) => id);

// The Item Database takes "%" and "_" as plain text. The other three take them as wildcards.
test.each([
  ["sa", ["saber", "marks"], ["marks-entry", "saber-entry"]],
  ["初音", ["miku"], ["miku-entry"]],
  ["...", ["miku"], ["miku-entry"]],
  ["a__", ["marks"], ["marks-entry", "saber-entry"]],
  ["sa%", ["marks"], ["marks-entry", "saber-entry"]],
  ["a_b", ["marks"], ["marks-entry"]],
  ["a--", ["marks"], ["marks-entry"]],
  ["a b", ["marks"], ["marks-entry"]],
  // pg_trgm takes "²" for a mark, so "q²" is like "Q" without being in it.
  ["q²", ["letter"], []],
])("a search for %s finds the viewer's matches in order", async (search, items, entries) => {
  const answers: Record<string, readonly (string | undefined)[]> = {};
  for (const [surface, path] of Object.entries(SURFACES)) {
    const { body } = await planned(path + encodeURIComponent(search));
    answers[surface] = idsIn(body);
  }

  expect(answers).toEqual({
    "Cmd+K": [...items, ...entries],
    "the Item Database": items,
    "the Item Entry filter": entries,
    Analytics: entries,
  });
});
