import { expect, test } from "bun:test";
import type { SQL } from "bun";
import { snapshot, testDatabases } from "../test/database";
import {
  COLLECTION_KEY_INDEXES,
  PUSH_TIMEOUT,
  REPEATED_ON_EVERY_PUSH,
  dbPush,
  pushSchema,
} from "../test/push";

const databases = testDatabases();

/**
 * Foreign keys that a delete of the row they point at can check only by reading their whole table.
 * An index serves one when it starts with the key's columns and holds every row that has a value
 * there, so a partial index counts only as `WHERE <column> IS NOT NULL`.
 */
async function foreignKeysWithoutIndex(sql: SQL): Promise<string[]> {
  const rows = await sql<{ key: string }[]>`
    SELECT format('%s (%s)', k.conrelid::regclass, string_agg(a.attname, ', ' ORDER BY a.attnum)) AS key
    FROM pg_constraint k
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
    WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace AND NOT EXISTS (
      SELECT 1 FROM pg_index i
      WHERE i.indrelid = k.conrelid AND i.indisvalid
        AND (i.indkey::int2[])[0:cardinality(k.conkey) - 1] @> k.conkey
        AND (i.indpred IS NULL OR pg_get_expr(i.indpred, i.indrelid) IN (
          SELECT format('(%I IS NOT NULL)', c.attname) FROM pg_attribute c
          WHERE c.attrelid = k.conrelid AND c.attnum = ANY (k.conkey)
        ))
    )
    GROUP BY k.oid, k.conrelid ORDER BY key
  `;
  return rows.map(({ key }) => key);
}

test(
  "every foreign key has an index that starts with its columns",
  async () => {
    const { sql, url } = await databases.create();
    const pushed = await dbPush(url);
    expect(pushed.exitCode).toBe(0);
    expect(await foreignKeysWithoutIndex(sql)).toEqual([]);

    await sql`DROP INDEX collection_item_id_idx, collection_release_id_idx`;
    await sql`CREATE INDEX owned_release ON collection (release_id) WHERE status = 'Owned'`;
    expect(await foreignKeysWithoutIndex(sql)).toEqual([
      "collection (item_id)",
      "collection (release_id)",
    ]);
  },
  PUSH_TIMEOUT,
);

test(
  "push adds the Collection key indexes with no prompt and no lost row; a second push changes nothing",
  async () => {
    const { sql, url } = await databases.create();
    const fresh = await dbPush(url);
    expect(fresh.exitCode).toBe(0);
    await sql`DROP INDEX collection_item_id_idx, collection_release_id_idx`;
    await sql`
      INSERT INTO "user" (id, name, email, email_verified, username)
      VALUES ('u1', 'User One', 'u1@example.com', true, 'user_one')
    `;
    await sql`INSERT INTO item (id, owner_id, title) VALUES ('item-a', 'u1', 'Item A')`;
    await sql`
      INSERT INTO item_release (id, item_id, date, date_precision)
      VALUES ('a0000000-0000-4000-8000-000000000001', 'item-a', '2026-03-01', 'day')
    `;
    await sql`
      INSERT INTO collection (id, user_id, item_id, release_id, tags) VALUES
        ('col-1', 'u1', 'item-a', 'a0000000-0000-4000-8000-000000000001', '{}'),
        ('col-2', 'u1', 'item-a', NULL, '{}')
    `;
    const before = await snapshot(sql);

    expect(await pushSchema(url)).toMatchObject({
      applied: true,
      statements: [...COLLECTION_KEY_INDEXES, ...REPEATED_ON_EVERY_PUSH].toSorted(),
    });
    const after = await snapshot(sql);
    expect(after.rows).toEqual(before.rows);
    expect(await pushSchema(url)).toMatchObject({
      applied: true,
      statements: REPEATED_ON_EVERY_PUSH,
    });
    expect(await snapshot(sql)).toEqual(after);
  },
  PUSH_TIMEOUT * 3,
);
