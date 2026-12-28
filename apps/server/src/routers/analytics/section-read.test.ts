import { beforeAll, expect, mock, spyOn, test } from "bun:test";
import { SQL } from "bun";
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
const { customPlanDb } = await import("@myakiba/db/client");
const { default: analyticsRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(analyticsRouter);
const planner = new SQL({ url: process.env.DATABASE_URL, max: 1 });

const ITEMS = Array.from({ length: 10 }, (_, n) => `item-${n}`);
const MATERIALS = Array.from({ length: 20 }, (_, n) => `material-${n}`);

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values(ITEMS.map((id, n) => ({ id, ownerId: userId, externalId: n, title: id })));
  await db
    .insert(entry)
    .values([
      { id: "company", ownerId: userId, name: "Good Smile", category: "Companies" },
      ...MATERIALS.map((id) => ({ id, ownerId: userId, name: id, category: "Materials" })),
    ]);
  // Every Item has one company and 20 materials.
  await db
    .insert(entry_to_item)
    .values(
      ITEMS.flatMap((itemId) =>
        ["company", ...MATERIALS].map((entryId) => ({ ownerId: userId, entryId, itemId })),
      ),
    );
  await db.insert(collection).values(ITEMS.map((itemId) => ({ id: itemId, userId, itemId })));
  // 10 other users with 500 Items and Item Entries each, five entries to an Item.
  // The owner guards would check each of their 25,000 links, which takes seconds.
  await planner`SET session_replication_role = replica`;
  await planner`INSERT INTO "user" (id, name, email, username, email_verified, created_at, updated_at)
    SELECT 'u' || u, 'u', 'u' || u || '@example.com', 'u' || u, true, now(), now()
    FROM generate_series(1, 10) u`;
  await planner`INSERT INTO item (id, owner_id, external_id, title)
    SELECT 'i' || u || 'x' || n, 'u' || u, n, 'Figure'
    FROM generate_series(1, 10) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry (id, owner_id, external_id, name, category)
    SELECT 'e' || u || 'x' || n, 'u' || u, n, 'Company ' || n, 'Companies'
    FROM generate_series(1, 10) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry_to_item (owner_id, entry_id, item_id)
    SELECT 'u' || u, 'e' || u || 'x' || (n + k) % 500 + 1, 'i' || u || 'x' || n
    FROM generate_series(1, 10) u, generate_series(1, 500) n, generate_series(1, 5) k`;
  await planner`INSERT INTO collection (id, user_id, item_id, tags)
    SELECT 'c' || u || 'x' || n, 'u' || u, 'i' || u || 'x' || n, '{}'
    FROM generate_series(1, 10) u, generate_series(1, 500) n`;
  await planner`SET session_replication_role = origin`;
  await planner`VACUUM ANALYZE item, entry, entry_to_item, collection`;
  await planner`SET plan_cache_mode = force_generic_plan`;
  // A real site has too many links to scan them all, unlike these 25,000.
  await planner`SET enable_seqscan = off`;
});

type PlanNode = {
  readonly "Relation Name"?: string;
  readonly "Index Name"?: string;
  readonly "Actual Rows": number;
  readonly "Actual Loops": number;
  readonly "Rows Removed by Filter"?: number;
  readonly Plans?: readonly PlanNode[];
};

/** The Item Entries and links a plan read, from the tables and from their indexes. */
const entriesRead = (node: PlanNode): number => {
  const source = node["Relation Name"] ?? node["Index Name"] ?? "";
  const read = source.startsWith("entry")
    ? (node["Actual Rows"] + (node["Rows Removed by Filter"] ?? 0)) * node["Actual Loops"]
    : 0;
  return (node.Plans ?? []).reduce((total, child) => total + entriesRead(child), read);
};

const literal = (value: string | number) => `'${String(value).replaceAll("'", "''")}'`;

test("under the plan Postgres keeps for every user, a section reads its own category's links alone", async () => {
  const sent = spyOn(customPlanDb.$client, "unsafe");
  const response = await app.handle(new Request("http://localhost/api/analytics/companies"));
  const statements = [...sent.mock.calls];
  sent.mockRestore();
  expect(await response.json()).toMatchObject({
    analytics: { totalCount: 1, rows: [{ id: "company", itemCount: 10 }] },
  });

  const reads: number[] = [];
  for (const [statement, values = []] of statements) {
    // Not the page's plan, which is made per call. On data this small only the plan for every
    // user reads more when the owner filter is missing.
    await planner.unsafe(`PREPARE section_read AS ${statement}`);
    const [explained] = await planner.unsafe(
      `EXPLAIN (ANALYZE, FORMAT JSON) EXECUTE section_read(${values.map(literal).join(", ")})`,
    );
    await planner.unsafe("DEALLOCATE section_read");
    reads.push(entriesRead(explained["QUERY PLAN"][0].Plan));
  }

  expect(reads).toHaveLength(1);
  // The viewer has 21 Item Entries and 10 company links beside 200 material links, and a plan
  // may read each from an index and a table.
  expect(Math.max(...reads)).toBeLessThanOrEqual(62);
});
