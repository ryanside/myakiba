import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Result } from "better-result";
import { collection, item, list, listMember, order } from "@myakiba/db/schema/figure";
import type { ReadTx, Tx } from "@myakiba/db/tx";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { ListOrSelectionNotFound } from "@/lib/errors/list-or-selection-not-found";
import { listMemberColumns } from "@/lib/trash/snapshot";

const LIST_MEMBER_INSERT_CHUNK_SIZE = 5000;

export function splitTargets(targets: readonly ListTarget[]) {
  return {
    itemIds: targets.flatMap((target) => (target.type === "item" ? [target.id] : [])),
    collectionIds: targets.flatMap((target) =>
      target.type === "collectionItem" ? [target.id] : [],
    ),
    orderIds: targets.flatMap((target) => (target.type === "order" ? [target.id] : [])),
  };
}

export async function canTarget(
  tx: ReadTx,
  userId: string,
  { itemIds, collectionIds, orderIds }: ReturnType<typeof splitTargets>,
) {
  const [itemRows, collectionRows, orderRows] = await Promise.all([
    itemIds.length > 0
      ? tx
          .select({ id: item.id })
          .from(item)
          .where(and(eq(item.ownerId, userId), inArray(item.id, itemIds)))
      : Promise.resolve([]),
    collectionIds.length > 0
      ? tx
          .select({ id: collection.id })
          .from(collection)
          .where(and(eq(collection.userId, userId), inArray(collection.id, collectionIds)))
      : Promise.resolve([]),
    orderIds.length > 0
      ? tx
          .select({ id: order.id })
          .from(order)
          .where(and(eq(order.userId, userId), inArray(order.id, orderIds)))
      : Promise.resolve([]),
  ]);
  return (
    itemRows.length === itemIds.length &&
    collectionRows.length === collectionIds.length &&
    orderRows.length === orderIds.length
  );
}

/** Serializes the writes that place one user's Lists, before any of them locks a List. */
export function lockListOrder(tx: Tx, userId: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`lists:${userId}`}, 0))`);
}

/** Locks the viewer's Lists in id order, answering whether the viewer owns every one. */
export async function lockOwnedLists(tx: Tx, userId: string, listIds: readonly string[]) {
  const owned = await tx
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.userId, userId), inArray(list.id, listIds)))
    .orderBy(asc(list.id))
    .for("update");
  return owned.length === listIds.length;
}

/**
 * Takes KEY SHARE on the viewer's targets, Items, then Orders, then Collection Items, each in id
 * order, the order an Item Refresh and a delete of them take, answering whether the viewer owns
 * every one. Inserting a List Member takes the same lock on its target, but in the order the
 * targets were sent.
 */
async function lockOwnedTargets(
  tx: Tx,
  userId: string,
  { itemIds, collectionIds, orderIds }: ReturnType<typeof splitTargets>,
) {
  const itemRows = await tx
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.ownerId, userId), inArray(item.id, itemIds)))
    .orderBy(asc(item.id))
    .for("key share");
  const orderRows = await tx
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.userId, userId), inArray(order.id, orderIds)))
    .orderBy(asc(order.id))
    .for("key share");
  const collectionRows = await tx
    .select({ id: collection.id })
    .from(collection)
    .where(and(eq(collection.userId, userId), inArray(collection.id, collectionIds)))
    .orderBy(asc(collection.id))
    .for("key share");
  return (
    itemRows.length === itemIds.length &&
    orderRows.length === orderIds.length &&
    collectionRows.length === collectionIds.length
  );
}

/**
 * Locks List Members in id order, after the Lists or the targets they belong to. Every write that
 * deletes or moves several List Members takes it first, also a delete of a List, Collection Item
 * or Order, whose cascade would otherwise lock them in whatever order its plan visits them. It
 * answers the rows as Trash keeps them. A delete sends it together with the locks that come before
 * it, which saves a wait for each: one connection runs what it is sent in order, and each statement
 * still sees what the one before it waited for.
 */
export function lockListMembers(tx: Tx, members: SQL | undefined) {
  return tx
    .select(listMemberColumns)
    .from(listMember)
    .where(members)
    .orderBy(asc(listMember.id))
    .for("update");
}

export async function addListMembers(
  tx: Tx,
  userId: string,
  targets: readonly ListTarget[],
  listIds: readonly string[],
): Promise<Result<{ addedCount: number }, ListOrSelectionNotFound>> {
  const ownsLists = await lockOwnedLists(tx, userId, listIds);
  if (!ownsLists || !(await lockOwnedTargets(tx, userId, splitTargets(targets)))) {
    return Result.err(new ListOrSelectionNotFound());
  }

  const maxPositions = await tx
    .select({
      listId: listMember.listId,
      position: sql<number>`COALESCE(MAX(${listMember.position}), -1)::integer`,
    })
    .from(listMember)
    .where(inArray(listMember.listId, listIds))
    .groupBy(listMember.listId);
  const maxPositionByListId = new Map(
    maxPositions.map((position) => [position.listId, position.position]),
  );
  const membersToInsert = listIds.flatMap((listId) => {
    const maxPosition = maxPositionByListId.get(listId) ?? -1;
    return targets.map((target, index) => ({
      listId,
      userId,
      itemId: target.type === "item" ? target.id : null,
      collectionId: target.type === "collectionItem" ? target.id : null,
      orderId: target.type === "order" ? target.id : null,
      position: maxPosition + index + 1,
    }));
  });
  let addedCount = 0;
  for (let index = 0; index < membersToInsert.length; index += LIST_MEMBER_INSERT_CHUNK_SIZE) {
    const members = membersToInsert.slice(index, index + LIST_MEMBER_INSERT_CHUNK_SIZE);
    const addedMembers = await tx
      .insert(listMember)
      .values(members)
      .onConflictDoNothing()
      .returning({ id: listMember.id });
    addedCount += addedMembers.length;
  }
  return Result.ok({ addedCount });
}
