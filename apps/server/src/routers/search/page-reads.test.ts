import { beforeAll, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { itemDatabaseSearchResponseSchema } from "@myakiba/contracts/search/schema";
import * as authSchema from "@myakiba/db/schema/auth";
import { createTestDatabase } from "../../../test/database";
import { recordStatements } from "../../../test/statements";

initLogger({ enabled: false });

const userId = "viewer";
const VIEWER_ITEMS = 500;

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: { getSession: async () => ({ user: { id: userId }, session: { id: "session" } }) },
  },
}));

const db = await createTestDatabase();
const statements = recordStatements(db);
const { default: searchRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(searchRouter);
const planner = new SQL({ url: process.env.DATABASE_URL, max: 1 });

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  // Titles that contain "saber", three that are only like it, and the rest found by their Item Entry.
  // Those repeat, and Items are added three at a time, so that only the id tells some apart.
  await planner`INSERT INTO item (id, owner_id, external_id, title, created_at)
    SELECT 'v' || n, ${userId}, n,
      CASE WHEN n % 20 = 0 THEN 'Saber ' || md5(n::text) WHEN n < 4 THEN 'Sabre'
        ELSE 'Rin ' || repeat('sab ', n % 5) || n % 9 END,
      timestamp '2026-01-01' + (n / 3) * interval '1 minute'
    FROM generate_series(1, ${VIEWER_ITEMS}::int) n`;
  await planner`INSERT INTO item_release (id, item_id, date, date_precision)
    SELECT gen_random_uuid(), id, '2026-01-01', 'day' FROM item`;
  await planner`INSERT INTO entry (id, owner_id, name, category)
    VALUES ('saber', ${userId}, 'Saber', 'Characters')`;
  await planner`INSERT INTO entry_to_item (owner_id, entry_id, item_id)
    SELECT ${userId}, 'saber', id FROM item`;
  // 20 other users with 500 Items each, whose titles share every trigram of "saber".
  await planner`INSERT INTO "user" (id, name, email, username, email_verified, created_at, updated_at)
    SELECT 'u' || u, 'u', 'u' || u || '@example.com', 'u' || u, true, now(), now()
    FROM generate_series(1, 20) u`;
  await planner`INSERT INTO item (id, owner_id, external_id, title)
    SELECT 'i' || u || 'x' || n, 'u' || u, n, 'Saber ' || md5(u || 'x' || n)
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`VACUUM ANALYZE item, item_release, entry, entry_to_item`;
  await planner`SET plan_cache_mode = force_custom_plan`;
});

const search = async (params: Record<string, string>) => {
  statements.length = 0;
  const response = await app.handle(
    new Request(`http://localhost/api/search/items?${new URLSearchParams(params)}`),
  );
  expect(response.status).toBe(200);
  return itemDatabaseSearchResponseSchema.parse(await response.json());
};

type Node = {
  readonly "Node Type": string;
  readonly "Relation Name"?: string;
  readonly "Actual Rows": number;
  readonly "Actual Loops": number;
  readonly "Rows Removed by Filter"?: number;
  readonly "Rows Removed by Index Recheck"?: number;
  readonly Plans?: readonly Node[];
};

/** The rows each read of `table` took from it, whether the read kept them or not. */
const rowsRead = (node: Node, table: string): number[] => [
  ...(node["Relation Name"] === table
    ? [
        node["Actual Loops"] *
          (node["Actual Rows"] +
            (node["Rows Removed by Filter"] ?? 0) +
            (node["Rows Removed by Index Recheck"] ?? 0)),
      ]
    : []),
  ...(node.Plans ?? []).flatMap((child) => rowsRead(child, table)),
];

/** What each sort takes its rows from. */
const sorted = (node: Node): string[] => [
  ...(node["Node Type"] === "Sort" ? (node.Plans ?? []).map((from) => from["Node Type"]) : []),
  ...(node.Plans ?? []).flatMap(sorted),
];

test.each(["", "s", "saber"])(
  "a page for %j reads the releases it shows and no other user's Items",
  async (query) => {
    const { items, totalCount } = await search({ query, pageSize: "10" });
    expect(totalCount).toBe(VIEWER_ITEMS);
    expect(items.map(({ latestRelease }) => latestRelease?.date.start)).toEqual(
      Array.from({ length: 10 }, () => "2026-01-01"),
    );

    const [statement] = statements;
    if (!statement || statements.length > 1) throw new Error("A page is one statement");
    const [explained] = await planner.unsafe(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${statement.sql}`,
      statement.params,
    );
    const plan: Node = explained["QUERY PLAN"][0].Plan;
    expect(rowsRead(plan, "item_release")).toEqual([items.length]);
    expect(Math.max(...rowsRead(plan, "item"))).toBeLessThanOrEqual(VIEWER_ITEMS);
  },
);

test.each(["", "s", "saber"])("pages for %j join up to one ranked list", async (query) => {
  const pages = await Promise.all(
    Array.from({ length: 50 }, (_, page) =>
      search({ query, pageSize: "10", page: String(page + 1) }),
    ),
  );
  const long = await Promise.all(
    Array.from({ length: 5 }, (_, page) =>
      search({ query, pageSize: "100", page: String(page + 1) }),
    ),
  );
  const ids = pages.flatMap(({ items }) => items.map(({ itemId }) => itemId));

  expect(ids).toEqual(long.flatMap(({ items }) => items.map(({ itemId }) => itemId)));
  expect(new Set(ids).size).toBe(VIEWER_ITEMS);
});

// With a limit and no count, Postgres may expect to stop early. It then scores and sorts every Item
// of the viewer before it looks for the matches. Which tables make it do so depends on their size.
test("Cmd+K counts the Items that match before it sorts them", async () => {
  statements.length = 0;
  const response = await app.handle(new Request("http://localhost/api/search/command?search=zzzz"));
  expect(response.status).toBe(200);

  const reads = statements.filter(({ sql }) => sql.includes('from "item"'));
  expect(reads).toHaveLength(2);
  for (const { sql, params } of reads) {
    const [explained] = await planner.unsafe(`EXPLAIN (FORMAT JSON) ${sql}`, params);
    expect(sorted(explained["QUERY PLAN"][0].Plan)).toContain("WindowAgg");
  }
});
