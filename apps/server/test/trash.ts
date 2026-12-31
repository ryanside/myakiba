import { mock } from "bun:test";
import { Elysia } from "elysia";
import { sql } from "drizzle-orm";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, item_release, list, listMember, order } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "./database";
import "./session";

export const ALICE = "user-alice";
export const BOB = "user-bob";
export const RELEASE = "a0000000-0000-4000-8000-000000000001";

export const newOrder = {
  status: "Ordered",
  paid: false,
  title: "Combined shipment",
  shop: "HLJ",
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};

export const NOTHING_SKIPPED = {
  itemsInAnotherOrder: 0,
  itemsGone: 0,
  ordersGone: 0,
  releasesGone: 0,
  listPlaces: 0,
};

const deletedSchema = z.strictObject({
  batchId: z.uuid(),
  count: z.number(),
  trashed: z.number(),
  title: z.string().nullable(),
});
const trashPageSchema = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string() })),
});

type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

const micros = (text: string) => sql`${text}::timestamp`;

async function keepSeed(db: Awaited<ReturnType<typeof createTestDatabase>>) {
  const tables = await db.execute<{ name: string }>(
    "SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'",
  );
  const names = tables.map(({ name }) => name);
  await db.execute("CREATE SCHEMA seeded");
  for (const name of names) {
    await db.execute(`CREATE TABLE seeded.${name} AS TABLE public.${name}`);
  }
  await db.execute(`
    CREATE FUNCTION seeded.restore() RETURNS void LANGUAGE plpgsql
    SET session_replication_role = replica AS $$ BEGIN
      ${names.map((name) => `DELETE FROM public.${name};`).join("\n      ")}
      ${names.map((name) => `INSERT INTO public.${name} SELECT * FROM seeded.${name};`).join("\n      ")}
    END $$
  `);
}

export async function trashApp() {
  await mock.module("@myakiba/redis/client", () => ({ redis: { eval: async () => [1, 1800] } }));

  const db = await createTestDatabase();
  const { routes } = await import("../src/routes");
  const app = new Elysia().use(routes);

  const answer = async (response: Response) => {
    const json = response.headers.get("content-type")?.includes("json");
    return { status: response.status, body: json ? await response.json() : await response.text() };
  };

  async function send(method: string, path: string, body?: JsonObject | FormData, as = ALICE) {
    const headers = new Headers({ "x-test-user": as });
    if (body !== undefined && !(body instanceof FormData)) {
      headers.set("content-type", "application/json");
    }
    return answer(
      await app.handle(
        new Request(`http://localhost/api${path}`, {
          method,
          headers,
          body: body instanceof FormData ? body : JSON.stringify(body),
        }),
      ),
    );
  }

  async function remove(path: string, body?: JsonObject) {
    const { status, body: answered } = await send("DELETE", path, body);
    if (status !== 200) throw new Error(`DELETE ${path} answered ${status}: ${answered}`);
    return deletedSchema.parse(answered);
  }

  const undo = ({ batchId }: { readonly batchId: string }) =>
    send("POST", "/trash/restore", { batchId });

  async function inTrash(title: string) {
    const { body } = await send("GET", "/trash");
    const row = trashPageSchema.parse(body).items.find((shown) => shown.title === title);
    if (!row) throw new Error(`Trash shows no ${title}`);
    return row.id;
  }

  const restoreFromPage = async (...titles: string[]) =>
    send("POST", "/trash/restore", { ids: await Promise.all(titles.map(inTrash)) });

  async function stored() {
    const [rows] = await db.execute(sql`SELECT
      (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM "order" o) AS orders,
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM collection c) AS items,
      (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM list l) AS lists,
      (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM list_member m) AS members`);
    return { ...rows };
  }

  async function trashCount() {
    const [row] = await db.execute<{ rows: number }>(sql`SELECT count(*)::int AS rows FROM trash`);
    return row?.rows;
  }

  async function removedListMembers(count: number) {
    await db.execute(sql`
      INSERT INTO trash (user_id, batch_id, kind, title, version, snapshot)
      SELECT ${ALICE}, gen_random_uuid(), 'listMembers', 'Held', 1,
        jsonb_build_object('members', jsonb_agg(jsonb_build_object('id', n)))
      FROM generate_series(1, ${count}::int) n`);
  }

  async function insertSeed() {
    await db.delete(authSchema.user);
    await db.insert(authSchema.user).values([
      { id: ALICE, name: "Alice", email: "alice@example.com", username: "alice" },
      { id: BOB, name: "Bob", email: "bob@example.com", username: "bob" },
    ]);
    await db.insert(item).values([
      { id: "item-1", ownerId: ALICE, externalId: 1, title: "Miku" },
      { id: "item-2", ownerId: ALICE, externalId: 2, title: "Saber" },
      { id: "item-3", ownerId: ALICE, externalId: 3, title: "Rin" },
      { id: "item-4", ownerId: ALICE, externalId: 4, title: "Asuka" },
    ]);
    await db
      .insert(item_release)
      .values([{ id: RELEASE, itemId: "item-1", date: "2026-05-01", datePrecision: "month" }]);
    await db.insert(order).values([
      {
        id: "order-1",
        userId: ALICE,
        title: "AmiAmi preorder",
        shop: "AmiAmi",
        orderDate: "2026-01-02",
        releaseDate: "2026-03-01",
        releaseDatePrecision: "month",
        paymentDate: "2026-01-03",
        shippingMethod: "EMS",
        status: "Shipped",
        paid: true,
        shippingFee: 1200,
        taxes: 300,
        duties: 40,
        tariffs: 5,
        miscFees: 6,
        notes: 'Two "boxes"',
        manualRank: 20,
        createdAt: micros("2026-01-02 03:04:05.123456"),
        updatedAt: micros("2026-01-04 03:04:05.000001"),
      },
      {
        id: "order-2",
        userId: ALICE,
        title: "HLJ preorder",
        manualRank: 10,
        createdAt: micros("2026-01-02 03:04:05.123457"),
      },
    ]);
    await db.insert(collection).values([
      {
        id: "c-ordered",
        userId: ALICE,
        itemId: "item-1",
        orderId: "order-1",
        status: "Ordered",
        releaseId: RELEASE,
        count: 2,
        score: "8.5",
        price: 1_500_000,
        shop: "AmiAmi",
        orderDate: "2026-01-02",
        paymentDate: "2026-01-03",
        shippingMethod: "EMS",
        tags: ["gift, wrapped", 'say "hi"'],
        condition: "Pre-Owned",
        notes: "Box dented",
        manualRank: 40,
        orderRank: 2,
        createdAt: micros("2026-01-02 03:04:05.654321"),
        updatedAt: micros("2026-01-05 03:04:05.000002"),
      },
      {
        id: "c-shipped",
        userId: ALICE,
        itemId: "item-2",
        orderId: "order-1",
        status: "Shipped",
        orderRank: 1,
      },
      {
        id: "c-owned",
        userId: ALICE,
        itemId: "item-3",
        orderId: "order-1",
        status: "Owned",
        collectionDate: "2026-02-01",
        manualRank: 30,
        orderRank: 3,
        updatedAt: micros("2026-01-06 03:04:05.000003"),
      },
      {
        id: "c-loose",
        userId: ALICE,
        itemId: "item-4",
        status: "Owned",
        soldFor: 900,
        soldDate: "2026-02-02",
        manualRank: 20,
      },
      {
        id: "c-2",
        userId: ALICE,
        itemId: "item-2",
        orderId: "order-2",
        status: "Ordered",
        manualRank: 10,
        orderRank: 5,
      },
    ]);
    await db.insert(list).values([
      {
        id: "list-1",
        userId: ALICE,
        title: "Favorites",
        description: "The best",
        position: 3,
        createdAt: micros("2026-01-01 00:00:00.000009"),
      },
      { id: "list-2", userId: ALICE, title: "Grails", position: 1 },
    ]);
    await db.insert(listMember).values(
      [
        { id: "m-item", listId: "list-1", itemId: "item-1", position: 0 },
        { id: "m-ordered", listId: "list-1", collectionId: "c-ordered", position: 1 },
        { id: "m-order", listId: "list-1", orderId: "order-1", position: 2 },
        { id: "m-loose", listId: "list-1", collectionId: "c-loose", position: 5 },
        { id: "m-order-2nd", listId: "list-2", orderId: "order-1", position: 0 },
        { id: "m-owned", listId: "list-2", collectionId: "c-owned", position: 1 },
        { id: "m-other-order", listId: "list-2", orderId: "order-2", position: 2 },
      ].map((member) => ({ ...member, userId: ALICE })),
    );
  }

  // The race tests seed hundreds of times. The rows are written once, through every guard and key
  // check, and each later seed puts copies of them back in one statement.
  let seeded = false;
  async function seed() {
    if (seeded) {
      await db.execute("SELECT seeded.restore()");
      return;
    }
    await insertSeed();
    await keepSeed(db);
    seeded = true;
  }

  return {
    db,
    send,
    remove,
    undo,
    inTrash,
    restoreFromPage,
    stored,
    trashCount,
    removedListMembers,
    seed,
  };
}
