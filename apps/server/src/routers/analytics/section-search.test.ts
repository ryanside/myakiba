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
const { default: analyticsRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(analyticsRouter);
const planner = new SQL({ url: process.env.DATABASE_URL, max: 1 });

const CHARACTERS = ["Saber Alter", "初音ミク...", "Rin 100%"] as const;

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values(
      CHARACTERS.map((title, n) => ({ id: `item-${n}`, ownerId: userId, externalId: n, title })),
    );
  await db.insert(entry).values(
    CHARACTERS.map((name, n) => ({
      id: `entry-${n}`,
      ownerId: userId,
      name,
      category: "Characters",
    })),
  );
  await db
    .insert(entry_to_item)
    .values(
      CHARACTERS.map((_, n) => ({ ownerId: userId, entryId: `entry-${n}`, itemId: `item-${n}` })),
    );
  await db
    .insert(collection)
    .values(CHARACTERS.map((_, n) => ({ id: `owned-${n}`, userId, itemId: `item-${n}` })));
  // 20 other users with 500 characters each, every one of which the searches below also match.
  await planner`INSERT INTO "user" (id, name, email, username, email_verified, created_at, updated_at)
    SELECT 'u' || u, 'u', 'u' || u || '@example.com', 'u' || u, true, now(), now()
    FROM generate_series(1, 20) u`;
  await planner`INSERT INTO item (id, owner_id, external_id, title)
    SELECT 'i' || u || 'x' || n, 'u' || u, n, 'Figure'
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry (id, owner_id, external_id, name, category)
    SELECT 'e' || u || 'x' || n, 'u' || u, n, 'Saber 初音ミク... 100% ' || md5(u || 'x' || n), 'Characters'
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO entry_to_item (owner_id, entry_id, item_id)
    SELECT 'u' || u, 'e' || u || 'x' || n, 'i' || u || 'x' || n
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`INSERT INTO collection (id, user_id, item_id, tags)
    SELECT 'c' || u || 'x' || n, 'u' || u, 'i' || u || 'x' || n, '{}'
    FROM generate_series(1, 20) u, generate_series(1, 500) n`;
  await planner`VACUUM ANALYZE item, entry, entry_to_item, collection`;
  await planner`SET plan_cache_mode = force_generic_plan`;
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

/**
 * What a section search answers, and the most Item Entries and links one of its statements reads
 * under the plan Postgres keeps for every user once a connection has run the statement a few times.
 */
const searchCharacters = async (search: string) => {
  const sent = spyOn(db.$client, "unsafe");
  const response = await app.handle(
    new Request(`http://localhost/api/analytics/characters?search=${encodeURIComponent(search)}`),
  );
  const statements = [...sent.mock.calls];
  sent.mockRestore();

  const reads: number[] = [];
  for (const [statement, values = []] of statements) {
    await planner.unsafe(`PREPARE section_search AS ${statement}`);
    const [explained] = await planner.unsafe(
      `EXPLAIN (ANALYZE, FORMAT JSON) EXECUTE section_search(${values.map(literal).join(", ")})`,
    );
    await planner.unsafe("DEALLOCATE section_search");
    reads.push(entriesRead(explained["QUERY PLAN"][0].Plan));
  }
  const { analytics } = (await response.json()) as {
    readonly analytics: { readonly rows: readonly { readonly name: string }[] };
  };
  return { names: analytics.rows.map((row) => row.name), reads };
};

test.each([
  ["a", ["Saber Alter"]],
  ["sab", ["Saber Alter"]],
  ["saber", ["Saber Alter"]],
  ["初音", ["初音ミク..."]],
  ["...", ["初音ミク..."]],
  ["00", ["Rin 100%"]],
])("a section search for %s reads the viewer's Item Entries alone", async (search, found) => {
  const { names, reads } = await searchCharacters(search);

  expect(names).toEqual(found);
  expect(reads).toHaveLength(3);
  // The viewer has 3 Item Entries and 3 links, and a plan may read each from an index and a table.
  expect(Math.max(...reads)).toBeLessThanOrEqual(12);
});
