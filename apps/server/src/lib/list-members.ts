import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Result } from "better-result";
import { collection, item, list, listMember, order } from "@myakiba/db/schema/figure";
import type { ReadTx, Tx } from "@myakiba/db/tx";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { ListOrSelectionNotFound } from "@/lib/errors/list-or-selection-not-found";
import { TooManyListMembers } from "@/lib/errors/too-many-list-members";
import { listMemberColumns } from "@/lib/trash/snapshot";

const LIST_MEMBER_INSERT_CHUNK_SIZE = 5000;
export const MAX_LIST_MEMBERS_PER_ACCOUNT = 10 * WRITE_LIMITS.ids;

export const STAYS_UNDELETED = "key share";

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

export function lockListOrder(tx: Tx, userId: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`lists:${userId}`}, 0))`);
}

async function lockOwnedLists(tx: Tx, userId: string, listIds: readonly string[]) {
  const owned = await tx
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.userId, userId), inArray(list.id, listIds)))
    .orderBy(asc(list.id))
    .for("update");
  return owned.length === listIds.length;
}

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
    .for(STAYS_UNDELETED);
  const orderRows = await tx
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.userId, userId), inArray(order.id, orderIds)))
    .orderBy(asc(order.id))
    .for(STAYS_UNDELETED);
  const collectionRows = await tx
    .select({ id: collection.id })
    .from(collection)
    .where(and(eq(collection.userId, userId), inArray(collection.id, collectionIds)))
    .orderBy(asc(collection.id))
    .for(STAYS_UNDELETED);
  return (
    itemRows.length === itemIds.length &&
    orderRows.length === orderIds.length &&
    collectionRows.length === collectionIds.length
  );
}

export type LockedTargets = {
  readonly userId: string;
  readonly listIds: readonly string[];
  readonly targets: readonly ListTarget[];
};

export async function lockListsAndTargets(
  tx: Tx,
  userId: string,
  listIds: readonly string[],
  targets: readonly ListTarget[],
): Promise<Result<LockedTargets, ListOrSelectionNotFound>> {
  const locked =
    (await lockOwnedLists(tx, userId, listIds)) &&
    (targets.length === 0 || (await lockOwnedTargets(tx, userId, splitTargets(targets))));
  return locked
    ? Result.ok({ userId, listIds, targets })
    : Result.err(new ListOrSelectionNotFound());
}

/** One connection runs what it is sent in order, also the statements of one `Promise.all`. */
export function lockListMembers(tx: Tx, members: SQL | undefined) {
  return tx
    .select(listMemberColumns)
    .from(listMember)
    .where(members)
    .orderBy(asc(listMember.id))
    .for("update");
}

/** Its lock is the last one a write takes, so whoever holds it waits for nobody. */
export async function insertListMembers(
  tx: Tx,
  userId: string,
  insert: () => Promise<number>,
): Promise<Result<number, TooManyListMembers>> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`list-members:${userId}`}, 0))`,
  );
  const added = await insert();
  if (added === 0) return Result.ok(0);
  // No index starts with a List Member's user, so this counts through the user's Lists.
  const ownLists = tx.select({ id: list.id }).from(list).where(eq(list.userId, userId));
  const held = await tx.$count(listMember, inArray(listMember.listId, ownLists));
  return held > MAX_LIST_MEMBERS_PER_ACCOUNT
    ? Result.err(new TooManyListMembers())
    : Result.ok(added);
}

export async function addListMembers(
  tx: Tx,
  { userId, listIds, targets }: LockedTargets,
): Promise<Result<number, TooManyListMembers>> {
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
  return insertListMembers(tx, userId, async () => {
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
    return addedCount;
  });
}
