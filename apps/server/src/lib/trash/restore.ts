import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Result } from "better-result";
import type { RestoreBody, Restored, TrashReason } from "@myakiba/contracts/trash/schema";
import { advanceOrderReleaseDatesForCollectionItems } from "@myakiba/db/order-release-date";
import {
  collection,
  item,
  item_release,
  list,
  listMember,
  order,
  trash,
} from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import { NotInTrash } from "@/lib/errors/not-in-trash";
import { RestoreBlocked } from "@/lib/errors/restore-blocked";
import { inChunks } from "@/lib/in-chunks";
import { isAnyOf } from "@/lib/is-any-of";
import { lockListOrder } from "@/lib/list-members";
import { readTrashRow } from "./snapshot";
import type { CollectionRow, ListMemberRow, TrashRecord } from "./snapshot";
import { stillInTrash } from "./trash";

const present = (ids: Iterable<string | null>) =>
  [...new Set(ids)].filter((id): id is string => id !== null);

const timestampOf = (text: string) => sql`${text}::timestamp`;

function membersOf(record: TrashRecord): readonly ListMemberRow[] {
  return record.kind === "detachedItem" ? [] : record.snapshot.members;
}

function itemsOf(record: TrashRecord): readonly CollectionRow[] {
  if (record.kind === "order") return record.snapshot.items;
  return record.kind === "collectionItem" ? [record.snapshot.item] : [];
}

function detachedOf(record: TrashRecord): readonly string[] {
  if (record.kind === "order") return record.snapshot.detached.map(({ id }) => id);
  return record.kind === "detachedItem" ? [record.snapshot.id] : [];
}

/**
 * Locks everything the records point at, in the order every other write takes: Lists, Items,
 * Orders, Collection Items, each in id order. Answers which of it still exists, which nothing can
 * change until the restore commits.
 */
async function lockTargets(tx: Tx, userId: string, records: readonly TrashRecord[]) {
  const members = records.flatMap(membersOf);
  const items = records.flatMap(itemsOf);

  if (records.some(({ kind }) => kind === "list")) await lockListOrder(tx, userId);
  const lists = await tx
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.userId, userId), isAnyOf(list.id, present(members.map((m) => m.listId)))))
    .orderBy(asc(list.id))
    .for("update");
  // An Item Refresh takes its Item FOR UPDATE before it deletes a release, so this also holds the releases.
  const databaseItems = await tx
    .select({ id: item.id })
    .from(item)
    .where(
      and(
        eq(item.ownerId, userId),
        isAnyOf(item.id, present([...items, ...members].map(({ itemId }) => itemId))),
      ),
    )
    .orderBy(asc(item.id))
    .for("key share");
  const releases = await tx
    .select({ id: item_release.id, itemId: item_release.itemId })
    .from(item_release)
    .where(
      isAnyOf(
        item_release.itemId,
        present(items.map(({ itemId, releaseId }) => (releaseId === null ? null : itemId))),
      ),
    );
  // One pass over both kinds of target, since two passes would each start again from the lowest id.
  const orders = await tx
    .select({ id: order.id })
    .from(order)
    .where(
      and(
        eq(order.userId, userId),
        isAnyOf(order.id, present([...records, ...members].map(({ orderId }) => orderId))),
      ),
    )
    .orderBy(asc(order.id))
    .for("no key update");
  const collectionItems = await tx
    .select({ id: collection.id, orderId: collection.orderId })
    .from(collection)
    .where(
      and(
        eq(collection.userId, userId),
        isAnyOf(
          collection.id,
          present([
            ...records.flatMap(detachedOf),
            ...members.map(({ collectionId }) => collectionId),
          ]),
        ),
      ),
    )
    .orderBy(asc(collection.id))
    .for("no key update");

  return {
    lists: new Set(lists.map(({ id }) => id)),
    items: new Set(databaseItems.map(({ id }) => id)),
    itemOfRelease: new Map(releases.map(({ id, itemId }) => [id, itemId])),
    orders: new Set(orders.map(({ id }) => id)),
    orderOfCollectionItem: new Map(collectionItems.map(({ id, orderId }) => [id, orderId])),
  };
}

type Targets = Awaited<ReturnType<typeof lockTargets>>;

/** Decides what comes back and what does not. `records` run newest first, so the latest delete wins. */
function planRestore<R extends TrashRecord>(records: readonly R[], targets: Targets) {
  const orders = records.flatMap((r) => (r.kind === "order" ? [r.snapshot.order] : []));
  const lists = records.flatMap((r) => (r.kind === "list" ? [r.snapshot.list] : []));
  const liveOrders = targets.orders.union(new Set(orders.map(({ id }) => id)));
  const liveLists = targets.lists.union(new Set(lists.map(({ id }) => id)));

  const items = new Map<string, CollectionRow>();
  const rejoins = new Map<string, string>();
  /** Items that go into another Order than the one they left, which is a move into it. */
  const moved: string[] = [];
  const places: ListMemberRow[] = [];
  const left: { readonly record: R; readonly reason: TrashReason }[] = [];
  const skipped = {
    itemsInAnotherOrder: 0,
    itemsGone: 0,
    ordersGone: 0,
    releasesGone: 0,
    listPlaces: 0,
  };

  const bringBack = (row: CollectionRow, orderId: string | null) => {
    const releaseIsLive =
      row.releaseId === null || targets.itemOfRelease.get(row.releaseId) === row.itemId;
    if (!releaseIsLive) skipped.releasesGone += 1;
    items.set(row.id, { ...row, orderId, releaseId: releaseIsLive ? row.releaseId : null });
  };
  const rejoin = (id: string, orderId: string, leftOrderId = orderId) => {
    const back = items.get(id);
    const current =
      back?.orderId ?? rejoins.get(id) ?? targets.orderOfCollectionItem.get(id) ?? null;
    if (current === orderId) return;
    if (current !== null) {
      skipped.itemsInAnotherOrder += 1;
      return;
    }
    if (back) items.set(id, { ...back, orderId });
    else if (targets.orderOfCollectionItem.has(id)) rejoins.set(id, orderId);
    else {
      skipped.itemsGone += 1;
      return;
    }
    if (orderId !== leftOrderId) moved.push(id);
  };

  for (const record of records) {
    switch (record.kind) {
      case "order": {
        const { order: restored, items: deleted, detached } = record.snapshot;
        for (const row of deleted) {
          if (targets.items.has(row.itemId)) bringBack(row, restored.id);
          else skipped.itemsGone += 1;
        }
        for (const { id } of detached) rejoin(id, restored.id);
        break;
      }
      case "collectionItem": {
        const row = record.snapshot.item;
        const orderIsLive = record.orderId !== null && liveOrders.has(record.orderId);
        if (!targets.items.has(row.itemId)) {
          left.push({ record, reason: "itemGone" });
          continue;
        }
        // Outside an Order a Collection Item is always Owned.
        if (record.orderId !== null && !orderIsLive && row.status !== "Owned") {
          left.push({ record, reason: "orderGone" });
          continue;
        }
        if (record.orderId !== null && !orderIsLive) skipped.ordersGone += 1;
        if (orderIsLive && record.orderId !== row.orderId) moved.push(row.id);
        bringBack(row, orderIsLive ? record.orderId : null);
        break;
      }
      case "detachedItem": {
        if (record.orderId === null || !liveOrders.has(record.orderId)) {
          left.push({ record, reason: "orderGone" });
          continue;
        }
        rejoin(record.snapshot.id, record.orderId, record.snapshot.orderId);
        break;
      }
      case "listMembers":
        if (!record.snapshot.members.some(({ listId }) => liveLists.has(listId))) {
          left.push({ record, reason: "listGone" });
          continue;
        }
        break;
      case "list":
        break;
    }
    places.push(...membersOf(record));
  }

  const members = places.filter(
    ({ listId, itemId, collectionId, orderId }) =>
      liveLists.has(listId) &&
      ((itemId !== null && targets.items.has(itemId)) ||
        (orderId !== null && liveOrders.has(orderId)) ||
        (collectionId !== null &&
          (items.has(collectionId) || targets.orderOfCollectionItem.has(collectionId)))),
  );
  skipped.listPlaces = places.length - members.length;
  return { orders, lists, items: [...items.values()], rejoins, moved, members, left, skipped };
}

/**
 * Puts Trash rows back as they were: the same ids, dates, amounts and times, so it runs none of the
 * rules an edit runs. What changed since stays, such as an item that joined another Order. It locks
 * the Trash rows first, so a second restore of them waits, then finds them gone.
 */
export async function restoreRows(
  tx: Tx,
  userId: string,
  which: RestoreBody,
): Promise<Result<Restored, NotInTrash | RestoreBlocked>> {
  const asked: SQL =
    "batchId" in which ? eq(trash.batchId, which.batchId) : inArray(trash.id, which.ids);
  const rows = await tx
    .select()
    .from(trash)
    .where(and(eq(trash.userId, userId), asked, stillInTrash))
    .orderBy(asc(trash.id))
    .for("update");
  if (rows.length === 0) return Result.err(new NotInTrash());

  const unreadable: { readonly record: (typeof rows)[number]; readonly reason: TrashReason }[] = [];
  const records = rows
    .toSorted((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
    .flatMap((row) => {
      const record = readTrashRow(row);
      if (!record) unreadable.push({ record: row, reason: "unreadable" });
      return record ? [record] : [];
    });
  const plan = planRestore(records, await lockTargets(tx, userId, records));
  const left = [...unreadable, ...plan.left];
  const [blocked] = left;
  if (blocked && left.length === rows.length) {
    return Result.err(new RestoreBlocked({ reason: blocked.reason }));
  }

  const stamped = <Row extends { readonly createdAt: string; readonly updatedAt: string }>(
    row: Row,
  ) => ({
    ...row,
    createdAt: timestampOf(row.createdAt),
    updatedAt: timestampOf(row.updatedAt),
  });
  await inChunks(plan.lists, (chunk) => tx.insert(list).values(chunk.map(stamped)));
  await inChunks(plan.orders, (chunk) => tx.insert(order).values(chunk.map(stamped)));
  await inChunks(plan.items, (chunk) => tx.insert(collection).values(chunk.map(stamped)));
  if (plan.rejoins.size > 0) {
    const rejoined = JSON.stringify([...plan.rejoins].map(([id, orderId]) => ({ id, orderId })));
    await tx
      .update(collection)
      .set({ orderId: sql`rejoined."orderId"` })
      .from(sql`jsonb_to_recordset(${rejoined}::text::jsonb) AS rejoined(id text, "orderId" text)`)
      .where(sql`${collection.id} = rejoined.id`);
  }
  // A place the user has given the same record since stays where they put it.
  await inChunks(plan.members, (chunk) =>
    tx
      .insert(listMember)
      .values(chunk.map((row) => ({ ...row, createdAt: timestampOf(row.createdAt) })))
      .onConflictDoNothing(),
  );
  await advanceOrderReleaseDatesForCollectionItems(tx, plan.moved);

  const kept = new Set(left.map(({ record }) => record.id));
  const restored = rows.filter(({ id }) => !kept.has(id)).map(({ id }) => id);
  await tx.delete(trash).where(inArray(trash.id, restored));

  return Result.ok({
    restored: restored.length,
    left: left.map(({ record: { id, title }, reason }) => ({ id, title, reason })),
    missing: "ids" in which ? new Set(which.ids).size - rows.length : 0,
    skipped: plan.skipped,
  });
}
