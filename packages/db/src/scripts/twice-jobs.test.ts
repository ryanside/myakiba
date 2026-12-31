import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import path from "node:path";
import type { SQL } from "bun";
import { snapshot, testDatabases } from "../../test/database";
import { ownerGuardsInstalled } from "../../test/ownership";
import { PUSH_TIMEOUT, dbPush } from "../../test/push";

const JOBS = ["push-schema.ts", "reconcile-pictures.ts"];

const databases = testDatabases();

const V0_7_0_ROWS = `
INSERT INTO "user" (id, name, email, email_verified, username) VALUES
  ('u1', 'User One', 'u1@example.com', true, 'user_one');
INSERT INTO item (id, external_id, source, title, scale) VALUES
  ('item-a', 1001, 'mfc', 'Item A', '1/7');
INSERT INTO item_release (id, item_id, date, price, price_currency) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'item-a', '2026-03-15', 1500000, 'JPY');
INSERT INTO "order" (id, user_id, title, status, release_date, shipping_fee) VALUES
  ('order-1', 'u1', 'Spring order', 'Paid', '2026-03-15', 1250);
INSERT INTO collection (id, user_id, item_id, order_id, status, release_id, price, tags) VALUES
  ('col-1', 'u1', 'item-a', 'order-1', 'Paid', 'a0000000-0000-4000-8000-000000000001', 14999, '{gift}');
`;

const emptyDatabase = () => databases.create();

async function pushedDatabase() {
  const database = await databases.createPushed();
  expect(database.push).toMatchObject({ exitCode: 0 });
  return database;
}

async function pushedOnce(create: () => Promise<{ readonly url: string; readonly sql: SQL }>) {
  const once = await create();
  expect(await dbPush(once.url)).toMatchObject({ exitCode: 0 });
  return once;
}

let v070Template: Promise<string> | undefined;

async function v070Database() {
  const release = path.join(import.meta.dir, "../../test/releases/v0.7.0.sql");
  const schema = await Bun.file(release).text();
  v070Template ??= databases.legacyTemplate(
    async (sql) => {
      await sql.unsafe(V0_7_0_ROWS);
    },
    [schema],
  );
  return databases.create(await v070Template);
}

test("every job in this folder is run twice below", async () => {
  const files = await readdir(import.meta.dir);
  expect(files.filter((file) => !file.endsWith(".test.ts")).toSorted()).toEqual(JOBS);
});

describe("two db-push runs at once both finish and leave what one leaves", () => {
  test.each([
    ["an empty database", emptyDatabase, pushedDatabase],
    ["a database pushed before", pushedDatabase, () => pushedOnce(pushedDatabase)],
    ["a v0.7.0 database", v070Database, () => pushedOnce(v070Database)],
  ])(
    "%s",
    async (_, create, createOnce) => {
      const twice = await create();
      const [once, ...runs] = await Promise.all([
        createOnce(),
        dbPush(twice.url),
        dbPush(twice.url),
      ]);

      for (const { exitCode, output } of runs) {
        expect({ exitCode, output }).toEqual({ exitCode: 0, output });
      }
      expect(await ownerGuardsInstalled(twice.sql)).toBe(true);
      expect(await snapshot(twice.sql)).toEqual(await snapshot(once.sql));
    },
    PUSH_TIMEOUT * 4,
  );
});

const UNUSED = `items/${"c".repeat(64)}.webp`;
const LISTED = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>pictures</Name><KeyCount>1</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>false</IsTruncated>
  <Contents><Key>${UNUSED}</Key><LastModified>2026-01-01T00:00:00.000Z</LastModified><Size>7</Size></Contents>
</ListBucketResult>`;

test(
  "two pictures:reconcile runs at once both report the same and change nothing",
  async () => {
    const { url: databaseUrl, sql } = await pushedDatabase();
    const asked = new Set<string>();
    using store = Bun.serve({
      port: 0,
      fetch: (request) => {
        asked.add(request.method);
        return new Response(LISTED, { headers: { "content-type": "application/xml" } });
      },
    });
    const reconcile = async () => {
      const child = Bun.spawn(["bun", path.join(import.meta.dir, "reconcile-pictures.ts")], {
        env: {
          ...process.env,
          AWS_BUCKET_NAME: "pictures",
          AWS_BUCKET_REGION: "us-east-1",
          AWS_ACCESS_KEY_ID: "test",
          AWS_SECRET_ACCESS_KEY: "test",
          S3_ENDPOINT_URL: store.url.origin,
          DATABASE_URL: `${databaseUrl}?max=3`,
        },
        stdout: "pipe",
        stderr: "inherit",
      });
      const [report, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
      ]);
      return { exitCode, report };
    };
    const before = await snapshot(sql);

    const [first, second] = await Promise.all([reconcile(), reconcile()]);

    expect(first.exitCode).toBe(0);
    expect(first.report).toContain(UNUSED);
    expect(second).toEqual(first);
    expect([...asked]).toEqual(["GET"]);
    expect(await snapshot(sql)).toEqual(before);
  },
  PUSH_TIMEOUT * 2,
);
