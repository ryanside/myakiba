import { and, asc, count, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Result } from "better-result";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import type { RestoreBody, Restored, TrashReason } from "@myakiba/contracts/trash/schema";
import { advanceReleaseDatesOfLockedOrders } from "@myakiba/db/order-release-date";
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
import { RestoreTooLarge } from "@/lib/errors/restore-too-large";
import type { TooManyListMembers } from "@/lib/errors/too-many-list-members";
import { inChunks } from "@/lib/in-chunks";
import { isAnyOf } from "@/lib/is-any-of";
import {
  MAX_LIST_MEMBERS_PER_ACCOUNT,
  STAYS_UNDELETED,
  insertListMembers,
  lockListOrder,
} from "@/lib/list-members";
import { readTrashRow } from "./snapshot";
import type { CollectionRow, ListMemberRow, TrashRecord } from "./snapshot";
import { stillInTrash } from "./trash";

const present = (ids: Iterable<string | null>) =>
  [...new Set(ids)].filter((id): id is string => id !== null);

const lengthOf = (key: string) =>
  sql`CASE jsonb_typeof(${trash.snapshot}->${key}) WHEN 'array' THEN jsonb_array_length(${trash.snapshot}->${key}) ELSE 0 END`;

const heldMembers = sql<number>`COALESCE(SUM(${lengthOf("members")}), 0)`.mapWith(Number);
const heldItems = sql<number>`COALESCE(SUM(CASE ${trash.kind}
  WHEN 'order' THEN ${lengthOf("items")} + ${lengthOf("detached")}
  WHEN 'collectionItem' THEN 1
  WHEN 'detachedItem' THEN 1
  ELSE 0 END), 0)`.mapWith(Number);

const timestampOf = (text: string) => sql`${text}::timestamp`;

const deletedMicros = sql`extract(epoch from ${trash.deletedAt}) * 1000000`.mapWith(Number);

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
    .for(STAYS_UNDELETED);
  const releases = await tx
    .select({ id: item_release.id, itemId: item_release.itemId })
    .from(item_release)
    .where(
      isAnyOf(
        item_release.itemId,
        present(items.map(({ itemId, releaseId }) => (releaseId === null ? null : itemId))),
      ),
    );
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

function planRestore<R extends TrashRecord>(newestFirst: readonly R[], targets: Targets) {
  const orders = newestFirst.flatMap((r) => (r.kind === "order" ? [r.snapshot.order] : []));
  const lists = newestFirst.flatMap((r) => (r.kind === "list" ? [r.snapshot.list] : []));
  const liveOrders = targets.orders.union(new Set(orders.map(({ id }) => id)));
  const liveLists = targets.lists.union(new Set(lists.map(({ id }) => id)));

  const items = new Map<string, CollectionRow>();
  const rejoins = new Map<string, Pick<CollectionRow, "orderId" | "orderRank">>();
  const movedToAnotherOrder: string[] = [];
  const orderless: string[] = [];
  const left = new Map<R, TrashReason>();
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
    items.set(row.id, {
      ...row,
      orderId,
      orderRank: orderId === row.orderId ? row.orderRank : null,
      releaseId: releaseIsLive ? row.releaseId : null,
    });
  };
  for (const record of newestFirst) {
    if (record.kind === "order") {
      for (const row of record.snapshot.items) {
        if (targets.items.has(row.itemId)) bringBack(row, record.snapshot.order.id);
        else skipped.itemsGone += 1;
      }
    }
    if (record.kind === "collectionItem") {
      const row = record.snapshot.item;
      const orderIsLive = record.orderId !== null && liveOrders.has(record.orderId);
      const orderIsGone = record.orderId !== null && !orderIsLive;
      if (!targets.items.has(row.itemId)) left.set(record, "itemGone");
      else if (orderIsGone && row.status !== "Owned") left.set(record, "orderGone");
      else {
        if (orderIsGone) orderless.push(row.id);
        if (orderIsLive && record.orderId !== row.orderId) movedToAnotherOrder.push(row.id);
        bringBack(row, orderIsLive ? record.orderId : null);
      }
    }
  }

  const itemIsLive = (id: string) => items.has(id) || targets.orderOfCollectionItem.has(id);
  const rejoin = (id: string, orderId: string, rank: number | null, leftOrderId = orderId) => {
    const back = items.get(id);
    const current =
      back?.orderId ?? rejoins.get(id)?.orderId ?? targets.orderOfCollectionItem.get(id) ?? null;
    if (current === orderId) return;
    if (current !== null) {
      skipped.itemsInAnotherOrder += 1;
      return;
    }
    const place = { orderId, orderRank: orderId === leftOrderId ? rank : null };
    if (back) items.set(id, { ...back, ...place });
    else rejoins.set(id, place);
    if (orderId !== leftOrderId) movedToAnotherOrder.push(id);
  };
  for (const record of newestFirst) {
    if (record.kind === "order") {
      for (const { id, orderRank } of record.snapshot.detached) {
        if (itemIsLive(id)) rejoin(id, record.snapshot.order.id, orderRank);
        else skipped.itemsGone += 1;
      }
    }
    if (record.kind === "detachedItem") {
      const { id, orderId: leftOrderId, orderRank } = record.snapshot;
      if (record.orderId === null || !liveOrders.has(record.orderId)) left.set(record, "orderGone");
      else if (itemIsLive(id)) rejoin(id, record.orderId, orderRank, leftOrderId);
      else left.set(record, "recordGone");
    }
  }

  skipped.ordersGone = orderless.filter((id) => items.get(id)?.orderId === null).length;

  const recordIsLive = ({ itemId, collectionId, orderId }: ListMemberRow) =>
    (itemId !== null && targets.items.has(itemId)) ||
    (orderId !== null && liveOrders.has(orderId)) ||
    (collectionId !== null && itemIsLive(collectionId));
  for (const record of newestFirst) {
    if (record.kind !== "listMembers") continue;
    const { members } = record.snapshot;
    if (!members.some(({ listId }) => liveLists.has(listId))) left.set(record, "listGone");
    else if (!members.some(recordIsLive)) left.set(record, "recordGone");
  }
  const places = newestFirst.filter((record) => !left.has(record)).flatMap(membersOf);
  const members = places.filter((place) => liveLists.has(place.listId) && recordIsLive(place));
  skipped.listPlaces = places.length - members.length;
  return {
    orders,
    lists,
    items: [...items.values()],
    rejoins,
    movedToAnotherOrder,
    members,
    left,
    skipped,
  };
}

export async function restoreRows(
  tx: Tx,
  userId: string,
  which: RestoreBody,
): Promise<Result<Restored, NotInTrash | RestoreBlocked | RestoreTooLarge | TooManyListMembers>> {
  const asked: SQL =
    "batchId" in which ? eq(trash.batchId, which.batchId) : inArray(trash.id, which.ids);
  const selected = and(eq(trash.userId, userId), asked, stillInTrash);
  const [size] = await tx
    .select({ records: count(), members: heldMembers, items: heldItems })
    .from(trash)
    .where(selected);
  if (
    size &&
    size.records > 1 &&
    (size.members > MAX_LIST_MEMBERS_PER_ACCOUNT || size.items > WRITE_LIMITS.ids)
  ) {
    return Result.err(new RestoreTooLarge());
  }
  const rows = await tx
    .select({ ...getTableColumns(trash), deletedMicros })
    .from(trash)
    .where(selected)
    .orderBy(asc(trash.id))
    .for("update");
  if (rows.length === 0) return Result.err(new NotInTrash());

  const unreadable: { readonly record: (typeof rows)[number]; readonly reason: TrashReason }[] = [];
  const newestFirst = rows
    .toSorted((a, b) => b.deletedMicros - a.deletedMicros)
    .flatMap((row) => {
      const record = readTrashRow(row);
      if (!record) unreadable.push({ record: row, reason: "unreadable" });
      return record ? [record] : [];
    });
  const plan = planRestore(newestFirst, await lockTargets(tx, userId, newestFirst));
  const left = [
    ...unreadable,
    ...Array.from(plan.left, ([record, reason]) => ({ record, reason })),
  ];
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
    const rejoined = JSON.stringify([...plan.rejoins].map(([id, place]) => ({ id, ...place })));
    await tx
      .update(collection)
      .set({ orderId: sql`rejoined."orderId"`, orderRank: sql`rejoined."orderRank"` })
      .from(
        sql`jsonb_to_recordset(${rejoined}::text::jsonb) AS rejoined(id text, "orderId" text, "orderRank" integer)`,
      )
      .where(sql`${collection.id} = rejoined.id`);
  }
  await advanceReleaseDatesOfLockedOrders(tx, plan.movedToAnotherOrder);
  if (plan.members.length > 0) {
    const inserted = await insertListMembers(tx, userId, async () => {
      await inChunks(plan.members, (chunk) =>
        tx
          .insert(listMember)
          .values(chunk.map((row) => ({ ...row, createdAt: timestampOf(row.createdAt) })))
          .onConflictDoNothing(),
      );
      return plan.members.length;
    });
    if (inserted.isErr()) return inserted;
  }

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
