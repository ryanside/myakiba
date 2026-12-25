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
  await planner`INSERT INTO item (id, owner_id, external_id, title)
    SELECT 'v' || n, ${userId}, n, 'Saber ' || md5(n::text)
    FROM generate_series(1, ${VIEWER_ITEMS}::int) n`;
  await planner`INSERT INTO item_release (id, item_id, date, date_precision)
    SELECT gen_random_uuid(), id, '2026-01-01', 'day' FROM item`;
  await planner`VACUUM ANALYZE item, item_release`;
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

test.each(["", "s", "saber"])("a page for %j reads the releases it shows alone", async (query) => {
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
});
