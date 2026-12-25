import { describe, expect, test } from "bun:test";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import * as z from "zod";
import { item } from "@myakiba/db/schema/figure";
import { newOrder, trashApp } from "./trash";

const app = await trashApp();
export const { db, send, remove, undo, restoreFromPage, stored } = app;

const MFC_ID = 98_777;
const page = await Bun.file(
  path.join(import.meta.dir, "../../../packages/mfc/fixtures/item-98777.html"),
).text();

const FINISHED = [200, 404, 409];

const TABLES = ["trash", "list", "item", "order", "collection"] as const;
export type Row = {
  readonly table: (typeof TABLES)[number] | "list_member" | "item_release";
  readonly id: string;
};

export async function lockableRows(): Promise<Row[]> {
  const rows = await Promise.all(
    TABLES.map(async (table) => {
      const ids = await db.execute<{ id: string }>(
        sql`SELECT id::text AS id FROM ${sql.identifier(table)} ORDER BY id`,
      );
      return ids.map(({ id }) => ({ table, id }));
    }),
  );
  return rows.flat();
}

export async function lockableRow(index: number): Promise<Row> {
  const rows = await lockableRows();
  const row = rows[index];
  if (!row) throw new Error("each run deletes the same rows");
  return row;
}

export async function holding({ table, id }: Row) {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${sql.identifier(table)} WHERE id::text = ${id} FOR UPDATE`,
    );
    locked.resolve(null);
    await release.promise;
  });
  await locked.promise;
  return async () => {
    release.resolve(null);
    await held;
  };
}

export async function waitForLockWaits(count: number, finished: () => boolean) {
  while (!finished()) {
    const [waiting] = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (waiting && waiting.count >= count) return;
    await Bun.sleep(1);
  }
}

export type Request = () => Promise<{ readonly status: number }>;

export function start(request: Request) {
  let finished = false;
  const status = (async () => {
    const response = await request();
    finished = true;
    return response.status;
  })();
  return { status, finished: () => finished };
}

export async function meet(held: Row, first: Request, second: Request) {
  const release = await holding(held);
  const one = start(first);
  await waitForLockWaits(1, one.finished);
  const waitsBefore = one.finished() ? 0 : 1;
  const two = start(second);
  await waitForLockWaits(waitsBefore + 1, two.finished);
  await release();
  return Promise.all([one.status, two.status]);
}

const whereaboutsSchema = z.object({
  orders: z.array(z.string()),
  items: z.array(z.string()),
  lists: z.array(z.string()),
  strays: z.array(z.string()),
});
type Whereabouts = z.infer<typeof whereaboutsSchema>;

export async function whereabouts(): Promise<Whereabouts> {
  const [rows] = await db.execute(sql`SELECT
    ARRAY(SELECT id FROM "order"
      UNION ALL SELECT snapshot->'order'->>'id' FROM trash WHERE kind = 'order'
      ORDER BY 1) AS orders,
    ARRAY(SELECT id FROM collection
      UNION ALL SELECT jsonb_array_elements(snapshot->'items')->>'id' FROM trash WHERE kind = 'order'
      UNION ALL SELECT snapshot->'item'->>'id' FROM trash WHERE kind = 'collectionItem'
      ORDER BY 1) AS items,
    ARRAY(SELECT id FROM list
      UNION ALL SELECT snapshot->'list'->>'id' FROM trash WHERE kind = 'list'
      ORDER BY 1) AS lists,
    ARRAY(SELECT id FROM collection WHERE order_id IS NULL AND status <> 'Owned') AS strays`);
  return whereaboutsSchema.parse(rows);
}

export const deletedRows = {
  "Order Items": () =>
    remove("/orders/items", { collectionIds: ["c-ordered", "c-owned", "c-2", "c-shipped"] }),
  "two Order Items": () => remove("/orders/items", { collectionIds: ["c-ordered", "c-owned"] }),
  "an Order": () => remove("/orders", { orderIds: ["order-1"] }),
  Lists: () => remove("/lists", { listIds: ["list-1", "list-2"] }),
  "List Members": () =>
    remove("/lists/list-1/members", { memberIds: ["m-item", "m-loose", "m-order", "m-ordered"] }),
};

export function refresh() {
  const form = new FormData();
  form.set("page", new File([page], "page.html", { type: "text/html" }));
  return send("POST", `/item/${MFC_ID}/resync`, form);
}
export const today = "today=2026-06-15";
export const deleteOrders: Request = () =>
  send("DELETE", "/orders", { orderIds: ["order-2", "order-1"] });
export const deleteLists: Request = () =>
  send("DELETE", "/lists", { listIds: ["list-2", "list-1"] });
export const deleteItems: Request = () =>
  send("DELETE", "/collection", { ids: ["c-owned", "c-loose"] });
export const merge: Request = () =>
  send("POST", "/orders/merge", { orderIds: ["order-2", "order-1"], newOrder });
export const moveList: Request = () =>
  send("PATCH", "/lists/order", { movedIds: ["list-1"], anchorId: "list-2", placement: "before" });
export const moveMembers: Request = () =>
  send("PATCH", "/lists/list-2/members/order", {
    movedIds: ["m-other-order"],
    anchorId: null,
    placement: "before",
  });
export const fillOrders: Request = () =>
  send("PUT", `/orders/fill?${today}`, {
    orderIds: ["order-2", "order-1"],
    fill: { field: "shop", value: "Mandarake" },
  });
export const moveItems: Request = () =>
  send("PUT", "/orders/move-items", { targetOrderId: "order-2", collectionIds: ["c-owned"] });
const place = (route: string, movedIds: string[]) => () =>
  send("PUT", route, { movedIds, anchorId: null, placement: "before" });
export const arrangeOrders: Request = place("/orders/order", ["order-2"]);
export const arrangeCollection: Request = place("/collection/order", ["c-loose"]);
export const arrangeOrderItems: Request = place("/orders/order-1/items/order", ["c-shipped"]);
export const dropOnBoard: Request = () =>
  send("PUT", `/orders/order-2/board-move?${today}`, {
    status: "Shipped",
    anchorId: "order-1",
    placement: "before",
  });
export const addToLists: Request = () =>
  send("PUT", "/lists/targets", {
    listIds: ["list-2", "list-1"],
    targets: [
      { type: "collectionItem", id: "c-loose" },
      { type: "order", id: "order-2" },
    ],
  });

export async function reset() {
  await app.seed();
  await db.update(item).set({ externalId: MFC_ID }).where(eq(item.id, "item-1"));
}

export async function deletedBy(remover: () => ReturnType<typeof remove>) {
  await reset();
  const before = await whereabouts();
  const deleted = await remover();
  return { before, restore: () => undo(deleted) };
}

export async function onEveryRow(
  remover: () => ReturnType<typeof remove>,
  write: Request,
  check: (before: Whereabouts, statuses: readonly [number, number]) => Promise<void>,
) {
  await deletedBy(remover);
  const { length } = await lockableRows();
  for (let index = 0; index < length; index += 1) {
    for (const undoFirst of [true, false]) {
      const { before, restore } = await deletedBy(remover);
      const held = await lockableRow(index);
      const [one, two] = undoFirst ? [restore, write] : [write, restore];
      const [first, second] = await meet(held, one, two);
      await check(before, undoFirst ? [first, second] : [second, first]);
    }
  }
}

export function testUndoRaces(
  races: readonly (readonly [keyof typeof deletedRows, string, Request])[],
) {
  describe("an Undo and another write at once both finish", () => {
    test.each(races)(
      "%s and %s, and no record is lost or doubled",
      async (deleted, _, write) => {
        await onEveryRow(deletedRows[deleted], write, async (before, [undone, written]) => {
          expect(await whereabouts()).toEqual(before);
          expect(FINISHED).toContain(undone);
          expect(FINISHED).toContain(written);
        });
      },
      60_000,
    );
  });
}
