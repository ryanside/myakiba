import { expect, test } from "bun:test";
import path from "node:path";
import type { SQL } from "bun";
import { snapshot, testDatabases } from "../../test/database";
import { ownerGuardsInstalled } from "../../test/ownership";
import { PUSH_TIMEOUT, dbPush } from "../../test/push";

const databases = testDatabases();

const V0_7_0_ROWS = `
INSERT INTO "user" (id, name, email, email_verified, username) VALUES
  ('u1', 'User One', 'u1@example.com', true, 'user_one'),
  ('u2', 'User Two', 'u2@example.com', true, 'user_two');
INSERT INTO item (id, external_id, source, title, scale) VALUES
  ('item-a', 1001, 'mfc', 'Item A', '1/7'),
  ('item-b', NULL, 'custom', 'Item B', 'n/a');
INSERT INTO item_release (id, item_id, date, price, price_currency) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'item-a', '2026-03-15', 1500000, 'JPY');
INSERT INTO entry (id, external_id, source, category, name) VALUES
  ('entry-a', 2001, 'mfc', 'Artists', 'Artist One');
INSERT INTO entry_to_item (entry_id, item_id, role) VALUES ('entry-a', 'item-a', 'Sculptor');
INSERT INTO "order" (id, user_id, title, status, release_date, shipping_fee) VALUES
  ('order-1', 'u1', 'Spring order', 'Paid', '2026-03-15', 1250);
INSERT INTO collection (id, user_id, item_id, order_id, status, release_id, price, tags) VALUES
  ('col-1', 'u1', 'item-a', 'order-1', 'Paid', 'a0000000-0000-4000-8000-000000000001', 14999, '{gift}'),
  ('col-2', 'u2', 'item-a', NULL, 'Owned', NULL, 2000, '{}'),
  ('col-3', 'u2', 'item-b', NULL, 'Owned', NULL, 7550, '{}');
`;

const ITEM_A = {
  title: "Item A",
  external_id: 1001,
  source: "mfc",
  scale: "1/7",
  releases: ["2026-03-15 1500000 JPY"],
  entries: ["Artist One Sculptor"],
};
const COLLECTION = [
  {
    ...ITEM_A,
    id: "col-1",
    order_id: "order-1",
    status: "Ordered",
    price: "14999",
    tags: ["gift"],
    sold_for: null,
    release: "2026-03-15",
  },
  {
    ...ITEM_A,
    id: "col-2",
    order_id: null,
    status: "Owned",
    price: "2000",
    tags: [],
    sold_for: null,
    release: null,
  },
  {
    title: "Item B",
    external_id: null,
    source: "custom",
    scale: "n/a",
    releases: null,
    entries: null,
    id: "col-3",
    order_id: null,
    status: "Owned",
    price: "7550",
    tags: [],
    sold_for: null,
    release: null,
  },
];

async function v070Database() {
  const schema = await Bun.file(
    path.join(import.meta.dir, "../../test/releases/v0.7.0.sql"),
  ).text();
  return databases.create(
    await databases.legacyTemplate(
      async (sql) => {
        await sql.unsafe(V0_7_0_ROWS);
      },
      [schema],
    ),
  );
}

const collectionOf = async (sql: SQL) => [
  ...(await sql`
    SELECT c.id, c.order_id, c.status, c.price, c.tags, c.sold_for,
      i.title, i.external_id, i.source, i.scale,
      (SELECT r.date::text FROM item_release r WHERE r.id = c.release_id) AS release,
      (SELECT array_agg(concat_ws(' ', r.date, r.price, r.price_currency))
        FROM item_release r WHERE r.item_id = i.id) AS releases,
      (SELECT array_agg(concat_ws(' ', e.name, l.role))
        FROM entry_to_item l JOIN entry e ON e.id = l.entry_id WHERE l.item_id = i.id) AS entries
    FROM collection c JOIN item i ON i.id = c.item_id AND i.owner_id = c.user_id ORDER BY c.id
  `),
];

const catalogOf = async (sql: SQL) => {
  const { columns, indexes, constraints } = await snapshot(sql);
  return { columns, indexes, constraints };
};

test(
  "db-push takes a v0.7.0 database to today's schema with every Order and Collection Item, and a second run changes nothing",
  async () => {
    const fresh = await databases.create();
    const pushed = await dbPush(fresh.url);
    expect(pushed.exitCode).toBe(0);
    const { sql, url } = await v070Database();

    const first = await dbPush(url);
    expect(first.output).toContain("Changes applied");
    expect(first.exitCode).toBe(0);
    expect(await collectionOf(sql)).toEqual(COLLECTION);
    expect([
      ...(await sql`SELECT id, status, paid, release_date::text, shipping_fee FROM "order"`),
    ]).toEqual([
      {
        id: "order-1",
        status: "Ordered",
        paid: true,
        release_date: "2026-03-15",
        shipping_fee: "1250",
      },
    ]);
    expect(await catalogOf(sql)).toEqual(await catalogOf(fresh.sql));
    expect(await ownerGuardsInstalled(sql)).toBe(true);

    const upgraded = await snapshot(sql);
    const second = await dbPush(url);
    expect(second.exitCode).toBe(0);
    expect(await snapshot(sql)).toEqual(upgraded);
  },
  PUSH_TIMEOUT * 3,
);

test(
  "db-push refuses a v0.1.0 database, whose Items have integer ids, before it changes anything",
  async () => {
    const { sql, url } = await databases.create();
    await sql.unsafe(`
      CREATE TABLE item (id integer PRIMARY KEY, title text NOT NULL);
      INSERT INTO item (id, title) VALUES (1001, 'Item A');
    `);
    const everything = async () => ({
      ...(await snapshot(sql)),
      extensions: [...(await sql`SELECT extname FROM pg_extension ORDER BY extname`)],
    });
    const before = await everything();

    const refused = await dbPush(url);
    expect(refused.exitCode).toBe(1);
    expect(refused.output).toContain("THIS DATABASE IS FROM v0.1.0, WHICH CANNOT BE UPGRADED");
    expect(await everything()).toEqual(before);
  },
  PUSH_TIMEOUT,
);
